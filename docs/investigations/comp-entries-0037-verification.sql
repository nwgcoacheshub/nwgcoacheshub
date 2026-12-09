-- NWG Coaches Hub — Competitions 0037 (lock the uplift): verification
--
-- Companion to supabase/migrations/0037_comp_entries_lock_uplift.sql.
-- Applied and verified 2026-12-07 (see the Run line below).
-- Run 2026-12-07: 0037 applied. Paste A: A1-A8 all passed (after fixing a "char" cast in A8/info). Paste B: 10 passed, 1 skipped (o2: no Coach, Lead Coach or Club Head Coach at Wolverhampton), B9 unchanged.
--
-- ---------------------------------------------------------------------------
-- PASTE ORDER
-- ---------------------------------------------------------------------------
--
--   apply    supabase/migrations/0037_comp_entries_lock_uplift.sql
--   Paste A  -> structure (after 0037)
--   Paste B  -> behaviour (after 0037)
--
-- 0037 checks its own preconditions (0033 applied, nothing from 0037 exists
-- yet) and aborts with nothing applied if one fails, so there is no "before"
-- paste.
--
-- Paste each one into the Supabase SQL Editor on its own, as the editor's
-- default role (postgres). Each returns ONE result table:
--
--   check_name | expected | actual | pass
--
-- Paste A is a single query. Paste B is several statements (two temp
-- tables, a DO block that runs the tests, then the result query); paste
-- them all together. The editor shows only the last statement's result,
-- which is the result query.
--
-- A good run shows pass = true on every check row. Rows with pass = null are
-- "info" rows (to read) or SKIPPED tests: a test is skipped, not failed, when
-- the seed entry, the profile it needs, or the stage it needs isn't there.
--
-- What each check means:
--
--   Paste A
--     A1   one comp_entries_lock_uplift(), no arguments, returns trigger
--     A2   security invoker, plpgsql, search_path '', owned by a trusted role
--     A3   no EXECUTE for anon or public
--     A4   the body has the exact message, errcode 55000 and the 5 locked
--          stages
--     A5   the trigger exists and is enabled
--     A6   BEFORE UPDATE OF uplift_pct, FOR EACH ROW, calling the function
--     A7   the WHEN clause (old.uplift_pct IS DISTINCT FROM new.uplift_pct)
--     A8   0033's comp_entries_guard_insert/_update are still there and
--          enabled
--     info every trigger on comp_entries (BEFORE triggers fire in name
--          order, so comp_entries_guard_update runs before this one)
--
--   Paste B (the numbers are the session brief's)
--     l1-l4  (1-4) changing the uplift on both locked entries is refused,
--            55000 with the exact message, for HOG and for a Co-ordinator
--     o1-o2  (5)   changing it on the collecting entry is allowed, and it
--                  still clears the price confirmation
--     s1-s2  (6)   saving the same uplift on a locked entry is allowed
--     e1-e2  (7)   notes and judges_required still save on a locked entry
--     p1     (8)   postgres may change the uplift on a locked entry
--     B9     the three seed entries and the activity log are exactly as
--            they were before the DO block


-- ===========================================================================
-- PASTE A — structure (after 0037)
-- ===========================================================================

with
fn as (
  select p.oid, p.prosecdef, p.prosrc, l.lanname,
         pg_get_function_identity_arguments(p.oid) as args,
         format_type(p.prorettype, null) as rettype,
         coalesce(p.proconfig, '{}') @> array['search_path=""'] as empty_path,
         pg_get_userbyid(p.proowner) as owner,
         exists (
           select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           where a.grantee = 0 and a.privilege_type = 'EXECUTE'
         ) as public_exec,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec
  from pg_proc p
  join pg_language l on l.oid = p.prolang
  where p.pronamespace = 'public'::regnamespace
    and p.proname = 'comp_entries_lock_uplift'
),
tg as (
  select t.tgenabled, t.tgtype::int as tgtype, t.tgfoid,
         (select string_agg(a.attname, ', ' order by a.attnum)
          from pg_attribute a
          where a.attrelid = t.tgrelid and a.attnum = any (t.tgattr)) as cols,
         pg_get_triggerdef(t.oid) as def
  from pg_trigger t
  where t.tgrelid = 'public.comp_entries'::regclass
    and t.tgname = 'comp_entries_lock_uplift'
    and not t.tgisinternal
),
checks as (
  select 10 as ord,
         'A1 one function, no arguments, returns trigger' as check_name,
         '1 / () / trigger' as expected,
         (select count(*) from fn)::text || ' / '
           || coalesce((select string_agg('(' || args || ') / ' || rettype, '; ') from fn), 'missing') as actual,
         (select count(*) from fn) = 1
           and coalesce((select args = '' and rettype = 'trigger' from fn), false) as pass
  union all
  select 20, 'A2 security invoker, plpgsql, search_path '''', trusted owner',
         'invoker / plpgsql / empty / postgres',
         coalesce((select case when prosecdef then 'definer' else 'invoker' end
                          || ' / ' || lanname
                          || ' / ' || case when empty_path then 'empty' else 'not empty' end
                          || ' / ' || owner
                   from fn), 'missing'),
         coalesce((select not prosecdef and lanname = 'plpgsql' and empty_path
                          and owner in ('postgres', 'supabase_admin', 'service_role')
                   from fn), false)
  union all
  select 30, 'A3 EXECUTE: not anon, not public', 'anon=false, public=false',
         coalesce((select 'anon=' || anon_exec || ', public=' || public_exec from fn), 'missing'),
         coalesce((select not anon_exec and not public_exec from fn), false)
  union all
  select 40, 'A4 body: message, errcode, locked stages', 'message yes, 55000 yes, stages yes',
         coalesce((select 'message '
                            || case when position('The uplift is locked once the PO request is sent — undo the PO request to change it' in prosrc) > 0
                                    then 'yes' else 'no' end
                          || ', 55000 '
                            || case when position('errcode = ''55000''' in prosrc) > 0 then 'yes' else 'no' end
                          || ', stages '
                            || case when position('''po_request_sent'', ''po_received'', ''entered'', ''completed'', ''withdrawn''' in prosrc) > 0
                                    then 'yes' else 'no' end
                   from fn), 'missing'),
         coalesce((select position('The uplift is locked once the PO request is sent — undo the PO request to change it' in prosrc) > 0
                          and position('errcode = ''55000''' in prosrc) > 0
                          and position('''po_request_sent'', ''po_received'', ''entered'', ''completed'', ''withdrawn''' in prosrc) > 0
                   from fn), false)
  union all
  select 50, 'A5 trigger comp_entries_lock_uplift enabled', 'O',
         coalesce((select string_agg(tgenabled::text, ', ') from tg), 'missing'),
         (select count(*) from tg) = 1 and coalesce((select tgenabled = 'O' from tg), false)
  union all
  select 60, 'A6 BEFORE UPDATE OF uplift_pct, FOR EACH ROW, calls the function',
         'before / update / row / uplift_pct / calls it',
         coalesce((select case when tgtype & 2 = 2 then 'before' else 'after' end
                          || ' / ' || concat_ws('+',
                               case when tgtype & 4 = 4 then 'insert' end,
                               case when tgtype & 16 = 16 then 'update' end,
                               case when tgtype & 8 = 8 then 'delete' end,
                               case when tgtype & 32 = 32 then 'truncate' end)
                          || ' / ' || case when tgtype & 1 = 1 then 'row' else 'statement' end
                          || ' / ' || coalesce(cols, '(all columns)')
                          || ' / ' || case when tgfoid = (select oid from fn) then 'calls it'
                                           else 'calls ' || tgfoid::regproc::text end
                   from tg), 'missing'),
         coalesce((select tgtype = 19 and cols = 'uplift_pct' and tgfoid = (select oid from fn) from tg), false)
  union all
  select 70, 'A7 WHEN clause', 'WHEN ((old.uplift_pct IS DISTINCT FROM new.uplift_pct))',
         coalesce((select coalesce(substring(def from 'WHEN .* EXECUTE'), 'no WHEN clause') from tg), 'missing'),
         coalesce((select def ~ 'WHEN \(+old\.uplift_pct IS DISTINCT FROM new\.uplift_pct\)+ EXECUTE' from tg), false)
  union all
  select 80, 'A8 0033 comp_entries guards still enabled', 'comp_entries_guard_insert O, comp_entries_guard_update O',
         coalesce((select string_agg(t.tgname || ' ' || t.tgenabled::text, ', ' order by t.tgname)
                   from pg_trigger t
                   where t.tgrelid = 'public.comp_entries'::regclass
                     and t.tgname in ('comp_entries_guard_insert', 'comp_entries_guard_update')), 'missing'),
         coalesce((select string_agg(t.tgname || ' ' || t.tgenabled::text, ', ' order by t.tgname)
                   from pg_trigger t
                   where t.tgrelid = 'public.comp_entries'::regclass
                     and t.tgname in ('comp_entries_guard_insert', 'comp_entries_guard_update')),
                  '') = 'comp_entries_guard_insert O, comp_entries_guard_update O'
  union all
  select 90, 'info triggers on comp_entries (name order)', '(read)',
         (select string_agg(t.tgname || case when t.tgenabled <> 'O' then ' (' || t.tgenabled::text || ')' else '' end,
                            ', ' order by t.tgname)
          from pg_trigger t
          where t.tgrelid = 'public.comp_entries'::regclass and not t.tgisinternal),
         null::boolean
)
select check_name, expected, actual, pass
from checks
order by ord;


