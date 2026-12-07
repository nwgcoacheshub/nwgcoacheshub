-- NWG Coaches Hub — Competitions phase 4 pre-step (0036): verification
--
-- Companion to supabase/migrations/0036_comp_start_external_entry.sql.
-- Written, not executed.
--
-- Run 2026-12-07: Paste B, all 26 tests passed.
--
-- ---------------------------------------------------------------------------
-- PASTE ORDER
-- ---------------------------------------------------------------------------
--
--   Paste A  -> run BEFORE 0036
--   apply    supabase/migrations/0036_comp_start_external_entry.sql
--   Paste B  -> run AFTER 0036
--
-- Paste each one into the Supabase SQL Editor on its own, as the editor's
-- default role (postgres). Each returns ONE result table:
--
--   check_name | expected | actual | pass
--
-- Paste A is a single query. Paste B is a DO block (the tests) followed by
-- the result query, as in the 0033 and 0035 verifications; paste both
-- together. The editor shows only the last statement's result, which is the
-- result query.
--
-- A good run shows pass = true on every check row. Rows with pass = null are
-- either "info" rows (Paste A, to read) or SKIPPED tests: a test is skipped,
-- not failed, when the profile or second site it needs doesn't exist.
--
-- Do not apply 0036 if Paste A has a failing row. 0036's guard repeats A1
-- and A2 and would abort anyway.
--
-- What each check means:
--
--   Paste A
--     A1   0035 (and so 0031-0034) is applied
--     A2   comp_start_external_entry doesn't exist yet, in any overload
--     A3   you are running as postgres (0036's function must be owned by
--          postgres)
--     A4   the objects 0036 depends on, including the unique keys its
--          on conflict clauses and its 55000 mapping name
--     A5   edit_comp_entries resolves to all 6 titles, manage_comp_events
--          to RGM, HOG and HOO (the access the tests expect)
--     info row counts, and what Paste B will impersonate (whether each
--          exists, no names). Anything missing is SKIPPED in Paste B.
--
--   Paste B
--     B0   the test fixture was built and every test ran
--     B1   exactly one comp_start_external_entry, with the 10 expected
--          arguments (9 defaulted) and returns uuid
--     B2   security invoker, plpgsql, search_path '', owned by postgres
--     B3   EXECUTE for authenticated only (not anon, not public)
--     n..  starting an entry on a new competition
--     x..  starting an entry on a competition already on the calendar
--     s..  who may call it
--     v..  new-competition input checks
--     f..  a forced failure at the last insert leaves nothing behind
--     h..  an all-sites title (HOG)
--     B9   no rows left behind (row counts of comp_events,
--          comp_event_sites, comp_external_details, comp_entries and
--          comp_activity_log are the same before and after the DO block),
--          and the test trigger and its function are gone


-- ===========================================================================
-- PASTE A — before 0036
-- ===========================================================================

