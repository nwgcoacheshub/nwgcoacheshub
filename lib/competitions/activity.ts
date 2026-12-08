// The entry page's activity timeline (plan §6): loads comp_activity_log rows
// for one entry and its event, groups them by request (tx_id), and turns each
// group into plain-English lines.
//
// PII: the log never holds a gymnast's name, DOB or notes, or an entry's
// notes, decline note or withdrawal note (0035 redacts them, keeping only the
// column names in `redacted`). Nothing here reads a redacted value: names come
// live from ids (people through resolve_profile_names, gymnasts from the
// entry's current rows, "Gymnast N" once details are removed), and `redacted`
// is only used to say that something was edited.

import type { SupabaseClient } from "@supabase/supabase-js";
import { dayDateLabel } from "@/lib/competitions/entries";
import { londonDateOf, shortDate, STAGE_LABELS, type DisplayStage } from "@/lib/competitions/health";
import { gbp, toPence } from "@/lib/competitions/money";

/** Rows loaded by default; ?activity=all loads every row. */
export const ACTIVITY_LIMIT = 300;

type Change = { old: unknown; new: unknown };

export type ActivityRow = {
  id: number;
  created_at: string;
  tx_id: number;
  actor_id: string | null;
  table_name: string;
  op: "insert" | "update" | "delete";
  row_id: string | null;
  row_key: Record<string, unknown>;
  entry_id: string | null;
  site_id: string | null;
  action: string | null;
  changes: Record<string, Change>;
  redacted: string[];
  detail: Record<string, unknown> | null;
};

/**
 * The entry's rows plus its event's shared rows (entry_id null), newest
 * first. Another club joining or leaving the event (comp_event_sites at a
 * different site) is dropped: it isn't this club's activity.
 */
export async function loadActivity(
  supabase: SupabaseClient,
  { entryId, eventId, siteId, all }: { entryId: string; eventId: string; siteId: string; all: boolean }
): Promise<{ rows: ActivityRow[]; truncated: boolean; error: string | null }> {
  let query = supabase
    .from("comp_activity_log")
    .select(
      "id, created_at, tx_id, actor_id, table_name, op, row_id, row_key, entry_id, site_id, action, changes, redacted, detail"
    )
    .or(`entry_id.eq.${entryId},and(entry_id.is.null,event_id.eq.${eventId})`)
    .order("id", { ascending: false });
  if (!all) query = query.limit(ACTIVITY_LIMIT);

  const { data, error } = await query;
  if (error) return { rows: [], truncated: false, error: `Couldn't load the activity: ${error.message}` };
  const loaded = (data ?? []) as ActivityRow[];
  return {
    rows: loaded.filter((r) => !(r.table_name === "comp_event_sites" && r.site_id !== siteId)),
    truncated: !all && loaded.length === ACTIVITY_LIMIT,
    error: null,
  };
}

/** Every profile id the timeline names: actors and staff people. */
export function activityProfileIds(rows: ActivityRow[]): string[] {
  const ids: string[] = [];
  for (const r of rows) {
    if (r.actor_id) ids.push(r.actor_id);
    const p = r.changes.profile_id;
    if (p) {
      if (typeof p.old === "string") ids.push(p.old);
      if (typeof p.new === "string") ids.push(p.new);
    }
  }
  return ids;
}

export type ActivityContext = {
  /** "YYYY-MM-DD", London. */
  today: string;
  /** Profile id → full name (resolve_profile_names). */
  people: Map<string, string>;
  /** Current staff row id → profile id. */
  staffProfile: Map<string, string>;
  /** Current gymnast id → display name: the name, or "Gymnast N" once details are removed. */
  gymnasts: Map<string, string>;
  feeLevels: Map<string, string>;
  extras: Map<string, string>;
  /** The entry's current uplift. */
  upliftPct: number;
};

export type ActivityLine = {
  id: number;
  text: string;
  /** Derived effects, e.g. "parent price confirmation cleared". */
  secondary: string | null;
  /** A workflow milestone: the orange dot. */
  key: boolean;
  actor: string;
  /** "28 Oct 10:14" */
  when: string;
};

// The actions the mockup marks with an orange dot.
const KEY_ACTIONS = new Set([
  "request_signoff",
  "sign_off",
  "decline",
  "po_request_sent",
  "record_po_number",
  "mark_entered",
  "complete",
  "withdraw",
  "remove_gymnast_data",
]);