-- ===========================================================================
-- PASTE B — behaviour (after 0037)
-- ===========================================================================
--
-- Uses three [TEST SEED] entries from the 4a seed
-- (docs/investigations/competitions-4a-test-plan.md section 1), found by
-- competition title:
--   "4a PO number overdue"  Mansfield      po_request_sent  (locked)
--   "4a Not entered"        Leeds          po_received      (locked)
--   "4a Ready on track"     Wolverhampton  collecting       (open)
-- A test checks the entry's current stage, not the seeded one: the locked
-- tests run on any of the 5 locked stages, the open test on any other. If an
-- entry is missing or in the wrong kind of stage, its tests are SKIPPED.
--
-- Who it impersonates (real profiles, chosen by job_title, all active):
--   HOG           the earliest active Head of Gymnastics (all sites)
--   Co-ordinator  the earliest active Coach, Lead Coach or Club Head Coach
--                 at the entry's own site. Co-ordinator rights are
--                 site-scoped, so this is a different person per entry.
-- The "info" rows say which title was used at each site (no names).
--
-- Impersonation, as 0033, 0035 and 0036: set_config('request.jwt.claims',
-- {sub, role}) so auth.uid() returns the profile id, then SET LOCAL ROLE
-- authenticated, the role PostgREST uses. RLS, grants, the 0033 guard, this
-- trigger and the 0035 logger all apply as for the app.
--
-- Each test runs in its own sub-block:
--   1. setup, as postgres: the entry's prices are marked confirmed, so the
--      outcome shows whether the update cleared them;
--   2. the entry's uplift, notes, judges_required and confirmation are
--      noted;
--   3. the update, as the impersonated user (or as postgres for p1), in an
--      inner sub-block. One that raises records "SQLSTATE: message"; one
--      that succeeds records "ok (N rows)", so an update RLS silently
--      filtered out (0 rows) can't pass;
--   4. as postgres, the outcome: uplift, pricing, notes and judges each
--      changed / unchanged (pricing: kept / cleared);
--   5. a deliberate raise ('0037-undo') rolls all of it back, including the
--      setup, the SET LOCAL ROLE and the JWT claims.
-- Results are inserted into the temp table after that rollback, so they
-- survive it. A check passes when actual equals expected exactly, so the
-- error message (shown to coaches as-is) is tested word for word.

