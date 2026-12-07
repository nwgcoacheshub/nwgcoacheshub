-- NWG Coaches Hub — Competitions, phase 4b follow-up: lock the uplift once the
-- PO request is sent
--
-- Why. comp_entry_lock_guard() (0033, 5d) fixes the fee levels and extras
-- once the PO request is sent, but uplift_pct was left editable. Parent
-- prices come from the fee levels, the extras and the uplift, so the uplift
-- could still change them after the PO request. A change would also clear
-- the price confirmation (comp_entries_guard, 0033 5a), which
-- comp_entry_po_request_sent required, leaving a requested entry with
-- unconfirmed prices.
--
-- What this file does, in order:
--   1. Refuses to run if 0033 is missing (comp_entries_guard() doesn't
--      exist) or if this file's function or trigger already exists.
--   2. Adds comp_entries_lock_uplift() and a BEFORE UPDATE OF uplift_pct
--      trigger on comp_entries. Once an entry is po_request_sent,
--      po_received, entered, completed or withdrawn, an untrusted caller may
--      not change uplift_pct (55000), the same stages comp_entry_lock_guard
--      locks. undo_po_request unlocks it, as it does the fee levels.
--   3. Post-checks that the function is owned by a trusted role.
--
-- Trust is as 0033 section 5: current_user in ('postgres', 'supabase_admin',
-- 'service_role') passes. SECURITY INVOKER for the reason 0026 gives.
--
-- Order. BEFORE triggers fire in name order, so comp_entries_guard_update
-- runs first and clears the price confirmation in NEW; this trigger then
-- raises and the whole update is rolled back, so nothing is cleared. The
-- WHEN clause keeps same-value saves out, so saving the form with the uplift
-- unchanged, and every other edit (notes, judges_required), still works on
-- a locked entry. A concurrent PO request is safe: the update waits for the
-- row lock and then sees the new status in OLD.
--
-- What it deliberately does NOT do:
--   * Change comp_entries_guard, comp_entry_lock_guard or any other
--     existing function, trigger, policy or table.
--   * Lock the uplift while collecting. Changing it then still clears the
--     price confirmation, as before.
--   * Stop a trusted caller (SQL Editor, secret-key routes, definer RPCs).
--   * Write to the activity log: a refused update writes nothing.
--   * Change the app. PricingCard still offers the uplift on a locked
--     entry until 4b-ii; until then a save there shows this file's message
--     through compErrorMessage().
--
-- Applied manually by Jamie as a single paste in the Supabase SQL Editor.
-- Verification: docs/investigations/comp-entries-0037-verification.sql
-- (Paste A and Paste B, both after). Wrapped in an explicit transaction for
-- the reasons 0026 gives: all or nothing.
--
-- No down migration. To reverse it:
--   drop trigger comp_entries_lock_uplift on public.comp_entries;
--   drop function public.comp_entries_lock_uplift();

begin;

-- ---------------------------------------------------------------------------
-- 1. Guard
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regprocedure('public.comp_entries_guard()') is null then
    raise exception
      '0037 aborted: 0033 is not applied (comp_entries_guard() is missing). Nothing has been applied.';
  end if;

  if exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname = 'comp_entries_lock_uplift'
  ) then
    raise exception
      '0037 aborted: comp_entries_lock_uplift() already exists. Nothing has been applied.';
  end if;

  if exists (
    select 1 from pg_trigger t
    where t.tgrelid = 'public.comp_entries'::regclass
      and t.tgname = 'comp_entries_lock_uplift'
  ) then
    raise exception
      '0037 aborted: the comp_entries_lock_uplift trigger already exists. Nothing has been applied.';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. comp_entries_lock_uplift
-- ---------------------------------------------------------------------------
--
-- A trigger function, not a helper. Firing a trigger doesn't check EXECUTE
-- and a trigger function can't be called directly. The revokes are there
-- only so it doesn't appear callable (the 0026 note).

create function public.comp_entries_lock_uplift()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;

  if old.status in ('po_request_sent', 'po_received', 'entered', 'completed', 'withdrawn') then
    raise exception 'The uplift is locked once the PO request is sent — undo the PO request to change it'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

revoke execute on function public.comp_entries_lock_uplift() from public;
revoke execute on function public.comp_entries_lock_uplift() from anon;

create trigger comp_entries_lock_uplift
before update of uplift_pct on public.comp_entries
for each row
when (old.uplift_pct is distinct from new.uplift_pct)
execute function public.comp_entries_lock_uplift();

-- ---------------------------------------------------------------------------
-- 3. Post-check: owner
-- ---------------------------------------------------------------------------
--
-- As 0033 section 6: the file must run as a trusted role. Also confirms the
-- function was created.

do $$
declare
  v_count int;
  v_bad text;
begin
  select count(*),
         string_agg(p.proname || ' (' || pg_get_userbyid(p.proowner) || ')', ', ')
           filter (where pg_get_userbyid(p.proowner) not in ('postgres', 'supabase_admin', 'service_role'))
    into v_count, v_bad
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname = 'comp_entries_lock_uplift';

  if v_count <> 1 then
    raise exception
      '0037 aborted: expected 1 new function, found %. Nothing has been applied.', v_count;
  end if;

  if v_bad is not null then
    raise exception
      '0037 aborted: this function is not owned by a trusted role: %. Run this file as postgres. Nothing has been applied.',
      v_bad;
  end if;
end
$$;

commit;
