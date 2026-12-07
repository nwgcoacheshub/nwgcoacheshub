# Competitions — Phase 4.0: External Competition Entries UI build plan

Read-only investigation, 2026-12-07. Nothing was changed except this file. No Supabase, psql
or npm commands were run, and no write-side git commands. Every database fact below comes
from reading the migration files. **This is not a query against the live database.** CLAUDE.md
says 0031–0035 are applied and verified.

**Read in full:**
- `CLAUDE.md`
- `docs/investigations/competitions-phase1.md`
- 0031, 0032 (from §3 onward) and 0033–0035: headers, tables, policies, functions, triggers.
  The capability-guard `do` blocks were skimmed only.
- The three mockups, scripts included
- `app/(protected)/competitions/calendar/page.tsx` and `app/(protected)/competitions/page.tsx`
- `components/competitions/CompCalendar.tsx`, `CompEventPanel.tsx` and `eventTypeStyles.ts`
- `components/competitions/SeasonGrid.tsx` (first 80 lines) and `CompList.tsx` (site chips)
- `lib/competitions/calendar.ts`, `lib/capabilities.ts`, `lib/rota/week.ts`
- `lib/rota/siteAccess.ts` and `lib/rota/resolveSiteAccess.ts`
- `lib/clubProfile/names.ts`, `lib/supabaseServer.ts`, `lib/supabaseClient.ts`
- `components/formStyles.ts`, `components/Modal.tsx`
- `components/NavBar.tsx` (Competitions block), `app/(protected)/layout.tsx`
- `app/(protected)/page.tsx`, `components/dashboard/WhatsNewCard.tsx`
- `components/rota/AddWeek.tsx` (the RPC error pattern)
- `docs/investigations/comp-calendar-3b-test-plan.md` (seed format)

**Two housekeeping facts first:**
- **The overview mockup isn't at the briefed path.** It is
  `reference/c55a2a77-external-entries-overview-mockup.html`, and it's **untracked**: `git
  status` already shows it as `??`, before this report was written. So after this report,
  `git status` shows two untracked files, this report and that mockup. Jamie should rename it
  to `reference/external-entries-overview-mockup.html` and commit it with this report, so later
  phases can cite a stable path. **Decided (Q13):** Jamie renames it. Only
  `reference/external-entries-overview-mockup.html` should remain. See §13.
- **"Today" is Mon 7 Dec 2026.** The mockups assume 6–9 Nov 2026. The worked examples below
  use the mockups' dates.

---

## 1. Schema and RPC inventory

### 1.1 Tables the UI reads or writes

All of these are in `public`. RLS is on for every table, and `is_active_coach()` is the outer
condition on every policy.

**Shorthand used in the tables below:**
- **READ(S):** the caller holds `view_all_sites`, or their `profiles.site` name-matches site S.
- **WRITE(S):** `has_site_capability('edit_comp_entries', S)`. That means the caller's own site,
  or every site if they hold `all_sites_scope`.

| Table | Columns the UI needs | Read | Write (client, under RLS) |
|---|---|---|---|
| `comp_events` (0031) | `id, title, event_type, start_date, end_date, venue, organiser, link, notes, source, created_by` | every active user | **insert:** as yourself (`created_by` default `auth.uid()`). Without `manage_comp_events`, only `source='external'` and `event_type` in (`'Invitational Competition'`, `'Regional/National Competition'`). **Update and delete:** `manage_comp_events` only |
| `comp_event_sites` (0031) | `event_id, site_id` | every active user | **insert/delete:** `manage_comp_events` on any event. Anyone else: their own site, on an **external** event. There's no update |
| `comp_external_details` (0032) | `event_id` (PK), `entry_deadline`, `organiser_payment_deadline`, `updated_at` | every active user | **insert/update:** `has_capability('edit_comp_entries')`, which is **any title, any site**, on an external event. **Delete:** `manage_comp_events` |
| `comp_entries` (0032 + 0033 §2) | `id, event_id, site_id, status, uplift_pct, judges_required, notes`, `created_by/_at`, `updated_at`, plus every who/when pair: `signoff_requested_*`, `signed_off_*`, `declined_*`, `decline_note`, `pricing_confirmed_*`, `po_requested_*`, `po_number`, `po_received_*`, `entered_*`, `organiser_paid_*`, `completed_*`, `withdrawn_*`, `withdrawal_note`, `data_removed_*`, `late_notice_acknowledged` | READ(site) | **insert:** WRITE(site), as yourself, `status='draft'`, every gated column empty, external event, site already in `comp_event_sites`. **Update:** WRITE(site), but only `notes`, `judges_required`, `uplift_pct` and `updated_at`. Anything else raises `42501` from `comp_entries_guard`. **Delete:** WRITE(site) and `status='draft'` |
| `comp_entry_fee_levels` | `id, entry_id, label, organiser_fee, sort_order` | READ(entry site) | WRITE(entry site). **Delete** only if no gymnast uses the level. Labels are unique per entry, ignoring case (`comp_entry_fee_levels_entry_label_idx`) |
| `comp_entry_extras` | `id, entry_id, label, price, sort_order` | READ | WRITE. **Delete** only if no gymnast has ticked it. Unique label per entry (`comp_entry_extras_entry_label_idx`) |
| `comp_entry_gymnasts` | `id, entry_id, fee_level_id, full_name, dob, notes, debt_added, paid, amount_paid, credit_used, paid_date, marked_paid_bars, withdrawn, withdrawn_note, created_at, updated_at` | READ | WRITE. **Insert/update** also require `full_name` and `dob` non-null and the entry's `data_removed_at` null |
| `comp_entry_gymnast_extras` | `entry_id, gymnast_id, extra_id` | READ | **insert/delete:** WRITE. There's no update |
| `comp_entry_staff` | `id, entry_id, profile_id, staff_role ('coach'\|'judge'), transport ('own_car'\|'carpool'\|'public_transport'\|'taxi'\|null), judge_approved_by/_at, created_at` | READ | WRITE. **Insert** needs approval empty. Unique `(entry_id, profile_id)` |
| `comp_activity_log` (0035) | `id, created_at, tx_id, actor_id, table_name, op, row_id, row_key, entry_id, event_id, site_id, action, changes, redacted, detail` | entry rows: READ(`site_id`); event rows (`entry_id` null): every active user | **none.** It's select-only for everyone |
| `rota_sites` | `id, name, slug, sort_order, active` | every authenticated user | n/a |

**Constraint names the UI should recognise** (to map `23505`/`23514` errors):
- **`comp_entries`:**
  - `comp_entries_event_id_site_id_key`: one entry per club per competition
  - `comp_entries_event_site_fkey`: the site isn't attached to the event
  - `comp_entries_uplift_pct_check`: 0–100
  - `comp_entries_judges_required_check`: 0–20
- **`comp_entry_gymnasts`:**
  - `comp_entry_gymnasts_full_name_check`: 1–200 characters
  - `comp_entry_gymnasts_withdrawn_note_check`
  - `comp_entry_gymnasts_amount_paid_check` / `_credit_used_check`: 0 or more
- **`comp_entry_fee_levels` / `comp_entry_extras`:**
  - `_label_check`: 1–100 characters
  - `_organiser_fee_check` / `_price_check`: 0 or more
  - the two unique label indexes
- **`comp_entry_staff`:** `comp_entry_staff_entry_id_profile_id_key`
- **`comp_events`:** `comp_events_title_check` (1–200 characters), `comp_events_dates_check`
  (end on or after start)

### 1.2 RPCs

Every function below is `security definer`, has `search_path = ''`, returns `void` unless
noted, and is granted to `authenticated` only.

Error codes, as set by 0033 and 0035:

| Code | Meaning |
|---|---|
| `42501` | deactivated, capability missing, wrong site, or a guarded column written directly |
| `P0002` | not found |
| `55000` | wrong stage, or a precondition isn't met |
| `22023` | a required input is missing or invalid |

Every entry RPC goes through `comp_entry_for_action()`, so each one can also raise these four
**common errors**:
- `42501` "Your account has been deactivated"
- `42501` "Your job title does not have permission to {action}"
- `P0002` "Competition entry not found"
- `42501` "You can only {action} for your own site's entries" (site-scoped capabilities only)

| RPC (args) | Capability | Stage rule | Errors (as written in the SQL), plus the 4 common ones |
|---|---|---|---|
| `comp_entry_request_signoff(p_entry_id uuid)` | `edit_comp_entries` at site. {action} = "request sign-off" | draft or declined → `awaiting_signoff`. Clears `declined_*` and `decline_note` | `55000` "Sign-off can only be requested for a draft or declined entry"; `55000` "Add at least one gymnast before sign-off"; `55000` "Every gymnast needs a fee level before sign-off"; `55000` "Set the competition's entry deadline before sign-off" |
| `comp_entry_sign_off(p_entry_id uuid, p_acknowledge_late boolean default false)` | `sign_off_competitions` (global). {action} = "sign off competition entries" | awaiting_signoff → `collecting`. Re-checks the 3 preconditions. Late = `entry_deadline − 28 < today (London)`. Stores `late_notice_acknowledged` | `55000` "This entry is not awaiting sign-off"; the 3 precondition messages; `22023` "This entry is late: the PO request will be under 4 weeks before the entry deadline. Acknowledge the late notice to sign off" |
| `comp_entry_decline(p_entry_id uuid, p_note text)` | `sign_off_competitions`. {action} = "decline competition entries" | awaiting_signoff → `declined` | `55000` "This entry is not awaiting sign-off"; `22023` "A note is required to decline an entry" |
| `comp_entry_confirm_pricing(p_entry_id uuid)` | `confirm_comp_pricing` at site (CHC at own site; HOG everywhere). {action} = "confirm parent prices" | any stage except completed, declined or withdrawn. No status change | `55000` "Prices can't be confirmed on a completed, declined or withdrawn entry"; `55000` "Add at least one fee level before confirming prices"; `55000` "Parent prices are already confirmed" |
| `comp_entry_po_request_sent(p_entry_id uuid)` | `edit_comp_entries` at site. {action} = "mark the PO request as sent" | collecting → `po_request_sent`. Needs Ready for PO and prices confirmed | `55000` "The PO request can only be marked as sent while payments are being collected"; `55000` "The entry has no gymnasts"; `55000` "Not every gymnast has debt added, paid and marked paid on BARS yet"; `55000` "Parent prices must be confirmed before the PO request is sent" |
| `comp_entry_record_po_number(p_entry_id uuid, p_po_number text)` | `edit_comp_entries` at site. {action} = "record a PO number" | po_request_sent → `po_received`. At po_received or entered it **corrects** the number only | `55000` "A PO number can only be recorded after the PO request is sent"; `22023` "Enter a PO number (up to 100 characters)" |
| `comp_entry_mark_entered(p_entry_id uuid)` | `edit_comp_entries` at site. {action} = "mark an entry as entered" | po_received → `entered` | `55000` "An entry can only be marked as entered once its PO number is recorded" |
| `comp_entry_mark_organiser_paid(p_entry_id uuid)` | `edit_comp_entries` at site. {action} = "mark the organiser as paid" | at po_received or entered. No status change | `55000` "The organiser can only be marked as paid once the PO number is recorded"; `55000` "The organiser is already marked as paid" |
| `comp_entry_complete(p_entry_id uuid)` | `edit_comp_entries` at site. {action} = "complete an entry" | entered → `completed`, on or after `end_date` (London) | `55000` "Only an entry that has been entered with the organiser can be completed"; `55000` "An entry can only be completed on or after the last day of the competition" |
| `comp_entry_withdraw(p_entry_id uuid, p_reason text)` | `edit_comp_entries` at site. {action} = "withdraw an entry" | awaiting_signoff … entered → `withdrawn` (final) | `55000` "This entry can't be withdrawn at its current stage. A draft is deleted instead"; `22023` "A reason is required to withdraw an entry" |
| `comp_entry_approve_judge(p_staff_id uuid)` | `approve_judges` (global). Does its own checks, not `comp_entry_for_action` | the entry must be open | `42501` "Your account has been deactivated"; `42501` "Your job title does not have permission to approve judges"; `P0002` "Staff member not found on this entry"; `55000` "Only judges need approval"; `55000` "This judge is already approved"; `55000` "Judges can't be approved on a completed, declined or withdrawn entry"; `55000` "This judge's account has been deactivated" |
| `comp_entry_undo_po_request(p_entry_id uuid)` | `edit_comp_entries` at site. {action} = "undo the PO request" | po_request_sent → `collecting` | `55000` "The PO request can only be undone before the PO number is recorded" |
| `comp_entry_undo_entered(p_entry_id uuid)` | `edit_comp_entries` at site. {action} = "undo entered" | entered → `po_received` | `55000` "Only an entry marked as entered (and not completed) can be un-marked" |
| `comp_entry_undo_organiser_paid(p_entry_id uuid)` | `edit_comp_entries` at site. {action} = "undo organiser paid" | po_received or entered | `55000` "Organiser paid can only be undone before the entry is completed"; `55000` "The organiser is not marked as paid" |
| `comp_entry_remove_gymnast_data(p_entry_id uuid)` (0035) | `remove_comp_gymnast_data` (global). {action} = "remove gymnast details" | completed, declined or withdrawn, once, and only when `end_date + 12 months ≤ today` | `55000` "Gymnast details can only be removed from a completed, declined or withdrawn entry"; `55000` "Gymnast details have already been removed from this entry"; `55000` "Gymnast details can only be removed 12 months after the competition" |
| `comp_staff_candidates()` → `(id, full_name, site)` (0032) | any active user | **active** profiles only, Head Office included, ordered by name | returns nothing to a deactivated caller |
| `resolve_profile_names(profile_ids uuid[])` → `(id, full_name)` (0014) | any active user | resolves **any** id, active or not | wrapped by `lib/clubProfile/names.ts` |
| `my_capabilities()` | n/a | via `getCapabilities()` | n/a |

**Guard and lock triggers** can also fire on **direct table writes**:

| Code | Message | Raised by |
|---|---|---|
| `42501` | "Status, sign-off and PO fields can only be changed through the entry actions" | `comp_entries_guard` |
| `42501` | "Judges can only be approved through Approve judge" | `comp_entry_staff_guard` |
| `55000` | "The gymnast list is locked once the PO request is sent — undo the PO request to change it" | `comp_entry_lock_guard`, on gymnasts and gymnast extras. Also on gymnast delete since 0034 |
| `55000` | "Fee levels and extras are locked once the PO request is sent — undo the PO request to change them" | `comp_entry_lock_guard`, on fee levels and extras |

**Side effects the UI must expect:**
- **The price confirmation clears itself:** `pricing_confirmed_*` goes back to null when any of
  these happen:
  - a fee level or extra is inserted or deleted
  - an `organiser_fee` or `price` changes
  - `uplift_pct` changes

  After any of those writes, refresh the entry. Don't patch local state.
- **Judge approval resets** when a staff row's `profile_id`, `staff_role` or `entry_id`
  changes.

### 1.3 Mapping errors to messages

Proposal: one helper, `lib/competitions/errors.ts` → `compErrorMessage(error, context)`. It
checks these cases in order:

1. **RLS refusal on an insert or update `with check`.** PostgREST returns `42501` with "new row
   violates row-level security policy for table …". Show: "You don't have permission to make
   this change." Check this **before** case 2, because RLS shares the code `42501` with the RPC
   messages.
2. **`42501`, `P0002`, `55000` or `22023` from an RPC or guard.** Show `error.message` **as
   is**. 0033 and 0035 wrote every one of these messages for users. This is the
   `create_weekly_rota` precedent in `AddWeek.tsx`.
3. **`23505`.** Map by the constraint name in `error.message` / `error.details`:
   - entry key: "Your club already has an entry for this competition."
   - label indexes: "There's already a fee level/extra called that."
   - staff key: "That person is already on this entry."
4. **`23514`.** Map by the check name: the withdrawn note, amounts, label lengths, uplift
   range, judges range.
5. **`23503`** on `comp_entries_event_site_fkey`: "This club isn't attached to the competition."
   (Start-an-entry sequencing should make this unreachable.)
6. **Otherwise:** `Couldn't save: ${error.message}`, the existing fallback wording.

