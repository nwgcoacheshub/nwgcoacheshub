# Competitions Phase 4c: calendar health and the dashboard card, test plan

Written 2026-12-09. Covers what 4c added (plan `competitions-phase4-plan.md` §9, §10, §11 "4c";
decisions in `competitions-4c-plan.md`):
- **Competition Calendar** (`/competitions/calendar`): health dots on event pills and list chips,
  the health legend, **Show deadlines** markers, **Needs attention only**, the "N overdue · N due
  soon · N awaiting my sign-off" summary, and the panel's deadlines, club entry cards, **Review &
  sign off** link and **Your club** start link
- **External Entries overview**: `?tile=` and `?start=`
- **Dashboard**: the "Competitions needing action" card at the top of the sidebar

**Both Competitions nav items stay greyed** until the go-live clean-up. Open the pages by typed
URL: `/competitions/calendar?year=2026`, `/competitions/calendar?year=2027`,
`/competitions/external-entries`.

Test accounts: Coach, Lead Coach and Club Head Coach based at **Leeds**; Regional General
Manager and Head of Operations based at **Head Office**; Head of Gymnastics is Jamie (Head
Office). There's no active CHC at Leeds unless a test one has been created in Admin › Users
(don't retitle a real person); otherwise record the CHC rows as **untested**.

## 0. Automated checks

```
npm run check:health   → 122 passed, 0 failed
npx tsc --noEmit       → no output, exit 0
npm run lint           → no problems, exit 0
npm run build          → exit 0
```

## 1. Data

1. Run the **4a clean-up** (`competitions-4a-test-plan.md` §4). It also removes the 4c add-on
   below on later runs (same `[TEST SEED] 4a` note).
2. Paste the **4a seed** (`competitions-4a-test-plan.md` §1).
3. Paste the **4c add-on** below, in the same day. It adds one Leeds entry whose PO-due and
   entry-deadline markers are already late and fall inside the 2026 grid, because none of the 4a
   entries do (a marker only shows on the grid that loads its competition: plan decision 5).

```sql
-- 4c add-on: #21 "4c Late markers", Leeds, collecting and Ready for PO.
-- Competition T+5, entry deadline T−1 (so PO due T−29), organiser payment T+2.
do $$
declare v_site uuid; v_event uuid; v_entry uuid; v_level uuid; v_coach uuid;
begin
  select id into strict v_site from public.rota_sites where name = 'Leeds';

  insert into public.comp_events (title, event_type, start_date, end_date, source, notes)
  values ('4c Late markers', 'Invitational Competition', current_date + 5, current_date + 5,
          'external', '[TEST SEED] 4a')
  returning id into v_event;

  insert into public.comp_event_sites (event_id, site_id) values (v_event, v_site);
  insert into public.comp_external_details (event_id, entry_deadline, organiser_payment_deadline)
  values (v_event, current_date - 1, current_date + 2);

  insert into public.comp_entries (event_id, site_id, status, signoff_requested_at, signed_off_at)
  values (v_event, v_site, 'collecting', now(), now())
  returning id into v_entry;

  insert into public.comp_entry_fee_levels (entry_id, label, organiser_fee)
  values (v_entry, 'Test level', 24.00) returning id into v_level;

  insert into public.comp_entry_gymnasts
    (entry_id, fee_level_id, full_name, dob, debt_added, paid, amount_paid, paid_date, marked_paid_bars)
  select v_entry, v_level, 'Test Gymnast P' || i, date '2015-01-01', true, true, 28.80, current_date, true
  from generate_series(1, 2) i;

  select id into v_coach from public.profiles
  where active order by (site = 'Leeds') desc, created_at limit 1;
  insert into public.comp_entry_staff (entry_id, profile_id, staff_role)
  values (v_entry, v_coach, 'coach');

  -- Last, because adding a fee level clears a price confirmation (0033).
  update public.comp_entries set pricing_confirmed_at = now() where id = v_entry;
end $$;
```

**Every count and date below assumes the seed was pasted on Wed 9 Dec 2026 (T) and the test
runs the same day.** On another day the colours are the same (the seed is relative to T), but
which grid year an event lands on, and the marker weeks, can move. Use §8's cross-check
(`grid_years`, the deadline columns) to re-place them.

As in the live 4a run, #17 may be "Notts Open" (Mansfield, completed) instead of Halloween Open,
and #19 "Yorkshire Regional Preparation Grades" (Rotherham, declined) instead of Aspire Mock
Grades. Both are grey; they change no count below except possibly the removal row (§8 shows
`removal_due`).

### Where each entry lands (T = Wed 9 Dec 2026)

The 2026 grid runs Mon 29 Dec 2025 – Sun 3 Jan 2027; the 2027 grid runs Mon 28 Dec 2026 –
Sun 2 Jan 2028.

| # | Competition | Club | Event date | Grid | Dot | Stage | Missing |
|---|---|---|---|---|---|---|---|
| 11 | 4a Judges short | Coventry | Sat 19 Dec 2026 | 2026 | red | Entered | — |
| 21 | 4c Late markers | Leeds | Mon 14 Dec 2026 | 2026 | red | Ready for PO | — |
| 12 | 4a Judge pending | Wolverhampton | Sun 27 Dec 2026 | 2026 | amber | Entered | — |
| 14 | Doncaster Floor and Vault | Leeds | Sat 7 Nov 2026 | 2026 | amber | Entered | — |
| 17 | Halloween Open (or Notts Open) | Wirral (or Mansfield) | 31 Oct 2026 | 2026 | grey | Completed | — |
| 18 | Garstang Prep/Devel Grades | Burnley | 7–8 Mar 2026 | 2026 | grey | Completed | — |
| 19 | Aspire Mock Grades (or YRPG) | Rotherham | 17 Jan 2026 | 2026 | grey | Declined | — |
| 1 | 4a Sign-off overdue | Leeds | Mon 18 Jan 2027 | 2027 | red | Awaiting sign-off | 1 |
| 4 | 4a Collecting unpaid | Rotherham | Thu 28 Jan 2027 | 2027 | red | Collecting payments | — |
| 7 | 4a PO number overdue | Mansfield | Sun 7 Feb 2027 | 2027 | red | PO requested | — |
| 10 | 4a Entry deadline passed | Rotherham | Fri 8 Jan 2027 | 2027 | red | PO received | — |
| 13 | 4a Organiser unpaid | Burnley | Fri 8 Jan 2027 | 2027 | red | Entered | — |
| 2 | 4a Draft due soon | Leeds | Sat 23 Jan 2027 | 2027 | amber | Draft | 4 |
| 5 | 4a Ready late accepted | Coventry | Thu 28 Jan 2027 | 2027 | amber | Ready for PO | — |
| 8 | 4a PO number due soon | Burnley | Sun 7 Feb 2027 | 2027 | amber | PO requested | — |
| 9 | 4a Not entered | Leeds | Fri 8 Jan 2027 | 2027 | amber | PO received | — |
| 3 | 4a Draft no deadline | Wirral | Tue 9 Mar 2027 | 2027 | green | Draft | 5 |
| 6 | 4a Ready on track | Wolverhampton | Sat 27 Feb 2027 | 2027 | green | Ready for PO | — |
| 15 | 4a Declined | Coventry | Wed 17 Feb 2027 | 2027 | grey | Declined | — |
| 16 | 4a Withdrawn | Mansfield | Thu 28 Jan 2027 | 2027 | grey | Withdrawn | — |
| 20 | 4a Old competition | Burnley | ~Mon 9 Nov 2025 | neither | — | Completed | — |

The dot on the calendar must match the overview's dot for the same entry (same `health()` call).

## 2. Every title: the calendar shell

- [ ] Legend above the grid and the list: ● Overdue ● Due soon ● On track ● Done, then the muted
      line "· dot = that club's entry health, shown only for clubs whose entries you can see ·
      NWG-run competitions have no dot".
- [ ] Filter bar: Clubs, Type, **Show deadlines** (Season grid only), **Needs attention only**,
      and the summary on the right.
- [ ] Hovering a pill's dot shows the stage ("Awaiting sign-off", "Ready for PO" …).
- [ ] NWG-run pills (NWG All, NWG Club) never have a dot.
- [ ] The summary links' hover text reads "Counts entries on this calendar".
- [ ] Network tab: the calendar's `comp_entries` response has no `full_name`, `dob`, `notes` or
      `withdrawn_note` for gymnasts (the gymnast embed has only `fee_level_id`, `withdrawn`,
      `debt_added`, `paid`, `marked_paid_bars`).

## 3. Coach based at Leeds (Lead Coach: same)

### Calendar, 2026
- [ ] Dots only in the Leeds column: **#21 red** (4c Late markers, w/c 14 Dec) and **#14 amber**
      (Doncaster, w/c 2 Nov). #11 and #12 (Coventry, Wolverhampton) are plain pills.
- [ ] Summary: **1 overdue · 1 due soon**. No "awaiting my sign-off" part.
- [ ] **Show deadlines**, Leeds column only (other columns get no markers):
  - [ ] w/c 21 Sep: "⏰ PO due Tue 22 · Doncaster Floor and Vault"
  - [ ] w/c 19 Oct: "⏰ Entry deadline Tue 20 · Doncaster Floor and Vault"
  - [ ] w/c 9 Nov: **"⚠ PO due Tue 10 · 4c Late markers"**, red dashed border
  - [ ] w/c 7 Dec: **"⚠ Entry deadline Tue 8 · 4c Late markers"** (red) and "⏰ Organiser
        payment Fri 11 · 4c Late markers" (grey, never late)
  - [ ] Clicking a marker opens that competition's panel.
- [ ] **Needs attention only**: only #21 and #14 remain (2 competitions). Off again restores the
      grid.

### Calendar, 2027
- [ ] Leeds dots: **#1 red**, **#2 amber**, **#9 amber**. Summary: **1 overdue · 2 due soon**.
- [ ] Show deadlines, Leeds column: w/c 28 Dec 2026: "⏰ Entry deadline Tue 29 · 4a Sign-off
      overdue" and "⏰ Organiser payment Tue 29 · 4a Not entered"; w/c 11 Jan: "⏰ Entry deadline
      Mon 11 · 4a Draft due soon". No late markers.
- [ ] Needs attention only: 3 competitions (#1, #2, #9).
- [ ] **List** view: on "4a Sign-off overdue" the Leeds chip has a red dot and **⚠1**; on
      "4a Draft due soon" amber dot and **⚠4**. Other clubs' chips have no dot.

### Panel
- [ ] **4a Sign-off overdue** (2027): Entry deadline "Tue 29 Dec 2026", PO due by "Tue 1 Dec
      2026 (entry deadline − 28 days)", Organiser payment "—". Club entries (1): red dot, Leeds,
      red "Awaiting sign-off" pill, "⚠ 1 missing", "6 gymnasts · Waiting on: Head of
      Gymnastics", reasons "Sign-off outstanding — PO was due by 1 Dec" (red) and "Late notice"
      (amber), "Open Leeds entry →". **No** "Review & sign off". **No** "Your club" (Leeds already
      has an entry).
- [ ] **4a Collecting unpaid** (2027, Rotherham attending): "Club entries (0)", "No entries you
      can see.", then **Your club**: "Not entering yet? + Start an entry for this competition —
      creates a draft for your club; nothing is sent until you request sign-off."
  - [ ] The link opens `/competitions/external-entries?start={id}`: Start an entry opens with
        **4a Collecting unpaid** picked and listed first, Club locked to Leeds.
  - [ ] Cancel: the modal closes and the URL drops to `/competitions/external-entries`. Refresh
        doesn't reopen it.
- [ ] A finished competition with no Leeds entry (e.g. Garstang, 2026): no "Your club".
- [ ] An NWG-run competition: "NWG-run competition. Details and pricing will live on the NWG
      Competitions page (coming soon)." (or "Club Competitions" for a club-run one). No
      Club entries section.

### Overview links
- [ ] Summary "1 overdue" link (on either year) → overview on the **Overdue** tile, card title
      "Overdue". The overview isn't limited to a year, so it lists **2 rows: #21 and #1**.
      Clicking any tile drops `?tile=` from the URL.
- [ ] `?tile=signoff` and `?tile=judges` (tiles a Coach doesn't have) and `?tile=bogus`: ignored,
      card title "Entries".
- [ ] `?start=not-a-uuid`, `?start=` an NWG-run event's id, `?start=` a past external event's id:
      no modal, no error.

### Dashboard card
- [ ] At the **top** of the sidebar, above What's new: "Competitions needing action" with "All".
- [ ] **3 rows**, in this order:
  1. red · "4c Late markers · Leeds" · "Ready for PO — email Finance — was due by 10 Nov"
  2. amber · "4a Not entered · Leeds" · "Not yet entered with organiser — entry deadline 12 Dec"
  3. amber · "4a Draft due soon · Leeds" · "Sign-off not requested — PO due by 14 Dec"
- [ ] No row for #1 (waiting on HOG) or #14 (waiting on nobody).
- [ ] Each row opens its entry page. No "+ N more".
- [ ] **Hides when empty** (do this last, §7).

## 4. Club Head Coach based at Leeds (only with a test CHC)

- [ ] Calendar: same as Coach.
- [ ] Dashboard card: **4 rows**: #21 (red, 10 Nov), **#1 red "4a Sign-off overdue · Leeds" ·
      "Parent prices to confirm"**, then #9, #2 as for Coach.

## 5. Head of Gymnastics (Head Office)

### Calendar
- [ ] 2026: dots in every column: #11 red, #21 red, #12 amber, #14 amber, #17/#18/#19 grey.
      Summary: **2 overdue · 2 due soon · 0 awaiting my sign-off**.
- [ ] 2027: #1, #4, #7, #10, #13 red; #2, #5, #8, #9 amber; #3, #6 green; #15, #16 grey.
      Summary: **5 overdue · 4 due soon · 1 awaiting my sign-off** (red, links to
      `?tile=signoff`, which shows #1 with the "Awaiting your sign-off" card title).
- [ ] Clicking one club chip (e.g. Rotherham) re-counts the summary for that club: 2027 →
      **2 overdue · 0 due soon · 0 awaiting my sign-off**.
- [ ] Needs attention only: 2026 → 4 competitions (#11, #12, #14, #21); 2027 → 9 (#1, #2, #4, #5,
      #7, #8, #9, #10, #13).
- [ ] Show deadlines, 2027, all clubs (no late markers on this grid): w/c 28 Dec — Leeds "Entry
      deadline Tue 29" (#1) and "Organiser payment Tue 29" (#9); w/c 4 Jan — Rotherham and Coventry
      "Entry deadline Tue 5" (#4, #5), Wolverhampton "PO due Sun 10" (#6); w/c 11 Jan — Leeds "Entry
      deadline Mon 11" (#2); w/c 18 Jan — Mansfield and Burnley "Entry deadline Mon 18" (#7, #8);
      w/c 1 Feb — Wolverhampton "Entry deadline Sun 7" (#6). Nothing for #3 (no deadline) or for
      #15 / #16 (declined, withdrawn).
- [ ] Show deadlines, 2026: the Leeds markers in §3, plus Coventry (#11) and Wolverhampton (#12):
      "PO due Fri 6" in w/c 2 Nov and "Entry deadline Fri 4" in w/c 30 Nov, **not** late (both are
      entered).

### Panel
- [ ] **4a Sign-off overdue**: as the Coach saw it, plus **Review & sign off** (orange) beside
      "Open Leeds entry →"; both open the entry page. No "Your club" (Head Office).
- [ ] **4a Declined**: grey dot, grey "Declined" pill, muted "Declined 9 Dec", no reasons, no
      gymnast line.
- [ ] **4a Withdrawn**: same, "Withdrawn 9 Dec".
- [ ] No competition ever shows "Your club" (Head Office has no own site).

### Dashboard card
- [ ] **3 rows**:
  1. red · "4a Sign-off overdue · Leeds" · "Awaiting your sign-off · Parent prices to confirm"
  2. amber · "4a Judge pending · Wolverhampton" · "Judge to approve"
  3. grey · "4a Old competition · Burnley" · "Gymnast details due for removal" → opens the
     overview (removal card)
- [ ] Garstang (due 8 Mar 2027) and Aspire (due 17 Jan 2027) are **not** rows: not due yet.

## 6. Other titles

### Regional General Manager (Head Office)
- [ ] Calendar dots and summary as HOG, but **no** "awaiting my sign-off" part and no "Review &
      sign off" link. No "Your club".
- [ ] Dashboard card: **2 rows**: amber "4a Judge pending · Wolverhampton" · "Judge to approve";
      grey "4a Old competition · Burnley" · "Gymnast details due for removal".

### Head of Operations (Head Office)
- [ ] Calendar dots on every site, summary without the sign-off part. No "Your club".
- [ ] **No dashboard card** at all (What's new is first in the sidebar).

### Everyone
- [ ] Both Competitions nav items are still greyed.
- [ ] `?start={id}` as HOO opens the modal with the competition picked and "Choose a club…".

## 7. Card hides when empty (Coach, last)

Changes seed data; do it after everything else.
- [ ] #21: tick "I've emailed the PO request" (→ PO requested, waiting on Finance).
- [ ] #9: **Mark entered** (→ waiting on nobody).
- [ ] #2: **Delete draft**.
- [ ] Dashboard: the card is gone; What's new is first in the sidebar.

## 8. Cross-check (single paste, SQL Editor, read-only)

One row per seed entry with what health depends on. `po_due` = entry deadline − 28;
`grid_years` = the calendar years whose grid shows the competition; `removal_due` = end date +
12 months (finished entries only).

```sql
select
  e.title,
  s.name as club,
  en.status,
  e.start_date,
  e.end_date,
  coalesce((select string_agg(y::text, ', ' order by y) from generate_series(2025, 2028) y
             where e.start_date <= date_trunc('week', make_date(y, 12, 31))::date + 6
               and e.end_date >= date_trunc('week', make_date(y, 1, 1))::date), '—') as grid_years,
  d.entry_deadline,
  d.entry_deadline - 28 as po_due,
  d.organiser_payment_deadline as payment_deadline,
  en.late_notice_acknowledged as late_ack,
  en.pricing_confirmed_at is not null as priced,
  (en.po_requested_at at time zone 'Europe/London')::date as po_requested,
  en.organiser_paid_at is not null as organiser_paid,
  en.judges_required,
  (select count(*) from public.comp_entry_staff st where st.entry_id = en.id and st.staff_role = 'judge') as judges,
  (select count(*) from public.comp_entry_staff st where st.entry_id = en.id and st.staff_role = 'judge'
     and st.judge_approved_at is null) as judges_pending,
  (select count(*) from public.comp_entry_staff st where st.entry_id = en.id and st.staff_role = 'coach') as coaches,
  (select count(*) from public.comp_entry_fee_levels fl where fl.entry_id = en.id) as fee_levels,
  (select count(*) from public.comp_entry_gymnasts g where g.entry_id = en.id and not g.withdrawn) as gymnasts,
  (select count(*) from public.comp_entry_gymnasts g where g.entry_id = en.id and not g.withdrawn
     and not (g.paid and g.marked_paid_bars)) as unpaid,
  (select count(*) from public.comp_entry_gymnasts g where g.entry_id = en.id and not g.withdrawn
     and g.fee_level_id is null) as no_level,
  case when en.status in ('completed', 'declined', 'withdrawn')
       then (e.end_date + interval '12 months')::date end as removal_due,
  en.data_removed_at is not null as data_removed
from public.comp_entries en
join public.comp_events e on e.id = en.event_id
join public.rota_sites s on s.id = en.site_id
left join public.comp_external_details d on d.event_id = e.id
where e.notes like '[TEST SEED]%'
order by e.start_date, s.name;
```

Expect 21 rows (20 from 4a, #21 from 4c), fewer if a 4a `NOTICE` skipped an event.

## 9. Clean-up

Run the 4a clean-up (`competitions-4a-test-plan.md` §4). #21's event carries the
`[TEST SEED] 4a` note, so it goes with the 4a events. Log rows stay until the go-live purge
(plan §11, Q12).
