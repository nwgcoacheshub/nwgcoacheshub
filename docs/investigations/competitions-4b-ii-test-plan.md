# Competitions Phase 4b-ii: stage actions, Finance prompt, activity and data removal, test plan

Written 2026-12-08. Covers what 4b-ii added to `/competitions/external-entries/[entryId]` and the
overview:
- the **next-step card** for every stage, wired to the 0033 RPCs: request sign-off / resubmit,
  sign off (with the late-notice acknowledgement), decline, PO request sent, record and correct
  the PO number, entered, organiser paid, complete, and the 3 undos
- **Confirm parent prices** (Pricing) and **Approve** (Staff)
- the **uplift lock** from the PO request onward (0037)
- **Withdraw entry** and **Delete draft** (under the next-step card)
- the **Finance prompt** (copy, pre-filled email, "I've emailed the PO request" tick)
- the **Activity** card
- **Remove gymnast details** (entry page and the overview's removal card)

**Both Competitions nav items stay greyed** until the go-live clean-up. Open the pages by typed
URL.

**Run 2026-12-08 (as Head of Gymnastics, driven in the browser):** §2 A–D all returned the exact messages. §3/§4 walked as HOG: #2 draft → completed with all 3 undos, PO correction, bulk tick, self-approval, uplift lock; 2 of 3 stale-page messages (delete-both-gymnasts skipped); #1 decline, resubmit, late sign-off, LATE NOTICE summary; #12 approve; #14 complete; #9 withdraw; #20 removal; #18 disabled; Delete draft. §6: all 23 passed (after fixing a DISTINCT/ORDER BY bug in row 5). Not tested: Coach, Lead Coach, RGM, HOO and CHC views (no test accounts), http LAN copy fallback, mailto.

## 0. Automated checks

```
npm run check:health   → 122 passed, 0 failed
npx tsc --noEmit       → no output, exit 0
npm run lint           → no problems, exit 0
npm run build          → exit 0
```

## 1. Data

Run the **4a clean-up** (`competitions-4a-test-plan.md` §4), then paste the **4a seed** (§1) on
the day you test. The seed's dates are relative to the paste day. As in the live 4a run, #17 is
"Notts Open" (Mansfield, completed) and #19 is "Yorkshire Regional Preparation Grades"
(Rotherham, declined).

| # | Competition | Club | Seeded stage | Used for |
|---|---|---|---|---|
| 2 | 4a Draft due soon | Leeds | draft (deadline T+33, nothing added) | **The full walk** draft → completed, all 3 undos, PO correction, bulk tick, self-approval |
| 1 | 4a Sign-off overdue | Leeds | awaiting_signoff (deadline T+20, 6 gymnasts, unpriced) | Decline, resubmit, **late** sign-off, Finance prompt with LATE NOTICE |
| 9 | 4a Not entered | Leeds | po_received | Stale-page `55000`, Withdraw entry |
| 14 | Doncaster Floor and Vault | Leeds | entered, ended 7 Nov | H9 amber, Mark completed |
| 12 | 4a Judge pending | Wolverhampton | entered, 1 pending judge | Approve judge (HOG) |
| 11 | 4a Judges short | Coventry | entered, no judge | Approve judge (RGM); event for Delete draft |
| 4 | 4a Collecting unpaid | Rotherham | collecting | HOO co-ordinator actions, gymnast withdrawal note |
| 20 | 4a Old competition | Burnley | completed, 13 months ago, 12 gymnasts | Gymnast data removal |
| 18 | Garstang Prep/Devel Grades | Burnley | completed, ended 8 Mar 2026 | Removal not due yet (due 8 Mar 2027) |

**Markers.** Type these exactly where the steps say. They're fictional and unique, so the §6 paste
can search the log for them as text.

| What | Value |
|---|---|
| Gymnast names (#2) | `Test 4b-ii A`, `Test 4b-ii B` |
| DOBs (#2) | `12/04/2016`, `30/09/2016` |
| Gymnast note (#2, A) | `PII-GYM-NOTE fictional` |
| Entry notes (#2) | `PII-ENTRY-NOTE fictional` |
| Decline reason (#1) | `PII-DECLINE-NOTE fictional` |
| Withdraw entry reason (#9) | `PII-WITHDRAW-ENTRY fictional` |
| Gymnast withdrawal note (#4) | `PII-WITHDRAW-GYM fictional` |
| PO numbers (#2) | `TEST-4BII-0001`, corrected to `TEST-4BII-0002` |

## 2. Error codes from the RPCs (SQL Editor, before §3)

Run these **first**: the decline check needs #1 still awaiting sign-off. Each paste signs in as a
real account inside a transaction and rolls back, so nothing changes. **Each one should end in an
error** with exactly the message shown. The editor runs as `postgres`; `set local role
authenticated` plus the JWT claim make `auth.uid()` that person, as the app does.

**A. `42501`, RGM signing off** (skip if there's no active RGM):
```sql
begin;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select id from public.profiles where active and job_title = 'Regional General Manager' order by created_at limit 1))::text, true);
set local role authenticated;
select public.comp_entry_sign_off(
  (select en.id from public.comp_entries en join public.comp_events e on e.id = en.event_id
   where e.title = '4a Sign-off overdue'), true);
rollback;
```
Expect: `Your job title does not have permission to sign off competition entries`.

**B. `P0002`, entry not found** (as the Head of Gymnastics):
```sql
begin;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select id from public.profiles where active and job_title = 'Head of Gymnastics' order by created_at limit 1))::text, true);
set local role authenticated;
select public.comp_entry_complete('00000000-0000-0000-0000-000000000000');
rollback;
```
Expect: `Competition entry not found`.

**C. `22023`, decline with a blank reason** (Head of Gymnastics, #1 still awaiting sign-off):
```sql
begin;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select id from public.profiles where active and job_title = 'Head of Gymnastics' order by created_at limit 1))::text, true);
set local role authenticated;
select public.comp_entry_decline(
  (select en.id from public.comp_entries en join public.comp_events e on e.id = en.event_id
   where e.title = '4a Sign-off overdue'), '   ');
rollback;
```
Expect: `A note is required to decline an entry`.

**D. `55000`, removal under 12 months** (Head of Gymnastics, #18 Garstang):
```sql
begin;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select id from public.profiles where active and job_title = 'Head of Gymnastics' order by created_at limit 1))::text, true);
set local role authenticated;
select public.comp_entry_remove_gymnast_data(
  (select en.id from public.comp_entries en join public.comp_events e on e.id = en.event_id
   where e.title = 'Garstang Prep/Devel Grades'));
rollback;
```
Expect: `Gymnast details can only be removed 12 months after the competition`.

In the app, every one of these messages goes through `compErrorMessage()` unchanged. §3–§5 check
that on screen with stale-page writes.

## 3. Coach based at Leeds (Lead Coach: same)

### #2 the full walk: draft
- [ ] Next step: orange card "Next step: request sign-off · Anyone at Leeds". The red box reads
      "Before you can request sign-off: add at least one gymnast." **Request sign-off is
      disabled**, with "Disabled until the missing items are fixed".
- [ ] Pricing: add fee level **Opal £24**. Gymnasts: add `Test 4b-ii A` (DOB 12/04/2016, Opal,
      note `PII-GYM-NOTE fictional`) and `Test 4b-ii B` (30/09/2016, Opal). The red box
      disappears and the button enables.
- [ ] Staff: add yourself as **coach**. Add **Jamie Harrison** (or whoever holds Head of
      Gymnastics) as **judge**: it shows "Pending approval", and you see the 🔒 "Judges are approved
      by an RGM or the Head of Gymnastics."
- [ ] Entry notes: `PII-ENTRY-NOTE fictional` → Save notes.
- [ ] **Stale page, three RPC messages.** Open #2 in a second tab (tab B). In each case, do the
      change in tab B, then click **Request sign-off** in tab A **without refreshing**. Tab A shows
      the message word for word and refreshes; put the change back in tab B before the next one.
  - [ ] Tab B: Edit `Test 4b-ii A` and set its fee level to blank → tab A: "Every gymnast needs a
        fee level before sign-off". Put A back on Opal.
  - [ ] Tab B: Key dates › Edit, clear the entry deadline → tab A: "Set the competition's entry
        deadline before sign-off". Set it back to the same date (T+33).
  - [ ] Tab B: delete both gymnasts → tab A: "Add at least one gymnast before sign-off". Re-add
        `Test 4b-ii A` (with its note and DOB) and `Test 4b-ii B`, both Opal.
- [ ] **Request sign-off** → status box: Awaiting sign-off (red pill), Waiting on: HOG.
- [ ] Now the red-bordered 🔒 card: "Awaiting sign-off from Head of Gymnastics · Requested by {you}
      · {today}". It ends "You can still edit gymnasts and staff." No Sign off / Decline buttons.
- [ ] **Withdraw entry** (red, under the card) is offered; **Delete draft** is gone.

### #2 after HOG sign-off (§4)
- [ ] Next step: "Next step: collect parent payments". It shows "0 of 2 paid and marked on BARS",
      a progress bar and a red box: "Unpaid: Test 4b-ii A, Test 4b-ii B · Debt not added on BARS:
      Test 4b-ii A, Test 4b-ii B".
- [ ] **Tick debt added for all** (one click). Mark both Paid (£28.80 each) and Marked on BARS.
      The card changes to **"Next step: email Finance for a PO"**. Stage pill: Ready for PO.
- [ ] Finance prompt, before prices are confirmed: the "I've emailed the PO request to Finance
      (Luke & Karnika)" tick is **disabled**, with "🔒 Parent prices must be confirmed before the PO
      request is sent…". Pricing shows "🔒 Parent prices must be confirmed by the Club Head Coach or
      Head of Gymnastics before you tell parents." (no Confirm button for a Coach).
- [ ] The summary reads, line by line:
      ```
      Competition Entry Payment – PO Request
      Club: Leeds
      Competition: 4a Draft due soon
      Competition date: {T+45}
      Entry deadline: {T+33}
      Payment deadline: not set
      Estimated total entry cost: £48.00
      Number of gymnasts to be entered: 2
      All entry fees collected and marked paid on BARS: Yes (2/2)
      HOG sign-off: {HOG name}, {today, e.g. 8 Dec 2026}
      Signed: {your name}
      ```
      No LATE NOTICE line (signed off on time).
- [ ] **📋 Copy summary** on the HTTPS site: "Summary copied" for 2 seconds; paste it into a text
      editor and check it matches.
- [ ] Open the dev server on an **http LAN address** (e.g. `http://192.168.x.x:3000`): Copy
      selects the summary and says "Text selected. Press Ctrl+C / ⌘C to copy".
- [ ] **✉️ Open pre-filled email**: the mail app opens to luke@nilewilsongymnastics.com and
      karnika@nwga.co.uk, subject "Competition Entry Payment – PO Request – Leeds – 4a Draft due
      soon", body = the summary with line breaks. **Don't send it.**

### #2 after HOG confirms prices (§4)
- [ ] The tick enables. Tick it → "Next step: record the PO number · Emailed to Finance {today}".
      Stage PO requested, Waiting on: Finance (PO number).
- [ ] Pricing: add/delete fee levels, fee edits, **the uplift box and Save uplift are disabled**. The
      🔒 line reads "Fee levels, extras and the uplift are locked once the PO request is sent — undo
      the PO request to change them. Names can still be corrected."
- [ ] **Undo PO request** → confirm → back to Ready for PO, locks lifted, tick unticked.
- [ ] Tick it again. Enter `TEST-4BII-0001` → **Save PO number** → "Next step: enter and pay the
      organiser · TEST-4BII-0001 · Entry deadline {T+33}". Key dates shows the PO number.
- [ ] **Edit** next to the PO number → `TEST-4BII-0002` → Save.
- [ ] Tick **Entered with organiser** → "Ready for competition day · {start date}". **Mark
      completed is disabled**, "Available from {T+45}".
- [ ] Untick Entered → confirm → back to po_received (undo entered). Tick it again.
- [ ] Tick **Organiser paid (£48.00)**; untick → confirm (undo organiser paid); tick it again. "✓
      Entered · organiser paid" shows.
- [ ] After HOG moves the competition date to yesterday (§4): **Mark completed** enables → click it
      → grey card "Completed · {you} · {today}", the TOIL/Zelt reminder, and "Gymnast details due
      for removal: {yesterday + 12 months}". No Remove button for a Coach.

### #2 Activity card (after the walk)
Newest first, actor and "{d Mon} {hh:mm}" under each line. Orange dot on the ● lines. These
lines should all be there, in the order you did the steps:
- [ ] ● Marked completed · Competition details changed (start date, end date) · Marked organiser
      paid · Unmarked organiser paid · Marked organiser paid · Marked entered with organiser ·
      Undid 'entered' · ● Marked entered with organiser · Corrected PO number TEST-4BII-0001 →
      TEST-4BII-0002 · ● Recorded PO number TEST-4BII-0001 · ● Marked PO request as emailed to
      Finance · Undid PO request · ● Marked PO request as emailed to Finance · Confirmed parent
      prices (20% uplift) · Marked paid on BARS / Marked paid: … £28.80 lines · **"Ticked debt
      added on BARS for 2 gymnasts"** (one line, not two) · Approved judge {HOG name} · ●
      Signed off competition request · ● Requested sign-off · Added / Removed gymnasts from the
      stale tests · Set entry deadline / Changed entry deadline … (shared with every club) ·
      Edited entry notes · Added judge … (pending approval) · Added coach … · Added Test 4b-ii A …
      · Added fee level Opal £24.00.
- [ ] The oldest line is "System" (the seed ran as postgres): "Created entry for a new
      competition" (the seed's event, club and entry inserts, grouped as one request).
- [ ] **No line contains** `PII-GYM-NOTE`, `PII-ENTRY-NOTE` or a DOB. The gymnast-note edit reads
      "Added Test 4b-ii A" (on insert) or "Edited a gymnast note"; entry notes read "Edited entry
      notes".
- [ ] The footnote: "Read-only. Gymnast names are looked up live, not stored in the log, so they
      disappear when gymnast details are removed."
- [ ] Network tab: the browser makes **no** request to `comp_activity_log` (it's read on the
      server). The names you see come from the current gymnast rows.

### Other Coach checks
- [ ] **#1 after HOG declines (§4):** grey card "Declined — change and resubmit · Declined by {HOG}
      · {today}", "Reason: PII-DECLINE-NOTE fictional", **Resubmit for sign-off** → Awaiting
      sign-off again.
- [ ] **#1 after late sign-off and pricing (§4):** Tick debt added for all, mark all 6 paid and on
      BARS → Finance prompt with "⚠ Late notice — mention it in your email (20 days to the entry
      deadline)" and the summary's line "LATE NOTICE: under the 4-week policy standard (2 weeks is
      the absolute minimum) — 20 days to the entry deadline". Health is **amber** "… · HOG
      accepted the late notice", not red. Leave #1 at Ready.
- [ ] **#9 stale-page `55000`:** open #9 in two tabs. Tab A: tick Entered. Tab B (not refreshed):
      tick Entered → "An entry can only be marked as entered once its PO number is recorded".
      Then in tab A untick it (undo) so #9 is back at po_received.
- [ ] **#9 Withdraw entry:** the button opens "Withdraw this entry?" with the "final" text. The
      Withdraw button is disabled until a reason is typed (spaces don't count). Reason
      `PII-WITHDRAW-ENTRY fictional` → grey "Withdrawn · {you} · {today}" card, "Reason: …",
      removal due line. The Withdraw / Delete buttons are gone. Activity: ● "Withdrew entry", no
      reason text.
- [ ] **#14 H9:** before acting, Health shows amber "Competition finished — mark completed". The
      card is "Ready for competition day" with **Mark completed** enabled (the end date has passed)
      → Completed.
- [ ] **Delete draft:** Start an entry (overview) on **4a Judges short** for Leeds → the new draft
      page → **Delete draft** → the dialog says the competition stays → Delete → back on the
      overview, the entry is gone. The calendar's event panel for 4a Judges short lists Coventry
      only (Leeds no longer attending), and the event is still there.
- [ ] No Approve buttons, no Confirm parent prices, no Remove gymnast details anywhere.

## 4. Head of Gymnastics

- [ ] **#2 awaiting sign-off:** red card "Awaiting your sign-off · Requested by {Coach} · {today}".
      No late-notice warning or acknowledgement tick (PO due is T+5). Summary line "2 gymnasts ·
      organiser fees £48.00 · 1 coach · 1 judge (1 pending RGM/HOG approval)". Decline is disabled
      while the reason is blank. **Sign off** → Collecting payments.
- [ ] **#2 Staff:** Approve next to yourself as the pending judge (**self-approval**) → "Approved ·
      {you} {date}".
- [ ] **#2 Pricing (at Ready):** **Confirm parent prices** ("Confirm before telling parents the
      price") → "✓ Parent prices confirmed by {you} · {today}".
- [ ] **#2 Key dates › Edit (at Entered):** set the competition's start and end date to
      **yesterday** → Save (so the Coach can complete it).
- [ ] **#1 decline:** the panel shows "⚠ Late notice — the PO request will be under the 4-week
      policy standard (2 weeks is the absolute minimum) before the {T+20} entry deadline. Signing
      off confirms you accept this." Type `PII-DECLINE-NOTE fictional` under "Reason (required to
      decline)" → Decline → confirm → Declined.
- [ ] **#1 late sign-off (after the Coach resubmits):** Sign off is **disabled** until "I
      acknowledge the late notice" is ticked ("Tick the acknowledgement to sign off"). Tick → Sign
      off → Collecting. Activity: ● "Signed off competition request (late notice acknowledged)",
      ● "Resubmitted for sign-off", ● "Declined" (no reason text).
- [ ] **#1 Pricing:** Confirm parent prices (needed for the Coach's Ready check).
- [ ] **#12:** Approve the pending judge → approved pill. Health loses the judge-pending reason.
- [ ] **#20 removal (entry page):** the grey Completed card shows "Gymnast details due for removal:
      {T − 1 month}" and **Remove gymnast details**. The dialog lists what's blanked and kept; the
      button stays disabled until `REMOVE` is typed. Remove → "Gymnast details removed by {you} ·
      {today}". Gymnasts read **Gymnast 1 … Gymnast 12**, DOBs "—", the table is read-only, the
      Entry notes card is gone, and fee levels and payment ticks are unchanged. Activity: ● "Removed
      gymnast details (12 gymnasts)".
- [ ] **#18 (entry page):** the button reads "Remove gymnast details (from 8 Mar 2027)" and is
      disabled.

## 5. Other titles

### Regional General Manager
- [ ] No Sign off / Decline controls on #1 or #2 (the 🔒 awaiting card instead). §2 A gives the
      `42501` message for a hand-made call.
- [ ] **#11:** Staff › + Add judge (anyone) → **Approve** shows for you → approve it.
- [ ] No Confirm parent prices (RGM doesn't hold `confirm_comp_pricing`).
- [ ] **Overview removal card:** each row now has a button. Before HOG removes #20, open the
      overview in a second tab. #18 Garstang reads "Remove gymnast details (from Mon 8 Mar 2027)",
      disabled. **After** HOG has removed #20, click Remove on #20 in the stale tab, type `REMOVE`
      → "Gymnast details have already been removed from this entry". After refresh #20 is no
      longer listed.

### Head of Operations
- [ ] Full co-ordinator actions at any site. On **#4** (Rotherham): Withdraw `Test Gymnast U2` with
      the note `PII-WITHDRAW-GYM fictional`; tick debt / paid / BARS works.
- [ ] No Sign off, no Approve, no Confirm parent prices, no Remove gymnast details, no removal card.
      The 🔒 judge line shows where a judge is pending.

### Club Head Coach
- [ ] Only with a test CHC at Leeds (don't retitle a real person): Confirm parent prices on a Leeds
      entry, then the Coach's PO-sent tick works. Otherwise record as **untested**.

### Everyone
- [ ] Both Competitions nav items are still greyed.

## 6. Confirm the walk landed and no PII is in the log (single paste, SQL Editor)

Read-only. Run after §3–§5. Every row should read `true` in `pass`. Rows 17–23 search the whole
`comp_activity_log`, not only the test entries.

```sql
with en as (
  select en.*, e.title
  from public.comp_entries en
  join public.comp_events e on e.id = en.event_id
  where e.notes like '[TEST SEED]%'
),
e1 as (select * from en where title = '4a Sign-off overdue'),
e2 as (select * from en where title = '4a Draft due soon'),
e9 as (select * from en where title = '4a Not entered'),
e12 as (select * from en where title = '4a Judge pending'),
e14 as (select * from en where title = 'Doncaster Floor and Vault'),
e20 as (select * from en where title = '4a Old competition'),
lg as (select l.*, l.changes::text as t from public.comp_activity_log l),
checks (n, what, expected, actual) as (
  select 1, '#2 status', 'completed', (select status from e2)
  union all select 2, '#2 every step has who and when', 'true',
    (select (signoff_requested_by is not null and signoff_requested_at is not null
         and signed_off_by is not null and signed_off_at is not null
         and pricing_confirmed_by is not null and pricing_confirmed_at is not null
         and po_requested_by is not null and po_requested_at is not null
         and po_received_by is not null and po_received_at is not null
         and entered_by is not null and entered_at is not null
         and organiser_paid_by is not null and organiser_paid_at is not null
         and completed_by is not null and completed_at is not null)::text from e2)
  union all select 3, '#2 signed off on time', 'false', (select late_notice_acknowledged::text from e2)
  union all select 4, '#2 PO number corrected', 'TEST-4BII-0002', (select po_number from e2)
  union all select 5, '#2 stage actions in the log',
    'approve_judge, complete, confirm_pricing, correct_po_number, mark_entered, mark_organiser_paid, po_request_sent, record_po_number, request_signoff, sign_off, undo_entered, undo_organiser_paid, undo_po_request',
    (select string_agg(a, ', ' order by a collate "C")
       from (select distinct l.action as a from lg l join e2 on l.entry_id = e2.id
             where l.action is not null) x)
  union all select 6, '#2 undos each logged once', '1/1/1',
    (select count(*) filter (where l.action = 'undo_po_request') || '/' ||
            count(*) filter (where l.action = 'undo_entered') || '/' ||
            count(*) filter (where l.action = 'undo_organiser_paid')
       from lg l join e2 on l.entry_id = e2.id)
  union all select 7, '#2 bulk debt tick is one request', 'true',
    (select (count(*) > 0)::text from (
       select l.tx_id from lg l join e2 on l.entry_id = e2.id
       where l.table_name = 'comp_entry_gymnasts' and l.changes ? 'debt_added'
       group by l.tx_id having count(*) >= 2) x)
  union all select 8, '#2 judge approved (self)', 'true',
    (select bool_and(s.judge_approved_at is not null)::text
       from public.comp_entry_staff s join e2 on s.entry_id = e2.id where s.staff_role = 'judge')
  union all select 9, '#1 declined, resubmitted, signed off late', 'collecting, ack=true, decline_note=null',
    (select status || ', ack=' || late_notice_acknowledged || ', decline_note=' || coalesce(decline_note, 'null') from e1)
  union all select 10, '#1 decline then resubmit logged', '1/1',
    (select count(*) filter (where l.action = 'decline') || '/' ||
            count(*) filter (where l.action = 'request_signoff' and l.changes -> 'status' ->> 'old' = 'declined')
       from lg l join e1 on l.entry_id = e1.id)
  union all select 11, '#9 withdrawn with a reason', 'withdrawn, reason set',
    (select status || ', ' || case when withdrawal_note is not null then 'reason set' else 'no reason' end from e9)
  union all select 12, '#14 completed', 'completed', (select status from e14)
  union all select 13, '#12 judge approved', 'true',
    (select bool_and(s.judge_approved_at is not null)::text
       from public.comp_entry_staff s join e12 on s.entry_id = e12.id where s.staff_role = 'judge')
  union all select 14, '#20 details removed: names, DOBs, notes blank', '12 of 12',
    (select count(*) filter (where g.full_name is null and g.dob is null and g.notes is null and g.withdrawn_note is null)
            || ' of ' || count(*)
       from public.comp_entry_gymnasts g join e20 on g.entry_id = e20.id
      where e20.data_removed_at is not null)
  union all select 15, '#20 removal logged once, 12 gymnasts; levels and payments kept', '1 row, 12 gymnasts, 1 level, 12 paid',
    (select (select count(*) from lg l join e20 on l.entry_id = e20.id where l.action = 'remove_gymnast_data') || ' row, ' ||
            (select string_agg(l.detail ->> 'gymnasts', ',') from lg l join e20 on l.entry_id = e20.id
              where l.action = 'remove_gymnast_data') || ' gymnasts, ' ||
            (select count(*) from public.comp_entry_fee_levels f join e20 on f.entry_id = e20.id) || ' level, ' ||
            (select count(*) from public.comp_entry_gymnasts g join e20 on g.entry_id = e20.id where g.paid) || ' paid')
  union all select 16, 'Deleted draft: no Leeds entry or attachment on 4a Judges short; event kept', '0, 0, 1',
    (select (select count(*) from public.comp_entries x join public.rota_sites s on s.id = x.site_id
              where s.name = 'Leeds' and x.event_id = ev.id) || ', ' ||
            (select count(*) from public.comp_event_sites x join public.rota_sites s on s.id = x.site_id
              where s.name = 'Leeds' and x.event_id = ev.id) || ', ' ||
            (select count(*) from public.comp_events y where y.id = ev.id)
       from public.comp_events ev where ev.title = '4a Judges short')
  -- PII: no value of these ever in the log, by column key or as text.
  union all select 17, 'Log: gymnast names', '0',
    (select count(*)::text from lg l
      where (l.table_name = 'comp_entry_gymnasts' and l.changes ? 'full_name')
         or l.t ilike '%Test 4b-ii%' or l.t ilike '%Test Gymnast%'
         or exists (select 1 from public.comp_entry_gymnasts g
                    where g.full_name is not null and l.t ilike '%' || g.full_name || '%'))
  union all select 18, 'Log: gymnast DOBs', '0',
    (select count(*)::text from lg l
      where (l.table_name = 'comp_entry_gymnasts' and l.changes ? 'dob')
         or l.t like '%2016-04-12%' or l.t like '%2016-09-30%' or l.t like '%2015-01-01%'
         or exists (select 1 from public.comp_entry_gymnasts g
                    where g.dob is not null and l.t like '%"' || g.dob::text || '"%'))
  union all select 19, 'Log: gymnast notes', '0',
    (select count(*)::text from lg l
      where (l.table_name = 'comp_entry_gymnasts' and l.changes ? 'notes') or l.t like '%PII-GYM-NOTE%')
  union all select 20, 'Log: withdrawal notes (gymnast and entry)', '0',
    (select count(*)::text from lg l
      where l.changes ? 'withdrawn_note' or l.changes ? 'withdrawal_note'
         or l.t like '%PII-WITHDRAW%' or l.t like '%Not enough gymnasts%')
  union all select 21, 'Log: entry notes', '0',
    (select count(*)::text from lg l
      where (l.table_name = 'comp_entries' and l.changes ? 'notes') or l.t like '%PII-ENTRY-NOTE%')
  union all select 22, 'Log: decline notes', '0',
    (select count(*)::text from lg l
      where l.changes ? 'decline_note' or l.t like '%PII-DECLINE-NOTE%' or l.t like '%Clashes with Regional Grades%')
  union all select 23, 'Log: redaction recorded by column name instead', 'true',
    (select (count(*) > 0)::text from lg l
      where l.redacted && array['full_name', 'dob', 'notes', 'withdrawn_note', 'withdrawal_note', 'decline_note'])
)
select n, what, expected, coalesce(actual, '(none)') as actual, coalesce(actual = expected, false) as pass
from checks
order by n;
```

## 7. Clean-up

Run the 4a clean-up (`competitions-4a-test-plan.md` §4). It removes the seed entries (with the
gymnasts, levels, staff and the walk's changes), the 4a events and the deadlines. The draft
created and deleted in §3 left nothing behind. Its log rows, and every other test log row, stay
until the go-live purge (plan §11, Q12), which deletes `comp_activity_log` rows as `postgres` by
the seed events' `event_id`.
