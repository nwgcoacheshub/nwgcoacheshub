# Competitions Phase 4b-i: entry page and direct edits, test plan

Written 2026-12-07. Covers `/competitions/external-entries/[entryId]`: the full entry page
and its **direct table writes** (RLS enforces every one). Stage actions (request sign-off,
sign off, decline, confirm prices, PO steps, entered, organiser paid, complete, withdraw
entry, approve judge, undos), the Finance prompt, the activity timeline and data removal are
**4b-ii** and are not on the page yet.

## 0. Automated checks

```
npm run check:health   → 122 passed, 0 failed  (116 from 4a + 6 new money parsing cases)
npx tsc --noEmit       → no output, exit 0
npm run lint           → no problems, exit 0
npm run build          → exit 0
```

## 1. Data

Use the **4a seed** (`competitions-4a-test-plan.md` §1), pasted on the day you test. If it's
already in from an earlier day, re-paste it after the 4a clean-up so the dates line up. As in the
live 4a run, #17 is "Notts Open" (Mansfield) and #19 is "Yorkshire Regional Preparation
Grades" (Rotherham). Neither is used below.

Entries used:

| # | Competition | Club | Stage | Used for |
|---|---|---|---|---|
| 2 | 4a Draft due soon | Leeds | draft | Co-ordinator: every direct edit, delete in draft |
| 1 | 4a Sign-off overdue | Leeds | awaiting_signoff | Co-ordinator: Withdraw instead of Delete; ticks locked |
| 9 | 4a Not entered | Leeds | po_received | Co-ordinator: lock checks; ticks work |
| 4 | 4a Collecting unpaid | Rotherham | collecting | HOG: Paid popup, competition details, forced stale write |
| 6 | 4a Ready on track | Wolverhampton | collecting (priced) | HOG: a price edit clears the confirmation |
| 7 | 4a PO number overdue | Mansfield | po_request_sent | HOG: lock checks on a po_request_sent entry |
| 12 | 4a Judge pending | Wolverhampton | entered | HOG: pending judge, no 🔒 approval line |

Test gymnast names below ("Test 4b A" …) are fictional. Don't enter real children's names.

## 2. Co-ordinator: Coach based at Leeds (Lead Coach: same)

### Page
- [ ] Open #2 from the overview. Breadcrumb, Leeds pill, type pill, title, date line, "View on
      calendar", status box (dot, **Draft**, Waiting on: Co-ordinator).
- [ ] Stepper: Draft is current. Under it, "Created" (the seed has no creator).
- [ ] Health card matches the overview row for #2: the same reason line and the same
      missing items (No fee levels, No gymnasts, Parent prices not confirmed, No coaches).
- [ ] Key dates: Competition, Entry deadline (T+33), Organiser payment "—", PO due by (T+5),
      Collect payments by (T+5), PO number "—".
- [ ] Money: all £0.00.
- [ ] Gymnasts: "🔒 Payment ticks unlock after sign-off". No "Confirm parent prices" button
      anywhere. Pricing shows "Parent prices aren't confirmed yet…".
- [ ] Narrow the window to phone width: one column, and the gymnast and pricing tables scroll
      sideways inside their cards. Nothing spills off the page.

### Pricing (#2)
- [ ] Add fee level **Opal £24**, then **Diamond 28**. Parent prices £28.80 and £33.60.
- [ ] Add extra **T-shirt £10** (parent price column £10.00, not uplifted).
- [ ] Add another "opal": "There's already a fee level called that."
- [ ] Fee "abc": "Enter an amount in pounds, e.g. 24 or 24.50." Nothing saved.
- [ ] Uplift **17.5**, Save uplift: header "Organiser fee + 17.5% uplift"; Opal £28.20,
      Diamond £32.90.

### Gymnasts (#2)
- [ ] + Add gymnast, blank name: "Enter the gymnast's name." Blank DOB: "Enter the gymnast's
      date of birth."
- [ ] Add **Test 4b A**, 1 Mar 2015, Opal, T-shirt ticked. Row shows 01/03/2015, Opal, ✓,
      £38.20.
