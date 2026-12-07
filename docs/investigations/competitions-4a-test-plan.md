# Competitions Phase 4a — External Competition Entries overview: test plan

Covers what 4a built (plan `competitions-phase4-plan.md` §11 "4a"):
- `/competitions/external-entries`: the overview (tiles, club and stage chips, Show finished,
  search, desktop table, mobile cards, removal card)
- Start an entry (`comp_start_external_entry`, 0036)
- `/competitions/external-entries/[entryId]`: a **header-only stub** (full page is 4b-i)

**Both nav items stay greyed:** Competition Calendar and External Competition Entries are
switched on at **go-live, after the `[TEST SEED]` data clean-up** (plan §11). Until then the
seed would be visible to every coach. Open the pages by typed URL:
`/competitions/external-entries` and `/competitions/calendar`.

## 0. Automated check

```
npm run check:health
```

Expect `116 passed, 0 failed`. It covers every health rule (H1–H9) at the day before, on and
after each boundary, the late-notice cap (Q2b), working days, Ready for PO, waiting on,
missing info, next deadline, the 29 Feb removal date and the uplift rounding.

Hand-worked examples (competition Sat 5 Dec 2026, entry deadline Tue 1 Dec, so PO due by =
collect by = Tue 3 Nov):

| Rule | Stage | Day | Expect |
|---|---|---|---|
| H1 sign-off | awaiting_signoff | 26 Oct / 27 Oct / 3 Nov / 4 Nov | green / amber / amber / red |
| H1 + late notice accepted | awaiting_signoff | 20 Nov | amber ("HOG accepted the late notice") |
| H2 PO not sent | collecting | 26 Oct / 27 Oct / 3 Nov / 4 Nov | green / amber / amber / red |
| H3 unpaid | collecting | 27 Oct / 4 Nov | amber / red (not capped by late notice) |
| H4 no PO number (requested Mon 2 Nov) | po_request_sent | Wed 4 / Thu 5 / Mon 9 Nov | green (2) / amber (3) / red (5) |
| H5 not entered | po_received | 23 Nov / 24 Nov / 1 Dec / 2 Dec | green / amber / amber / red (red even with late notice) |
| H6 organiser unpaid (deadline 20 Nov) | entered | 12 / 13 / 20 / 21 Nov | green / amber / amber / red |
| H7 judges short | any open | 22 / 21 / 15 / 14 days to go | green / amber / amber / red |
| H8 judge pending | any open | 22 / 21 / 14 days to go | green / amber / red |
| H9 finished, not completed (ended 7 Nov) | entered | 7 Nov / 8 Nov | green / amber |
| Working days | — | Fri 6 Nov → Mon 9 / Tue 10 | 1 / 2 |
| Removal date | — | 29 Feb 2028 | 28 Feb 2029 |
| Uplift | — | £24 at 20% / £19.99 at 17.5% | £28.80 / £23.49 |

## 1. Seed (single paste, Supabase SQL Editor)

The editor runs as `postgres`, which bypasses RLS and is trusted by the 0033 guards, so it can
seed any stage directly. `created_by` and every `*_by` stay null, and the 0035 log rows have a
null actor ("System").

**Dates are relative to the day you paste** (`current_date`). Test on the same day, or
re-seed: the overview's colours depend on "today".

What it uses:
- **Existing `[TEST SEED]` events** (from the 3b seed), looked up by title: Doncaster Floor
  and Vault (Leeds, 7 Nov 2026), Halloween Open (Wirral, 31 Oct–1 Nov 2026), Garstang
  Prep/Devel Grades (Burnley, 7–8 Mar 2026), Aspire Mock Grades (Rotherham, 17 Jan 2026).
  If one isn't found, its entry is skipped with a `NOTICE`.
- **16 new events** with notes `[TEST SEED] 4a`, titled `4a …`. Their dates must sit at
  fixed distances from today, which the existing seed events can't. The `[TEST SEED]` prefix
  means the go-live clean-up (plan §11) removes them with the rest.

It also needs at least **two active profiles** (one as a coach, one as a judge on staff
rows). It picks the oldest active profile at the entry's site, else the oldest active
profile anywhere.

