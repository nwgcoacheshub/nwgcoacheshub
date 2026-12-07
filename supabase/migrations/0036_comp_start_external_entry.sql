-- NWG Coaches Hub — Competitions, phase 4 pre-step: start an external entry
--
-- Adds comp_start_external_entry(), the single call behind the "Start an
-- entry" modal on External Competition Entries. It creates the competition
-- (if new), attaches the club, adds the shared deadlines and creates the
-- draft entry in one transaction. Follows
-- docs/investigations/competitions-phase4-plan.md §4.4 and §13 (Q9,
-- approved 2026-12-07). It is the first Phase 4 step, before 4a.
--
-- What this file does, in order:
--   1. Refuses to run if 0035 is missing, or if any function named
--      comp_start_external_entry already exists.
--   2. Creates public.comp_start_external_entry() (security invoker).
--   3. Revokes it from public and anon, and grants EXECUTE to
--      authenticated.
--   4. Post-checks that it is security invoker and owned by postgres.
--
-- Why one function. Done from the client, the 4 inserts are 4 PostgREST
-- requests, so 4 transactions. A failure part-way leaves an event with no
-- club, or a club attached with no entry, and a Coach can't delete an event
-- (manage_comp_events), so 4 of the 6 titles can't clean up (plan §4.4).
-- Inside one function they commit or roll back together, and their 0035 log
-- rows share one tx_id ("Created entry" is one line in the timeline).
--
-- Why security invoker. It adds no privilege. Every insert runs as the
-- caller (current_user authenticated, auth.uid() the caller), so the
-- 0031/0032 RLS policies, the 0033 comp_entries_guard and the 0035 logger
-- apply exactly as they do to the same inserts sent from the app. The checks
-- at the top only give fixed messages for what RLS would refuse anyway; they
-- are not the security boundary.
--
-- Two ways to call it:
--   * Existing competition: p_event_id, plus optional deadlines. Every
--     new-event field must be null.
--   * New competition: p_event_id null; p_title, p_event_type,
--     p_start_date and p_end_date required; p_venue, p_organiser and the
--     deadlines optional.
--   Deadlines are shared by every club. They are written only when the
--   event has no comp_external_details row yet and at least one was given.
--   If the row exists they are ignored: they are edited on the entry page.
--
-- Writes, in order (each depends on the one before):
--   1. comp_events            new competition only; source 'external',
--                             created_by auth.uid()
--   2. comp_event_sites       skipped if the club is already attached
--   3. comp_external_details  skipped if the row exists or no deadline
--   4. comp_entries           (event_id, site_id), draft, created_by
--                             auth.uid() by default
--   Returns the new comp_entries.id.
--
-- Errors. Checked in the 0033 order (active account, capability at the
-- site, then the input, the competition and the precondition). Messages are
-- fixed and written to be shown as-is. Codes:
--   42501  "Your account has been deactivated"
--   42501  "You can only start entries for your own site"
--          (has_site_capability('edit_comp_entries', p_site_id))
--   22023  no club, both or neither way of choosing the competition, or a
--          missing or invalid new-competition field
--   P0002  "Competition not found" (p_event_id)
--   55000  "Entries can only be started for external competitions"
--   55000  "Your club already has an entry for this competition", also
--          when another request creates it a moment earlier (the unique
--          violation from comp_entries_event_id_site_id_key is re-raised
--          with this message)
-- Anything else (an RLS refusal, a constraint, a dropped connection) aborts
-- the whole call with Postgres's own error, and nothing is written.
--
-- What it deliberately does NOT do:
--   * Change any table, policy, trigger or existing function. No new
--     capability; no app code.
--   * Lock the competition row. SELECT ... FOR SHARE would need a
--     comp_events UPDATE policy the caller doesn't pass. If the event is
--     deleted meanwhile, the foreign keys refuse the inserts and nothing is
--     written.
--   * Validate deadlines against each other or the dates. Both are optional
--     (sign-off later needs the entry deadline), as in the plan §4.3.
--   * Block duplicate competitions. The app warns (0031).
--
-- Applied manually by Jamie as a single paste in the Supabase SQL Editor.
-- Verification: docs/investigations/comp-entries-0036-verification.sql
-- (Paste A before, Paste B after). Wrapped in an explicit transaction for the
-- reasons 0026 gives: all or nothing. No down migration, matching 0001-0035.

begin;

-- ---------------------------------------------------------------------------
-- 1. Guards
-- ---------------------------------------------------------------------------
--
-- 0035 (and so 0031-0034) is applied, so the logger and the guards are in
-- place before anything can call this. No function of this name exists in
-- any overload: create function would fail on the same signature, but a
-- different one would quietly sit beside it.

do $$
begin
  if to_regclass('public.comp_activity_log') is null
     or to_regprocedure('public.comp_activity_log_write()') is null
     or to_regprocedure('public.comp_entry_remove_gymnast_data(uuid)') is null then
    raise exception
      '0036 aborted: 0035 is not applied. Nothing has been applied.';
  end if;

  if exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname = 'comp_start_external_entry'
  ) then
    raise exception
      '0036 aborted: public.comp_start_external_entry already exists. Nothing has been applied.';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. comp_start_external_entry
-- ---------------------------------------------------------------------------
--
-- Reads run under RLS too: every active coach reads every comp_events row,
-- comp_event_sites row and comp_external_details row, and anyone who passes
-- the site check reads that site's comp_entries (own site, or
-- view_all_sites, which every all_sites_scope title holds). So the lookups
-- below see what they need to.
--
-- Each optional insert checks for the row first and still says on conflict
-- do nothing, so a row another request adds in between is not an error.
-- The not-exists check also keeps an already-attached site from being run
-- through the comp_event_sites insert policy at all.

