// Server-side loading for one External Competition Entry page (plan §5). The
// entry and its child rows load in one Promise.all; RLS decides what comes
// back (own site, or every site with view_all_sites). This is the only load
// that selects gymnast names, DOBs and notes, and only for this page.
//
// Health and money are not worked out here: the page builds EntryFacts with
// toEntryFacts() (lib/competitions/entries.ts), the same function the
// overview uses, so both pages derive health from identical facts.

import { createClient } from "@/lib/supabaseServer";
import { toPence } from "@/lib/competitions/money";
import {
  toEntryListItem,
  type EntryListItem,
  type EntryListRow,
  type EntryStatus,
} from "@/lib/competitions/entries";
import type { EventType } from "@/lib/competitions/calendar";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** The who/when pairs the stepper shows. */
export const WHO_KEYS = [
  "created",
  "signoff_requested",
  "signed_off",
  "declined",
  "pricing_confirmed",
  "po_requested",
  "po_received",
  "entered",
  "organiser_paid",
  "completed",
  "withdrawn",
  "data_removed",
] as const;
export type WhoKey = (typeof WHO_KEYS)[number];
export type Who = { by: string | null; at: string | null };

const ENTRY_DETAIL_SELECT = `
  id, event_id, site_id, status, uplift_pct, judges_required, notes,
  late_notice_acknowledged, po_number, created_at, created_by,
  signoff_requested_by, signoff_requested_at, signed_off_by, signed_off_at,
  declined_by, declined_at, decline_note, pricing_confirmed_by, pricing_confirmed_at,
  po_requested_by, po_requested_at, po_received_by, po_received_at,
  entered_by, entered_at, organiser_paid_by, organiser_paid_at,
  completed_by, completed_at, withdrawn_by, withdrawn_at, withdrawal_note, data_removed_by, data_removed_at,
  comp_events!inner ( id, title, event_type, start_date, end_date, venue, organiser, source,
                      comp_external_details ( entry_deadline, organiser_payment_deadline ) )
`;

type EntryDetailRow = Omit<
  EntryListRow,
  "comp_entry_fee_levels" | "comp_entry_gymnasts" | "comp_entry_staff" | "comp_events"
> & {
  notes: string | null;
  withdrawal_note: string | null;
  created_by: string | null;
  comp_events: EntryListRow["comp_events"] & { source: string };
} & { [K in `${Exclude<WhoKey, "created">}_by`]: string | null } & {
    [K in `${Exclude<WhoKey, "created">}_at`]: string | null;
  };

export type DetailFeeLevel = { id: string; label: string; feePence: number };
export type DetailExtra = { id: string; label: string; pricePence: number };

export type DetailGymnast = {
  id: string;
  /** 1-based, in created_at order over every gymnast ("Gymnast N" after removal). */
  position: number;
  fullName: string | null;
  /** "YYYY-MM-DD" */
  dob: string | null;
  notes: string | null;
  feeLevelId: string | null;
  extraIds: string[];
  debtAdded: boolean;
  paid: boolean;
  amountPaidPence: number | null;
  creditUsedPence: number | null;
  paidDate: string | null;
  markedPaidBars: boolean;
  withdrawn: boolean;
  withdrawnNote: string | null;
};

export type StaffRole = "coach" | "judge";
export type Transport = "own_car" | "carpool" | "public_transport" | "taxi";

export type DetailStaff = {
  id: string;
  profileId: string;
  role: StaffRole;
  transport: Transport | null;
  approvedBy: string | null;
  approvedAt: string | null;
};

export type EntryDetail = {
  item: EntryListItem;
  status: EntryStatus;
  eventId: string;
  eventSource: string;
  eventType: EventType;
  /** A comp_external_details row exists (update it) or not (insert one). */
  detailsExist: boolean;
  notes: string | null;
  withdrawalNote: string | null;
  upliftPct: number;
  judgesRequired: number;
  poNumber: string | null;
  who: Record<WhoKey, Who>;
  feeLevels: DetailFeeLevel[];
  extras: DetailExtra[];
  gymnasts: DetailGymnast[];
  staff: DetailStaff[];
};