```sql
begin;

create function pg_temp.ev(p_title text, p_start date, p_end date default null)
returns uuid language sql as $$
  insert into public.comp_events (title, event_type, start_date, end_date, source, notes)
  values (p_title, 'Invitational Competition', p_start, coalesce(p_end, p_start),
          'external', '[TEST SEED] 4a')
  returning id
$$;

create function pg_temp.seed_ev(p_title text) returns uuid language sql as $$
  select id from public.comp_events
  where title = p_title and notes like '[TEST SEED]%'
  order by start_date limit 1
$$;

-- The day such that exactly n Mon–Fri days fall after it, up to today.
create function pg_temp.working_days_back(n int) returns date language plpgsql as $$
declare d date := current_date; c int := 0;
begin
  while c < n loop
    if extract(isodow from d) < 6 then c := c + 1; end if;
    d := d - 1;
  end loop;
  return d;
end $$;

create function pg_temp.entry(
  p_event uuid, p_site text, p_status text,
  p_deadline date default null, p_paydl date default null,
  p_paid int default 0, p_unpaid int default 0,
  p_ack boolean default false, p_priced boolean default true,
  p_po_requested date default null, p_org_paid boolean default false,
  p_judges_required int default 0, p_judge text default null,  -- 'pending' | 'approved'
  p_coach boolean default true
) returns uuid language plpgsql as $$
declare
  v_site uuid; v_entry uuid; v_level uuid; v_coach uuid; v_judge uuid;
  v_signed boolean := p_status in ('collecting','po_request_sent','po_received','entered','completed','withdrawn');
  v_po boolean := p_status in ('po_received','entered','completed');
  v_collecting boolean := p_status in ('collecting','po_request_sent','po_received','entered','completed');
begin
  if p_event is null then
    raise notice 'Skipped a % entry at %: seed event not found', p_status, p_site;
    return null;
  end if;
  select id into strict v_site from public.rota_sites where name = p_site;

  insert into public.comp_event_sites (event_id, site_id) values (p_event, v_site)
  on conflict do nothing;

  if p_deadline is not null or p_paydl is not null then
    insert into public.comp_external_details (event_id, entry_deadline, organiser_payment_deadline)
    values (p_event, p_deadline, p_paydl)
    on conflict (event_id) do update
      set entry_deadline = excluded.entry_deadline,
          organiser_payment_deadline = excluded.organiser_payment_deadline;
  end if;

  insert into public.comp_entries (
    event_id, site_id, status, late_notice_acknowledged, judges_required,
    signoff_requested_at, signed_off_at, po_requested_at, po_number, po_received_at,
    entered_at, organiser_paid_at, completed_at,
    declined_at, decline_note, withdrawn_at, withdrawal_note)
  values (
    p_event, v_site, p_status, p_ack, p_judges_required,
    case when p_status <> 'draft' then now() end,
    case when v_signed then now() end,
    case when p_po_requested is not null
         then (p_po_requested + time '12:00') at time zone 'Europe/London' end,
    case when v_po then 'TEST-PO-1' end,
    case when v_po then now() end,
    case when p_status in ('entered','completed') then now() end,
    case when p_org_paid then now() end,
    case when p_status = 'completed' then now() end,
    case when p_status = 'declined' then now() end,
    case when p_status = 'declined' then 'Clashes with Regional Grades' end,
    case when p_status = 'withdrawn' then now() end,
    case when p_status = 'withdrawn' then 'Not enough gymnasts' end)
  returning id into v_entry;

  if p_paid + p_unpaid > 0 then
    insert into public.comp_entry_fee_levels (entry_id, label, organiser_fee)
    values (v_entry, 'Test level', 24.00) returning id into v_level;

    insert into public.comp_entry_gymnasts
      (entry_id, fee_level_id, full_name, dob, debt_added, paid, amount_paid, paid_date, marked_paid_bars)
    select v_entry, v_level, 'Test Gymnast P' || i, date '2015-01-01', true, true, 28.80, current_date, true
    from generate_series(1, p_paid) i;

    insert into public.comp_entry_gymnasts
      (entry_id, fee_level_id, full_name, dob, debt_added)
    select v_entry, v_level, 'Test Gymnast U' || i, date '2015-01-01', v_collecting
    from generate_series(1, p_unpaid) i;
  end if;

  if p_coach then
    select id into v_coach from public.profiles
    where active order by (site = p_site) desc, created_at limit 1;
    insert into public.comp_entry_staff (entry_id, profile_id, staff_role)
    values (v_entry, v_coach, 'coach');
  end if;

  if p_judge is not null then
    select id into v_judge from public.profiles
    where active and id is distinct from v_coach order by created_at limit 1;
    insert into public.comp_entry_staff (entry_id, profile_id, staff_role, judge_approved_at)
    values (v_entry, v_judge, 'judge', case when p_judge = 'approved' then now() end);
  end if;

  -- Last, because adding fee levels clears a price confirmation (0033).
  if p_priced then
    update public.comp_entries set pricing_confirmed_at = now() where id = v_entry;
  end if;

  return v_entry;
end $$;

-- #  Event (T = today)                         Club            Stage
select pg_temp.entry(pg_temp.ev('4a Sign-off overdue', current_date + 40), 'Leeds', 'awaiting_signoff',
  p_deadline => current_date + 20, p_unpaid => 6, p_priced => false);                         -- 1
select pg_temp.entry(pg_temp.ev('4a Draft due soon', current_date + 45), 'Leeds', 'draft',
  p_deadline => current_date + 33, p_priced => false, p_coach => false);                      -- 2
select pg_temp.entry(pg_temp.ev('4a Draft no deadline', current_date + 90), 'Wirral', 'draft',
  p_priced => false, p_coach => false);                                                       -- 3
select pg_temp.entry(pg_temp.ev('4a Collecting unpaid', current_date + 50), 'Rotherham', 'collecting',
  p_deadline => current_date + 27, p_paid => 2, p_unpaid => 2);                               -- 4
select pg_temp.entry(pg_temp.ev('4a Ready late accepted', current_date + 50), 'Coventry', 'collecting',
  p_deadline => current_date + 27, p_paid => 4, p_ack => true);                               -- 5
select pg_temp.entry(pg_temp.ev('4a Ready on track', current_date + 80), 'Wolverhampton', 'collecting',
  p_deadline => current_date + 60, p_paid => 5);                                              -- 6
select pg_temp.entry(pg_temp.ev('4a PO number overdue', current_date + 60), 'Mansfield', 'po_request_sent',
  p_deadline => current_date + 40, p_paid => 3, p_po_requested => current_date - 7);          -- 7
select pg_temp.entry(pg_temp.ev('4a PO number due soon', current_date + 60), 'Burnley', 'po_request_sent',
  p_deadline => current_date + 40, p_paid => 3, p_po_requested => pg_temp.working_days_back(3)); -- 8
select pg_temp.entry(pg_temp.ev('4a Not entered', current_date + 30), 'Leeds', 'po_received',
  p_deadline => current_date + 3, p_paydl => current_date + 20, p_paid => 3);                 -- 9
select pg_temp.entry(pg_temp.ev('4a Entry deadline passed', current_date + 30), 'Rotherham', 'po_received',
  p_deadline => current_date - 2, p_paid => 3, p_ack => true);                                -- 10
select pg_temp.entry(pg_temp.ev('4a Judges short', current_date + 10), 'Coventry', 'entered',
  p_deadline => current_date - 5, p_paid => 3, p_org_paid => true, p_judges_required => 1);   -- 11
select pg_temp.entry(pg_temp.ev('4a Judge pending', current_date + 18), 'Wolverhampton', 'entered',
  p_deadline => current_date - 5, p_paid => 3, p_org_paid => true,
  p_judges_required => 1, p_judge => 'pending');                                              -- 12
select pg_temp.entry(pg_temp.ev('4a Organiser unpaid', current_date + 30), 'Burnley', 'entered',
  p_deadline => current_date - 5, p_paydl => current_date - 1, p_paid => 3);                  -- 13
select pg_temp.entry(pg_temp.seed_ev('Doncaster Floor and Vault'), 'Leeds', 'entered',
  p_deadline => date '2026-10-20', p_paid => 3, p_org_paid => true);                          -- 14
select pg_temp.entry(pg_temp.ev('4a Declined', current_date + 70), 'Coventry', 'declined',
  p_deadline => current_date + 50, p_unpaid => 2);                                            -- 15
select pg_temp.entry(pg_temp.ev('4a Withdrawn', current_date + 50), 'Mansfield', 'withdrawn',
  p_deadline => current_date + 30, p_paid => 2);                                              -- 16
select pg_temp.entry(pg_temp.seed_ev('Halloween Open'), 'Wirral', 'completed', p_paid => 4,
  p_org_paid => true);                                                                        -- 17
select pg_temp.entry(pg_temp.seed_ev('Garstang Prep/Devel Grades'), 'Burnley', 'completed', p_paid => 7,
  p_org_paid => true);                                                                        -- 18
select pg_temp.entry(pg_temp.seed_ev('Aspire Mock Grades'), 'Rotherham', 'declined', p_unpaid => 3); -- 19
select pg_temp.entry(pg_temp.ev('4a Old competition', (current_date - interval '13 months')::date),
  'Burnley', 'completed', p_paid => 12, p_org_paid => true);                                  -- 20

commit;

-- Check: expect 20 entries (fewer if a NOTICE said an event was skipped).
select count(*) as seeded_entries
from public.comp_entries en join public.comp_events e on e.id = en.event_id
where e.notes like '[TEST SEED]%';
```

