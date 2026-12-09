// Server-side loading for External Competition Entries (plan §3). One request
// per list via PostgREST embedding, no N+1. RLS decides what comes back: own
// site's entries, or every site's with view_all_sites. The overview uses it
// now; the calendar and dashboard card (4c) reuse it with other filters.

import { createClient } from "@/lib/supabaseServer";
import { formatWeekDate, parseWeekDate } from "@/lib/rota/week";
import { removalDueDate } from "@/lib/competitions/health";
import {
  ENTRY_LIST_SELECT,
  FINISHED_STATUSES,
  toEntryListItem,
  type EntryListItem,
  type EntryListRow,
} from "@/lib/competitions/entries";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** How far back finished entries load by default (by the event's end date). */
const FINISHED_RECENT_MONTHS = 6;
/** The removal card lists entries due now or within this many months. */
const REMOVAL_LOOKAHEAD_MONTHS = 3;

// A soft window, so a 31st rolling into the next month's 1st doesn't matter.
function monthsBefore(iso: string, months: number): string {
  const d = parseWeekDate(iso)!;
  return formatWeekDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, d.getUTCDate())));
}

function monthsAfter(iso: string, months: number): string {
  return monthsBefore(iso, -months);
}

const FINISHED_LIST = `(${FINISHED_STATUSES.join(",")})`;

export type LoadEntriesResult = { entries: EntryListItem[]; error: string | null };

/**
 * Every open entry the viewer can read, plus finished ones: those whose
 * competition ended in the last 6 months, or all of them with
 * `finished: "all"`.
 */
export async function loadEntries(
  supabase: Supabase,
  { today, finished }: { today: string; finished: "recent" | "all" }
): Promise<LoadEntriesResult> {
  const openQuery = supabase
    .from("comp_entries")
    .select(ENTRY_LIST_SELECT)
    .not("status", "in", FINISHED_LIST);

  let finishedQuery = supabase
    .from("comp_entries")
    .select(ENTRY_LIST_SELECT)
    .in("status", FINISHED_STATUSES as string[]);
  if (finished === "recent") {
    finishedQuery = finishedQuery.gte(
      "comp_events.end_date",
      monthsBefore(today, FINISHED_RECENT_MONTHS)
    );
  }

  const [openRes, finishedRes] = await Promise.all([openQuery, finishedQuery]);
  const err = openRes.error ?? finishedRes.error;
  if (err) return { entries: [], error: `Couldn't load entries: ${err.message}` };

  const rows = [...(openRes.data ?? []), ...(finishedRes.data ?? [])] as unknown as EntryListRow[];
  return { entries: rows.map(toEntryListItem), error: null };
}

/**
 * Every entry the viewer can read, any status, whose competition overlaps
 * `from`–`to` (inclusive "YYYY-MM-DD"). The Competition Calendar's grid range:
 * declined and withdrawn entries come too (grey dots) without loading all
 * finished history.
 */
export async function loadEntriesInRange(
  supabase: Supabase,
  { from, to }: { from: string; to: string }
): Promise<LoadEntriesResult> {
  const { data, error } = await supabase
    .from("comp_entries")
    .select(ENTRY_LIST_SELECT)
    .lte("comp_events.start_date", to)
    .gte("comp_events.end_date", from);
  if (error) return { entries: [], error: `Couldn't load entries: ${error.message}` };
  return { entries: ((data ?? []) as unknown as EntryListRow[]).map(toEntryListItem), error: null };
}

/** Every open entry the viewer can read (the dashboard card). */
export async function loadOpenEntries(supabase: Supabase): Promise<LoadEntriesResult> {
  const { data, error } = await supabase
    .from("comp_entries")
    .select(ENTRY_LIST_SELECT)
    .not("status", "in", FINISHED_LIST);
  if (error) return { entries: [], error: `Couldn't load entries: ${error.message}` };
  return { entries: ((data ?? []) as unknown as EntryListRow[]).map(toEntryListItem), error: null };
}

/** One entry by id, or null if it doesn't exist or RLS hides it. */
export async function loadEntry(
  supabase: Supabase,
  entryId: string
): Promise<{ entry: EntryListItem | null; error: string | null }> {
  const { data, error } = await supabase
    .from("comp_entries")
    .select(ENTRY_LIST_SELECT)
    .eq("id", entryId)
    .maybeSingle();
  if (error) {
    // A malformed uuid is just "not found" to the viewer.
    if (error.code === "22P02") return { entry: null, error: null };
    return { entry: null, error: `Couldn't load the entry: ${error.message}` };
  }
  return { entry: data ? toEntryListItem(data as unknown as EntryListRow) : null, error: null };
}

export type RemovalRow = {
  entryId: string;
  siteId: string;
  title: string;
  startDate: string;
  endDate: string;
  gymnasts: number;
  /** end_date + 12 months, "YYYY-MM-DD" */
  dueDate: string;
  /** dueDate ≤ today */
  due: boolean;
};

/**
 * Finished entries whose gymnast details haven't been removed, due now or
 * within 3 months. Only loaded for remove_comp_gymnast_data holders.
 */
export async function loadRemovalDue(
  supabase: Supabase,
  today: string
): Promise<{ rows: RemovalRow[]; error: string | null }> {
  const { data, error } = await supabase
    .from("comp_entries")
    .select("id, site_id, comp_events!inner ( title, start_date, end_date ), comp_entry_gymnasts ( id )")
    .in("status", FINISHED_STATUSES as string[])
    .is("data_removed_at", null);
  if (error) return { rows: [], error: `Couldn't load entries due for removal: ${error.message}` };

  type Row = {
    id: string;
    site_id: string;
    comp_events: { title: string; start_date: string; end_date: string };
    comp_entry_gymnasts: { id: string }[] | null;
  };
  const horizon = monthsAfter(today, REMOVAL_LOOKAHEAD_MONTHS);
  const rows = ((data ?? []) as unknown as Row[])
    .map((r) => {
      const dueDate = removalDueDate(r.comp_events.end_date);
      return {
        entryId: r.id,
        siteId: r.site_id,
        title: r.comp_events.title,
        startDate: r.comp_events.start_date,
        endDate: r.comp_events.end_date,
        gymnasts: (r.comp_entry_gymnasts ?? []).length,
        dueDate,
        due: dueDate <= today,
      };
    })
    .filter((r) => r.dueDate <= horizon)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return { rows, error: null };
}