drop table if exists pg_temp.comp37_results;
drop table if exists pg_temp.comp37_before;

create temp table comp37_results (
  ord int,
  check_name text,
  expected text,
  actual text
);

create temp table comp37_before as
select 'entry ' || e.title as what, md5(en::text) as fp
from public.comp_entries en
join public.comp_events e on e.id = en.event_id
where e.notes like '[TEST SEED]%'
  and e.title in ('4a PO number overdue', '4a Not entered', '4a Ready on track')
union all
select 'comp_activity_log rows', (select count(*) from public.comp_activity_log)::text;

do $comp37$
declare
  t record;
  b record;
  a record;
  v_hog uuid;
  v_entry uuid;
  v_entry_status text;
  v_site uuid;
  v_actor uuid;
  v_status text;
  v_actual text;
  v_rows bigint;
  v_locked text[] := array['po_request_sent', 'po_received', 'entered', 'completed', 'withdrawn'];

  -- Expected outcomes.
  x_refused text := '55000: The uplift is locked once the PO request is sent — undo the PO request to change it'
                    || ' | uplift unchanged, pricing kept, notes unchanged, judges unchanged';
  x_changed text := 'ok (1 row) | uplift changed, pricing cleared, notes unchanged, judges unchanged';
  x_same text    := 'ok (1 row) | uplift unchanged, pricing kept, notes unchanged, judges unchanged';
  x_edited text  := 'ok (1 row) | uplift unchanged, pricing kept, notes changed, judges changed';

  -- Updates (%1$L = the entry id). The uplift moves by 1 point, staying
  -- within 0-100.
  q_change text := $q$update public.comp_entries set uplift_pct = case when uplift_pct >= 50 then uplift_pct - 1 else uplift_pct + 1 end, updated_at = now() where id = %1$L$q$;
  q_same text   := $q$update public.comp_entries set uplift_pct = uplift_pct, updated_at = now() where id = %1$L$q$;
  q_edit text   := $q$update public.comp_entries set notes = coalesce(notes, '') || ' [0037 verification]', judges_required = case when judges_required < 20 then judges_required + 1 else judges_required - 1 end, updated_at = now() where id = %1$L$q$;
