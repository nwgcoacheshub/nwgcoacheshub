Approved by Jamie on 2026-12-09 with the decisions below. Nothing beyond this file had been written when it was approved.

# Phase 4c plan

## Files

**New**
1. `lib/competitions/summary.ts` (pure). Holds the `EntrySummary` type and `toEntrySummary(item, today)`. It only calls `health()`, `waitingOn()`, `missingInfo()`, `poDueBy()` and `displayStage()`, so nothing is re-derived and the dots come out the same as the overview's.
2. `components/competitions/HealthLegend.tsx`: the legend shown above the grid and the list.
3. `components/dashboard/CompetitionsActionCard.tsx`: the dashboard card (task G).
4. `docs/investigations/competitions-4c-test-plan.md` and `docs/investigations/competitions-4c-implementation.md`.

**Modified**
- **`lib/competitions/loadEntries.ts`**: two new functions. Existing functions don't change.
  - `loadEntriesInRange(supabase, { from, to })`: uses `ENTRY_LIST_SELECT` with `.lte("comp_events.start_date", to).gte("comp_events.end_date", from)` on the `!inner` event, and every status.
  - `loadOpenEntries(supabase)`: the open-entries half of `loadEntries`, for the dashboard card.
- **`lib/competitions/calendar.ts`**: `CompEvent` gains `source`, `entryDeadline` and `paymentDeadline`. The panel needs them for every viewer, including on events with no entry they can see.
- **`app/(protected)/competitions/calendar/page.tsx`**:
  - The events select adds `source, comp_external_details(entry_deadline, organiser_payment_deadline)`.
  - It runs `loadEntriesInRange(gridStart, gridEnd)` and `getCapabilities()` alongside the existing loads.
  - It passes the client `summaries: EntrySummary[]`, `entriesError`, `canSignOff` and `startSiteIds`. `startSiteIds` is the active sites where `hasSiteCapability('edit_comp_entries', s)`.
  - If the entries load fails, an inline message shows and the calendar renders without dots.
- **`CompCalendar.tsx`**:
  - Builds `Map<eventId, Map<siteId, EntrySummary>>` with `useMemo`.
  - Adds the two toggles, the summary line and the legend.
  - Applies "Needs attention only" to both the grid and the list.
- **`SeasonGrid.tsx`**:
  - `EventPill` gets an optional `summary` prop and a dot, using `HealthDot` with a size override to `h-2 w-2`. The dot's `title` is the stage label.
  - Adds the deadline marker rows inside site cells.
- **`CompList.tsx`**: each `SiteChip` gets the dot plus a "⚠N" badge.
- **`CompEventPanel.tsx`**: deadlines, club entry cards, the sign-off link, "Your club", and the NWG note.
- **`app/(protected)/competitions/external-entries/page.tsx`**, **`EntriesOverview.tsx`**, **`StartEntryModal.tsx`**: support for `?start=` and `?tile=`.
- **`app/(protected)/page.tsx`**: `<CompetitionsActionCard />` goes at the top of the `<aside>`.
- **`components/competitions/entry/NextStepCard.tsx`**: the one wording line.
- **`docs/investigations/comp-entries-0037-verification.sql`**: line 4 only.
- **`CLAUDE.md`**: two edits (text below).

**Pure helper in `health.ts` (flagged).** The panel shows "PO due by" for every viewer, including events where the viewer can't see any entry. `poDueBy()` takes a full `EntryFacts`. I propose adding `export function poDueFromDeadline(entryDeadline: string | null)` and having `poDueBy` call it. The behaviour is identical, the 28-day rule stays in one place, and `check:health` must still report 122. If you'd rather leave `health.ts` untouched, the panel would cast `poDueBy({ entryDeadline } as EntryFacts)`, which works but is uglier.

## How `EntrySummary` is built

The page calls `loadEntriesInRange` once, gets `EntryListItem`s, and runs `toEntrySummary(item, today)` on each.

