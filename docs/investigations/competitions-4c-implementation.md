# Competitions Phase 4c: implementation report

Written 2026-12-09. Plan: `competitions-4c-plan.md` (approved 2026-12-09, with its Decisions
section). Test plan: `competitions-4c-test-plan.md`. Nothing committed or pushed; no migration
written or run; the database was not touched.

## Files

**New (6)**
- `lib/competitions/summary.ts`: `EntrySummary`, `toEntrySummary()` (only calls `health()`,
  `waitingOn()`, `missingInfo()`, `poDueBy()`, `displayStage()`), `deadlineMarkers()` (the
  late rules: PO due late before `po_request_sent`, entry deadline late before `entered`,
  payment never late, none for declined/withdrawn), `groupByEvent()`.
- `components/competitions/HealthLegend.tsx`: the legend.
- `components/dashboard/CompetitionsActionCard.tsx`: the dashboard card.
- `docs/investigations/competitions-4c-plan.md`, `competitions-4c-test-plan.md`, this report.

**Modified (16)**
- `lib/competitions/health.ts`: added `poDueFromDeadline()`; `poDueBy()` now calls it (same
  behaviour; the 28-day rule exists once). No other change.
- `lib/competitions/loadEntries.ts`: added `loadEntriesInRange()` and `loadOpenEntries()`.
  Existing functions unchanged.
- `lib/competitions/calendar.ts`: `CompEvent` gains `source`, `entryDeadline`, `paymentDeadline`.
- `app/(protected)/competitions/calendar/page.tsx`: events select adds `source` and
  `comp_external_details`; loads entries on the grid range and capabilities; passes summaries,
  `entriesFailed`, `canSignOff`, `startSiteId` (own site only); an entries load error shows an
  inline message and the calendar still renders, without health.
- `components/competitions/CompCalendar.tsx`: Show deadlines (grid only), Needs attention only
  (red/amber at shown clubs, grid and list), the summary line with `?tile=` links titled "Counts
  entries on this calendar", the legend.
- `components/competitions/SeasonGrid.tsx`: dot on `EventPill` (title = stage), dashed marker
  rows per site cell.
- `components/competitions/CompList.tsx`: dot and "⚠N" on site chips.
- `components/competitions/CompEventPanel.tsx`: deadlines in the `dl` (label column widened
  100 → 120px to fit "Organiser payment", as the mockup), Club entries cards, Review & sign off
  link, Your club, NWG note.
- `components/competitions/entries/HealthDot.tsx`: optional `small` (8px) and `title`; exports
  the labels for the legend.
- `components/competitions/entries/StartEntryModal.tsx`: optional `initialEvent`; the picked
  event stays listed first.
- `components/competitions/entries/EntriesOverview.tsx`: `initialTile`, `startEvent`,
  `linkedIn`; `?tile=` / `?start=` dropped from the URL on the first tile change or modal close.
- `app/(protected)/competitions/external-entries/page.tsx`: reads and validates `?tile=` and
  `?start=`.
- `app/(protected)/page.tsx`: card at the top of the sidebar.
- `components/competitions/entry/NextStepCard.tsx`: the TOIL line only.
- `docs/investigations/comp-entries-0037-verification.sql`: line 4 only.
- `CLAUDE.md`: the two approved edits.

## Deviations and notes

- **CLAUDE.md formatting.** The approved text went in word for word, wrapped to the file's line
  width, with paths in backticks as the surrounding lines have them.
- **Single start check (decision 6).** The page passes `startSiteId` (own site, or null), not a
  list. The panel adds: external event, `end_date ≥ today`, no entry for that site, entries
  loaded.
- **Show deadlines** only appears in Season grid view (markers are grid-only, as in the mockup).
  Toggles and summary are hidden when the entries load fails.
- **Dashboard co-ordinator rows** show the entry's first counted reason at its health level
  as "what's needed" (reason text only, no names).
- **Test plan add-on.** No 4a seed entry has a late marker inside the grid that loads it
  (decision 5), so the test plan adds one entry (#21 "4c Late markers", Leeds) with the
  `[TEST SEED] 4a` note so the existing 4a clean-up removes it.

## Not done

- **Browser check:** not checked (the dev server wasn't run). Calendar dots vs overview health
  are equal by construction (both call `health()` on `toEntryFacts()` from the same select),
  but that hasn't been looked at on screen.
- "+ N more" on the card can't be reached with the seed (at most 4 rows per title); verified by
  reading only.