create function public.comp_start_external_entry(
  p_site_id uuid,
  p_event_id uuid default null,
  p_title text default null,
  p_event_type text default null,
  p_start_date date default null,
  p_end_date date default null,
  p_venue text default null,
  p_organiser text default null,
  p_entry_deadline date default null,
  p_payment_deadline date default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event_id uuid := p_event_id;
  v_source text;
  v_title text := btrim(p_title);
  v_entry_id uuid;
begin
  -- Caller checks.
  if not public.is_active_coach() then
    raise exception 'Your account has been deactivated'
      using errcode = '42501';
  end if;

  if p_site_id is null then
    raise exception 'Choose a club for this entry'
      using errcode = '22023';
  end if;

  if not public.has_site_capability('edit_comp_entries', p_site_id) then
    raise exception 'You can only start entries for your own site'
      using errcode = '42501';
  end if;

  -- The competition: existing, or new.
  if p_event_id is not null then
    if num_nonnulls(p_title, p_event_type, p_start_date, p_end_date,
                    p_venue, p_organiser) > 0 then
      raise exception 'Choose a competition from the calendar or enter a new one, not both'
        using errcode = '22023';
    end if;

    select e.source into v_source
    from public.comp_events e
    where e.id = p_event_id;

    if not found then
      raise exception 'Competition not found'
        using errcode = 'P0002';
    end if;

    if v_source <> 'external' then
      raise exception 'Entries can only be started for external competitions'
        using errcode = '55000';
    end if;

    if exists (
      select 1 from public.comp_entries en
      where en.event_id = p_event_id and en.site_id = p_site_id
    ) then
      raise exception 'Your club already has an entry for this competition'
        using errcode = '55000';
    end if;
  else
    if coalesce(v_title, '') = '' then
      raise exception 'Enter the competition name'
        using errcode = '22023';
    end if;

    if length(v_title) > 200 then
      raise exception 'The competition name must be 200 characters or fewer'
        using errcode = '22023';
    end if;

    if p_event_type is null
       or p_event_type not in ('Invitational Competition', 'Regional/National Competition') then
      raise exception 'Choose Invitational Competition or Regional/National Competition as the type'
        using errcode = '22023';
    end if;

    if p_start_date is null or p_end_date is null then
      raise exception 'Enter the competition''s start and end dates'
        using errcode = '22023';
    end if;

    if p_end_date < p_start_date then
      raise exception 'The end date can''t be before the start date'
        using errcode = '22023';
    end if;

    -- 1. comp_events
    insert into public.comp_events (
      title, event_type, start_date, end_date, venue, organiser, source, created_by
    )
    values (
      v_title, p_event_type, p_start_date, p_end_date,
      nullif(btrim(p_venue), ''), nullif(btrim(p_organiser), ''),
      'external', auth.uid()
    )
    returning id into v_event_id;
  end if;

  -- 2. comp_event_sites
  if not exists (
    select 1 from public.comp_event_sites es
    where es.event_id = v_event_id and es.site_id = p_site_id
  ) then
    insert into public.comp_event_sites (event_id, site_id)
    values (v_event_id, p_site_id)
    on conflict (event_id, site_id) do nothing;
  end if;

  -- 3. comp_external_details
  if num_nonnulls(p_entry_deadline, p_payment_deadline) > 0
     and not exists (
       select 1 from public.comp_external_details d
       where d.event_id = v_event_id
     ) then
    insert into public.comp_external_details (
      event_id, entry_deadline, organiser_payment_deadline
    )
    values (v_event_id, p_entry_deadline, p_payment_deadline)
    on conflict (event_id) do nothing;
  end if;

  -- 4. comp_entries
  begin
    insert into public.comp_entries (event_id, site_id)
    values (v_event_id, p_site_id)
    returning id into v_entry_id;
  exception
    when unique_violation then
      raise exception 'Your club already has an entry for this competition'
        using errcode = '55000';
  end;

  return v_entry_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Grants
-- ---------------------------------------------------------------------------
--
-- Both revokes, then an explicit grant: the rule 0012 settled on.

revoke all on function public.comp_start_external_entry(
  uuid, uuid, text, text, date, date, text, text, date, date) from public;
revoke all on function public.comp_start_external_entry(
  uuid, uuid, text, text, date, date, text, text, date, date) from anon;
grant execute on function public.comp_start_external_entry(
  uuid, uuid, text, text, date, date, text, text, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Post-check
-- ---------------------------------------------------------------------------
--
-- Security invoker is the whole design: as a definer function owned by
-- postgres, its inserts would skip RLS and pass the 0033 guards as a trusted
-- caller. Owned by postgres, like every other migration-created function.

do $$
declare
  v_definer boolean;
  v_owner text;
begin
  select p.prosecdef, pg_get_userbyid(p.proowner)
    into v_definer, v_owner
  from pg_proc p
  where p.oid = to_regprocedure(
    'public.comp_start_external_entry(uuid, uuid, text, text, date, date, text, text, date, date)');

  if not found then
    raise exception
      '0036 aborted: public.comp_start_external_entry was not created. Nothing has been applied.';
  end if;

  if v_definer then
    raise exception
      '0036 aborted: comp_start_external_entry is security definer; it must be security invoker. Nothing has been applied.';
  end if;

  if v_owner <> 'postgres' then
    raise exception
      '0036 aborted: comp_start_external_entry is owned by %, not postgres. Run this file as postgres. Nothing has been applied.',
      v_owner;
  end if;
end
$$;

commit;
