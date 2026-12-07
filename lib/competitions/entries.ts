// External Competition Entries: shared types, the status list, and the one
// place a loaded comp_entries row becomes EntryFacts (the input to
// lib/competitions/health.ts). Pure: no Next or Supabase imports, so the
// overview, the entry page, the calendar (4c) and the dashboard card (4c) all
// build identical facts from the same rows.
//
// Dates stay "YYYY-MM-DD" strings, as in lib/rota/week.ts and
// lib/competitions/calendar.ts.

import { MONTHS_SHORT, parseWeekDate } from "@/lib/rota/week";
import type { EventType } from "@/lib/competitions/calendar";
import { londonDateOf } from "@/lib/competitions/health";

// The comp_entries_status_check values (0032), in workflow order.
export const ENTRY_STATUSES = [
  "draft",
  "awaiting_signoff",
  "collecting",
  "po_request_sent",
  "po_received",
  "entered",
  "completed",
  "declined",
  "withdrawn",
] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

/** Statuses with nothing left to do. Health is always grey for these. */
export const FINISHED_STATUSES: readonly EntryStatus[] = ["completed", "declined", "withdrawn"];

export function isFinished(status: EntryStatus): boolean {
  return FINISHED_STATUSES.includes(status);
}

/** The two event types an external entry can be for (0031 insert policy, 0036). */
export const EXTERNAL_EVENT_TYPES = [
  "Regional/National Competition",
  "Invitational Competition",
] as const satisfies readonly EventType[];

export type EntryFacts = {
  status: EntryStatus;
  /** "YYYY-MM-DD" */
  eventStartDate: string;
  /** "YYYY-MM-DD" */
  eventEndDate: string;
  entryDeadline: string | null;
  paymentDeadline: string | null;
  lateNoticeAcknowledged: boolean;
  /** pricing_confirmed_at is set */
  pricingConfirmed: boolean;
  /** London date of po_requested_at */
  poRequestedDate: string | null;
  organiserPaid: boolean;
  /** London date of entered_at */
  enteredDate: string | null;
  judgesRequired: number;
  feeLevelCount: number;
  gymnasts: {
    feeLevelSet: boolean;
    withdrawn: boolean;
    debtAdded: boolean;
    paid: boolean;
    markedPaidBars: boolean;
  }[];
  coaches: number;
  judges: { approved: boolean }[];
  dataRemoved: boolean;
};

/**
 * The comp_entries select every list of entries uses (plan §3). The gymnast
 * embed deliberately has no full_name, dob or notes: lists only need counts,
 * so child data never leaves the database for them.
 *
 * The fee-level embed names its foreign key: comp_entry_gymnasts references
 * both comp_entries and comp_entry_fee_levels, so PostgREST could otherwise
 * also see a many-to-many path through it and call the embed ambiguous.
 */
export const ENTRY_LIST_SELECT = `
  id, event_id, site_id, status, uplift_pct, judges_required,
  late_notice_acknowledged, pricing_confirmed_at, po_requested_at, po_number,
  organiser_paid_at, entered_at, signoff_requested_at, declined_at, decline_note,
  withdrawn_at, completed_at, data_removed_at, created_at,
  comp_events!inner ( id, title, event_type, start_date, end_date, venue, organiser,
                      comp_external_details ( entry_deadline, organiser_payment_deadline ) ),
  comp_entry_fee_levels!comp_entry_fee_levels_entry_id_fkey ( id ),
  comp_entry_gymnasts ( fee_level_id, withdrawn, debt_added, paid, marked_paid_bars ),
  comp_entry_staff ( staff_role, judge_approved_at )
`;

/** One row of ENTRY_LIST_SELECT, as PostgREST returns it. */
export type EntryListRow = {
  id: string;
  event_id: string;
  site_id: string;
  status: EntryStatus;
  uplift_pct: number;
  judges_required: number;
  late_notice_acknowledged: boolean;
  pricing_confirmed_at: string | null;
  po_requested_at: string | null;
  po_number: string | null;
  organiser_paid_at: string | null;
  entered_at: string | null;
  signoff_requested_at: string | null;
  declined_at: string | null;
  decline_note: string | null;
  withdrawn_at: string | null;
  completed_at: string | null;
  data_removed_at: string | null;
  created_at: string;
  comp_events: {
    id: string;
    title: string;
    event_type: EventType;
    start_date: string;
    end_date: string;
    venue: string | null;
    organiser: string | null;
    // One-to-one (PK = FK), so PostgREST returns an object or null; tolerate
    // an array too in case the relationship is ever read as one-to-many.
    comp_external_details:
      | { entry_deadline: string | null; organiser_payment_deadline: string | null }
      | { entry_deadline: string | null; organiser_payment_deadline: string | null }[]
      | null;
  };
  comp_entry_fee_levels: { id: string }[] | null;
  comp_entry_gymnasts:
    | {
        fee_level_id: string | null;
        withdrawn: boolean;
        debt_added: boolean;
        paid: boolean;
        marked_paid_bars: boolean;
      }[]
    | null;
  comp_entry_staff: { staff_role: "coach" | "judge"; judge_approved_at: string | null }[] | null;
};