/** One entry with every child row, or null if it doesn't exist or RLS hides it. */
export async function loadEntryDetail(
  supabase: Supabase,
  entryId: string
): Promise<{ detail: EntryDetail | null; error: string | null }> {
  const [entryRes, feeRes, extraRes, gymRes, gymExtraRes, staffRes] = await Promise.all([
    supabase.from("comp_entries").select(ENTRY_DETAIL_SELECT).eq("id", entryId).maybeSingle(),
    supabase
      .from("comp_entry_fee_levels")
      .select("id, label, organiser_fee")
      .eq("entry_id", entryId)
      .order("sort_order")
      .order("label"),
    supabase
      .from("comp_entry_extras")
      .select("id, label, price")
      .eq("entry_id", entryId)
      .order("sort_order")
      .order("label"),
    supabase
      .from("comp_entry_gymnasts")
      .select(
        "id, fee_level_id, full_name, dob, notes, debt_added, paid, amount_paid, credit_used, paid_date, marked_paid_bars, withdrawn, withdrawn_note"
      )
      .eq("entry_id", entryId)
      .order("created_at")
      .order("id"),
    supabase.from("comp_entry_gymnast_extras").select("gymnast_id, extra_id").eq("entry_id", entryId),
    supabase
      .from("comp_entry_staff")
      .select("id, profile_id, staff_role, transport, judge_approved_by, judge_approved_at")
      .eq("entry_id", entryId)
      .order("created_at"),
  ]);

  if (entryRes.error) {
    // A malformed uuid is just "not found" to the viewer.
    if (entryRes.error.code === "22P02") return { detail: null, error: null };
    return { detail: null, error: `Couldn't load the entry: ${entryRes.error.message}` };
  }
  if (!entryRes.data) return { detail: null, error: null };

  const childErr = feeRes.error ?? extraRes.error ?? gymRes.error ?? gymExtraRes.error ?? staffRes.error;
  if (childErr) return { detail: null, error: `Couldn't load the entry: ${childErr.message}` };

  const row = entryRes.data as unknown as EntryDetailRow;

  const feeLevels = ((feeRes.data ?? []) as { id: string; label: string; organiser_fee: number | string }[]).map(
    (f) => ({ id: f.id, label: f.label, feePence: toPence(f.organiser_fee) })
  );
  const extras = ((extraRes.data ?? []) as { id: string; label: string; price: number | string }[]).map((x) => ({
    id: x.id,
    label: x.label,
    pricePence: toPence(x.price),
  }));

  const extrasByGymnast = new Map<string, string[]>();
  for (const ge of (gymExtraRes.data ?? []) as { gymnast_id: string; extra_id: string }[]) {
    extrasByGymnast.set(ge.gymnast_id, [...(extrasByGymnast.get(ge.gymnast_id) ?? []), ge.extra_id]);
  }

  type GymRow = {
    id: string;
    fee_level_id: string | null;
    full_name: string | null;
    dob: string | null;
    notes: string | null;
    debt_added: boolean;
    paid: boolean;
    amount_paid: number | string | null;
    credit_used: number | string | null;
    paid_date: string | null;
    marked_paid_bars: boolean;
    withdrawn: boolean;
    withdrawn_note: string | null;
  };
  const gymRows = (gymRes.data ?? []) as GymRow[];
  const gymnasts: DetailGymnast[] = gymRows.map((g, i) => ({
    id: g.id,
    position: i + 1,
    fullName: g.full_name,
    dob: g.dob,
    notes: g.notes,
    feeLevelId: g.fee_level_id,
    extraIds: extrasByGymnast.get(g.id) ?? [],
    debtAdded: g.debt_added,
    paid: g.paid,
    amountPaidPence: g.amount_paid === null ? null : toPence(g.amount_paid),
    creditUsedPence: g.credit_used === null ? null : toPence(g.credit_used),
    paidDate: g.paid_date,
    markedPaidBars: g.marked_paid_bars,
    withdrawn: g.withdrawn,
    withdrawnNote: g.withdrawn_note,
  }));

  type StaffRow = {
    id: string;
    profile_id: string;
    staff_role: StaffRole;
    transport: Transport | null;
    judge_approved_by: string | null;
    judge_approved_at: string | null;
  };
  const staffRows = (staffRes.data ?? []) as StaffRow[];
  const staff: DetailStaff[] = staffRows.map((s) => ({
    id: s.id,
    profileId: s.profile_id,
    role: s.staff_role,
    transport: s.transport,
    approvedBy: s.judge_approved_by,
    approvedAt: s.judge_approved_at,
  }));

  // The list row shape, so EntryFacts come from toEntryFacts() exactly as on
  // the overview.
  const listRow: EntryListRow = {
    ...row,
    comp_entry_fee_levels: feeLevels.map((f) => ({ id: f.id })),
    comp_entry_gymnasts: gymRows.map((g) => ({
      fee_level_id: g.fee_level_id,
      withdrawn: g.withdrawn,
      debt_added: g.debt_added,
      paid: g.paid,
      marked_paid_bars: g.marked_paid_bars,
    })),
    comp_entry_staff: staffRows.map((s) => ({ staff_role: s.staff_role, judge_approved_at: s.judge_approved_at })),
  };

  const who = Object.fromEntries(
    WHO_KEYS.map((k) => [
      k,
      k === "created"
        ? { by: row.created_by, at: row.created_at }
        : { by: row[`${k}_by`], at: row[`${k}_at`] },
    ])
  ) as Record<WhoKey, Who>;

  const d = row.comp_events.comp_external_details;
  const detailsExist = Array.isArray(d) ? d.length > 0 : d !== null;

  return {
    detail: {
      item: toEntryListItem(listRow),
      status: row.status,
      eventId: row.event_id,
      eventSource: row.comp_events.source,
      eventType: row.comp_events.event_type,
      detailsExist,
      notes: row.notes,
      withdrawalNote: row.withdrawal_note,
      upliftPct: Number(row.uplift_pct),
      judgesRequired: row.judges_required,
      poNumber: row.po_number,
      who,
      feeLevels,
      extras,
      gymnasts,
      staff,
    },
    error: null,
  };
}