with
titles (ord, job_title) as (
  values (1, 'Coach'), (2, 'Lead Coach'), (3, 'Club Head Coach'),
         (4, 'Regional General Manager'), (5, 'Head of Gymnastics'), (6, 'Head of Operations')
),
caps (ord, cap, expected) as (
  values
    (1, 'edit_comp_entries',  'Coach, Lead Coach, Club Head Coach, Regional General Manager, Head of Gymnastics, Head of Operations'),
    (2, 'manage_comp_events', 'Regional General Manager, Head of Gymnastics, Head of Operations'),
    (3, 'all_sites_scope',    'Regional General Manager, Head of Gymnastics, Head of Operations')
),
matrix as (
  select c.ord, c.cap, c.expected,
         coalesce(string_agg(t.job_title, ', ' order by t.ord)
                  filter (where public.title_has_capability(t.job_title, c.cap)), '(none)') as actual
  from caps c cross join titles t
  group by c.ord, c.cap, c.expected
),
deps (name, present) as (
  values
    ('is_active_coach()',      to_regprocedure('public.is_active_coach()') is not null),
    ('has_capability()',       to_regprocedure('public.has_capability(text)') is not null),
    ('has_site_capability()',  to_regprocedure('public.has_site_capability(text, uuid)') is not null),
    ('comp_entries_guard()',   to_regprocedure('public.comp_entries_guard()') is not null),
    ('profiles',               to_regclass('public.profiles') is not null),
    ('rota_sites',             to_regclass('public.rota_sites') is not null),
    ('comp_event_sites primary key (event_id, site_id)',
     exists (select 1 from pg_constraint k
             where k.conrelid = to_regclass('public.comp_event_sites') and k.contype = 'p'
               and array_length(k.conkey, 1) = 2)),
    ('comp_external_details primary key (event_id)',
     exists (select 1 from pg_constraint k
             join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
             where k.conrelid = to_regclass('public.comp_external_details') and k.contype = 'p'
               and array_length(k.conkey, 1) = 1 and a.attname = 'event_id')),
    ('comp_entries_event_id_site_id_key (unique)',
     exists (select 1 from pg_constraint k
             where k.conrelid = to_regclass('public.comp_entries') and k.contype = 'u'
               and k.conname = 'comp_entries_event_id_site_id_key')),
    ('comp_entries_event_site_fkey',
     exists (select 1 from pg_constraint k
             where k.conrelid = to_regclass('public.comp_entries') and k.contype = 'f'
               and k.conname = 'comp_entries_event_site_fkey'))
),
club_coach as (
  -- The site Paste B will use: the earliest active Coach at a club site
  -- (same rule as Paste B).
  select s.id as site_id, s.name as site
  from public.profiles p
  join public.rota_sites s on s.name = p.site
  where p.active and p.job_title = 'Coach'
  order by p.created_at
  limit 1
),
checks as (
  select 10 as ord, 0 as sub,
         'A1 0035 applied' as check_name,
         'yes' as expected,
         case when to_regclass('public.comp_activity_log') is not null
                   and to_regprocedure('public.comp_activity_log_write()') is not null
                   and to_regprocedure('public.comp_entry_remove_gymnast_data(uuid)') is not null
              then 'yes' else 'no' end as actual,
         to_regclass('public.comp_activity_log') is not null
           and to_regprocedure('public.comp_activity_log_write()') is not null
           and to_regprocedure('public.comp_entry_remove_gymnast_data(uuid)') is not null as pass
  union all
  select 20, 0, 'A2 functions named comp_start_external_entry', '0',
         count(*)::text,
         count(*) = 0
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname = 'comp_start_external_entry'
  union all
  select 30, 0, 'A3 current_user (will own the 0036 function)', 'postgres',
         current_user::text,
         current_user = 'postgres'
  union all
  select 40, 0, 'A4 objects 0036 depends on', 'all present',
         coalesce('missing: ' || string_agg(name, ', ') filter (where not present), 'all present'),
         bool_and(present)
  from deps
  union all
  select 50, m.ord, 'A5 ' || m.cap, m.expected, m.actual, m.actual = m.expected
  from matrix m
  union all
  select 70, 0, 'info rows in the tables 0036 writes', '(read)',
         (select count(*) from public.comp_events)::text || ' events, '
           || (select count(*) from public.comp_event_sites)::text || ' event sites, '
           || (select count(*) from public.comp_external_details)::text || ' details, '
           || (select count(*) from public.comp_entries)::text || ' entries, '
           || (select count(*) from public.comp_activity_log)::text || ' log rows',
         null::boolean
  union all
  select 90, 1, 'info Paste B: active Coach at a club site', 'yes',
         coalesce((select 'yes (' || site || ')' from club_coach), 'NO: Coach tests will be SKIPPED'),
         null
  union all
  select 90, 2, 'info Paste B: a second club site', 'yes',
         case when exists (
                select 1 from public.rota_sites s
                where s.id is distinct from (select site_id from club_coach))
              then 'yes' else 'NO: other-site and HOG tests will be SKIPPED' end,
         null
  union all
  select 90, 3, 'info Paste B: active Head of Gymnastics', 'yes',
         case when exists (select 1 from public.profiles p where p.active and p.job_title = 'Head of Gymnastics')
              then 'yes' else 'NO: HOG tests will be SKIPPED' end,
         null
)
select check_name, expected, actual, pass
from checks
order by ord, sub;