const TRANSPORT: Record<string, string> = {
  own_car: "Own car",
  carpool: "Carpool",
  public_transport: "Public transport",
  taxi: "Taxi",
};

const EVENT_FIELDS: Record<string, string> = {
  title: "name",
  event_type: "type",
  start_date: "start date",
  end_date: "end date",
  venue: "venue",
  organiser: "organiser",
  link: "link",
  notes: "notes",
};

const DEADLINES: [string, string][] = [
  ["entry_deadline", "entry deadline"],
  ["organiser_payment_deadline", "organiser payment deadline"],
];

const timeParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "28 Oct 10:14", with the year when it isn't this year. */
function whenLabel(iso: string, today: string): string {
  const date = londonDateOf(iso);
  if (!date) return "";
  const parts = timeParts.formatToParts(new Date(iso));
  const part = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${shortDate(date, today)} ${part("hour")}:${part("minute")}`;
}

function str(v: unknown): string | null {
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : null;
}

function money(v: unknown): string {
  return gbp(toPence(v as number | string | null));
}

function dateOrNotSet(v: unknown): string {
  const s = str(v);
  return s ? dayDateLabel(s) : "not set";
}

function stageLabel(v: unknown): string {
  const s = str(v);
  return s && s in STAGE_LABELS ? STAGE_LABELS[s as DisplayStage] : (s ?? "?");
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * One log row, described. Rows in one request with the same `key` merge into
 * one line: `one` for a single row, `many(n, subjects)` for several.
 */
type Desc = {
  key: string;
  one: string;
  many?: (n: number, subjects: string[]) => string;
  subject?: string;
  /** Effects shown under the line, not as a line of their own. */
  secondary?: string;
  /** Only "parent price confirmation cleared": attaches to the group's first line. */
  clearsOnly?: boolean;
};

function describe(r: ActivityRow, rows: ActivityRow[], ctx: ActivityContext): Desc | null {
  const c = r.changes;
  const keys = Object.keys(c).sort();
  const base = `${r.table_name}|${r.op}|${r.action ?? ""}|${keys.join(",")}|${r.redacted.join(",")}`;
  const person = (id: unknown) => (typeof id === "string" ? (ctx.people.get(id) ?? "Unknown") : "someone");
  const gymnast = (id: unknown) =>
    (typeof id === "string" ? ctx.gymnasts.get(id) : undefined) ?? "a removed gymnast";

  switch (r.table_name) {
    case "comp_entries":
      return describeEntry(r, rows, ctx, base);

    case "comp_entry_gymnasts": {
      const g = gymnast(r.row_id);
      if (r.op === "insert") {
        return { key: base, one: `Added ${g}`, many: (n) => `Added ${plural(n, "gymnast")}` };
      }
      if (r.op === "delete") {
        return { key: base, one: "Removed a gymnast", many: (n) => `Removed ${plural(n, "gymnast")}` };
      }
      if (r.action === "withdraw_gymnast") {
        return { key: base, one: `Withdrew ${g}`, many: (n) => `Withdrew ${plural(n, "gymnast")}` };
      }
      if (r.action === "reinstate_gymnast") {
        return { key: base, one: `Reinstated ${g}`, many: (n) => `Reinstated ${plural(n, "gymnast")}` };
      }
      const clauses: { one: string; many: (n: number) => string; k: string }[] = [];
      if (c.paid) {
        if (c.paid.new === true) {
          const credit = c.credit_used?.new ? ` (+${money(c.credit_used.new)} credit)` : "";
          clauses.push({
            k: "paid:1",
            one: `Marked paid: ${g}${c.amount_paid?.new != null ? ` ${money(c.amount_paid.new)}` : ""}${credit}`,
            many: (n) => `Marked ${plural(n, "gymnast")} paid`,
          });
        } else {
          clauses.push({ k: "paid:0", one: `Unmarked paid: ${g}`, many: (n) => `Unmarked paid for ${plural(n, "gymnast")}` });
        }
      } else if (c.amount_paid || c.credit_used || c.paid_date) {
        clauses.push({ k: "pay", one: `Corrected ${g}'s payment`, many: (n) => `Corrected ${plural(n, "gymnast")}' payments` });
      }
      if (c.debt_added) {
        const verb = c.debt_added.new === true ? "Ticked" : "Unticked";
        clauses.push({
          k: `debt:${verb}`,
          one: `${verb} debt added on BARS for ${g}`,
          many: (n) => `${verb} debt added on BARS for ${plural(n, "gymnast")}`,
        });
      }
      if (c.marked_paid_bars) {
        const verb = c.marked_paid_bars.new === true ? "Marked" : "Unmarked";
        clauses.push({
          k: `bars:${verb}`,
          one: `${verb} paid on BARS: ${g}`,
          many: (n) => `${verb} ${plural(n, "gymnast")} paid on BARS`,
        });
      }
      if (c.fee_level_id) {
        const id = str(c.fee_level_id.new);
        const label = id ? (ctx.feeLevels.get(id) ?? "a removed fee level") : null;
        clauses.push({
          k: `level:${id}`,
          one: label ? `Set ${g}'s fee level to ${label}` : `Cleared ${g}'s fee level`,
          many: (n) =>
            label ? `Set ${plural(n, "gymnast")}' fee level to ${label}` : `Cleared ${plural(n, "gymnast")}' fee level`,
        });
      }
      if (r.redacted.includes("full_name") || r.redacted.includes("dob")) {
        clauses.push({ k: "details", one: `Edited ${g}'s details`, many: (n) => `Edited ${plural(n, "gymnast")}' details` });
      } else if (r.redacted.includes("notes")) {
        clauses.push({ k: "note", one: "Edited a gymnast note", many: (n) => `Edited ${plural(n, "gymnast note")}` });
      }
      if (clauses.length === 0) return null;
      const key = `${base}|${clauses.map((x) => x.k).join(",")}`;
      if (clauses.length === 1) return { key, one: clauses[0].one, many: clauses[0].many };
      return { key, one: clauses.map((x) => x.one).join("; "), many: (n) => `Edited ${plural(n, "gymnast")}` };
    }

    case "comp_entry_gymnast_extras": {
      const extraId = str(r.row_key.extra_id);
      const extra = (extraId && ctx.extras.get(extraId)) || "an extra";
      const g = gymnast(r.row_key.gymnast_id);
      const verb = r.op === "insert" ? "Added" : "Removed";
      return {
        key: `${base}|${extraId}`,
        one: `${verb} ${extra} for ${g}`,
        many: (n) => `${verb} ${extra} for ${plural(n, "gymnast")}`,
      };
    }

    case "comp_entry_fee_levels":
    case "comp_entry_extras": {
      const fee = r.table_name === "comp_entry_fee_levels";
      const noun = fee ? "fee level" : "extra";
      const amountCol = fee ? "organiser_fee" : "price";
      const live = r.row_id ? (fee ? ctx.feeLevels : ctx.extras).get(r.row_id) : undefined;
      if (r.op === "insert") {
        const subject = `${str(c.label?.new) ?? "?"} ${money(c[amountCol]?.new)}`;
        return {
          key: base,
          one: `Added ${noun} ${subject}`,
          subject,
          many: (_n, subjects) => `Added ${noun}s: ${subjects.join(", ")}`,
        };
      }
      if (r.op === "delete") {
        const subject = str(c.label?.old) ?? "?";
        return {
          key: base,
          one: `Removed ${noun} ${subject}`,
          subject,
          many: (_n, subjects) => `Removed ${noun}s: ${subjects.join(", ")}`,
        };
      }
      const parts: string[] = [];
      if (c.label) parts.push(`Renamed ${noun} ${str(c.label.old)} → ${str(c.label.new)}`);
      if (c[amountCol]) {
        const label = str(c.label?.new) ?? live ?? `a removed ${noun}`;
        parts.push(`Changed ${label} ${money(c[amountCol].old)} → ${money(c[amountCol].new)}`);
      }
      if (parts.length === 0) return null;
      return { key: `${base}|${r.row_id}`, one: parts.join("; ") };
    }

    case "comp_entry_staff": {
      if (r.op === "insert") {
        const name = person(c.profile_id?.new);
        return c.staff_role?.new === "judge"
          ? { key: `${base}|${r.row_id}`, one: `Added judge ${name} (pending approval)` }
          : { key: `${base}|${r.row_id}`, one: `Added coach ${name}` };
      }
      if (r.op === "delete") {
        return { key: `${base}|${r.row_id}`, one: `Removed ${person(c.profile_id?.old)}` };
      }
      const profileId = c.profile_id ? c.profile_id.new : r.row_id ? ctx.staffProfile.get(r.row_id) : undefined;
      const name = person(profileId);
      const key = `${base}|${r.row_id}`;
      if (r.action === "approve_judge") return { key, one: `Approved judge ${name}` };
      const parts: string[] = [];
      if (c.profile_id) parts.push(`Replaced ${person(c.profile_id.old)} with ${name}`);
      if (c.staff_role) parts.push(`Changed ${name} from ${str(c.staff_role.old)} to ${str(c.staff_role.new)}`);
      if (c.transport) {
        const t = str(c.transport.new);
        parts.push(t ? `Changed ${name}'s transport to ${TRANSPORT[t] ?? t}` : `Cleared ${name}'s transport`);
      }
      if (r.action === "judge_approval_reset") {
        return parts.length > 0
          ? { key, one: parts.join("; "), secondary: "judge approval reset" }
          : { key, one: `Judge approval reset for ${name}` };
      }
      if (parts.length === 0) return null;
      return { key, one: parts.join("; ") };
    }

    case "comp_external_details": {
      if (r.op === "delete") return { key: base, one: "Removed the competition's deadlines (shared with every club)" };
      const parts: string[] = [];
      for (const [col, label] of DEADLINES) {
        if (!c[col]) continue;
        parts.push(
          r.op === "insert"
            ? `Set ${label} to ${dateOrNotSet(c[col].new)}`
            : `Changed ${label} ${dateOrNotSet(c[col].old)} → ${dateOrNotSet(c[col].new)}`
        );
      }
      if (parts.length === 0) return null;
      const text = parts.join("; ");
      return { key: base, one: `${text[0].toUpperCase()}${text.slice(1)} (shared with every club)` };
    }

    case "comp_events": {
      if (r.op === "insert") return { key: base, one: "Added the competition to the calendar" };
      if (r.op === "delete") return { key: base, one: "Deleted the competition" };
      const fields = keys.map((k) => EVENT_FIELDS[k]).filter(Boolean);
      if (fields.length === 0) return null;
      return { key: base, one: `Competition details changed (${fields.join(", ")})` };
    }

    case "comp_event_sites":
      return {
        key: base,
        one: r.op === "insert" ? "Club added to the competition" : "Club removed from the competition",
      };
  }
  return null;
}

function describeEntry(r: ActivityRow, rows: ActivityRow[], ctx: ActivityContext, base: string): Desc | null {
  const c = r.changes;
  if (r.op === "insert") return { key: base, one: "Created entry" };
  if (r.op === "delete") return { key: base, one: "Deleted the draft" };

  switch (r.action) {
    case "request_signoff":
      return {
        key: base,
        one: c.status?.old === "declined" ? "Resubmitted for sign-off" : "Requested sign-off",
      };
    case "sign_off":
      return {
        key: base,
        one: `Signed off competition request${c.late_notice_acknowledged?.new === true ? " (late notice acknowledged)" : ""}`,
      };
    case "decline":
      return { key: base, one: "Declined" };
    case "confirm_pricing":
      return { key: base, one: `Confirmed parent prices (${upliftAt(r, rows, ctx)}% uplift)` };
    case "pricing_cleared":
      // An uplift change clears the confirmation in the same row update.
      if (c.uplift_pct) {
        return {
          key: base,
          one: `Changed uplift ${str(c.uplift_pct.old)}% → ${str(c.uplift_pct.new)}%`,
          secondary: "parent price confirmation cleared",
        };
      }
      return { key: base, one: "Parent price confirmation cleared (prices changed)", clearsOnly: true };
    case "po_request_sent":
      return { key: base, one: "Marked PO request as emailed to Finance" };
    case "record_po_number":
      return { key: base, one: `Recorded PO number ${str(c.po_number?.new) ?? ""}`.trim() };
    case "correct_po_number":
      return { key: base, one: `Corrected PO number ${str(c.po_number?.old)} → ${str(c.po_number?.new)}` };
    case "mark_entered":
      return { key: base, one: "Marked entered with organiser" };
    case "mark_organiser_paid":
      return { key: base, one: "Marked organiser paid" };
    case "undo_organiser_paid":
      return { key: base, one: "Unmarked organiser paid" };
    case "complete":
      return { key: base, one: "Marked completed" };
    case "withdraw":
      return { key: base, one: "Withdrew entry" };
    case "undo_po_request":
      return { key: base, one: "Undid PO request" };
    case "undo_entered":
      return { key: base, one: "Undid 'entered'" };
    case "status_changed":
      return { key: base, one: `Status changed ${stageLabel(c.status?.old)} → ${stageLabel(c.status?.new)}` };
    case "remove_gymnast_data": {
      const n = Number(r.detail?.gymnasts ?? 0);
      return { key: base, one: `Removed gymnast details (${plural(n, "gymnast")})` };
    }
  }

  const parts: string[] = [];
  if (c.uplift_pct) parts.push(`Changed uplift ${str(c.uplift_pct.old)}% → ${str(c.uplift_pct.new)}%`);
  if (c.judges_required) parts.push(`Set judges required to ${str(c.judges_required.new)}`);
  if (r.redacted.includes("notes")) parts.push("Edited entry notes");
  if (parts.length === 0) return null;
  return { key: base, one: parts.join("; ") };
}

/**
 * The uplift when prices were confirmed: the old value of the first uplift
 * change after this row, or the current uplift if there's none. Rows load
 * newest first, so every later row is present.
 */
function upliftAt(r: ActivityRow, rows: ActivityRow[], ctx: ActivityContext): string {
  let next: ActivityRow | null = null;
  for (const x of rows) {
    if (x.table_name === "comp_entries" && x.id > r.id && x.changes.uplift_pct && (!next || x.id < next.id)) next = x;
  }
  return next ? (str(next.changes.uplift_pct.old) ?? "?") : String(ctx.upliftPct);
}

/** Groups rows by request and describes each group. Newest first. */
export function buildActivity(rows: ActivityRow[], ctx: ActivityContext): ActivityLine[] {
  const groups = new Map<number, ActivityRow[]>();
  for (const r of rows) groups.set(r.tx_id, [...(groups.get(r.tx_id) ?? []), r]);

  const out: ActivityLine[] = [];
  const ordered = [...groups.values()].sort(
    (a, b) => Math.max(...b.map((x) => x.id)) - Math.max(...a.map((x) => x.id))
  );

  for (const group of ordered) {
    const sorted = [...group].sort((a, b) => a.id - b.id);
    const first = sorted[0];
    // Start an entry: the event, club and deadline inserts read as one "Created entry".
    const created = sorted.some((r) => r.table_name === "comp_entries" && r.op === "insert");
    const newEvent = created && sorted.some((r) => r.table_name === "comp_events" && r.op === "insert");

    const merged = new Map<string, { desc: Desc; n: number; subjects: string[]; id: number; key: boolean }>();
    let clears = false;
    for (const r of sorted) {
      if (
        created &&
        r.op === "insert" &&
        ["comp_events", "comp_event_sites", "comp_external_details"].includes(r.table_name)
      ) {
        continue;
      }
      const d = describe(r, rows, ctx);
      if (!d) continue;
      if (d.clearsOnly) {
        clears = true;
        continue;
      }
      if (created && r.table_name === "comp_entries" && r.op === "insert" && newEvent) {
        d.one = "Created entry for a new competition";
      }
      const m = merged.get(d.key);
      if (m) {
        m.n++;
        if (d.subject) m.subjects.push(d.subject);
      } else {
        merged.set(d.key, {
          desc: d,
          n: 1,
          subjects: d.subject ? [d.subject] : [],
          id: r.id,
          key: r.table_name === "comp_entries" && KEY_ACTIONS.has(r.action ?? ""),
        });
      }
    }

    const lines = [...merged.values()];
    if (lines.length === 0 && clears) {
      lines.push({
        desc: { key: "clears", one: "Parent price confirmation cleared (prices changed)" },
        n: 1,
        subjects: [],
        id: first.id,
        key: false,
      });
      clears = false;
    }

    const actor = first.actor_id ? (ctx.people.get(first.actor_id) ?? "Unknown") : "System";
    const when = whenLabel(first.created_at, ctx.today);
    lines.forEach((m, i) => {
      const secondary = [m.desc.secondary, i === 0 && clears ? "parent price confirmation cleared" : null]
        .filter(Boolean)
        .join(" · ");
      out.push({
        id: m.id,
        text: m.n > 1 && m.desc.many ? m.desc.many(m.n, m.subjects) : m.desc.one,
        secondary: secondary || null,
        key: m.key,
        actor,
        when,
      });
    });
  }
  return out;
}