- [ ] Add **Test 4b B**, Diamond, no extras (£32.90). Add **Test 4b C**, no fee level: the
      fee level reads "Not set" in red, and Health gains "Fee level not set for 1 gymnast".
- [ ] Row actions in draft are **Edit · Delete** (no Withdraw). Delete Test 4b C → gone.
- [ ] Edit Test 4b B: add a note, save. Totals row: £71.10 expected, £0.00 collected. Money
      card: Expected £71.10, Organiser fees (2 × level fee) − £52.00, Net £19.10.
- [ ] Pricing: Opal and Diamond Delete buttons are **disabled** (in use, hover says why).
      T-shirt Delete disabled too.
- [ ] Payment ticks disabled.

### Staff (#2)
- [ ] + Add coach: the list loads (Leeds people first, "Name · Site"), search narrows it.
      Pick a Leeds coach, transport **Carpool**, Add. Shows with initials, site, Carpool.
- [ ] + Add judge: the coach just added is not offered. Pick anyone. Shows amber **Pending
      approval** and "🔒 Judges are approved by an RGM or the Head of Gymnastics."
- [ ] Change the judge's transport to Own car: saves.
- [ ] Judges required **1**, Save: header "Judges required: 1". Try 25: "Judges required must
      be between 0 and 20."
- [ ] Remove the judge, then add them back (pending again).

### Notes and deadlines (#2)
- [ ] Entry notes: type "4b-i test note", Save notes.
- [ ] Key dates › Edit: the amber "Changes apply to every club entering" note and "Changes this
      deadline for every club entering." Set the organiser payment deadline = the entry
      deadline, Save. Key dates shows it.
- [ ] In the same modal, the name, type, dates, venue and organiser are **disabled** with
      "🔒 Only the Head of Gymnastics, Head of Operations or a Regional GM can change…".
- [ ] Back on the overview, #2's row has fewer missing items (fee levels, gymnasts, coaches
      done).

### After sign-off requested (#1, awaiting_signoff)
- [ ] Gymnast actions are **Edit · Withdraw**; no Delete. "Once sign-off has been requested,
      gymnasts are withdrawn rather than deleted."
- [ ] Withdraw with a blank note: the Withdraw button stays disabled. Cancel.
- [ ] Payment ticks disabled, with the 🔒 line.

### Locked (#9, po_received)
- [ ] 🔒 "Gymnast list locked once the PO request is sent — undo the PO request to change it.
      Withdrawing and payment ticks still work." **+ Add gymnast disabled.**
- [ ] Edit Test Gymnast P1: fee level select and extras disabled, with the 🔒 line. Name, DOB and
      notes are editable. Save a note change: saves.
- [ ] Pricing: + Add fee level / + Add extra disabled, Delete disabled, the 🔒 line. Edit "Test
      level": the fee box is disabled, the name can still be changed.
- [ ] Withdraw **Test Gymnast P1**, note "4b-i withdraw test": the row is struck through with
      "Withdrawn — 4b-i withdraw test"; totals drop by £28.80. **Reinstate is disabled.**
- [ ] Payment ticks **enabled**: untick and re-tick "Marked paid on BARS" on P2.

### Access
- [ ] Paste #7's URL (copy the id from the HOG session): **404**.
- [ ] Network tab on #2: gymnast names appear only in this page's own responses, never in
      a URL or query string, and nothing is written to the browser console.

## 3. Head of Gymnastics

- [ ] Opens every site's entry; every edit above works at any site (`all_sites_scope`).
- [ ] **#4 Paid popup.** Tick Paid on Test Gymnast U1: amount defaults to **28.80**, date to
      today. Credit **6** → amount becomes **22.80**. Save: Amount £22.80, Credit £6.00, date.
      Click the £22.80 to correct it; Cancel. Money: "(+ £6.00 BARS credit used)".
- [ ] Untick Paid on U1 → confirm → amount, credit and date cleared. Tick it again with credit
      6 (amount 22.80) so the SQL check below finds it.