## 2. Expected overview (Head of Gymnastics, all clubs, default view)

> **Note (live run, 2026-12-07).** The seed was run with "Notts Open" (Mansfield, completed)
> in place of "Halloween Open", and "Yorkshire Regional Preparation Grades" (Rotherham,
> declined) in place of "Aspire Mock Grades", because those two events are not in the live
> test seed. Read those two names accordingly in the rows, finished list and removal card below.

Default view = open entries only ("finished hidden"). Sorted red first, then amber, then
green; awaiting sign-off first within a colour; then by competition date; then by club. The
rows below are in that order. Dates are relative to the seed day (T).

| # | Competition | Club | Dot | Stage | Waiting on (HOG at Head Office) | Paid | Next deadline | Missing | Reason line contains |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 4a Sign-off overdue | Leeds | red | Awaiting sign-off (red pill) | **You** | 0 / 6 | Entry deadline, T+20, red, "in 20 days" | ⚠ 1 | "Sign-off outstanding — PO was due by …" · "Late notice" |
| 11 | 4a Judges short | Coventry | red | Entered | — | 3 / 3 | Competition T+10 | — | "Judges: 0 of 1 found — competition in 10 days" |
| 13 | 4a Organiser unpaid | Burnley | red | Entered | — | 3 / 3 | Competition T+30 | — | "Organiser payment deadline … passed — not paid" |
| 10 | 4a Entry deadline passed | Rotherham | red | PO received | Co-ordinator | 3 / 3 | Entry deadline T−2, red, "2 days overdue" | — | "Entry deadline … passed — not entered" (late notice does not cap it) |
| 4 | 4a Collecting unpaid | Rotherham | red | Collecting payments | Co-ordinator | 2 / 4 | Collect by, T−1, red, "1 day overdue" | — | "PO request not sent — was due by …" · "2 of 4 gymnasts unpaid — collect-by date … has passed" |
| 7 | 4a PO number overdue | Mansfield | red | PO requested | Finance | 3 / 3 | Entry deadline T+40 | — | "PO request emailed … — 5 working days, no PO number yet" |
| 14 | Doncaster Floor and Vault | Leeds | amber | Entered | — | 3 / 3 | Complete, 7 Nov, amber, "mark completed" | — | "Competition finished — mark completed" |
| 12 | 4a Judge pending | Wolverhampton | amber | Entered | **You** | 3 / 3 | Competition T+18 | — | "Judges: 0 of 1 approved — competition in 18 days" |
| 9 | 4a Not entered | Leeds | amber | PO received | Co-ordinator | 3 / 3 | Entry deadline T+3, amber, "in 3 days" | — | "Not yet entered with organiser — entry deadline …" |
| 2 | 4a Draft due soon | Leeds | amber | Draft | Co-ordinator | — | PO due T+5, amber, "in 5 days" | ⚠ 4 | "Sign-off not requested — PO due by …" |
| 5 | 4a Ready late accepted | Coventry | amber | Ready for PO | Co-ordinator | 4 / 4 | PO due T−1, amber, "1 day overdue" | — | "Ready for PO — email Finance — was due by … · HOG accepted the late notice" |
| 8 | 4a PO number due soon | Burnley | amber | PO requested | Finance | 3 / 3 | Entry deadline T+40 | — | "… — 3 working days, no PO number yet" |
| 6 | 4a Ready on track | Wolverhampton | green | Ready for PO | Co-ordinator | 5 / 5 | PO due T+32 | — | (none) |
| 3 | 4a Draft no deadline | Wirral | green | Draft | Co-ordinator | — | — | ⚠ 5 | (none) |