begin
  select p.id into v_hog from public.profiles p
  where p.active and p.job_title = 'Head of Gymnastics' order by p.created_at limit 1;

  insert into comp37_results values
    (1, 'info HOG', 'yes',
     case when v_hog is null then 'NO: HOG tests will be SKIPPED' else 'yes' end);

  -- --- info: the seed entries and their Co-ordinators ----------------------
  insert into comp37_results
  select 1 + x.n, 'info ' || x.title, x.want,
         coalesce((
           select en.status || ' at ' || s.name || ', Co-ordinator: '
                    || coalesce((select p.job_title from public.profiles p
                                 where p.active and p.site = s.name
                                   and p.job_title in ('Coach', 'Lead Coach', 'Club Head Coach')
                                 order by p.created_at limit 1),
                                'NONE (Co-ordinator tests will be SKIPPED)')
           from public.comp_entries en
           join public.comp_events e on e.id = en.event_id
           join public.rota_sites s on s.id = en.site_id
           where e.title = x.title and e.notes like '[TEST SEED]%'
           order by en.created_at limit 1),
           'NOT FOUND: its tests will be SKIPPED')
  from (values
    (1, '4a PO number overdue', 'a locked stage (seeded po_request_sent)'),
    (2, '4a Not entered',       'a locked stage (seeded po_received)'),
    (3, '4a Ready on track',    'an open stage (seeded collecting)')
  ) as x (n, title, want);

  -- --- tests -----------------------------------------------------------------
  for t in
    select * from (values
      -- 1-4. uplift change on a locked entry: refused
      (100, 'l1', 'HOG changes the uplift on 4a PO number overdue (locked)',
       'hog', '4a PO number overdue', true, x_refused, q_change),
      (101, 'l2', 'HOG changes the uplift on 4a Not entered (locked)',
       'hog', '4a Not entered', true, x_refused, q_change),
      (102, 'l3', 'Co-ordinator changes the uplift on 4a PO number overdue (locked)',
       'coord', '4a PO number overdue', true, x_refused, q_change),
      (103, 'l4', 'Co-ordinator changes the uplift on 4a Not entered (locked)',
       'coord', '4a Not entered', true, x_refused, q_change),

      -- 5. uplift change on the collecting entry: allowed, clears pricing
      (200, 'o1', 'HOG changes the uplift on 4a Ready on track (open)',
       'hog', '4a Ready on track', false, x_changed, q_change),
      (201, 'o2', 'Co-ordinator changes the uplift on 4a Ready on track (open)',
       'coord', '4a Ready on track', false, x_changed, q_change),

      -- 6. same-value uplift on a locked entry: allowed
      (300, 's1', 'HOG saves the same uplift on 4a PO number overdue (locked)',
       'hog', '4a PO number overdue', true, x_same, q_same),
      (301, 's2', 'Co-ordinator saves the same uplift on 4a Not entered (locked)',
       'coord', '4a Not entered', true, x_same, q_same),

      -- 7. notes and judges_required on a locked entry: allowed
      (400, 'e1', 'HOG edits notes and judges required on 4a PO number overdue (locked)',
       'hog', '4a PO number overdue', true, x_edited, q_edit),
      (401, 'e2', 'Co-ordinator edits notes and judges required on 4a Not entered (locked)',
       'coord', '4a Not entered', true, x_edited, q_edit),

      -- 8. postgres: allowed
      (500, 'p1', 'postgres changes the uplift on 4a PO number overdue (locked)',
       'postgres', '4a PO number overdue', true, x_changed, q_change)
    ) as x (ord, key, name, actor, entry_title, needs_locked, expected, action)
    order by ord
  loop
    v_entry := null;
    v_entry_status := null;
    v_site := null;
    v_actor := null;

    select en.id, en.status, en.site_id into v_entry, v_entry_status, v_site
    from public.comp_entries en
    join public.comp_events e on e.id = en.event_id
    where e.title = t.entry_title and e.notes like '[TEST SEED]%'
    order by en.created_at limit 1;

    if t.actor = 'hog' then
      v_actor := v_hog;
    elsif t.actor = 'coord' then
      select p.id into v_actor
      from public.profiles p
      join public.rota_sites s on s.name = p.site
      where p.active and s.id = v_site
        and p.job_title in ('Coach', 'Lead Coach', 'Club Head Coach')
      order by p.created_at limit 1;
    end if;

    if v_entry is null then
      v_actual := 'SKIPPED: [TEST SEED] entry "' || t.entry_title || '" not found';
    elsif t.needs_locked and not (v_entry_status = any (v_locked)) then
      v_actual := 'SKIPPED: entry is ' || v_entry_status || ', not a locked stage';
    elsif not t.needs_locked and v_entry_status = any (v_locked) then
      v_actual := 'SKIPPED: entry is ' || v_entry_status || ', a locked stage';
    elsif t.actor <> 'postgres' and v_actor is null then
      v_actual := 'SKIPPED: no active ' || case t.actor
        when 'hog'   then 'Head of Gymnastics'
        when 'coord' then 'Coach, Lead Coach or Club Head Coach at the entry''s site'
      end;
    else
      begin
        -- 1. setup, as postgres
        update public.comp_entries set pricing_confirmed_at = now() where id = v_entry;

        -- 2. before
        select en.uplift_pct, en.pricing_confirmed_at is not null as priced,
               en.notes, en.judges_required
          into b
        from public.comp_entries en where en.id = v_entry;

        -- 3. the update
        begin
          if t.actor <> 'postgres' then
            perform set_config(
              'request.jwt.claims',
              json_build_object('sub', v_actor, 'role', 'authenticated')::text,
              true);
            set local role authenticated;
          end if;
          execute format(t.action, v_entry);
          get diagnostics v_rows = row_count;
          if t.actor <> 'postgres' then
            reset role;
          end if;
          v_status := 'ok (' || v_rows || case when v_rows = 1 then ' row)' else ' rows)' end;
        exception
          when others then
            v_status := sqlstate || ': ' || sqlerrm;
        end;

        -- 4. outcome, as postgres
        select en.uplift_pct, en.pricing_confirmed_at is not null as priced,
               en.notes, en.judges_required
          into a
        from public.comp_entries en where en.id = v_entry;

        v_actual := v_status
          || ' | uplift ' || case when a.uplift_pct is distinct from b.uplift_pct then 'changed' else 'unchanged' end
          || ', pricing ' || case when a.priced then 'kept' when b.priced then 'cleared' else 'not set' end
          || ', notes ' || case when a.notes is distinct from b.notes then 'changed' else 'unchanged' end
          || ', judges ' || case when a.judges_required is distinct from b.judges_required then 'changed' else 'unchanged' end;

        -- 5. undo
        raise exception using message = '0037-undo';
      exception
        when others then
          if sqlerrm <> '0037-undo' then
            v_actual := 'error: ' || sqlstate || ': ' || sqlerrm;
          end if;
      end;
    end if;

    insert into comp37_results values (t.ord, t.key || ' ' || t.name, t.expected, v_actual);
  end loop;