**Silent RLS refusals.** An update or delete that RLS's `using` clause filters out returns **no
error and 0 rows**. So:
- Every direct update and delete calls `.select("id")`.
- It treats an empty result as "Nothing was saved. You may no longer have access, or the entry
  has changed. Refresh and try again."

This covers these cases:
- deleting a fee level still in use
- deleting an extra still ticked
- deleting a non-draft entry
- a site the user can't write

Where the UI already knows the reason (for example, a level is in use), it disables the control
up front instead.

---

## 2. `lib/competitions/health.ts`: pure derivations

**Shape and imports:**
- Pure: no Next or Supabase imports. That's the `lib/competitions/calendar.ts` style.
- Dates are `"YYYY-MM-DD"` strings, compared as strings.
- Day arithmetic goes through `parseWeekDate` / `addDays` / `formatWeekDate` from
  `lib/rota/week.ts`.
- "Today" is always `formatWeekDate(londonToday())`, computed **on the server** and passed in.
  The browser never decides it (the calendar page's rule).
- Timestamps (`*_at`, timestamptz) become London dates with one helper,
  `londonDateOf(iso)`. It uses `Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London" })`,
  the same parts trick as `londonToday()`. Either add it to `lib/rota/week.ts` or keep it local
  to `health.ts`.

### 2.1 Input type

```ts
type EntryFacts = {
  status: EntryStatus;                 // the 9 DB values
  eventEndDate: string; eventStartDate: string;
  entryDeadline: string | null; paymentDeadline: string | null;
  lateNoticeAcknowledged: boolean;
  pricingConfirmed: boolean;           // pricing_confirmed_at != null
  poRequestedDate: string | null;      // London date of po_requested_at
  organiserPaid: boolean; enteredDate: string | null;
  judgesRequired: number;
  feeLevelCount: number;
  gymnasts: { feeLevelSet: boolean; withdrawn: boolean; debtAdded: boolean; paid: boolean; markedPaidBars: boolean }[];
  coaches: number; judges: { approved: boolean }[];
  dataRemoved: boolean;
};
```

The overview, the calendar, the dashboard card and the entry page all build `EntryFacts` from
the same loader (§3). That keeps their health identical.

### 2.2 Constants (the only place thresholds live)

```ts
export const PO_LEAD_DAYS = 28;            // po_due_by = entry_deadline − 28 (matches comp_entry_sign_off)
export const COLLECT_BY_OFFSET_FROM_PO_DUE_DAYS = 0; // Q3: collect_by = po_due_by (one constant, so it can move later)
export const DUE_SOON_DAYS = 7;            // amber window for date-based rules
export const PO_NUMBER_AMBER_WORKING_DAYS = 3;  // Q4: Mon–Fri only, no bank holidays
export const PO_NUMBER_RED_WORKING_DAYS = 5;
export const JUDGES_SHORT_AMBER_DAYS = 21; // days to competition
export const JUDGES_SHORT_RED_DAYS = 14;
export const JUDGE_PENDING_AMBER_DAYS = 21; // Q2(a)
export const JUDGE_PENDING_RED_DAYS = 14;
export const DATA_REMOVAL_MONTHS = 12;
export const FINANCE_EMAILS = ["luke@nilewilsongymnastics.com", "karnika@nwga.co.uk"];
```

**`collect_by` is the same date as `po_due_by` (Q3).** It's derived as
`po_due_by − COLLECT_BY_OFFSET_FROM_PO_DUE_DAYS` (0 today), so moving it later is a one-constant
change. Both mockups agree:
- entry: deadline 1 Dec → both 3 Nov
- calendar: Rotherham, deadline 24 Oct → both 26 Sep

### 2.3 Functions

| Function | Rule |
|---|---|
| `poDueBy(f)` | `entryDeadline − PO_LEAD_DAYS`, or null |
| `collectBy(f)` | `poDueBy(f) − COLLECT_BY_OFFSET_FROM_PO_DUE_DAYS` (the same date today), or null |
| `removalDueDate(endDate)` | `endDate + 12 months`, with 29 Feb → 28 Feb. This must match `(v_end + interval '12 months')::date` in 0035. JS `setUTCMonth` would roll 29 Feb to **1 Mar**, so clamp to the month's last day |
| `isReadyForPo(f)` | `status==='collecting'`, at least 1 non-withdrawn gymnast, and every non-withdrawn gymnast has `debtAdded && paid && markedPaidBars`. This mirrors the RPC precondition, without the pricing check: pricing is a separate "missing" item |
| `isLate(f, today)` | `poDueBy < today`. Same as `v_deadline - 28 < today` in the sign-off RPC |
| `displayStage(f)` | `'ready'` if `isReadyForPo`, else `status`. Labels: Draft, Awaiting sign-off, Collecting payments, Ready for PO, PO requested, PO received, Entered, Completed, Declined, Withdrawn (the overview mockup's `STAGES`) |
| `stepIndex(f)` | the 7-step stepper (Draft, Sign-off, Payments, PO request, PO received, Entered, Completed). Ready and po_request_sent share step 3 (the mockup's `stepIdx`) |
| `workingDaysAfter(from, today)` | counts Mon–Fri days with `from < d ≤ today`. Check against both mockups: requested Mon 2 Nov, on Mon 9 Nov → 3, 4, 5, 6, 9 = **5** (red). Requested Wed 11 Nov, on Tue 17 Nov → 12, 13, 16, 17 = **4** (amber). Monday–Friday only, no bank holidays (Q4) |
| `health(f, today)` → `{ level: 'red'\|'amber'\|'green'\|'grey', reasons: {level, text}[] }` | below |
| `waitingOn(f)` → `{ party: 'coordinator'\|'hog'\|'finance'\|'judge_approver'\|'none', label }` | below |
| `isWaitingOnViewer(w, caps, siteId)` | `coordinator` → `hasSiteCapability(caps,'edit_comp_entries',siteId)`; `hog` → `sign_off_competitions`; `judge_approver` → `approve_judges`. This drives "You" in red (overview `waitCell`). Capabilities only, never titles |
| `missingInfo(f)` → `string[]` | below |
| `nextDeadline(f, today)` → `{label, date, tone}` | below |

**Health rules.** All of these apply only to **open** stages. Completed, declined and withdrawn
are always `grey`. "Today" is the London date:

| # | Applies when | Rule | Amber | Red |
|---|---|---|---|---|
| H1 | `draft` or `awaiting_signoff` | sign-off not given | `today ≥ poDueBy − 7` | `today > poDueBy`, **unless** `lateNoticeAcknowledged`, which caps it at amber (Q2(b)) |
| H2 | `collecting` | PO request not sent | `today ≥ poDueBy − 7` | `today > poDueBy`, **unless** `lateNoticeAcknowledged`, which caps it at amber (Q2(b)) |
| H3 | `collecting` | parents not all paid (any non-withdrawn gymnast not `paid && markedPaidBars`) | `today ≥ collectBy − 7` | `today > collectBy` |
| H4 | `po_request_sent` | no PO number | `workingDaysAfter(poRequestedDate) ≥ 3` | `≥ 5` |
| H5 | `po_request_sent`, `po_received` | not entered with organiser | `today ≥ entryDeadline − 7` | `today > entryDeadline` |
| H6 | `po_received`, `entered` | organiser not paid (and `paymentDeadline` set) | `today ≥ paymentDeadline − 7` | `today > paymentDeadline` |
| H7 | any open stage | judges short: judge staff rows < `judgesRequired` | `daysTo(start) ≤ 21` | `≤ 14` |
| H8 | any open stage | at least 1 judge pending approval | `daysTo(start) ≤ 21` (Q2(a)) | `daysTo(start) ≤ 14` |
| H9 | `entered` | competition finished, not marked completed: `today > eventEndDate` | always amber: "Competition finished — mark completed" (Q2(c)) | n/a |

Notes on H1–H9:
- **Late notice accepted (Q2(b)).** When `lateNoticeAcknowledged` is true and H1 or H2 would be
  red, it is amber instead, with the reason "HOG accepted the late notice". The entry-deadline
  rule (H5) is not capped and still goes red.
- **A rule with a null date doesn't fire.** Missing dates show up as missing info instead.
- **Overall level** is the worst reason, or `green` if there are none.
- **Missing info never changes the colour.** In the overview mockup, the Wirral draft has 3
  missing items and a green dot.
- **Reason text** follows the mockups. For example: "Sign-off outstanding — PO was due by 3 Nov",
  "2 of 8 gymnasts unpaid — collect-by date 3 Nov has passed", "PO request emailed 11 Nov — 4
  working days, no PO number yet".
- **Plus a "late notice" amber note** while `isLate` is true at draft or awaiting_signoff. It's
  informational only.
- **The three places where the mockups disagreed with these thresholds** (§12, C3–C5) are
  settled by Q2. The table above already includes those decisions.

**Waiting on**, in order:
1. If the status is finished, the party is `none` ("—").
2. Otherwise, by status:
   - `awaiting_signoff`: `hog` ("Head of Gymnastics", or "HOG" in compact cells)
   - `po_request_sent`: `finance` ("Finance (PO number)")
   - `draft`, `collecting` (Ready included) and `po_received`: `coordinator` ("Co-ordinator")
   - `entered`: `judge_approver` ("RGM / HOG") if any judge is pending, otherwise `none`

**Missing info.** These apply to open stages only:

| Item | Wording / condition |
|---|---|
| no entry deadline | "No entry deadline" |
| no fee levels | n/a |
| no gymnasts | counts non-withdrawn gymnasts |
| gymnast with no fee level | "Fee level not set for N gymnasts" |
| parent price not confirmed | n/a |
| debt not added on BARS | **only from `collecting` onward**: "Debt not added on BARS for N" |
| paid but not marked on BARS | "N paid but not marked paid on BARS" |
| no coaches | n/a |

"Judges required not set" is **not** a missing item (Q1). The entry page shows "Judges required:
N" in the Staff card instead.

The overview's "⚠ N missing" badge is the count of these items.

**Next deadline**, by status:

| Status | Next deadline shown |
|---|---|
| `draft` / `awaiting_signoff` | PO due (`poDueBy`), or the entry deadline if `poDueBy` has passed (the overview's Copper/Zinc row) |
| `collecting` | Collect by, or "PO due" once Ready |
| `po_request_sent` / `po_received` | Entry deadline |
| `entered` | "Competition {start}". After `end_date`: "Complete — mark completed" (amber, H9) |
| finished | none |

The tone is the same amber/red as the rule that owns the date.

### 2.4 Money: `lib/competitions/money.ts`

Do all of this in **integer pence**, to avoid float drift:
- `parentPricePence(feePence, upliftPct) = Math.round(feePence * (100 + upliftPct) / 100)`
- **Gymnast price:** uplifted fee plus the sum of ticked extras. Extras aren't uplifted (0032
  comment).
- **Entry totals:**
  - expected from parents: Σ non-withdrawn gymnast prices
  - collected: Σ `amount_paid` where `paid`
  - credit used: Σ `credit_used`
  - organiser fees: Σ non-withdrawn `organiser_fee`
  - net: expected − organiser fees (the mockup's Money card)
- `gbp(pence)` → "£24.00"

### 2.5 Verifying it without a test runner

There's no jest, vitest or tsx in `node_modules` (checked), and Node is v24.16.0. Node can strip
TS types, but it can't resolve the `@/` alias or extensionless imports.

**Decided (Q5):**
- Add `tsx` as a **devDependency**, plus an npm script `"check:health": "tsx
  scripts/check-comp-health.ts"`. tsx honours `tsconfig` paths.
- `scripts/check-comp-health.ts` is committed. It runs about 40 table-driven cases, prints
  PASS/FAIL, and exits non-zero on any failure.
- This is 4a's one package change. 4a runs `npm install -D tsx`, and the `package.json` and
  `package-lock.json` changes are part of 4a's file list.
- The 4a test plan also keeps the cases as a hand-worked table, to check the overview by eye
  against `[TEST SEED]` entries at known dates.

The cases must cover:
- every H-rule (H1–H9) at the day before, the day of, and the day after each boundary
- H1 and H2 with `lateNoticeAcknowledged` true: amber, never red. H5 on the same entry still
  goes red
- the two mockup working-day examples
- a Friday request checked on the next Monday and Tuesday
- removal on 29 Feb 2028 + 12 months = 28 Feb 2029
- `isReadyForPo` with 0 gymnasts, 1 withdrawn gymnast only, and mixed ticks
- uplift rounding: £24 × 1.2 = £28.80; £19.99 × 1.175 = £23.49 (2348.825p → 2349)

---

## 3. Data loading for the overview

**Shape.** `app/(protected)/competitions/external-entries/page.tsx` is an async server
component using `createClient()` from `lib/supabaseServer.ts`, as the calendar page does. It
runs one `Promise.all`:

```ts
// 1. Every entry the viewer can read (RLS: own site or view_all_sites), with everything
//    health needs, in ONE request via PostgREST embedding — no N+1.
supabase.from("comp_entries").select(`
  id, event_id, site_id, status, uplift_pct, judges_required,
  late_notice_acknowledged, pricing_confirmed_at, po_requested_at, po_number,
  organiser_paid_at, entered_at, signoff_requested_at, declined_at, decline_note,
  withdrawn_at, completed_at, data_removed_at, created_at,
  comp_events!inner ( id, title, event_type, start_date, end_date,
                      comp_external_details ( entry_deadline, organiser_payment_deadline ) ),
  comp_entry_fee_levels ( id ),
  comp_entry_gymnasts ( fee_level_id, withdrawn, debt_added, paid, marked_paid_bars ),
  comp_entry_staff ( staff_role, judge_approved_at )
`)
// 2. Sites for chips / club pills
supabase.from("rota_sites").select("id, name, slug").eq("active", true).order("sort_order"),
// 3. getCapabilities() (already cached by the layout)
```

Notes on that query:
- **No names on the overview.** The gymnast embed selects **no `full_name`, `dob` or notes**.
  The overview only needs counts, so child data never leaves the database for this page.
- **`comp_events → comp_external_details` embeds as a one-to-one** (PK = FK on `event_id`).
  `comp_entries → comp_events` is many-to-one. Use `!inner` on the event so a type filter can go
  on the server if it's ever needed.
- **Finished entries.** The mockup hides finished entries by default. Recommended approach:
  - load all open entries
  - also load finished entries whose event ended within the last 6 months
  - add a "Show finished" toggle that reloads with `?finished=all` and drops the date limit

  Volume is small: 7 sites × ~30 comps a year × ~10–25 gymnast rows ≈ a few thousand embedded
  rows a year at most.
- **The removal card** (only for `remove_comp_gymnast_data` holders) is a second, small query:
  - `comp_entries` with `status in (completed, declined, withdrawn)` and
    `data_removed_at is null`
  - embed `comp_events(title, start_date, end_date)` and `comp_entry_gymnasts(id)` for the
    count
  - the app computes "Due since" or "Due {date}" from `end_date` + 12 months, and keeps only
    rows already due or due within, say, 3 months, as in the mockup's second row
- **A shared loader** lives in `lib/competitions/loadEntries.ts` (server-only; it imports
  `supabaseServer`). It turns rows into `EntryFacts` plus display fields. Phase 4c's calendar
  and dashboard card reuse it with a different filter (by event date range, or open only), so
  it's written once.

**Would a read-only SQL view help?**
- **Not materially at this scale.** Embedding already gives one request and no N+1. The
  payload is small.
- **A view would only move counting into SQL.** If it's ever wanted, it would be a separate
  small migration (0036 or later) for Jamie to approve:

  ```sql
  create view public.comp_entry_summary with (security_invoker = true) as
  select en.id as entry_id,
         count(g.*) filter (where not g.withdrawn) as gymnasts_active,
         count(g.*) filter (where not g.withdrawn and g.debt_added and g.paid and g.marked_paid_bars) as gymnasts_done,
         count(g.*) filter (where not g.withdrawn and g.fee_level_id is null) as gymnasts_no_level, …
  from public.comp_entries en left join public.comp_entry_gymnasts g on g.entry_id = en.id …
  group by en.id;
  ```

  `security_invoker = true` (Postgres 15+, which 0032 already requires) keeps RLS in force.
  Without it, the view would run as its owner and leak every site.
- **Recommendation: don't build it now.** Revisit if open entries pass a few hundred.

---

## 4. "Start an entry" flow

**The modal** follows the overview mockup's `#scrim`. Build it on `components/Modal.tsx` with
`wide`, because the default `max-w-md` is narrower than the mockup's 560px.

### 4.1 Club

- **Options:** sites where `hasSiteCapability(caps, 'edit_comp_entries', site.id)`.
- **Coach / Lead Coach / CHC:** their own site only, shown disabled (the mockup).
- **RGM / HOG / HOO** (`all_sites_scope`): every active site, as a select. Default to their
  own site if they have one, otherwise "Choose a club…". **Head Office** has no `ownSiteId`, so
  it always has to choose.
- **A Head Office profile without `all_sites_scope`**, for example a Coach based at Head Office,
  has no writable site. The "Start an entry" button is hidden for them, and the page says so in
  one line.

### 4.2 "Competition on the calendar"

- **Search** `comp_events` with:
  - `source = 'external'`
  - `event_type in (Invitational, Regional/National)`
  - `end_date >= today`
  - `title ilike %q%` (escape `%` and `_`)
  - `order start_date`, `limit 20`
- **Embed `comp_event_sites(site_id)`** to show "Coventry, Wolverhampton attending". The
  mockup says "already entering", but a Coach can't read other sites' `comp_entries`. Every
  active user can read `comp_event_sites`, so word it as **"attending"** (§12, C9).
- **If the chosen event already has an entry for the chosen club** (visible to the user, since
  it's their site), replace the Create button with "Your club already has an entry → Open it".

### 4.3 "New competition"

- **Fields** (the mockup's): name, type (2 external types only), organiser, start, end, entry
  deadline, organiser payment deadline, venue.
- **The note under the form** is reworded (C7): "Only the Head of Gymnastics, Head of
  Operations or a Regional GM can edit or delete a competition once it's created. Deadlines can
  be updated by any coach."
- **Validation:**
  - title 1–200 characters
  - end ≥ start
  - both deadlines optional (sign-off later needs the entry deadline)
- **Duplicate warning (same title and date):**
  - on blur of name or start date, fetch `comp_events.select("id,title,start_date,source").eq("start_date", d)`
  - compare `title.trim().toLowerCase()` in JS, mirroring the `(lower(title), start_date)`
    index without `ilike` escaping
  - on a match, show the amber warning with "Use that one". This switches to the picker with
    the event selected
  - it's a warning only. The database doesn't block duplicates (0031)

### 4.4 The writes, and the partial-write risk

**New competition:** 4 inserts in this order, because each depends on the one before:

| # | Insert | Notes |
|---|---|---|
| 1 | `comp_events` | `source:'external'`; `created_by` defaults to `auth.uid()`; `.select("id").single()` |
| 2 | `comp_event_sites` | `{event_id, site_id}` |
| 3 | `comp_external_details` | `{event_id, entry_deadline, organiser_payment_deadline}` |
| 4 | `comp_entries` | `{event_id, site_id}`, `.select("id").single()` |

**Existing competition:**
- step 2 only if the site isn't attached
- step 3 only if no details row exists and a deadline was given
- then step 4

Each insert is a separate PostgREST request, so a separate transaction. What a failure at each
point leaves behind:

| Fails at | Left behind | Can a Coach clean up? |
|---|---|---|
| 2 | an event with no clubs, on the calendar | **No.** Deleting `comp_events` needs `manage_comp_events`. It sits there until Head Office deletes it |
| 3 | event + site, no deadlines | Yes: retry the details insert, or ignore it (deadlines are editable later) |
| 4 (e.g. `23505`, another user created the entry a moment ago, or a network drop) | an attached site with no entry | Yes: delete own-site `comp_event_sites` on an external event. But if step 1 also ran in this attempt, the event is orphaned anyway |

So client sequencing **can't fully clean up for 4 of the 6 titles**. Other side effects:
- The activity log also gets 3–4 separate `tx_id`s for one user action.
- The calendar briefly shows a club "attending" with no entry.

**Decided (Q9): migration 0036, `comp_start_external_entry`, as described here.** It is the
first build step, before 4a:

```sql
create function public.comp_start_external_entry(
  p_site_id uuid,
  p_event_id uuid default null,          -- existing event, or null to create one
  p_title text default null, p_event_type text default null,
  p_start_date date default null, p_end_date date default null,
  p_venue text default null, p_organiser text default null,
  p_entry_deadline date default null, p_payment_deadline date default null
) returns uuid                           -- the new comp_entries.id
language plpgsql
security invoker                          -- <— runs as the caller: every insert passes the
set search_path = ''                      --     existing 0031/0032 RLS policies unchanged
```

Why `security invoker`:
- It runs all 4 inserts in **one transaction**. If any one fails, none of them happen.
- It **adds no new privilege.** RLS, the 0033 guard and the 0035 logger behave exactly as
  they do for the client sequence.
- The 4 log rows share one `tx_id`, so the timeline can show one "Created entry" line.

What the function should do:
- The 0033-style checks with fixed messages:
  - `42501` "Your account has been deactivated"
  - `42501` "You can only start entries for your own site"
    (`has_site_capability('edit_comp_entries', p_site_id)`)
  - `22023` for missing or invalid new-event fields
  - `55000` "Your club already has an entry for this competition"
- `insert … on conflict do nothing` for the event site and the details (the 0031 policies allow
  both).
- Grants: `revoke … from public`, `from anon`, then `grant execute … to authenticated`.

Because 0036 is approved, there's no client-sequenced fallback. The Start modal makes **one**
call, `supabase.rpc("comp_start_external_entry", …)`, and maps its errors through
`compErrorMessage`.

### 4.5 After creation

`router.push('/competitions/external-entries/{id}')`. The note in the modal stays: "Creates a
**draft** for your club. Nothing goes to the Head of Gymnastics until you request sign-off."

---

## 5. Entry page

**Route:** `app/(protected)/competitions/external-entries/[entryId]/page.tsx`. It's a server
component, and it 404s if the entry isn't readable (RLS returns no row).

**Loads, in one `Promise.all`:**
- the entry, with embedded `comp_events(…, comp_external_details(…))`
- `comp_entry_fee_levels` (`order sort_order, label`)
- `comp_entry_extras`
- `comp_entry_gymnasts` (`order created_at`, **with names**)
- `comp_entry_gymnast_extras`
- `comp_entry_staff`
- `rota_sites` (for the site name)
- the activity log (§6)
- `getCapabilities()`

Then one `resolveProfileNames()` call covers every id the page shows:
- staff `profile_id`s
- every `*_by`
- every log `actor_id`

`comp_staff_candidates()` is called **lazily, from the client**, when the Add coach/judge picker
opens. That keeps the company-wide list off every page load.

**Derived booleans**, passed down as props:

| Boolean | Rule |
|---|---|
| `canEdit` | `hasSiteCapability(caps,'edit_comp_entries',entry.site_id)` |
| `isOpen` | status not completed, declined or withdrawn |
| `locked` | status in (po_request_sent, po_received, entered, completed, withdrawn), the 0033 lock set |
| `paymentsUnlocked` | status in (collecting … entered). App-only, per 0033's "left to the app" |
| `canSignOff` | `caps.has('sign_off_competitions')` |
| `canApproveJudges` | `caps.has('approve_judges')` |
| `canConfirmPrices` | `hasSiteCapability(caps,'confirm_comp_pricing',site)` |
| `canRemoveData` | `caps.has('remove_comp_gymnast_data')` |

`dataRemoved` (from `data_removed_at`) is the other input the sections below use.

**Write pattern:**
- client components, using the browser `createClient()`
- after each write, `startTransition(() => router.refresh())`, as `AddWeek.tsx` does
- errors go through `compErrorMessage`, shown inline in the section that made the write

| Component (`components/competitions/entry/…`) | Mockup section | Direct table writes (RLS) | RPCs | Lock / gating in the UI |
|---|---|---|---|---|
| `EntryHeader` | crumb, site pill, type pill, title, date · venue · organiser · "View on calendar" (`/competitions/calendar?year=YYYY`), status box (dot, stage, waiting on) | none | none | none |
| `EntryStepper` | 7 steps. The who/when under each comes from `*_by` names and `*_at` dates | none | none | none |
| `NextStepCard` | the orange or red bordered card. Its content depends on the stage (rows below) | none | see rows | shows only the actions `can*` allows. Otherwise a 🔒 line naming who acts (mockup text) |
| ↳ draft / declined | "Request sign-off". A red box lists `missingInfo` blockers. On declined, shows the decline note and who/when, and the button reads "Resubmit for sign-off" | none | `comp_entry_request_signoff` | disabled while a sign-off precondition is missing (gymnast, fee levels, entry deadline). The RPC message is the fallback |
| ↳ awaiting_signoff (HOG) | late-notice warning (`isLate`): "⚠ Late notice — the PO request will be under the 4-week policy standard (2 weeks is the absolute minimum) before the {date} entry deadline. Signing off confirms you accept this." (Q8). Then a summary line, an "I acknowledge the late notice" checkbox, a textarea labelled **"Reason (required to decline)"** that feeds Decline only (C2; sign-off stores no note), and Sign off / Decline buttons | none | `comp_entry_sign_off(id, ack)`, `comp_entry_decline(id, note)` | Sign off is disabled until acknowledged, if late. Decline is disabled until the reason is non-blank |
| ↳ collecting | progress bar, unpaid and not-marked lists, auto-Ready note | none | none | none |
| ↳ ready | `FinancePrompt` (§8) + "I've emailed the PO request to Finance" checkbox | none | `comp_entry_po_request_sent` | the checkbox is disabled until prices are confirmed, with a line saying so |
| ↳ po_request_sent | PO number input + Save; "Undo PO request" (small, secondary) | none | `comp_entry_record_po_number`, `comp_entry_undo_po_request` | none |
| ↳ po_received / entered | "Entered with organiser" and "Organiser paid (£…)" checkboxes. Unticking calls the undo. PO number shown with an Edit (correct) button | none | `comp_entry_mark_entered` / `comp_entry_undo_entered`, `comp_entry_mark_organiser_paid` / `comp_entry_undo_organiser_paid`, `comp_entry_record_po_number` (correct) | "Mark completed" is disabled before `end_date`, labelled "Available from {end_date}" |
| ↳ entered, on or after the end date | "Mark completed" | none | `comp_entry_complete` | none |
| ↳ completed / declined / withdrawn | TOIL/Zelt reminder (completed). "Gymnast details due for removal: {date}". "Remove gymnast details" | none | `comp_entry_remove_gymnast_data` | the button shows only for `canRemoveData`. It's disabled before the due date, with the date in the label. A confirm dialog repeats what's blanked and what's kept |
| `EntryActionsMenu` (not in the mockup, needed; C14) | "Withdraw entry" (awaiting_signoff … entered, reason required); "Delete draft" (draft only) | **delete** `comp_entries` (draft), **then** delete the own-site `comp_event_sites` row (risk 3). That second delete is only attempted when the event is `source='external'` and the site is the user's own (`ownSiteId`), or the user holds `manage_comp_events`, which is what RLS allows. If it returns 0 rows, the draft deletion still stands and nothing is shown. The event itself is never deleted here | `comp_entry_withdraw(id, reason)` | shown only when `canEdit` |
| `GymnastsTable` + `GymnastModal` | name, DOB, fee level, one column per extra, parent price, debt, paid, amount, credit, date paid, marked on BARS, ⋯ menu. Totals row | **insert/update/delete** `comp_entry_gymnasts`; **insert/delete** `comp_entry_gymnast_extras`. Bulk "Tick debt added for all" is one `.update().in("id", ids)` (one tx → one log line) | none | **Add gymnast**, fee level select, extras ticks and Reinstate are disabled when `locked`, with "🔒 Gymnast list locked once the PO request is sent — undo the PO request to change it". **Payment ticks** are disabled unless `paymentsUnlocked` ("🔒 Payment ticks unlock after sign-off"). **Delete** is offered only while the entry is `draft`. From `awaiting_signoff` onward the menu offers **Withdraw** only, with a required note (Q6; the check constraint also requires it). The whole table is read-only when `dataRemoved` (names show as "Gymnast N") or `!canEdit` |
| ↳ paid tick | ticking "Paid" opens an inline popover: amount (defaults to the parent price − credit), credit used, date paid (defaults to today). Saves `paid`, `amount_paid`, `credit_used` and `paid_date` in one update | update | none | none |
| `PricingCard` | fee levels (label, organiser fee, parent price, count) + extras + uplift %. "Confirm parent prices", or "✓ confirmed by X · date" | **insert/update/delete** fee levels and extras; **update** `comp_entries.uplift_pct` | `comp_entry_confirm_pricing` | add/remove/reprice disabled when `locked`. Delete disabled when the level or extra is in use (count > 0, with a tooltip). Confirm shows only for `canConfirmPrices`. Otherwise "🔒 Parent prices must be confirmed by the Club Head Coach or Head of Gymnastics…". Warn before any change that will clear an existing confirmation |
| `StaffCard` + `StaffPicker` | Coaches and Judges lists, transport select, "Judges required: N" (editable), Approve button | **insert/update/delete** `comp_entry_staff`; **update** `comp_entries.judges_required` | `comp_entry_approve_judge(staff_id)` | Approve shows only for `canApproveJudges` and a pending judge. Otherwise the 🔒 line. A staff row whose profile is no longer in `comp_staff_candidates()` (deactivated) is flagged "inactive", as the rota does |
| `HealthCard` | dot + reasons + "⚠ Missing: …" | none | none | none |
| `KeyDatesCard` | competition, entry deadline, organiser payment, PO due by, collect by, PO number. **Deadlines are editable here** | **upsert** `comp_external_details` (insert if no row, else update). Shared by every club, so the edit form says "Changes this deadline for every club entering" | none | edit shown to any `caps.has('edit_comp_entries')` (the RLS rule). Accepted as-is (Q7): any coach can edit, the warning stays, and the change is logged as an event-level activity row |
| `MoneyCard` | expected, collected (+ credit), organiser fees, net | none | none | none |
| `EntryNotes` (not in the mockup; the column exists) | free text | **update** `comp_entries.notes` | none | hidden once `dataRemoved` (it's nulled anyway) |
| `ActivityCard` | §6 | none | none | none |

**How the 0033/0034 locks reach the user.** Two layers:
1. **Prevention.** Controls are disabled from the same `locked` / `paymentsUnlocked` /
   `canEdit` flags, with the reason as a 🔒 line in the section.
2. **Enforcement.** If a stale page still sends the write, the guard raises `55000` or `42501`
   with its user-written message, which `compErrorMessage` shows as is. Then the section
   refreshes.

---

## 6. Activity timeline: `lib/competitions/activity.ts`

### 6.1 Query

Entry rows plus that event's shared rows:

```ts
supabase.from("comp_activity_log")
  .select("id, created_at, tx_id, actor_id, table_name, op, row_id, row_key, entry_id, site_id, action, changes, redacted, detail")
  .or(`entry_id.eq.${entryId},and(entry_id.is.null,event_id.eq.${eventId})`)
  .order("id", { ascending: false })
  .limit(300)
```

**Then drop event-level `comp_event_sites` rows for other sites** (`site_id !== entry.site_id`).
Another club joining shouldn't appear on this club's timeline. Keep:
- `comp_external_details`: deadline changes affect everyone
- `comp_events` updates: title or date changes

If there are more than 300 rows, show "Show older" (keyset on `id`).

### 6.2 Grouping

1. Group rows by `tx_id`. One PostgREST request is one transaction, so one `.insert([…9])` is
   one `tx_id`.
2. Inside a group, merge rows with the same `(table_name, op, action, changed-key set)` into one
   line with a count: "Added 9 gymnasts", "Ticked debt added on BARS for 9 gymnasts".
3. A group's derived rows sit under its main line as secondary text:
   - a fee change plus `pricing_cleared` reads "Changed Opal fee £24 → £26 · parent price
     confirmation cleared"
   - the 3–4 start-an-entry inserts read "Created entry"

**Separate requests don't group.** The UI should therefore do bulk ticks as one request.

### 6.3 Live names, never stored

**People** (`actor_id`, staff `profile_id`): use `resolveProfileNames()`
(`resolve_profile_names`). It resolves deactivated people too. A null actor shows as "System".

**Gymnasts** (`row_id`, or `row_key.gymnast_id` for extras):
- the current `comp_entry_gymnasts` row's `full_name`
- if `dataRemoved`: "Gymnast N", where N is the 1-based position in `created_at` order over
  **all** of the entry's gymnasts, withdrawn included (0035's numbering)
- if the row was deleted (draft): "a removed gymnast"

**Fee levels and extras:**
- the live label by id
- for a deleted row, the `label` in that row's own `changes`. Labels aren't PII, so they're
  logged

### 6.4 Action keys → text

A ● marks "key" lines, the orange dot in the mockup's `tl li.k`.

| `action` | Line |
|---|---|
| `request_signoff` ● | "Requested sign-off". If the old status was `declined`: "Resubmitted for sign-off" |
| `sign_off` ● | "Signed off competition request". If `changes.late_notice_acknowledged.new` is true, add " (late notice acknowledged)" |
| `decline` ● | "Declined". The note is redacted, so no reason text appears |
| `confirm_pricing` | "Confirmed parent prices ({uplift}% uplift)" |
| `pricing_cleared` | "Parent price confirmation cleared (prices changed)" |
| `po_request_sent` ● | "Marked PO request as emailed to Finance" |
| `record_po_number` ● | "Recorded PO number {changes.po_number.new}" |
| `correct_po_number` | "Corrected PO number {old} → {new}" |
| `mark_entered` ● | "Marked entered with organiser" |
| `mark_organiser_paid` / `undo_organiser_paid` | "Marked organiser paid" / "Unmarked organiser paid" |
| `complete` ● | "Marked completed" |
| `withdraw` ● | "Withdrew entry" |
| `undo_po_request` / `undo_entered` | "Undid PO request" / "Undid 'entered'" |
| `status_changed` | "Status changed {old} → {new}" (SQL Editor edits) |
| `approve_judge` / `judge_approval_reset` | "Approved judge {name}" / "Judge approval reset for {name}" |
| `withdraw_gymnast` / `reinstate_gymnast` | "Withdrew {gymnast}" / "Reinstated {gymnast}". `withdrawn_note` is redacted, so the mockup's "— note: injury…" can't be shown (§12, C6) |
| `remove_gymnast_data` ● | "Removed gymnast details ({detail.gymnasts} gymnasts)" |

**Ordinary edits** (`action` null), described from `table_name` + `op` + the keys in `changes`
and `redacted`:
- **`comp_entries` insert:** "Created entry".
- **`comp_entries` update:**
  - `uplift_pct` → "Changed uplift {old}% → {new}%"
  - `judges_required` → "Set judges required to {n}"
  - `redacted: ['notes']` → "Edited entry notes"
- **`comp_entry_gymnasts` insert:** "Added {gymnast}".
- **`comp_entry_gymnasts` delete:** "Removed a gymnast".
- **`comp_entry_gymnasts` update**, one clause per changed key, joined:
  - `debt_added` → "Ticked/Unticked debt added on BARS"
  - `paid` + `amount_paid`/`credit_used` → "Marked paid: {gymnast} £22.80 (+£6.00 credit)"
  - `marked_paid_bars` → "Marked paid on BARS"
  - `fee_level_id` → "Set {gymnast}'s fee level to {label}"
  - `redacted` including `full_name` or `dob` → "Edited {gymnast}'s details"
  - `redacted: ['notes']` only → "Edited a gymnast note"
- **`comp_entry_gymnast_extras` insert/delete:** "Added/Removed {extra} for {gymnast}".
- **`comp_entry_fee_levels` / `comp_entry_extras`:** "Added fee level Opal £24.00", "Changed
  Opal £24.00 → £26.00", "Renamed …", "Removed fee level Opal".
- **`comp_entry_staff`:** "Added coach {name}", "Added judge {name} (pending approval)",
  "Changed {name}'s transport to Carpool", "Removed {name}". An update that changes
  `staff_role` reads "Changed {name} from judge to coach".
- **`comp_external_details`:** "Set entry deadline to Tue 1 Dec" on insert, "Changed entry
  deadline Tue 1 Dec → Fri 27 Nov" on update. Same for the payment deadline. Append "(shared
  with every club)".
- **`comp_events` update:** "Competition details changed ({keys})".
- **`comp_event_sites` (own site) insert:** "Club added to the competition".

The footnote stays, from the mockup: "Read-only. Gymnast names are looked up live, not stored in
the log, so they disappear when gymnast details are removed."

---

## 7. Staff picker and judge approval

- **`StaffPicker`** is a client component. It calls `supabase.rpc("comp_staff_candidates")`
  once, when it opens, and caches the result in component state.
- **It filters** by typed name and shows "{full_name} · {site}". People already on the entry
  (any role) are excluded, because `(entry_id, profile_id)` is unique.
- **Default sort:** own-site people first, then the rest by name. Judges are usually cross-site.
- **The insert** is `{entry_id, profile_id, staff_role, transport: null}`. Judges start pending:
  the insert policy forces the approval columns null.
- **Display:**
  - name from `resolveProfileNames` (covers deactivated people)
  - site from the candidates list, if present
  - an "inactive" flag if the person isn't in the candidates list

  The mockup's "Leeds · Coach" shows a **job title**, which `comp_staff_candidates()`
  deliberately doesn't return (0032), so show site only (§12, C8).
- **Judge pill:**
  - pending: amber "Pending approval"
  - approved: green "Approved · {approver} {date}"
  - an **Approve** button for `approve_judges` holders

  `comp_entry_approve_judge` allows self-approval (0033 comment, Step A 7.7). Approving a
  deactivated judge returns the RPC's `55000` message.
- **Changing role or person resets approval** (0033 trigger). The UI warns before that update
  on an approved judge: "This will need approving again."
- **"Judges required"** is an inline number input (0–20) that writes
  `comp_entries.judges_required`. H7 and H8 read it.

---

## 8. Finance prompt

**Summary text**, built in `lib/competitions/finance.ts` from loaded data (the mockup's
`summaryText`):

```
Competition Entry Payment – PO Request
Club: {site}
Competition: {title}
Competition date: {Sat 5 Dec 2026}
Entry deadline: {…}
Payment deadline: {… or "not set"}
Estimated total entry cost: {Σ organiser fees, non-withdrawn}
Number of gymnasts to be entered: {n}
All entry fees collected and marked paid on BARS: Yes ({n}/{n})
HOG sign-off: {signed_off_by name}, {signed_off_at date}
[LATE NOTICE: under the 4-week policy standard (2 weeks is the absolute minimum) — {d} days to the entry deadline]   ← only if late_notice_acknowledged (Q8)
Signed: {current user's full_name}
```

**Clipboard.** This is the first use in the repo (`competitions-phase1.md` §13):
- `navigator.clipboard.writeText` needs a **secure context**: HTTPS (production) or
  `http://localhost`. On an `http://192.168.x.x` dev URL, `navigator.clipboard` is
  **undefined**.
- Feature-detect it. If it's missing or the promise rejects:
  - select the text in the `<pre>`, using `Range` / `Selection`
  - show "Text selected. Press Ctrl+C / ⌘C to copy"
- Don't use the deprecated `document.execCommand('copy')`.
- Show "Summary copied" inline for 2 seconds. There's no toast system in the app, so don't add
  one.

**mailto.** Built as:
- `mailto:${FINANCE_EMAILS.join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
- subject: "Competition Entry Payment – PO Request – {site} – {title}"
- newlines go through as `%0A`, which Outlook and Gmail handle

The body is about 600 characters, well under the roughly 2,000 that some clients truncate at.
The Hub sends nothing itself.

**Then the tick.** "I've emailed the PO request to Finance (Luke & Karnika)" calls
`comp_entry_po_request_sent`. It's disabled until prices are confirmed (the RPC's own
precondition). Undo is available until the PO number is recorded.

---

## 9. Calendar integration (Phase 4c)

**Data.** `calendar/page.tsx` adds the §3 loader for entries whose event overlaps the grid range
(`comp_events.start_date ≤ gridEnd`, `end_date ≥ gridStart`, filtered on the embedded event). It
builds `Map<eventId, Map<siteId, EntrySummary>>`, where `EntrySummary` is:
- `entryId`, `stage` label, `health`, `reasons`, `missingCount`, `waitingOn`, `gymnastCount`
- `poDueBy`, `entryDeadline`, `paymentDeadline`

**RLS scopes it for free.** A Coach gets dots only for their own site's entries. Other sites'
pills stay plain, and the legend line says so.

**Changes by component:**
- **`SeasonGrid` `EventPill`:**
  - it already takes `siteId` ("so a per-site entry status can be added here later")
  - add a `summary?: EntrySummary` prop
  - render a `h-2 w-2 rounded-full` dot before the title, with `title={stage}`
  - NWG-run events have no dot
- **Health legend** above the grid. The mockup's `.legendhealth`: Overdue / Due soon / On
  track / Done.
- **"Show deadlines" toggle** in the `CompCalendar` filter bar:
  - for each visible site with an entry, add dashed marker rows in the week containing that
    entry's `poDueBy`, entry deadline and organiser payment deadline
  - a marker is "late" (red, ⚠) when its date has passed and the entry hasn't reached the
    matching step:
    - PO due: not yet `po_request_sent`
    - entry deadline: not yet `entered`
  - payment deadline markers are never late-styled, as in the mockup
  - markers only in site columns with an entry
- **"Needs attention only" toggle and the "N overdue · N due soon · N awaiting my sign-off"
  summary.** These are included in 4c (Q11). "Awaiting my sign-off" shows only for
  `sign_off_competitions`.
- **`CompList` site chips:** add the dot and "⚠N" missing badge per site, as in the mockup's
  `.sc`.
- **`CompEventPanel`:**
  - **Deadlines** in the `dl`: entry deadline, "PO due by {date} (entry deadline − 28 days)",
    organiser payment. Every user can read `comp_external_details`, so every user sees them.
  - **A "Club entries (N)" section:** one card per visible entry with the dot, site, stage
    pill (red tint for awaiting sign-off), "⚠ N missing", "N gymnasts · Waiting on: X",
    reasons, and "Open {site} entry →" linking to `/competitions/external-entries/{id}`.
  - **The mockup's inline "Review & sign off" button** becomes a link to the same entry page
    (sign-off needs the full context there). Shown only for `sign_off_competitions` on
    awaiting entries.
  - **"Your club"**, for external events only: if the viewer has a writable site without an
    entry on this event, "+ Start an entry for this competition". It links to
    `/competitions/external-entries?start={eventId}`, which opens the Start modal with the
    event pre-picked. The page reads `searchParams.start`.
  - **NWG-run events** keep the mockup's "coming soon" note.
- **Declined and withdrawn entries:**
  - grey dot (health grey)
  - the panel card shows the stage pill in grey, and "Declined {date}" / "Withdrawn {date}"
    in muted text
  - the grid pill is unchanged apart from the grey dot

  The mockup has no explicit styling, and adding strike-through would be an unsolicited
  embellishment.

**When to ungrey the nav items** (`components/NavBar.tsx`, Competitions `items`):
- **Competition Calendar:** in **4a**, as CLAUDE.md already says ("switched on in Phase 4a").
  It's been read-only and stable since 3b.
- **External Competition Entries:** at the **end of 4b**, once the entry page works end to
  end. In 4a the overview's rows would link to an incomplete entry page, so 4a and 4b are
  tested by typed URL, as 3b was.
- Update the CLAUDE.md Competitions nav bullet in the same commits.

---

## 10. Dashboard "Competitions needing action" card

**Placement (confirmed, Q10):** the **top of the sidebar**, above What's New, rendered **only
when the viewer has at least one item**. The per-title items below are also confirmed. That changes CLAUDE.md's documented "What's New → Quick Links → My
Compliance" order. The CLAUDE.md edit goes in the same commit, reading: "Competitions needing
action (only when non-empty), then What's New, …".

**Component:** `components/dashboard/CompetitionsActionCard.tsx`. A self-fetching async server
component, the `WhatsNewCard` shape:
- the card shell `mb-5 overflow-hidden rounded-card border border-line bg-card shadow-card`
- an `<h4>` header with an "All" link to `/competitions/external-entries`
- it returns `null` when there are no items

It uses the §3 loader (open entries only) plus `getCapabilities()`.

**Items**, each a row with dot, competition and club, what's needed, and a link to the entry:

| Item | Shown to (capability, never title) |
|---|---|
| Awaiting your sign-off | `sign_off_competitions`: every site |
| Judge to approve | `approve_judges`: every site, pending judges |
| Parent prices to confirm | `hasSiteCapability('confirm_comp_pricing', site)`: CHC at own site, HOG everywhere. Only from awaiting_signoff onward, so drafts being built don't nag |
| Red or amber entry where waiting on = Co-ordinator | `edit_comp_entries` at **`ownSiteId` only**. Full-access titles hold it at every site, so without this rule RGM, HOG and HOO would see every club's co-ordinator work. Head Office (`ownSiteId` null) gets none |
| Gymnast details due for removal | `remove_comp_gymnast_data` |

**What each title sees as a result:**

| Title | Items |
|---|---|
| Coach / Lead Coach | own-site co-ordinator items |
| CHC | own-site co-ordinator items + own-site prices to confirm |
| HOG | sign-offs, judges, prices (all sites), removals, plus own-site items if based at a club |
| RGM | judges, removals |
| HOO | own-site co-ordinator items only. A HOO based at Head Office never sees the card |

**Ordering and limits:**
- sorted red → amber, then by date
- at most 5 rows, then "+ N more" linking to the overview with the matching tile filter
  (`?tile=signoff|judges|red`)
- the overview reads `searchParams.tile`

---

## 11. Build phases

The order is **0036 → 4a → 4b-i → 4b-ii → 4c**. 0036 is approved (Q9) and comes first. 4b is split because
it's the largest and riskiest piece:
- **4b-i:** the page and its direct table writes, where most RLS edge cases live
- **4b-ii:** the RPC workflow, finance, the timeline and removal

### 0036: `comp_start_external_entry` (approved, Q9; the first step)

| | |
|---|---|
| Files | `supabase/migrations/0036_comp_start_external_entry.sql`, `docs/investigations/comp-entries-0036-verification.sql` (Paste A/B, the 0035 format) |
| Model | Opus (RLS and transaction semantics) |
| Exit | Paste B all pass. An invoker call as a Coach creates event, site, details and entry in one `tx_id`. A forced failure at the entry step leaves no event behind. Another site's id raises `42501` |

### 4a: foundations, overview and Start an entry

| | |
|---|---|
| Create | `lib/competitions/entries.ts` (types, status list, row → `EntryFacts`); `lib/competitions/health.ts`; `lib/competitions/money.ts`; `lib/competitions/errors.ts`; `lib/competitions/loadEntries.ts` (server); `app/(protected)/competitions/external-entries/page.tsx`; `components/competitions/entries/EntriesOverview.tsx` (client: tiles, club/stage chips, show-finished, search, desktop table, mobile cards); `StartEntryModal.tsx`; `HealthDot.tsx`; `StagePill.tsx`; `app/(protected)/competitions/external-entries/[entryId]/page.tsx` as a **header-only** stub (EntryHeader + status), so rows link somewhere; `scripts/check-comp-health.ts`; `docs/investigations/competitions-4a-test-plan.md` |
| Modify | `package.json` + `package-lock.json` (`tsx` devDependency and the `check:health` script, Q5); `components/NavBar.tsx` (ungrey Competition Calendar only); `CLAUDE.md` (nav bullet, an "External Entries UI" note) |
| Needs first | 0036 applied and verified. `StartEntryModal` calls `comp_start_external_entry` only |
| Model | **Opus.** `health.ts` is the logic everything else trusts, and Start-an-entry has the partial-write handling |
| Exit | `npm run build` and `npm run lint` clean. `npm run check:health` is all PASS. The overview matches the mockup for every role. Start an entry works in both modes, including the duplicate warning. Coaches see their own site only (club chips hidden). `git status` shows only the listed files |

**4a test plan (by job title):**
- **Setup.** Add seed entries on `[TEST SEED]` events, via SQL Editor pastes in the test plan,
  dated relative to the test day, covering every stage and every H-rule boundary.
- **Coach:**
  - sees only own-site entries, with no club chips and no removal card
  - tiles: Overdue, Due soon, Missing info. No "Awaiting my sign-off", no "Judges to approve"
  - Start: club locked to own site
  - can pick an existing event or create one
  - "attending" shows other clubs
  - the duplicate warning fires for the same title and date
  - a second entry for the same event shows "already has an entry → Open"
- **Lead Coach:** same as Coach.
- **CHC:** same as Coach. **There's no active CHC at the test site.** Either create a test
  CHC account in Admin › Users at that site, or skip and record it as untested. Don't retitle
  a real person.
- **RGM:**
  - all sites and club chips
  - the "Judges to approve" tile
  - the removal card is shown (it can't act until 4b-ii)
  - Start: club select lists every site, and the default is "Choose a club…" if based at Head
    Office
- **HOG:** like RGM, plus the red-bordered "Awaiting my sign-off" tile and "You" in red in
  Waiting on.
- **HOO:** all sites, no sign-off tile, no judges tile (no `approve_judges`), no removal card,
  and can start an entry for any club.
- **Everyone:**
  - the Competition Calendar nav item is live
  - External Entries is still greyed (it's reached by URL)
  - a deactivated account reads nothing

### 4b-i: entry page, its sections and direct writes

| | |
|---|---|
| Create | `components/competitions/entry/`: `EntryHeader.tsx`, `EntryStepper.tsx`, `GymnastsTable.tsx`, `GymnastModal.tsx`, `PaidPopover.tsx`, `PricingCard.tsx`, `StaffCard.tsx`, `StaffPicker.tsx`, `HealthCard.tsx`, `KeyDatesCard.tsx`, `MoneyCard.tsx`, `EntryNotes.tsx`; `docs/investigations/competitions-4b-test-plan.md` |
| Modify | `[entryId]/page.tsx` (full loads); `lib/competitions/money.ts` and `errors.ts` (anything found missing) |
| Model | **Sonnet** for the section components. The patterns are set by 4a and the tables are in §5 |
| Exit | Every direct write in §5 works at draft, collecting and po_request_sent, for an editor and a non-editor. Every lock shows disabled with its 🔒 line. A forced stale write shows the guard's message. A price edit clears the confirmation and the page shows it. Build and lint clean |

**4b-i test plan:**
- **Coach (own site):**
  - add, edit and delete gymnasts in draft. From awaiting_signoff onward, Delete is gone and
    only Withdraw (note required) is offered
  - fee levels and extras, including the in-use delete being disabled
  - uplift
  - staff add with transport
  - judges required
  - deadlines (with the "shared with every club" warning)
  - entry notes
  - payment ticks disabled before sign-off
  - after a seeded `collecting`: ticks work, and the Paid popover saves amount, credit and date
  - after a seeded `po_request_sent`: add gymnast, fee select and extras are disabled.
    Withdraw still works. Reinstate is disabled
  - another site's entry URL returns 404
- **Lead Coach:** same as Coach.
- **CHC:** same, plus Confirm parent prices at own site (untestable without a test CHC; see
  4a).
- **RGM / HOO:** edit any site's entry. No Confirm prices (`confirm_comp_pricing` isn't held,
  even with `all_sites_scope`).
- **HOG:** Confirm prices at any site.
- **Everyone:** an edit on a deactivated session fails cleanly, with the RLS message mapped.

### 4b-ii: stage actions, finance, activity and removal

| | |
|---|---|
| Create | `components/competitions/entry/NextStepCard.tsx`, `SignOffPanel.tsx`, `FinancePrompt.tsx`, `EntryActionsMenu.tsx` (withdraw, delete draft), `RemoveGymnastDataButton.tsx`, `ActivityCard.tsx`; `lib/competitions/activity.ts`; `lib/competitions/finance.ts`; `components/competitions/entries/RemovalCard.tsx` |
| Modify | `[entryId]/page.tsx`; `EntriesOverview.tsx` (removal card actions); `components/NavBar.tsx` (ungrey External Competition Entries); `CLAUDE.md` (nav bullet; "No app code uses these tables until 0035" line removed or updated) |
| Model | **Opus.** 15 RPCs, the timeline grammar, PII handling and the data-removal confirm |
| Exit | One entry walked draft → completed through the UI with every RPC. Decline and resubmit. Withdraw. Delete draft. All 3 undos. Every RPC error shown as written, with at least one per code (`42501`, `P0002`, `55000`, `22023`). The timeline renders every action key and groups bulk ticks. No gymnast name appears in any log query response (check the Network tab). Removal works on a seeded old entry and shows "Gymnast 1…N" afterwards |

**4b-ii test plan:**
- **Coach:**
  - request sign-off (blocked with each of the 3 messages, then succeeds)
  - sees the 🔒 awaiting card
  - after HOG sign-off: ticks to Ready
  - copy summary (HTTPS, and also an http LAN URL to see the fallback)
  - mailto opens pre-filled
  - PO-sent tick, undo, PO number, entered/undo, organiser paid/undo
  - complete (blocked before the end date)
  - withdraw (reason required)
  - delete draft: the club also disappears from the calendar's attending list for that event.
    The event itself stays
  - H9: a seeded entered entry whose end date has passed shows amber "Competition finished —
    mark completed"
  - no Approve, no Remove buttons
- **Lead Coach:** same as Coach.
- **CHC:** confirm prices then PO-sent (if a test CHC exists).
- **HOG:**
  - sign off on time
  - sign off late (blocked until acknowledged; `22023` message). Afterwards H1/H2 show amber
    "HOG accepted the late notice", not red
  - decline (note required)
  - confirm prices
  - approve judge, including self-approval
  - remove gymnast data (blocked under 12 months with the RPC message; works on a seeded
    13-month-old entry)
- **RGM:** approve judge, remove data. No sign-off controls. A hand-made sign-off call returns
  `42501` "…permission to sign off competition entries".
- **HOO:** full co-ordinator actions at any site. No sign-off, no approve, no confirm, no
  remove.

### 4c: calendar and dashboard

| | |
|---|---|
| Create | `components/dashboard/CompetitionsActionCard.tsx`; `docs/investigations/competitions-4c-test-plan.md` |
| Modify | `app/(protected)/competitions/calendar/page.tsx` (load summaries); `components/competitions/CompCalendar.tsx` (deadlines toggle, "Needs attention only" toggle, overdue/sign-off summary, Q11); `SeasonGrid.tsx` (dot, deadline markers); `CompList.tsx` (chip dots); `CompEventPanel.tsx` (deadlines, club entries, start link); `app/(protected)/competitions/external-entries/page.tsx` (`?start=` and `?tile=`); `app/(protected)/page.tsx` (card at top of sidebar); `CLAUDE.md` (dashboard sidebar order, calendar no longer read-only) |
| Model | **Sonnet.** Presentation over the 4a loader and health |
| Exit | Calendar dots and markers match the overview's health for the same entries. A Coach sees dots only on their own site. The panel "Start an entry" opens the modal pre-picked. The dashboard card appears only with items and lists the right items per role. Build and lint clean |

**4c test plan:**
- **Coach:** own-site dots only; deadline markers in own column only; "Start an entry for this
  competition" on an external event without an entry; the dashboard card shows own-site
  red/amber co-ordinator items and hides when there are none.
- **Lead Coach:** same as Coach.
- **CHC:** the card adds prices to confirm.
- **HOG:** dots on every site, the "awaiting my sign-off" summary link, and card items for
  sign-off, judges, prices and removals.
- **RGM:** judges and removals on the card.
- **HOO (Head Office):** dots everywhere and **no** dashboard card.

**Before go-live (all phases):**
- **Clean-up order** for the 22 `[TEST SEED]` events, once test entries exist on them:
  1. delete their `comp_entries` (SQL Editor, as postgres; cascades to the children)
  2. delete their `comp_event_sites`
  3. delete the events

  Delete straight from `comp_events` first and the `ON DELETE RESTRICT` FKs refuse.
- **Test log rows (Q12).** Then purge the `comp_activity_log` rows for those events, as
  `postgres` in the SQL Editor (the table's owner; no other role has delete). Match on
  `event_id` in the seed events' ids, captured **before** step 3, since the log has no FKs.
  That covers both entry rows and event-level rows.

---

## 12. Risks, open questions and mockup conflicts

**All of §12 has been decided. See §13.** The tables below are kept as the record of what was
asked.

### 12.1 Mockup or brief vs the database as built

| # | Conflict | Proposed handling |
|---|---|---|
| C1 | **"Judges required not set"** is in the brief's Missing list, but `comp_entries.judges_required` is `smallint not null default 0`. "Not set" and "needs 0 judges" are the same value | Q1. Either (a) drop it from Missing, (b) treat 0 as "not set" (a comp that genuinely needs no judges then shows missing until complete), or (c) a small migration making it nullable, default null, with RLS unchanged and the check widened to `is null or between 0 and 20` |
| C2 | The sign-off card's textarea says "Note (optional — required if declining)", but `comp_entry_sign_off` takes **no note**. Only decline stores one | The textarea feeds Decline only. Label it "Reason (required to decline)" |
| C3 | Overview "Yorkshire Teams" shows a pending judge at **12 days** as **amber**. The brief's rule is pending → red at 14 days or fewer. The calendar mockup shows the same at 15 days as amber | Follow the brief: red at ≤14. There's no amber for pending (Q2: add "amber ≤21 for pending"?) |
| C4 | Entry mockup at **Ready** (11 Nov, PO due 3 Nov) shows **amber** "Send the PO request today". By H2 that's red. The difference: the late notice was acknowledged at sign-off | Q2. Proposal: once `late_notice_acknowledged`, H1 and H2 cap at amber ("HOG accepted the late notice"). Otherwise every late-signed entry is red until the PO is sent |
| C5 | Overview "Doncaster" is entered, the competition has finished, and the dot is green with an amber reason "mark completed" | Show it as an amber **reason** that doesn't change the level? There's no rule for it in the brief. Proposal: H9, "competition finished, not completed" → amber the day after `end_date`. Q2 |
| C6 | The activity mockup shows "Withdrew Sofia Reid — note: injury, refunded as BARS credit" and a "System — Ready for PO" line | `withdrawn_note` is redacted (0035), so the note can't appear. "Ready for PO" is derived and never logged (0035 header). Neither is shown |
| C7 | The mockup's new-competition note says "Only **Head Office** can edit or delete a competition" | Edit and delete need `manage_comp_events` (RGM/HOG/HOO by title, wherever they're based). Reword: "Only the Head of Gymnastics, Head of Operations or a Regional GM can edit or delete…" |
| C8 | The staff row shows "Leeds · Coach" (a job title) | `comp_staff_candidates()` returns no job title, by design. Show the site only |
| C9 | The Start picker says "Coventry, Wolverhampton **already entering**" | A Coach can't read other sites' entries. Use `comp_event_sites`: "attending" |
| C10 | The late-notice text says "under 4 weeks … (policy minimum 2 weeks)" | Copy only. Confirm which policy line is wanted (Q8) |
| C11 | Entered stage: "Mark completed — Available **after** 5 Dec" | The RPC allows it **on** `end_date`. Use "Available from 5 Dec" |
| C12 | The calendar panel has an inline "Review & sign off" button | It's a link to the entry page (§9) |
| C13 | Mockup gymnast actions show only "Edit · Withdraw", with no Delete | Q6 |
| C14 | The mockups have no Withdraw entry, Delete draft, entry notes or resubmit-after-decline UI | The schema has all four. Added minimally (§5 `EntryActionsMenu`, `EntryNotes`) |

### 12.2 Risks

1. **Shared deadlines.** Any `edit_comp_entries` holder, Coach included, at **any** site can
   change `comp_external_details` for an event other clubs are entering. That shifts their
   health and PO-due dates. The UI warns, and the log records it (event-level, visible to
   all), but nothing stops it. That's by design in 0032 (Q7).
2. **Orphan events** from client-sequenced Start an entry (§4.4). They're avoided only by
   0036.
3. **Deleting a draft leaves its site attached** in `comp_event_sites`, so the calendar still
   shows the club "attending". Proposal: after deleting the draft, also delete the
   own-site `comp_event_sites` row on an external event. A Coach may do that. If the user
   created the event in the same flow, it stays: only `manage_comp_events` can delete it.
4. **Embedded RLS cost.** Every embedded gymnast and staff row runs its select policy's
   `exists` join. That's fine at hundreds of rows. Watch the overview's load time once real
   data builds up, and revisit the §3 view then.
5. **`tx_id` grouping depends on request shape.** Per-row requests make per-row log lines.
   The UI must batch bulk actions.
6. **Clipboard on http dev URLs** fails silently without the fallback (§8).
7. **The money maths is app-side only.** The PO amount Finance sees is computed in the
   browser, with no database total to check against. Mitigated by integer-pence maths and the
   health-script cases.
8. **The test site has no active CHC,** so `confirm_comp_pricing` at site scope (as opposed to
   HOG) can't be tested without a test account.
9. **Seed clean-up** is blocked by the RESTRICT FKs once entries exist, and test log rows
   persist (§11).
10. **The date line on the dashboard is still hardcoded** ("Monday 27 July 2026"). Unrelated,
    but the new card sits right below it.

### 12.3 Open questions for Jamie

| # | Question |
|---|---|
| Q1 | "Judges required not set" (C1): drop it, treat 0 as unset, or migrate to nullable? |
| Q2 | Health edge cases (C3–C5): pending judge amber window? Cap H1/H2 at amber after an acknowledged late notice? Add H9 "finished, mark completed" → amber? |
| Q3 | Should collect-by stay the same date as PO-due (entry deadline − 28), as both mockups show, or be earlier, to leave time to email Finance? |
| Q4 | Working days for the PO-number rule: Mon–Fri only, or also skip England & Wales bank holidays? A hardcoded list would need yearly upkeep. |
| Q5 | OK to run the health check script with `npx --yes tsx` (downloads to the npx cache; `package.json` unchanged), or add `tsx` as a devDependency, or keep checks manual? |
| Q6 | Gymnast removal: Delete only in draft and Withdraw from sign-off onward, or Delete allowed until the PO request (the DB allows it)? |
| Q7 | Shared deadlines: accept that any coach can edit them (the warning is shown), or later restrict to `manage_comp_events` + the entry's creator? (That would be a policy change.) |
| Q8 | Late-notice copy: "policy minimum 2 weeks" or "4 weeks"? |
| Q9 | Approve **0036** (`comp_start_external_entry`, security invoker) before 4a, or go with client sequencing and accept orphan events? |
| Q10 | The dashboard card at the **top** of the sidebar (changes the CLAUDE.md order). Confirm, and confirm the per-title item list in §10 (especially HOO seeing nothing from Head Office). |
| Q11 | Include the calendar mockup's "Needs attention only" toggle and the overdue/sign-off summary in 4c? They're in the approved mockup but not in the brief's 4c list. |
| Q12 | After go-live clean-up, should `comp_activity_log` rows for `[TEST SEED]` events be purged (as postgres, by `event_id`), or kept? |
| Q13 | Rename and commit `reference/c55a2a77-external-entries-overview-mockup.html` → `reference/external-entries-overview-mockup.html`? |

---

## 13. Decisions

Approved by Jamie on 2026-12-07. Earlier sections have been updated to match. Where a decision
changes an earlier section, the section is named in brackets.

### 13.1 Answers to §12.3

| # | Decision | Applied in |
|---|---|---|
| Q1 | Drop "judges required not set" from the Missing list. The entry shows "Judges required: N" instead | §2.3 Missing info |
| Q2(a) | A pending judge is amber at 21 days or fewer before the competition, red at 14 or fewer | §2.2 `JUDGE_PENDING_AMBER_DAYS`, §2.3 H8 |
| Q2(b) | Once `late_notice_acknowledged` is true, H1 (sign-off/PO timing) and H2 (PO not sent) cap at amber, with the reason "HOG accepted the late notice". The entry-deadline rule (H5) still goes red | §2.3 H1, H2 and notes; §2.5 cases; §11 4b-ii test plan |
| Q2(c) | New rule H9: `end_date` has passed and status is `entered` → amber "Competition finished — mark completed" | §2.3 H9 and next deadline; §11 4b-ii test plan |
| Q3 | collect-by = po_due_by, the same date, as a single constant so it can move later | §2.2 `COLLECT_BY_OFFSET_FROM_PO_DUE_DAYS = 0`; §2.3 `collectBy` |
| Q4 | Working days are Monday–Friday only, with no bank holidays | §2.2, §2.3 `workingDaysAfter` |
| Q5 | Add `tsx` as a devDependency, with an npm script `check:health` that runs `scripts/check-comp-health.ts` | §2.5; §11 4a file list and exit |
| Q6 | A gymnast can be deleted only while the entry is `draft`. From `awaiting_signoff` onward the UI offers Withdraw only, with a required note | §5 GymnastsTable; §11 4b-i test plan |
| Q7 | Accepted: any coach can edit shared deadlines. The warning stays, and the change is logged | §5 KeyDatesCard |
| Q8 | Late-notice copy: "under the 4-week policy standard (2 weeks is the absolute minimum)" | §5 sign-off card; §8 summary text |
| Q9 | **Approved:** migration 0036 `comp_start_external_entry` (security invoker, one transaction) as described in §4.4. It's the first step, before 4a. The client-sequenced fallback is dropped | §4.4; §11 (order, 0036 heading, 4a "Needs first") |
| Q10 | Confirmed: the card goes at the top of the sidebar, only when non-empty, with the per-title items in §10 | §10 |
| Q11 | Yes: include the "Needs attention only" toggle and the overdue/sign-off summary in 4c | §9; §11 4c file list |
| Q12 | Yes: at go-live clean-up, purge the `comp_activity_log` rows for `[TEST SEED]` events, as `postgres` | §11 before go-live |
| Q13 | Done: renamed to `reference/external-entries-overview-mockup.html` and staged with this report. The `c55a2a77-` copy no longer exists | Housekeeping note at the top |

### 13.2 §12.1 proposals adopted

| # | Adopted handling | Applied in |
|---|---|---|
| C1 | Settled by Q1 (dropped from Missing) | §2.3 |
| C2 | The sign-off card's textarea is labelled "Reason (required to decline)" and feeds Decline only. Sign-off stores no note | §5 |
| C3, C4 | Settled by Q2(a) and Q2(b) | §2.3 |
| C5 | H9 "Competition finished — mark completed" (amber), per Q2(c) | §2.3 |
| C6 | The withdrawn-gymnast note and a "Ready for PO" line are not shown in the timeline. One is redacted, the other is never logged | §6.4 |
| C7 | The new-competition note is reworded: "Only the Head of Gymnastics, Head of Operations or a Regional GM can edit or delete a competition once it's created. Deadlines can be updated by any coach." | §4.3 |
| C8 | Staff rows show the site only, with no job title | §7 |
| C9 | The Start picker shows which clubs are "attending", from `comp_event_sites` | §4.2 |
| C10 | Settled by Q8 | §5, §8 |
| C11 | "Mark completed" is "Available from {end_date}" | §5 |
| C12 | The calendar panel's "Review & sign off" is a link to the entry page | §9 |
| C13 | Settled by Q6 | §5 |
| C14 | Withdraw entry, Delete draft, entry notes and resubmit-after-decline are added minimally (`EntryActionsMenu`, `EntryNotes`, the declined row of `NextStepCard`) | §5 |

### 13.3 §12.2 risk adopted

- **Risk 3, a deleted draft leaving its site attached.** After deleting a draft entry, the app
  also deletes the own-site `comp_event_sites` row, where RLS allows it:
  - the event is `source='external'` and the site is the user's own, or
  - the user holds `manage_comp_events`.

  A 0-row result is ignored, and the competition itself is never deleted (§5
  `EntryActionsMenu`, §11 4b-ii test plan).
- **Risk 2 (orphan events)** is removed by Q9 (0036).
- **Risk 1 (shared deadlines)** is accepted by Q7.

### 13.4 Next step

**0036 is first:**
- `supabase/migrations/0036_comp_start_external_entry.sql`
- `docs/investigations/comp-entries-0036-verification.sql`

After that comes 4a.

**HARD STOP.** No code has been written. Waiting for Jamie.