Hover "⚠ N missing" to see the items:
- #1: Parent prices not confirmed
- #2: No fee levels, No gymnasts, Parent prices not confirmed, No coaches
- #3: No entry deadline, plus the four in #2

**"You"** (red) appears only when the next action is the viewer's (`isWaitingOnViewer`, the
same rules as the dashboard card, plan §10):
- (a) sign-off: `sign_off_competitions`, on an entry awaiting it (#1 for HOG)
- (b) confirm prices: `confirm_comp_pricing` at the site, from awaiting sign-off on, while
  prices aren't confirmed (#1 is unpriced, so HOG and a Leeds CHC would also get it there)
- (c) a judge pending: `approve_judges` (#12 for HOG and RGM)
- (d) Co-ordinator steps: **only at the viewer's own site**. All-sites access doesn't count,
  and a Head Office account never gets them

Everyone else sees the role label: "Co-ordinator", "HOG", "RGM / HOG", "Finance". Finance is
never "You". A HOG **based at a club** also sees "You" on that club's Co-ordinator rows (for
Leeds: #9 and #2).

**Tiles for HOG** (the seed alone; real entries add to these):

| Tile | Count | Filters to |
|---|---|---|
| Awaiting my sign-off (red border) | 1 | #1 |
| Overdue | 6 | #1, 4, 7, 10, 11, 13 |
| Due soon | 6 | #2, 5, 8, 9, 12, 14 |
| Missing info | 3 | #1, 2, 3 |
| Judges to approve | 1 | #12 |

**Show finished** adds #15 (Declined, note line "Declined {date}: “Clashes with Regional
Grades”"), #16 (Withdrawn {date}) and #17 Halloween Open (Completed), all grey with muted
text and "—" waiting. #18 Garstang, #19 Aspire and #20 ended more than 6 months ago, so they
only appear after **Show all finished** (`?finished=all`).

**Removal card** (RGM and HOG only), soonest first:
- 4a Old competition · Burnley · **Due since** {T − 1 month} (red)
- Aspire Mock Grades · Rotherham · Due Sun 17 Jan 2027
- Garstang Prep/Devel Grades · Burnley · Due Mon 8 Mar 2027, **only from 8 Dec 2026**: the
  card lists entries due within 3 months, and on 7 Dec that window ends 7 Mar 2027

Halloween Open is not listed (due 1 Nov 2027, more than 3 months away). There's no Remove
button until 4b-ii; each title links to its entry.

## 3. Checklist by job title

Use real accounts. **Don't retitle a real person.** The test site has no active Club Head
Coach; create a test CHC in Admin › Users if you want that row covered, otherwise record it as
untested.

### Coach (e.g. based at Leeds)
- [ ] Only own-site entries: for Leeds, #1, #2, #9 and #14 (Show finished adds none for Leeds).
- [ ] Subline: "Your club's entries to external competitions. Most urgent first."
- [ ] **No club chips.** Stage chips and Show finished are there.
- [ ] Tiles: Overdue (1), Due soon (3), Missing info (2). **No** "Awaiting my sign-off", **no**
      "Judges to approve".
- [ ] Waiting on: **You** (red) on #2 and #9; "HOG" on #1; "—" on #14.
- [ ] **No removal card.**
- [ ] Typing another site's entry URL (copy an id from the HOG session) gives a 404.
- [ ] **Start an entry:** the Club select shows the own site, disabled.
  - [ ] "Competition on the calendar": empty search lists the next 20 upcoming external
        competitions; typing "4a" narrows it. Each option reads "{date} · Invitational · {clubs}
        attending" or "no clubs yet". NWG-run events never appear. Past events never appear.
  - [ ] Pick "4a Sign-off overdue" (Leeds already has #1): the Create button becomes "Your
        club already has an entry → Open it", which opens the stub for #1.
  - [ ] Pick an event with no Leeds entry (e.g. "4a Judges short", Coventry attending) →
        Create draft entry → lands on the new entry's stub page, stage Draft. Back on the
        overview it's listed, and the calendar shows Leeds attending that event.
  - [ ] "New competition": type "Yorkshire Opal, Crystal, Diamond", start 6 Feb 2027, then
        tab out: amber warning "… is already on the calendar. Use that one …". **Use that
        one** switches to the picker with it selected.
  - [ ] Same with "NWG MAG Invitational" on 8 May 2027: the warning says it's NWG-run, with no
        "Use that one".
  - [ ] New competition "[TEST] 4a new comp", Invitational, start = end = a future date, entry
        deadline set → Create → stub page. The event is on the calendar with Leeds attending.
  - [ ] Validation: blank name → "Enter the competition name."; end before start → "The end
        date can't be before the start date." Nothing is created.
  - [ ] The note under the new-competition form reads "Only the Head of Gymnastics, Head of
        Operations or a Regional GM can edit or delete a competition once it's created.
        Deadlines can be updated by any coach."
- [ ] The stub page shows: breadcrumb, club pill, type pill, title, date · venue · organiser ·
      "View on calendar" (opens that year), and a status box with dot, stage and "Waiting on".

### Lead Coach
- [ ] Same as Coach.

### Club Head Coach (only if a test CHC exists)
- [ ] Same as Coach, except a Leeds CHC also sees **You** on #1: its prices aren't confirmed,
      and the CHC holds `confirm_comp_pricing` at their own site.

### Regional General Manager
- [ ] Every site's entries, with club chips (All, then one per active site). Clicking one
      chip shows just that club; clicking more adds them; All resets.
- [ ] Subline: "Every club's entries …".
- [ ] Tiles: Overdue, Due soon, Missing info, **Judges to approve (1)**. No sign-off tile.
- [ ] Waiting on (RGM at Head Office): "You" on #12 only. Co-ordinator rows read
      "Co-ordinator", #1 reads "HOG", #7 and #8 read "Finance". An RGM based at a club would
      also get "You" on that club's Co-ordinator rows.
- [ ] **Removal card shown**, as in §2.
- [ ] Start an entry: the Club select lists every active site. If the RGM is based at Head
      Office the default is "Choose a club…", and Create without choosing says "Choose a club
      for this entry."

### Head of Gymnastics
- [ ] Everything in §2: all five tiles, including the red-bordered **Awaiting my sign-off
      (1)**; "You" in red on #1 and #12 only, if based at Head Office (§2 table). If based at a
      club, also on that club's Co-ordinator rows.
- [ ] Clicking a tile filters the list and retitles the card ("Awaiting your sign-off",
      "Overdue" …); clicking it again clears it.
- [ ] Stage chips: "Ready for PO" shows #5 and #6; "Collecting" shows #4 only.
- [ ] Search "judge" shows #11 and #12.
- [ ] Removal card shown.

### Head of Operations
- [ ] All sites and club chips. Tiles: Overdue, Due soon, Missing info only (no sign-off, no
      judges tile: HOO doesn't hold `approve_judges`). **No removal card.**
- [ ] Waiting on: no "You" at all if based at Head Office (HOO has no sign-off, pricing or
      judge capability). If based at a club, "You" on that club's Co-ordinator rows only.
- [ ] Can start an entry for any club.

### Everyone
- [ ] Competitions › **Competition Calendar** and **External Competition Entries** are both
      still greyed (not clickable). Both are switched on at go-live, after the test data
      clean-up.
- [ ] Narrow the window below ~860px: the table becomes cards (dot, title, date, club, stage,
      waiting, "x/y paid", ⚠ count, reasons); each card opens the stub.
- [ ] A deactivated account is signed out by the app layout and reads nothing.
- [ ] Network tab on the overview: the `comp_entries` responses contain no `full_name`, `dob`
      or `notes` for gymnasts.

## 4. Clean-up (single paste)

Removes the 4a seed entries and events and anything created while testing with a `[TEST]`
title. The 3b `[TEST SEED]` events stay. Entries first: the RESTRICT foreign keys refuse an
event or event site that still has an entry.

```sql
begin;

-- Entries on any seed or [TEST] event (cascades to gymnasts, levels, extras, staff).
delete from public.comp_entries en
using public.comp_events e
where e.id = en.event_id
  and (e.notes like '[TEST SEED]%' or e.title like '[TEST]%');

-- The 4a events and [TEST] events (cascades to their event sites and deadlines).
delete from public.comp_events
where notes = '[TEST SEED] 4a' or title like '[TEST]%';

-- Deadlines the seed added to 3b events (#14 Doncaster).
delete from public.comp_external_details d
using public.comp_events e
where e.id = d.event_id and e.notes like '[TEST SEED]%';

commit;

-- Expect 0 and 0.
select
  (select count(*) from public.comp_entries en join public.comp_events e on e.id = en.event_id
    where e.notes like '[TEST SEED]%') as seed_entries,
  (select count(*) from public.comp_events where notes = '[TEST SEED] 4a') as events_4a;
```

Club attachments the seed added to 3b events stay (each event's existing club was reused, so
there should be none). The `comp_activity_log` rows for seed events stay until the go-live
purge (plan §11, Q12). To keep them out of later timelines sooner, purge them as `postgres`
by `event_id` **before** deleting the events, the same way.