end
$comp37$;

with
res as (
  select ord, check_name, expected, actual from comp37_results
),
after_state as (
  select 'entry ' || e.title as what, md5(en::text) as fp
  from public.comp_entries en
  join public.comp_events e on e.id = en.event_id
  where e.notes like '[TEST SEED]%'
    and e.title in ('4a PO number overdue', '4a Not entered', '4a Ready on track')
  union all
  select 'comp_activity_log rows', (select count(*) from public.comp_activity_log)::text
),
checks as (
  select 0 as ord, 'B0 test results recorded' as check_name, 'yes' as expected,
         case when (select count(*) from res where ord >= 100) = 11 then 'yes (11 tests)'
              else 'no: ' || (select count(*) from res where ord >= 100) || ' tests; run the DO block in the same paste' end as actual,
         (select count(*) from res where ord >= 100) = 11 as pass
  union all
  select r.ord, r.check_name, r.expected, r.actual,
         case
           when r.check_name like 'info %' then null
           when r.actual like 'SKIPPED%' then null
           else r.actual = r.expected
         end
  from res r
  union all
  select 90000, 'B9 unchanged: ' || bf.what,
         case when bf.what like 'entry %' then 'unchanged' else bf.fp end,
         case when bf.what like 'entry %'
              then case when af.fp is null then 'missing'
                        when af.fp = bf.fp then 'unchanged' else 'changed' end
              else coalesce(af.fp, 'missing') end,
         af.fp is not distinct from bf.fp
  from comp37_before bf
  left join after_state af on af.what = bf.what
)
select check_name, expected, actual, pass
from checks
order by ord, check_name;