- [ ] "Tick debt added for all" appears only when someone's debt isn't ticked.
- [ ] **#4 competition details.** Key dates › Edit: every field enabled. Venue **4b-i Test
      Venue**, Save. The header line shows it.
- [ ] **#6 price confirmation clears.** Pricing shows "✓ Parent prices confirmed". Edit "Test
      level" fee to 25 → Save → a confirm dialog warns the confirmation will be cleared → OK.
      The card now shows "Parent prices aren't confirmed yet", Health/overview gain "Parent
      prices not confirmed". Set it back to 24 (no dialog now).
- [ ] **#12:** the judge shows Pending approval with **no** 🔒 line (HOG holds
      `approve_judges`). There's no Approve button yet (4b-ii).
- [ ] No "Confirm parent prices" button anywhere (4b-ii).

### Lock checks on a po_request_sent entry (#7, Mansfield)
- [ ] Status box: PO requested, Waiting on: Finance (PO number). Stepper: PO request current.
- [ ] + Add gymnast disabled; Edit gymnast has the fee level and extras disabled; Reinstate
      disabled on any withdrawn row; the 🔒 line shows.
- [ ] Pricing: add, delete and fee changes disabled. Rename "Test level" → **Test level A**:
      saves (labels aren't locked).
- [ ] Withdraw Test Gymnast P1 with a note: works.
- [ ] Payment ticks work.

### Forced stale write (#4)
1. [ ] Open #4, click + Add gymnast, type "Test 4b stale", any DOB. **Don't save.**
2. [ ] In the SQL Editor: `update public.comp_entries set status = 'po_request_sent' where id =
       (select en.id from public.comp_entries en join public.comp_events e on e.id = en.event_id
       where e.title = '4a Collecting unpaid');`
3. [ ] Back in the modal, Add gymnast → the error reads exactly "The gymnast list is locked
       once the PO request is sent — undo the PO request to change it". The page refreshes and
       now shows the locks.
4. [ ] Put it back: the same update with `status = 'collecting'`.

## 4. Other titles

- **Club Head Coach:** same as the Co-ordinator. Confirm prices is 4b-ii, so nothing extra to
  test here. (Still no active test CHC; record as untested.)
- **RGM / HOO:** edit any site's entry, and the competition details (`manage_comp_events`).
  RGM sees no 🔒 judge line (holds `approve_judges`); HOO does.
- **Read-only view:** every title that can read an entry can also edit it (a Coach reads only
  their own site; the full-access titles edit everywhere), so the read-only layout (no row
  actions, disabled ticks) isn't reachable with today's capabilities. It's there for safety.
- **Deactivated mid-session (optional):** with #2 open, deactivate the test account in another
  browser, then Save notes: "You don't have permission to make this change." or "Nothing was
  saved…". No raw database text.

## 5. Confirm the edits landed (single paste, SQL Editor)

Read-only. Run after §2 and §3. Every row should read `true` in `pass`.

```sql
with en as (
  select en.id, e.title, en.status, en.uplift_pct, en.judges_required, en.notes,
         en.pricing_confirmed_at, e.venue, d.entry_deadline, d.organiser_payment_deadline
  from public.comp_entries en
  join public.comp_events e on e.id = en.event_id
  left join public.comp_external_details d on d.event_id = e.id
  where e.notes like '[TEST SEED]%'
),
e2 as (select * from en where title = '4a Draft due soon'),
e4 as (select * from en where title = '4a Collecting unpaid'),
e6 as (select * from en where title = '4a Ready on track'),
e7 as (select * from en where title = '4a PO number overdue'),
e9 as (select * from en where title = '4a Not entered'),
checks (n, what, expected, actual) as (
  select 1, '#2 fee levels', 'Diamond 28.00, Opal 24.00',
    (select string_agg(f.label || ' ' || f.organiser_fee, ', ' order by f.label)
       from public.comp_entry_fee_levels f join e2 on f.entry_id = e2.id)
  union all select 2, '#2 extras', 'T-shirt 10.00',
    (select string_agg(x.label || ' ' || x.price, ', ') from public.comp_entry_extras x join e2 on x.entry_id = e2.id)
  union all select 3, '#2 uplift', '17.50', (select uplift_pct::text from e2)
  union all select 4, '#2 gymnasts (C deleted)', '2',
    (select count(*)::text from public.comp_entry_gymnasts g join e2 on g.entry_id = e2.id)
  union all select 5, '#2 gymnasts with a fee level', '2',
    (select count(*)::text from public.comp_entry_gymnasts g join e2 on g.entry_id = e2.id where g.fee_level_id is not null)
  union all select 6, '#2 gymnast extras ticked', '1',
    (select count(*)::text from public.comp_entry_gymnast_extras ge join e2 on ge.entry_id = e2.id)
  union all select 7, '#2 staff', 'coach carpool; judge pending',
    (select string_agg(s.staff_role || ' ' || case when s.staff_role = 'coach' then coalesce(s.transport, '-')
                                                   when s.judge_approved_at is null then 'pending' else 'approved' end,
                       '; ' order by s.staff_role)
       from public.comp_entry_staff s join e2 on s.entry_id = e2.id)
  union all select 8, '#2 judges required', '1', (select judges_required::text from e2)
  union all select 9, '#2 entry notes saved', 'true', (select (notes is not null)::text from e2)
  union all select 10, '#2 payment deadline = entry deadline', 'true',
    (select (organiser_payment_deadline = entry_deadline)::text from e2)
  union all select 11, '#9 gymnasts (none added or deleted)', '3',
    (select count(*)::text from public.comp_entry_gymnasts g join e9 on g.entry_id = e9.id)
  union all select 12, '#9 withdrawn with a note', '1',
    (select count(*)::text from public.comp_entry_gymnasts g join e9 on g.entry_id = e9.id
      where g.withdrawn and g.withdrawn_note is not null)
  union all select 13, '#4 paid £22.80 with £6.00 credit', '1',
    (select count(*)::text from public.comp_entry_gymnasts g join e4 on g.entry_id = e4.id
      where g.paid and g.amount_paid = 22.80 and g.credit_used = 6.00 and g.paid_date is not null)
  union all select 14, '#4 venue', '4b-i Test Venue', (select venue from e4)
  union all select 15, '#4 status restored after stale test', 'collecting', (select status from e4)
  union all select 16, '#4 stale gymnast not added', '4',
    (select count(*)::text from public.comp_entry_gymnasts g join e4 on g.entry_id = e4.id)
  union all select 17, '#6 price confirmation cleared', 'true', (select (pricing_confirmed_at is null)::text from e6)
  union all select 18, '#6 fee back to 24.00', 'Test level 24.00',
    (select string_agg(f.label || ' ' || f.organiser_fee, ', ') from public.comp_entry_fee_levels f join e6 on f.entry_id = e6.id)
  union all select 19, '#7 renamed level, fee unchanged', 'Test level A 24.00',
    (select string_agg(f.label || ' ' || f.organiser_fee, ', ') from public.comp_entry_fee_levels f join e7 on f.entry_id = e7.id)
  union all select 20, '#7 withdrawn with a note; still 3 gymnasts', '1 of 3',
    (select count(*) filter (where g.withdrawn and g.withdrawn_note is not null) || ' of ' || count(*)
       from public.comp_entry_gymnasts g join e7 on g.entry_id = e7.id)
  union all select 21, '#2 edits logged with a signed-in actor', 'true',
    (select (count(*) > 0)::text from public.comp_activity_log l join e2 on l.entry_id = e2.id where l.actor_id is not null)
  union all select 22, 'No gymnast name or DOB values in the log', '0',
    (select count(*)::text from public.comp_activity_log l
      where l.table_name = 'comp_entry_gymnasts' and (l.changes ? 'full_name' or l.changes ? 'dob'))
)
select n, what, expected, coalesce(actual, '(none)') as actual, coalesce(actual = expected, false) as pass
from checks
order by n;
```

## 6. Clean-up

The 4a clean-up (`competitions-4a-test-plan.md` §4) removes everything above: the test
gymnasts, levels, extras and staff cascade with their seed entries, and #4's venue change goes
with its 4a event.