-- ===========================================================================
-- PASTE B — after 0036
-- ===========================================================================
--
-- Paste B is two statements: a DO block that runs the tests, then the
-- result query. Paste both together.
--
-- Who it impersonates (real profiles, chosen by job_title, all active):
--   coach   the earliest active Coach at a club site S
--   hog     the earliest active Head of Gymnastics (any site)
-- S2 is another rota_sites row (the first by sort_order, name, that isn't
-- S). A test whose actor or S2 doesn't exist records "SKIPPED: ..." with
-- pass = null.
--
-- Impersonation, as 0033 and 0035: set_config('request.jwt.claims',
-- {sub, role}) so auth.uid() returns the profile id, then SET LOCAL ROLE
-- authenticated, the role PostgREST uses. RLS, grants, the 0033 guard and
-- the 0035 logger all apply as for the app. Because the function is
-- security invoker, they apply inside it too.
--
-- Fixture (built as postgres inside an outer sub-block; the logger logs it
-- with actor null, shown as "system"):
--   E1  external Invitational, today + 40, S attached, details row with
--       entry and payment deadlines today + 10
--   E2  source 'nwg', NWG Club Competition, today + 50 (not external)
--   E3  external Regional/National, today + 60, no sites, no details row
--
-- Each test runs in its own nested sub-block:
--   1. setup statements, as postgres (e.g. deactivate the Coach, add an
--      entry, add a trigger that fails every comp_entries insert);
--   2. row counts and the log's max id are noted;
--   3. the call, as the impersonated user, in an inner sub-block. A call
--      that raises is rolled back to that inner block (exactly what the
--      caller's transaction would lose) and records "SQLSTATE: message";
--      one that returns records "ok";
--   4. as postgres, the outcome is appended: the change in row counts in
--      the 4 tables, the log rows written by the call (table.op/actor) and
--      how many distinct tx_ids they carry, and for "ok" the new entry, its
--      event and the event's deadlines (days after today);
--   5. a deliberate raise ('0036-undo') rolls all of it back, including the
--      setup, the SET LOCAL ROLE and the JWT claims.
-- A check passes when actual equals expected exactly, so the error messages
-- (shown to coaches as-is) are tested word for word.
--
-- About tx_id. Paste B is one transaction, so every log row it writes has
-- the same tx_id whatever the function did; "tx_ids 1" can't fail here. In
-- the app each RPC call is one PostgREST request and one transaction, so
-- the 4 rows of one call share a tx_id there too, and no other request's
-- rows do. The test that matters for "one transaction" is f01/f02: a
-- failure at the last insert leaves no event, site or details row.
--
-- Placeholders in the call SQL (format() positions):
--   %1$L site S     %2$L site S2     %3$L today (Europe/London)
--   %4$L E1         %5$L E2          %6$L E3
--   %7$L the Coach

do $$
declare
  r jsonb := '[]'::jsonb;
  v_before jsonb;
  t record;
  v_sql text;
  v_actor uuid;
  v_status text;
  v_actual text;
  v_ret uuid;
  v_today date := (now() at time zone 'Europe/London')::date;
  v_mark bigint;
  v_e0 bigint;
  v_s0 bigint;
  v_d0 bigint;
  v_n0 bigint;
  v_log text;
  v_tx bigint;
  v_facts text;

  v_coach uuid;
  v_hog uuid;
  v_site uuid;
  v_site2 uuid;
  v_e1 uuid;
  v_e2 uuid;
  v_e3 uuid;

  -- Nothing changed, nothing logged.
  z text := 'events +0, sites +0, details +0, entries +0 | log: none';

  -- Setup statements (run as postgres).
  st_deact text := $q$update public.profiles set active = false where id = %7$L$q$;
  st_entry text := $q$insert into public.comp_entries (event_id, site_id) values (%4$L, %1$L)$q$;
  st_failfn text := $q$create function public.comp0036_verify_fail() returns trigger language plpgsql as $f$ begin raise exception '0036 forced failure'; end $f$ $q$;
  st_failtg text := $q$create trigger comp0036_verify_fail before insert on public.comp_entries for each row execute function public.comp0036_verify_fail()$q$;
begin
  -- --- counts before -------------------------------------------------------
  select jsonb_build_object(
    'comp_events', (select count(*) from public.comp_events),
    'comp_event_sites', (select count(*) from public.comp_event_sites),
    'comp_external_details', (select count(*) from public.comp_external_details),
    'comp_entries', (select count(*) from public.comp_entries),
    'comp_activity_log', (select count(*) from public.comp_activity_log)
  ) into v_before;

  -- --- profiles and sites --------------------------------------------------
  select p.id, s.id into v_coach, v_site
  from public.profiles p
  join public.rota_sites s on s.name = p.site
  where p.active and p.job_title = 'Coach'
  order by p.created_at
  limit 1;

  if v_site is null then
    select s.id into v_site from public.rota_sites s order by s.sort_order, s.name limit 1;
  end if;

  select s.id into v_site2
  from public.rota_sites s
  where s.id is distinct from v_site
  order by s.sort_order, s.name
  limit 1;

  select p.id into v_hog from public.profiles p
  where p.active and p.job_title = 'Head of Gymnastics' order by p.created_at limit 1;

  begin
    -- --- fixture (as postgres) ---------------------------------------------
    insert into public.comp_events (title, event_type, start_date, end_date)
    values ('0036 verification existing', 'Invitational Competition', v_today + 40, v_today + 40)
    returning id into v_e1;
    insert into public.comp_event_sites (event_id, site_id) values (v_e1, v_site);
    insert into public.comp_external_details (event_id, entry_deadline, organiser_payment_deadline)
    values (v_e1, v_today + 10, v_today + 10);

    insert into public.comp_events (title, event_type, start_date, end_date, source)
    values ('0036 verification nwg', 'NWG Club Competition', v_today + 50, v_today + 50, 'nwg')
    returning id into v_e2;

    insert into public.comp_events (title, event_type, start_date, end_date)
    values ('0036 verification existing 3', 'Regional/National Competition', v_today + 60, v_today + 60)
    returning id into v_e3;

    -- --- tests ---------------------------------------------------------------
    for t in
      select * from (values
        -- new competition
        (100, 'n01', 'Coach starts an entry on a new competition (deadlines, venue, organiser, padded title)', 'coach', false,
         'ok | events +1, sites +1, details +1, entries +1 | log: comp_events.insert/coach; comp_event_sites.insert/coach; comp_external_details.insert/coach; comp_entries.insert/coach (tx_ids 1) | entry draft/coach/S, event external/coach/0036 verification new/Invitational Competition/0036 venue/0036 organiser, deadlines 10/12',
         null::text[],
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => '  0036 verification new  ', p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 31, p_venue => ' 0036 venue ', p_organiser => '0036 organiser', p_entry_deadline => %3$L::date + 10, p_payment_deadline => %3$L::date + 12)$q$),
        (101, 'n02', 'Coach starts on a new competition, no deadlines, blank venue', 'coach', false,
         'ok | events +1, sites +1, details +0, entries +1 | log: comp_events.insert/coach; comp_event_sites.insert/coach; comp_entries.insert/coach (tx_ids 1) | entry draft/coach/S, event external/coach/0036 verification new 2/Regional/National Competition/-/-, deadlines -/-',
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => '0036 verification new 2', p_event_type => 'Regional/National Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30, p_venue => '   ')$q$),

        -- existing competition
        (200, 'x01', 'Coach starts on a competition with the club attached and deadlines set: entry only, deadlines unchanged', 'coach', false,
         'ok | events +0, sites +0, details +0, entries +1 | log: comp_entries.insert/coach (tx_ids 1) | entry draft/coach/S, event external/system/0036 verification existing/Invitational Competition/-/-, deadlines 10/10',
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => %4$L, p_entry_deadline => %3$L::date + 20)$q$),
        (201, 'x02', 'Coach starts on a competition with no clubs and no deadlines, giving one', 'coach', false,
         'ok | events +0, sites +1, details +1, entries +1 | log: comp_event_sites.insert/coach; comp_external_details.insert/coach; comp_entries.insert/coach (tx_ids 1) | entry draft/coach/S, event external/system/0036 verification existing 3/Regional/National Competition/-/-, deadlines 20/-',
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => %6$L, p_entry_deadline => %3$L::date + 20)$q$),
        (202, 'x03', 'Coach starts on a competition with no clubs, giving no deadlines', 'coach', false,
         'ok | events +0, sites +1, details +0, entries +1 | log: comp_event_sites.insert/coach; comp_entries.insert/coach (tx_ids 1) | entry draft/coach/S, event external/system/0036 verification existing 3/Regional/National Competition/-/-, deadlines -/-',
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => %6$L)$q$),
        (203, 'x04', 'Same club twice on one competition', 'coach', false,
         '55000: Your club already has an entry for this competition | ' || z,
         array[st_entry],
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => %4$L)$q$),
        (204, 'x05', 'Coach starts on a competition that is not external', 'coach', false,
         '55000: Entries can only be started for external competitions | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => %5$L)$q$),
        (205, 'x06', 'Coach starts on an unknown competition', 'coach', false,
         'P0002: Competition not found | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => gen_random_uuid())$q$),
        (206, 'x07', 'Coach passes a competition and new-competition fields', 'coach', false,
         '22023: Choose a competition from the calendar or enter a new one, not both | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => %6$L, p_title => '0036 verification both')$q$),

        -- who may call it
        (300, 's01', 'Coach starts a new competition for another site', 'coach', true,
         '42501: You can only start entries for your own site | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %2$L, p_title => '0036 verification other site', p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30)$q$),
        (301, 's02', 'Coach starts on an existing competition for another site', 'coach', true,
         '42501: You can only start entries for your own site | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %2$L, p_event_id => %6$L)$q$),
        (302, 's03', 'Deactivated Coach starts an entry', 'coach', false,
         '42501: Your account has been deactivated | ' || z,
         array[st_deact],
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => %6$L)$q$),
        (303, 's04', 'Coach starts an entry with no club', 'coach', false,
         '22023: Choose a club for this entry | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => null, p_event_id => %6$L)$q$),

        -- new-competition input
        (400, 'v01', 'Coach gives an NWG event type', 'coach', false,
         '22023: Choose Invitational Competition or Regional/National Competition as the type | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => '0036 verification bad type', p_event_type => 'NWG Club Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30)$q$),
        (401, 'v02', 'Coach gives no event type', 'coach', false,
         '22023: Choose Invitational Competition or Regional/National Competition as the type | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => '0036 verification no type', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30)$q$),
        (402, 'v03', 'Coach gives an end date before the start date', 'coach', false,
         '22023: The end date can''t be before the start date | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => '0036 verification dates', p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 29)$q$),
        (403, 'v04', 'Coach gives no end date', 'coach', false,
         '22023: Enter the competition''s start and end dates | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => '0036 verification no end', p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30)$q$),
        (404, 'v05', 'Coach gives no title', 'coach', false,
         '22023: Enter the competition name | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30)$q$),
        (405, 'v06', 'Coach gives a blank title', 'coach', false,
         '22023: Enter the competition name | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => '   ', p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30)$q$),
        (406, 'v07', 'Coach gives a 201-character title', 'coach', false,
         '22023: The competition name must be 200 characters or fewer | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => repeat('x', 201), p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30)$q$),
        (407, 'v08', 'Coach gives neither a competition nor any field', 'coach', false,
         '22023: Enter the competition name | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %1$L)$q$),

        -- forced failure at the last insert
        (500, 'f01', 'Entry insert fails on a new competition: no event, site or details left', 'coach', false,
         'P0001: 0036 forced failure | ' || z,
         array[st_failfn, st_failtg],
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_title => '0036 verification forced', p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30, p_entry_deadline => %3$L::date + 10, p_payment_deadline => %3$L::date + 12)$q$),
        (501, 'f02', 'Entry insert fails on an existing competition: no site or details left', 'coach', false,
         'P0001: 0036 forced failure | ' || z,
         array[st_failfn, st_failtg],
         $q$select public.comp_start_external_entry(p_site_id => %1$L, p_event_id => %6$L, p_entry_deadline => %3$L::date + 20)$q$),

        -- all-sites title
        (600, 'h01', 'HOG starts an entry on a new competition for another site', 'hog', true,
         'ok | events +1, sites +1, details +0, entries +1 | log: comp_events.insert/hog; comp_event_sites.insert/hog; comp_entries.insert/hog (tx_ids 1) | entry draft/hog/S2, event external/hog/0036 verification hog/Invitational Competition/-/-, deadlines -/-',
         null,
         $q$select public.comp_start_external_entry(p_site_id => %2$L, p_title => '0036 verification hog', p_event_type => 'Invitational Competition', p_start_date => %3$L::date + 30, p_end_date => %3$L::date + 30)$q$),
        (601, 'h02', 'HOG starts on a competition that is not external', 'hog', true,
         '55000: Entries can only be started for external competitions | ' || z,
         null,
         $q$select public.comp_start_external_entry(p_site_id => %2$L, p_event_id => %5$L)$q$)
      ) as x (ord, key, name, actor, needs_s2, expected, setup, action)
      order by ord
    loop
      v_actor := case t.actor when 'coach' then v_coach when 'hog' then v_hog end;

      if v_actor is null then
        v_actual := 'SKIPPED: no active ' || case t.actor
          when 'coach' then 'Coach at a club site'
          when 'hog'   then 'Head of Gymnastics'
        end;
      elsif t.needs_s2 and v_site2 is null then
        v_actual := 'SKIPPED: no second club site';
      else
        begin
          -- 1. setup, as postgres
          if t.setup is not null then
            foreach v_sql in array t.setup loop
              execute format(v_sql, v_site, v_site2, v_today, v_e1, v_e2, v_e3, v_coach);
            end loop;
          end if;

          -- 2. counts and log mark
          select (select count(*) from public.comp_events),
                 (select count(*) from public.comp_event_sites),
                 (select count(*) from public.comp_external_details),
                 (select count(*) from public.comp_entries),
                 (select coalesce(max(id), 0) from public.comp_activity_log)
            into v_e0, v_s0, v_d0, v_n0, v_mark;

          -- 3. the call, as the impersonated user
          v_ret := null;
          begin
            perform set_config(
              'request.jwt.claims',
              json_build_object('sub', v_actor, 'role', 'authenticated')::text,
              true);
            set local role authenticated;
            execute format(t.action, v_site, v_site2, v_today, v_e1, v_e2, v_e3, v_coach)
              into v_ret;
            reset role;
            v_status := 'ok';
          exception
            when others then
              v_status := sqlstate || ': ' || sqlerrm;
          end;

          -- 4. outcome, as postgres
          select string_agg(
                   l.table_name || '.' || l.op || '/'
                     || case when l.actor_id is null then 'system'
                             when l.actor_id = v_coach then 'coach'
                             when l.actor_id = v_hog then 'hog'
                             else 'other' end,
                   '; ' order by l.id),
                 count(distinct l.tx_id)
            into v_log, v_tx
          from public.comp_activity_log l
          where l.id > v_mark;

          v_actual := v_status || ' | '
            || format('events +%s, sites +%s, details +%s, entries +%s',
                      (select count(*) from public.comp_events) - v_e0,
                      (select count(*) from public.comp_event_sites) - v_s0,
                      (select count(*) from public.comp_external_details) - v_d0,
                      (select count(*) from public.comp_entries) - v_n0)
            || ' | log: ' || coalesce(v_log || ' (tx_ids ' || v_tx || ')', 'none');

          if v_ret is not null then
            select 'entry ' || en.status || '/'
                     || case when en.created_by = v_coach then 'coach'
                             when en.created_by = v_hog then 'hog'
                             when en.created_by is null then 'system'
                             else 'other' end || '/'
                     || case when en.site_id = v_site then 'S'
                             when en.site_id = v_site2 then 'S2'
                             else 'other' end
                     || ', event ' || e.source || '/'
                     || case when e.created_by = v_coach then 'coach'
                             when e.created_by = v_hog then 'hog'
                             when e.created_by is null then 'system'
                             else 'other' end || '/'
                     || e.title || '/' || e.event_type || '/'
                     || coalesce(e.venue, '-') || '/' || coalesce(e.organiser, '-')
                     || ', deadlines '
                     || coalesce((d.entry_deadline - v_today)::text, '-') || '/'
                     || coalesce((d.organiser_payment_deadline - v_today)::text, '-')
              into v_facts
            from public.comp_entries en
            join public.comp_events e on e.id = en.event_id
            left join public.comp_external_details d on d.event_id = en.event_id
            where en.id = v_ret;

            v_actual := v_actual || ' | ' || coalesce(v_facts, 'returned id not found');
          end if;

          raise exception using message = '0036-undo';
        exception
          when others then
            if sqlerrm <> '0036-undo' then
              v_actual := 'error: ' || sqlstate || ': ' || sqlerrm;
            end if;
        end;
      end if;

      r := r || jsonb_build_array(jsonb_build_object(
        'ord', t.ord, 'check_name', t.key || ' ' || t.name,
        'expected', t.expected, 'actual', v_actual));
    end loop;

    raise exception using message = '0036-fixture-undo';
  exception
    when others then
      r := r || jsonb_build_array(jsonb_build_object(
        'ord', 0, 'check_name', 'B0 fixture built and every test ran',
        'expected', 'completed',
        'actual', case when sqlerrm = '0036-fixture-undo' then 'completed'
                       else 'error: ' || sqlstate || ': ' || sqlerrm end));
  end;

  perform set_config('comp36.results', r::text, false);
  perform set_config('comp36.before', v_before::text, false);
end
$$;

with
fn as (
  select p.oid, p.prosecdef, p.provolatile, p.pronargs, p.pronargdefaults,
         l.lanname,
         pg_get_function_identity_arguments(p.oid) as args,
         format_type(p.prorettype, null) as rettype,
         coalesce(p.proconfig, '{}') @> array['search_path=""'] as empty_path,
         pg_get_userbyid(p.proowner) as owner,
         exists (
           select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           where a.grantee = 0 and a.privilege_type = 'EXECUTE'
         ) as public_exec,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
  from pg_proc p
  join pg_language l on l.oid = p.prolang
  where p.pronamespace = 'public'::regnamespace
    and p.proname = 'comp_start_external_entry'
),
results as (
  select x.ord, x.check_name, x.expected, x.actual
  from jsonb_to_recordset(coalesce(nullif(current_setting('comp36.results', true), ''), '[]')::jsonb)
       as x (ord int, check_name text, expected text, actual text)
),
before_counts as (
  select coalesce(nullif(current_setting('comp36.before', true), ''), '{}')::jsonb as b
),
after_counts (tbl, n) as (
  values ('comp_events', (select count(*) from public.comp_events)),
         ('comp_event_sites', (select count(*) from public.comp_event_sites)),
         ('comp_external_details', (select count(*) from public.comp_external_details)),
         ('comp_entries', (select count(*) from public.comp_entries)),
         ('comp_activity_log', (select count(*) from public.comp_activity_log))
),
checks as (
  select 0 as ord, 'B0 test results recorded' as check_name, 'yes' as expected,
         case when (select count(*) from results) > 1 then 'yes (' || (select count(*) from results) || ' rows)'
              else 'no: run the DO block in the same paste' end as actual,
         (select count(*) from results) > 1 as pass
  union all
  select 10, 'B1 one function, 10 arguments (9 defaulted), returns uuid',
         '1 / p_site_id uuid, p_event_id uuid, p_title text, p_event_type text, p_start_date date, p_end_date date, p_venue text, p_organiser text, p_entry_deadline date, p_payment_deadline date / 9 / uuid',
         (select count(*) from fn)::text || ' / '
           || coalesce((select string_agg(args || ' / ' || pronargdefaults || ' / ' || rettype, '; ') from fn), 'missing'),
         (select count(*) from fn) = 1
           and coalesce((select args = 'p_site_id uuid, p_event_id uuid, p_title text, p_event_type text, p_start_date date, p_end_date date, p_venue text, p_organiser text, p_entry_deadline date, p_payment_deadline date'
                                and pronargdefaults = 9 and rettype = 'uuid' from fn), false)
  union all
  select 20, 'B2 security invoker, plpgsql, search_path '''', owned by postgres',
         'invoker / plpgsql / empty / postgres',
         coalesce((select case when prosecdef then 'definer' else 'invoker' end
                          || ' / ' || lanname
                          || ' / ' || case when empty_path then 'empty' else 'not empty' end
                          || ' / ' || owner
                   from fn), 'missing'),
         coalesce((select not prosecdef and lanname = 'plpgsql' and empty_path and owner = 'postgres' from fn), false)
  union all
  select 30, 'B3 EXECUTE: authenticated only', 'authenticated=true, anon=false, public=false',
         coalesce((select 'authenticated=' || auth_exec || ', anon=' || anon_exec || ', public=' || public_exec from fn), 'missing'),
         coalesce((select auth_exec and not anon_exec and not public_exec from fn), false)
  union all
  select 1000 + res.ord, res.check_name, res.expected, res.actual,
         case
           when res.actual like 'SKIPPED%' then null
           else res.actual = res.expected
         end
  from results res
  union all
  select 90000, 'B9 no rows left behind (' || a.tbl || ')',
         coalesce((select b ->> a.tbl from before_counts), '?'),
         a.n::text,
         a.n::text = (select b ->> a.tbl from before_counts)
  from after_counts a
  union all
  select 90001, 'B9 test trigger and function gone', 'gone',
         case when to_regprocedure('public.comp0036_verify_fail()') is null
                   and not exists (select 1 from pg_trigger where tgname = 'comp0036_verify_fail')
              then 'gone' else 'still present' end,
         to_regprocedure('public.comp0036_verify_fail()') is null
           and not exists (select 1 from pg_trigger where tgname = 'comp0036_verify_fail')
)
select check_name, expected, actual, pass
from checks
order by ord, check_name;