| Field | Source |
|---|---|
| `entryId`, `eventId`, `siteId`, `status` | the entry |
| `stage` | `displayStage` |
| `health`, `reasons` | `health(...)`, with `{level, text}` only, info reasons included as on the overview |
| `missingCount` | `missingInfo().length` |
| `waitingOn` | the `label` |
| `gymnastCount` | non-withdrawn gymnasts |
| `poDueBy`, `entryDeadline`, `paymentDeadline` | as named |
| `declinedDate`, `withdrawnDate` | for the panel's muted line |

- **Count of loads:** one entries query per calendar load. The range filter means declined and withdrawn entries are included (grey dots) without loading all finished history.
- **Array, not Map:** the page passes a plain array and the client builds the Map. This avoids serialising a Map across the server/client boundary.
- **No child data:** `ENTRY_LIST_SELECT` has no name, DOB or notes, and no new select adds any.

## Where the plan or brief doesn't match the code

1. **Wrong mockup file in the brief.** `.legendhealth`, `.sc` and the panel's club-entry cards are in `reference/competition-calendar-mockup.html`, not the overview mockup. I'll follow the calendar mockup.
2. **"Coming soon" note doesn't exist yet.** `CompEventPanel` has no NWG note to "keep". I'll add the mockup's text, minus the attendee sentence, since the panel already lists clubs attending: "NWG-run competition. Details and pricing will live on the {NWG Competitions | Club Competitions} page (coming soon)." "External" means `source = 'external'`, which is why `source` is now loaded.
3. **"Needs attention only" rule differs.** The mockup also counts `missing > 0`. I'll follow the brief: only red or amber entries, at the selected clubs.
4. **Late-marker rule differs.** The mockup treats PO received as having reached the PO-due step. I'll follow the brief: PO due is late until `po_request_sent`, and the entry deadline is late until `entered`.
   - **Proposed addition:** no markers at all for declined or withdrawn entries, since nothing is left to do on them. Completed entries show markers but never late.
5. **Summary counts are scoped to the year shown.** The counts cover entries on the loaded grid at the selected clubs, as the mockup does. The overview tiles count every open entry, so the link can land on a larger number (for example an open entry for a 2027 competition). I'll put "this year" in the link's `title`. The alternative is a second, unbounded open-entries query just for the counts. I recommend not adding it.
6. **Markers for next year's competitions.** A January 2027 competition's December PO-due marker won't appear on the 2026 grid, because the event isn't loaded for that grid. It does appear on 2027's grid. That's the brief's scope; widening it would also mean loading out-of-range events. I'm flagging it, not fixing it.
7. **"Your club" for all-sites holders.** For RGM, HOG and HOO, every site is writable, so "+ Start an entry…" shows whenever any active site lacks an entry. That follows plan §9 as written.
   - I'll also hide the link once the competition's end date has passed, because the Start picker only lists events with `end_date ≥ today` and the RPC flow assumes an upcoming event.