/** An entry ready to show in a list: display fields plus its facts. */
export type EntryListItem = {
  id: string;
  eventId: string;
  siteId: string;
  status: EntryStatus;
  title: string;
  eventType: EventType;
  startDate: string;
  endDate: string;
  venue: string | null;
  organiser: string | null;
  /** London date of declined_at */
  declinedDate: string | null;
  declineNote: string | null;
  /** London date of withdrawn_at */
  withdrawnDate: string | null;
  facts: EntryFacts;
};

function details(row: EntryListRow["comp_events"]) {
  const d = row.comp_external_details;
  return (Array.isArray(d) ? d[0] : d) ?? null;
}

export function toEntryFacts(row: EntryListRow): EntryFacts {
  const d = details(row.comp_events);
  const staff = row.comp_entry_staff ?? [];
  return {
    status: row.status,
    eventStartDate: row.comp_events.start_date,
    eventEndDate: row.comp_events.end_date,
    entryDeadline: d?.entry_deadline ?? null,
    paymentDeadline: d?.organiser_payment_deadline ?? null,
    lateNoticeAcknowledged: row.late_notice_acknowledged,
    pricingConfirmed: row.pricing_confirmed_at !== null,
    poRequestedDate: londonDateOf(row.po_requested_at),
    organiserPaid: row.organiser_paid_at !== null,
    enteredDate: londonDateOf(row.entered_at),
    judgesRequired: row.judges_required,
    feeLevelCount: (row.comp_entry_fee_levels ?? []).length,
    gymnasts: (row.comp_entry_gymnasts ?? []).map((g) => ({
      feeLevelSet: g.fee_level_id !== null,
      withdrawn: g.withdrawn,
      debtAdded: g.debt_added,
      paid: g.paid,
      markedPaidBars: g.marked_paid_bars,
    })),
    coaches: staff.filter((s) => s.staff_role === "coach").length,
    judges: staff
      .filter((s) => s.staff_role === "judge")
      .map((s) => ({ approved: s.judge_approved_at !== null })),
    dataRemoved: row.data_removed_at !== null,
  };
}

export function toEntryListItem(row: EntryListRow): EntryListItem {
  return {
    id: row.id,
    eventId: row.event_id,
    siteId: row.site_id,
    status: row.status,
    title: row.comp_events.title,
    eventType: row.comp_events.event_type,
    startDate: row.comp_events.start_date,
    endDate: row.comp_events.end_date,
    venue: row.comp_events.venue,
    organiser: row.comp_events.organiser,
    declinedDate: londonDateOf(row.declined_at),
    declineNote: row.decline_note,
    withdrawnDate: londonDateOf(row.withdrawn_at),
    facts: toEntryFacts(row),
  };
}

// Indexed by getUTCDay (0 = Sunday). Spelled out, as in calendar.ts.
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** "Sat 5 Dec 2026" */
export function dayDateLabel(iso: string): string {
  const d = parseWeekDate(iso);
  if (!d) return iso;
  return `${DAYS_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "Sat 5 Dec 2026", or "Sat 7 – Sun 8 Mar 2026" for a multi-day event. */
export function eventDateLabel(startDate: string, endDate: string): string {
  if (startDate === endDate) return dayDateLabel(startDate);
  const s = parseWeekDate(startDate);
  const e = parseWeekDate(endDate);
  if (!s || !e) return `${startDate} – ${endDate}`;
  if (startDate.slice(0, 7) === endDate.slice(0, 7)) {
    return `${DAYS_SHORT[s.getUTCDay()]} ${s.getUTCDate()} – ${dayDateLabel(endDate)}`;
  }
  return `${dayDateLabel(startDate)} – ${dayDateLabel(endDate)}`;
}

/** "Regional/National" / "Invitational": the type without " Competition". */
export function eventTypeShort(t: EventType): string {
  return t.replace(/ Competition$/, "");
}
