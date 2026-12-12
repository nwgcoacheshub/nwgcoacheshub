// One external entry as the Competition Calendar shows it (plan §9): a dot on
// its event pill, a chip in the list, a card in the event panel and deadline
// markers. Built only from lib/competitions/health.ts, so the calendar's dots
// match the overview's for the same entry.
//
// Pure, like entries.ts and health.ts. Counts and dates only: no gymnast
// names, DOBs or notes, which the list select never loads anyway.

import type { EntryListItem, EntryStatus } from "@/lib/competitions/entries";
import {
  displayStage,
  health,
  missingInfo,
  poDueBy,
  waitingOn,
  type DisplayStage,
  type WaitingParty,
  type HealthLevel,
} from "@/lib/competitions/health";

export type EntrySummary = {
  entryId: string;
  eventId: string;
  siteId: string;
  status: EntryStatus;
  stage: DisplayStage;
  health: HealthLevel;
  reasons: { level: "red" | "amber"; text: string }[];
  missingCount: number;
  /** Full waiting-on label, "—" when nobody. */
  waitingOn: string;
  /** Who is waiting; "none" when nobody. */
  waitingParty: WaitingParty;
  /** Non-withdrawn gymnasts. */
  gymnastCount: number;
  /** "YYYY-MM-DD" or null, for each deadline. */
  poDueBy: string | null;
  entryDeadline: string | null;
  paymentDeadline: string | null;
  /** London dates of declined_at / withdrawn_at. */
  declinedDate: string | null;
  withdrawnDate: string | null;
};

export function toEntrySummary(e: EntryListItem, today: string): EntrySummary {
  const h = health(e.facts, today);
  return {
    entryId: e.id,
    eventId: e.eventId,
    siteId: e.siteId,
    status: e.status,
    stage: displayStage(e.facts),
    health: h.level,
    reasons: h.reasons.map((r) => ({ level: r.level, text: r.text })),
    missingCount: missingInfo(e.facts).length,
    waitingOn: waitingOn(e.facts).label,
    waitingParty: waitingOn(e.facts).party,
    gymnastCount: e.facts.gymnasts.filter((g) => !g.withdrawn).length,
    poDueBy: poDueBy(e.facts),
    entryDeadline: e.facts.entryDeadline,
    paymentDeadline: e.facts.paymentDeadline,
    declinedDate: e.declinedDate,
    withdrawnDate: e.withdrawnDate,
  };
}

export type DeadlineKind = "po" | "entry" | "pay";

export const DEADLINE_LABELS: Record<DeadlineKind, string> = {
  po: "PO due",
  entry: "Entry deadline",
  pay: "Organiser payment",
};

// Statuses that haven't reached each step yet (plan §9).
const BEFORE_PO_SENT: readonly EntryStatus[] = ["draft", "awaiting_signoff", "collecting"];
const BEFORE_ENTERED: readonly EntryStatus[] = [
  "draft",
  "awaiting_signoff",
  "collecting",
  "po_request_sent",
  "po_received",
];

export type DeadlineMarker = { kind: DeadlineKind; date: string; late: boolean };

/**
 * The calendar's dashed deadline markers for one entry. None for declined or
 * withdrawn entries (nothing left to do). A marker is late when its date has
 * passed (London `today`) and the entry hasn't reached the matching step;
 * payment markers are never late, and a completed entry has reached every step.
 */
export function deadlineMarkers(s: EntrySummary, today: string): DeadlineMarker[] {
  if (s.status === "declined" || s.status === "withdrawn") return [];
  const out: DeadlineMarker[] = [];
  if (s.poDueBy) {
    out.push({ kind: "po", date: s.poDueBy, late: s.poDueBy < today && BEFORE_PO_SENT.includes(s.status) });
  }
  if (s.entryDeadline) {
    out.push({
      kind: "entry",
      date: s.entryDeadline,
      late: s.entryDeadline < today && BEFORE_ENTERED.includes(s.status),
    });
  }
  if (s.paymentDeadline) out.push({ kind: "pay", date: s.paymentDeadline, late: false });
  return out;
}

/** eventId → siteId → summary: what the calendar's pills, chips and panel read. */
export type EntriesByEvent = ReadonlyMap<string, ReadonlyMap<string, EntrySummary>>;

export function groupByEvent(summaries: EntrySummary[]): EntriesByEvent {
  const out = new Map<string, Map<string, EntrySummary>>();
  for (const s of summaries) {
    let bySite = out.get(s.eventId);
    if (!bySite) {
      bySite = new Map();
      out.set(s.eventId, bySite);
    }
    bySite.set(s.siteId, s);
  }
  return out;
}