8. **Empty "Club entries" section.** A Coach would see "Club entries (0)" on an event other clubs have entered. Proposed: a muted line, "No entries you can see." Nothing more.
9. **Panel wording.** The panel will use the full waiting-on label ("Head of Gymnastics", "Finance (PO number)"). The mockup mixes "HOG" with the full form. For declined and withdrawn entries, the muted "Declined {date}" / "Withdrawn {date}" line replaces the "N gymnasts · Waiting on" line.
10. **Dashboard rows are one per entry.** One entry can raise several items (#1 is both sign-off and prices for HOG). Proposed: one row per entry, with its needs joined ("Awaiting your sign-off · Parent prices to confirm"), so one entry doesn't use 2 of the 5 slots.
    - **Removal rows** are separate and only when actually due. Plan §10 says "due for removal"; the overview's 3-month lookahead isn't due yet.
    - **Dot** = the entry's health, so removal rows are grey.
    - **Sort:** red, amber, green, grey, then by the next-deadline date, falling back to the start date, or the removal due date.
    - **"+ N more"** links to `?tile=` only when every hidden row maps to one tile (sign-off → `signoff`, judge → `judges`, co-ordinator red/amber → `red`/`amber`). Otherwise it links to the plain overview. Prices and removal have no tile.
11. **Overview `?tile=`.** Accept `signoff` only with `sign_off_competitions` and `judges` only with `approve_judges`, because otherwise the tile is filtered but invisible. Any other value is ignored.
    - **Clearing:** yes. On the first tile change, the page calls `router.replace` to drop `tile` (and `start`) from the URL with `scroll: false`, so a refresh doesn't snap back.
12. **Overview `?start=`.**
    - **Lookup:** the page looks the event up on the server, keeping it only if it is `source 'external'`, an external type, and `end_date ≥ today`. A bad uuid (`22P02`), a missing row or a viewer with no start sites is ignored silently.
    - **Opening the modal:** `EntriesOverview` opens `StartEntryModal` with a new `initialEvent` prop that pre-picks it. The modal keeps the picked event at the top of the results even when it isn't in the first 20.
    - **Closing:** closing the modal clears `?start`.
13. **`isWaitingOnViewer` signature.** Plan §2.3 gives it as `(w, caps, siteId)`; the code is `(f, c, siteId)`. This doesn't affect 4c.
14. **Brief says "MODEL: Sonnet"; this session is Opus.** Noting it only.

## Task F wording

`NextStepCard.tsx` currently reads: "Reminder: coaches log TOIL in PeopleHR; judges and travel expenses go through Zelt."

Proposed: **"Reminder: coaches log TOIL, and judges and travel expenses, through Zelt."**

If you'd rather keep the original structure: "Reminder: coaches log TOIL in Zelt; judges and travel expenses go through it too."

The "Gymnast details due for removal" line stays unchanged.

## The two CLAUDE.md edits

**1.** Replace:
> `**Sidebar, in this exact order — What's New, then Quick Links, then My Compliance:**`

with:
> `**Sidebar, in this exact order — Competitions needing action (only when non-empty), then What's New, then Quick Links, then My Compliance:**`
> `- Competitions needing action: live data (Phase 4c, plan §10), components/dashboard/CompetitionsActionCard.tsx. Rendered only when the viewer has at least one item; items come from capabilities, never job titles.`

The second line is a new first bullet, above the What's New bullet.

**2.** In "Competition calendar data model", replace:
> `**Page.** /competitions/calendar (Season grid + List) reads these tables; it is read-only in Phase 3b (no inserts, updates or deletes from the page).`

with:
> `**Page.** /competitions/calendar (Season grid + List) reads these tables and, since Phase 4c, the viewer's external entries (RLS-scoped, no gymnast data): health dots, deadline markers, a club-entries panel and links to each entry. It still writes nothing itself; "Start an entry" links to /competitions/external-entries?start={eventId}.`

The Competitions nav bullet is not touched.

Waiting for **"go"**, plus any changes to items 4, 5, 7, 8, 10 and 11 or to the Task F wording.

## Decisions (2026-12-09)

1. poDueFromDeadline helper in health.ts: approved, as long as poDueBy() calls it so the 28-day rule exists once. check:health must still report 122.
2. Mismatches 1–3 (calendar mockup, NWG note text, red/amber only): approved.
3. Item 4: approved, including the addition (no markers on declined/withdrawn; completed never late).
4. Item 5: approved, with no second query. Make the link title read "Counts entries on this calendar" so it works whatever range the grid covers.
5. Item 6: accepted as is, no fix.
6. Item 7: CHANGED. Base "Your club" on own site only. Show "+ Start an entry for this competition" only when ownSiteId is not null, hasSiteCapability('edit_comp_entries', ownSiteId) is true, the event is external, end_date >= today, and there is no entry for ownSiteId on the event. Head Office viewers (ownSiteId null) never see it. Replace startSiteIds with this single check; don't pass a list of sites.
7. Item 8: approved, "No entries you can see."
8. Item 9: approved.
9. Item 10: approved as written (one row per entry, removal rows only once due, grey dot for removal rows, the sort order, "+ N more" tile rule).
10. Item 11: approved.
11. Item 12: approved.
12. Item 13: no action.
13. Task F wording: use exactly "Reminder: coaches log TOIL in Zelt. Judge and travel expenses also go through Zelt."
14. CLAUDE.md edits: approved as written.
