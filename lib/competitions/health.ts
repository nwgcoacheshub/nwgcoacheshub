// Health, waiting-on, missing info, next deadline and Ready for PO for an
// external competition entry (docs/investigations/competitions-phase4-plan.md
// §2 and §13). The only place these rules and their thresholds live: the
// overview, the entry page, the calendar and the dashboard card all ask this
// file. Checked by scripts/check-comp-health.ts (npm run check:health).
//
// Pure: no Next or Supabase imports. Dates are "YYYY-MM-DD" strings compared as
// strings. "Today" is always the London date, worked out on the server and
// passed in; the browser never decides it.

import { addDays, formatWeekDate, MONTHS_SHORT, parseWeekDate } from "@/lib/rota/week";
import type { Capabilities } from "@/lib/capabilities";
import type { EntryFacts, EntryStatus } from "@/lib/competitions/entries";

// ---------------------------------------------------------------------------
// Constants: the only place thresholds live
// ---------------------------------------------------------------------------

/** po_due_by = entry_deadline − 28 days (matches comp_entry_sign_off, 0033). */
export const PO_LEAD_DAYS = 28;
/** Q3: collect_by = po_due_by. One constant, so it can move later. */
export const COLLECT_BY_OFFSET_FROM_PO_DUE_DAYS = 0;
/** Amber window for the date-based rules. */
export const DUE_SOON_DAYS = 7;
/** Q4: Monday–Friday only, no bank holidays. */
export const PO_NUMBER_AMBER_WORKING_DAYS = 3;
export const PO_NUMBER_RED_WORKING_DAYS = 5;
/** Days to the competition. */
export const JUDGES_SHORT_AMBER_DAYS = 21;
export const JUDGES_SHORT_RED_DAYS = 14;
/** Q2(a) */
export const JUDGE_PENDING_AMBER_DAYS = 21;
export const JUDGE_PENDING_RED_DAYS = 14;
export const DATA_REMOVAL_MONTHS = 12;
export const FINANCE_EMAILS = ["luke@nilewilsongymnastics.com", "karnika@nwga.co.uk"];

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const londonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** A timestamptz (ISO string) as its Europe/London date, "YYYY-MM-DD". */
export function londonDateOf(iso: string | null): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const parts = londonParts.formatToParts(t);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function shift(iso: string, days: number): string {
  return formatWeekDate(addDays(parseWeekDate(iso)!, days));
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseWeekDate(to)!.getTime() - parseWeekDate(from)!.getTime()) / MS_PER_DAY);
}

/** "3 Nov", or "3 Nov 2027" when it isn't this year. */
export function shortDate(iso: string, today: string): string {
  const d = parseWeekDate(iso);
  if (!d) return iso;
  const base = `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? base : `${base} ${d.getUTCFullYear()}`;
}

/**
 * Mon–Fri days d with from < d ≤ today. Requested Mon 2 Nov, checked Mon 9 Nov
 * → 3, 4, 5, 6, 9 = 5.
 */
export function workingDaysAfter(from: string, today: string): number {
  let count = 0;
  for (let d = shift(from, 1); d <= today; d = shift(d, 1)) {
    const day = parseWeekDate(d)!.getUTCDay();
    if (day !== 0 && day !== 6) count++;
  }
  return count;
}

/**
 * endDate + 12 months, matching (end + interval '12 months')::date in 0035:
 * 29 Feb lands on 28 Feb, not 1 Mar.
 */
export function removalDueDate(endDate: string): string {
  const [y, m, d] = endDate.split("-").map(Number);
  const months = m - 1 + DATA_REMOVAL_MONTHS;
  const year = y + Math.floor(months / 12);
  const month = months % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return formatWeekDate(new Date(Date.UTC(year, month, Math.min(d, lastDay))));
}

// ---------------------------------------------------------------------------
// Derived dates and states
// ---------------------------------------------------------------------------

const OPEN_FINISHED: readonly EntryStatus[] = ["completed", "declined", "withdrawn"];

function finished(f: EntryFacts): boolean {
  return OPEN_FINISHED.includes(f.status);
}

function activeGymnasts(f: EntryFacts) {
  return f.gymnasts.filter((g) => !g.withdrawn);
}

/**
 * entry_deadline − 28 days, or null. For callers holding only the deadline
 * (the calendar panel shows it on events with no entry the viewer can see).
 */
export function poDueFromDeadline(entryDeadline: string | null): string | null {
  return entryDeadline ? shift(entryDeadline, -PO_LEAD_DAYS) : null;
}

/** entry_deadline − 28 days, or null. */
export function poDueBy(f: EntryFacts): string | null {
  return poDueFromDeadline(f.entryDeadline);
}

/** po_due_by − offset (the same date today, Q3), or null. */
export function collectBy(f: EntryFacts): string | null {
  const po = poDueBy(f);
  return po ? shift(po, -COLLECT_BY_OFFSET_FROM_PO_DUE_DAYS) : null;
}

/**
 * Collecting, at least one gymnast still in, and every one of them has debt
 * added, paid and marked paid on BARS. The PO-request RPC's precondition,
 * without its pricing check: unconfirmed prices are a missing item instead.
 */
export function isReadyForPo(f: EntryFacts): boolean {
  const active = activeGymnasts(f);
  return (
    f.status === "collecting" &&
    active.length > 0 &&
    active.every((g) => g.debtAdded && g.paid && g.markedPaidBars)
  );
}

/** po_due_by has passed: the sign-off RPC's late test (v_deadline − 28 < today). */
export function isLate(f: EntryFacts, today: string): boolean {
  const po = poDueBy(f);
  return po !== null && po < today;
}

export type DisplayStage = EntryStatus | "ready";

export const STAGE_LABELS: Record<DisplayStage, string> = {
  draft: "Draft",
  awaiting_signoff: "Awaiting sign-off",
  collecting: "Collecting payments",
  ready: "Ready for PO",
  po_request_sent: "PO requested",
  po_received: "PO received",
  entered: "Entered",
  completed: "Completed",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

/** "ready" when Ready for PO, otherwise the stored status. */
export function displayStage(f: EntryFacts): DisplayStage {
  return isReadyForPo(f) ? "ready" : f.status;
}

export const STEPS = [
  "Draft",
  "Sign-off",
  "Payments",
  "PO request",
  "PO received",
  "Entered",
  "Completed",
] as const;

/**
 * Position on the 7-step stepper. Ready and PO requested share step 3. A
 * declined entry sits back at sign-off; a withdrawn one has no step (null).
 */
export function stepIndex(f: EntryFacts): number | null {
  switch (displayStage(f)) {
    case "draft":
      return 0;
    case "awaiting_signoff":
    case "declined":
      return 1;
    case "collecting":
      return 2;
    case "ready":
    case "po_request_sent":
      return 3;
    case "po_received":
      return 4;
    case "entered":
      return 5;
    case "completed":
      return 6;
    case "withdrawn":
      return null;
  }
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export type HealthLevel = "red" | "amber" | "green" | "grey";

export type HealthReason = {
  level: "red" | "amber";
  text: string;
  /** Shown, but doesn't count toward the level (the late-notice note). */
  info?: boolean;
};

export type Health = { level: HealthLevel; reasons: HealthReason[] };

const SEVERITY: Record<HealthLevel, number> = { red: 3, amber: 2, green: 1, grey: 0 };

export function healthSeverity(level: HealthLevel): number {
  return SEVERITY[level];
}

/** Red once `date` has passed, amber from `DUE_SOON_DAYS` before it, else null. */
function dateLevel(date: string, today: string): "red" | "amber" | null {
  if (today > date) return "red";
  if (today >= shift(date, -DUE_SOON_DAYS)) return "amber";
  return null;
}

/** Red at ≤ redDays to the competition, amber at ≤ amberDays, else null. */
function startLevel(f: EntryFacts, today: string, amberDays: number, redDays: number) {
  const d = daysBetween(today, f.eventStartDate);
  if (d <= redDays) return "red" as const;
  if (d <= amberDays) return "amber" as const;
  return null;
}

function inDays(f: EntryFacts, today: string): string {
  const d = daysBetween(today, f.eventStartDate);
  if (d > 1) return `competition in ${d} days`;
  if (d === 1) return "competition tomorrow";
  if (d === 0) return "competition today";
  return "competition has started";
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

const LATE_ACCEPTED = "HOG accepted the late notice";

export function health(f: EntryFacts, today: string): Health {
  if (finished(f)) return { level: "grey", reasons: [] };

  const reasons: HealthReason[] = [];
  const s = f.status;
  const po = poDueBy(f);
  const collect = collectBy(f);
  const active = activeGymnasts(f);

  // H1: sign-off not given.
  if ((s === "draft" || s === "awaiting_signoff") && po) {
    let level = dateLevel(po, today);
    if (level === "red" && f.lateNoticeAcknowledged) level = "amber";
    if (level) {
      const what = s === "draft" ? "Sign-off not requested" : "Sign-off outstanding";
      const when = today > po ? `PO was due by ${shortDate(po, today)}` : `PO due by ${shortDate(po, today)}`;
      reasons.push({
        level,
        text:
          today > po && f.lateNoticeAcknowledged
            ? `${what} — ${when} · ${LATE_ACCEPTED}`
            : `${what} — ${when}`,
      });
    }
  }

  // Late notice note (informational only).
  if ((s === "draft" || s === "awaiting_signoff") && isLate(f, today)) {
    reasons.push({ level: "amber", text: "Late notice", info: true });
  }

  // H2: PO request not sent.
  if (s === "collecting" && po) {
    let level = dateLevel(po, today);
    if (level === "red" && f.lateNoticeAcknowledged) level = "amber";
    if (level) {
      const ready = isReadyForPo(f) ? "Ready for PO — email Finance" : "PO request not sent";
      const when = today > po ? `was due by ${shortDate(po, today)}` : `due by ${shortDate(po, today)}`;
      reasons.push({
        level,
        text:
          today > po && f.lateNoticeAcknowledged
            ? `${ready} — ${when} · ${LATE_ACCEPTED}`
            : `${ready} — ${when}`,
      });
    }
  }

  // H3: parents not all paid.
  if (s === "collecting" && collect) {
    const unpaid = active.filter((g) => !(g.paid && g.markedPaidBars)).length;
    const level = unpaid > 0 ? dateLevel(collect, today) : null;
    if (level) {
      const of = `${unpaid} of ${plural(active.length, "gymnast")} unpaid`;
      reasons.push({
        level,
        text:
          level === "red"
            ? `${of} — collect-by date ${shortDate(collect, today)} has passed`
            : `${of} — collect by ${shortDate(collect, today)}`,
      });
    }
  }

  // H4: no PO number yet.
  if (s === "po_request_sent" && f.poRequestedDate) {
    const wd = workingDaysAfter(f.poRequestedDate, today);
    const level =
      wd >= PO_NUMBER_RED_WORKING_DAYS
        ? "red"
        : wd >= PO_NUMBER_AMBER_WORKING_DAYS
          ? "amber"
          : null;
    if (level) {
      reasons.push({
        level,
        text: `PO request emailed ${shortDate(f.poRequestedDate, today)} — ${plural(wd, "working day")}, no PO number yet`,
      });
    }
  }

  // H5: not entered with the organiser.
  if ((s === "po_request_sent" || s === "po_received") && f.entryDeadline) {
    const level = dateLevel(f.entryDeadline, today);
    if (level) {
      const d = shortDate(f.entryDeadline, today);
      reasons.push({
        level,
        text:
          level === "red"
            ? `Entry deadline ${d} passed — not entered`
            : `Not yet entered with organiser — entry deadline ${d}`,
      });
    }
  }

  // H6: organiser not paid.
  if ((s === "po_received" || s === "entered") && !f.organiserPaid && f.paymentDeadline) {
    const level = dateLevel(f.paymentDeadline, today);
    if (level) {
      const d = shortDate(f.paymentDeadline, today);
      reasons.push({
        level,
        text:
          level === "red"
            ? `Organiser payment deadline ${d} passed — not paid`
            : `Organiser not paid — payment deadline ${d}`,
      });
    }
  }

  // H7: judges short.
  if (f.judges.length < f.judgesRequired) {
    const level = startLevel(f, today, JUDGES_SHORT_AMBER_DAYS, JUDGES_SHORT_RED_DAYS);
    if (level) {
      reasons.push({
        level,
        text: `Judges: ${f.judges.length} of ${f.judgesRequired} found — ${inDays(f, today)}`,
      });
    }
  }

  // H8: a judge pending approval.
  const pending = f.judges.filter((j) => !j.approved).length;
  if (pending > 0) {
    const level = startLevel(f, today, JUDGE_PENDING_AMBER_DAYS, JUDGE_PENDING_RED_DAYS);
    if (level) {
      reasons.push({
        level,
        text: `Judges: ${f.judges.length - pending} of ${f.judges.length} approved — ${inDays(f, today)}`,
      });
    }
  }

  // H9: competition finished, not marked completed.
  if (s === "entered" && today > f.eventEndDate) {
    reasons.push({ level: "amber", text: "Competition finished — mark completed" });
  }

  const counted = reasons.filter((r) => !r.info);
  const level: HealthLevel = counted.some((r) => r.level === "red")
    ? "red"
    : counted.some((r) => r.level === "amber")
      ? "amber"
      : "green";
  return { level, reasons };
}

// ---------------------------------------------------------------------------
// Waiting on
// ---------------------------------------------------------------------------

export type WaitingParty = "coordinator" | "hog" | "finance" | "judge_approver" | "none";

export type WaitingOn = {
  party: WaitingParty;
  /** "Head of Gymnastics", "Finance (PO number)", "—" … */
  label: string;
  /** For compact cells: "HOG", "Finance" … */
  short: string;
};

const WAITING: Record<WaitingParty, Omit<WaitingOn, "party">> = {
  coordinator: { label: "Co-ordinator", short: "Co-ordinator" },
  hog: { label: "Head of Gymnastics", short: "HOG" },
  finance: { label: "Finance (PO number)", short: "Finance" },
  judge_approver: { label: "RGM / HOG", short: "RGM / HOG" },
  none: { label: "—", short: "—" },
};

function waiting(party: WaitingParty): WaitingOn {
  return { party, ...WAITING[party] };
}

export function waitingOn(f: EntryFacts): WaitingOn {
  switch (f.status) {
    case "completed":
    case "declined":
    case "withdrawn":
      return waiting("none");
    case "awaiting_signoff":
      return waiting("hog");
    case "po_request_sent":
      return waiting("finance");
    case "draft":
    case "collecting":
    case "po_received":
      return waiting("coordinator");
    case "entered":
      return waiting(f.judges.some((j) => !j.approved) ? "judge_approver" : "none");
  }
}

/**
 * Whether the next action on this entry is the viewer's ("You" in the
 * overview; everyone else sees the role label). Capabilities only, never job
 * titles, and the same rules as the dashboard card (plan §10):
 *   (a) sign-off / decline: sign_off_competitions, on an entry awaiting it
 *   (b) confirm prices: confirm_comp_pricing at the site, from
 *       awaiting_signoff onward, while prices aren't confirmed
 *   (c) judge approval: approve_judges, with a judge pending on an open entry
 *   (d) Co-ordinator steps: only at the viewer's own site (ownSiteId). Being
 *       able to edit every site's entries (all_sites_scope) doesn't make every
 *       club's co-ordinator work yours, and Head Office (null) never gets it.
 * Finance isn't a Hub user, so a Finance wait is never "You".
 */
export function isWaitingOnViewer(f: EntryFacts, c: Capabilities, siteId: string): boolean {
  if (finished(f)) return false;
  const party = waitingOn(f).party;

  // (a)
  if (party === "hog" && c.caps.has("sign_off_competitions")) return true;

  // (b) hasSiteCapability(c, "confirm_comp_pricing", siteId), spelled out:
  // lib/capabilities.ts imports the server Supabase client, and this file
  // stays pure so the check script can run it.
  if (
    f.status !== "draft" &&
    !f.pricingConfirmed &&
    c.caps.has("confirm_comp_pricing") &&
    (c.caps.has("all_sites_scope") || c.ownSiteId === siteId)
  ) {
    return true;
  }

  // (c)
  if (c.caps.has("approve_judges") && f.judges.some((j) => !j.approved)) return true;

  // (d)
  return (
    party === "coordinator" &&
    c.caps.has("edit_comp_entries") &&
    c.ownSiteId !== null &&
    c.ownSiteId === siteId
  );
}

// ---------------------------------------------------------------------------
// Missing info
// ---------------------------------------------------------------------------

const FROM_COLLECTING: readonly EntryStatus[] = [
  "collecting",
  "po_request_sent",
  "po_received",
  "entered",
];

/**
 * What still needs filling in, for open entries. Never changes the health
 * colour. "Judges required not set" is deliberately absent (Q1).
 */
export function missingInfo(f: EntryFacts): string[] {
  if (finished(f)) return [];
  const out: string[] = [];
  const active = activeGymnasts(f);

  if (!f.entryDeadline) out.push("No entry deadline");
  if (f.feeLevelCount === 0) out.push("No fee levels");
  if (active.length === 0) out.push("No gymnasts");

  const noLevel = active.filter((g) => !g.feeLevelSet).length;
  if (noLevel > 0) out.push(`Fee level not set for ${plural(noLevel, "gymnast")}`);

  if (!f.pricingConfirmed) out.push("Parent prices not confirmed");

  if (FROM_COLLECTING.includes(f.status)) {
    const noDebt = active.filter((g) => !g.debtAdded).length;
    if (noDebt > 0) out.push(`Debt not added on BARS for ${noDebt}`);
  }

  const notMarked = active.filter((g) => g.paid && !g.markedPaidBars).length;
  if (notMarked > 0) out.push(`${notMarked} paid but not marked paid on BARS`);

  if (f.coaches === 0) out.push("No coaches");

  return out;
}

// ---------------------------------------------------------------------------
// Next deadline
// ---------------------------------------------------------------------------

export type NextDeadline = {
  label: string;
  /** "YYYY-MM-DD" */
  date: string;
  tone: "red" | "amber" | null;
  /** "in 4 days", "6 days overdue", "today", "mark completed" */
  relative: string;
};

function relativeTo(date: string, today: string): string {
  const d = daysBetween(today, date);
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  if (d > 1) return `in ${d} days`;
  if (d === -1) return "1 day overdue";
  return `${-d} days overdue`;
}

function capped(level: "red" | "amber" | null, f: EntryFacts) {
  return level === "red" && f.lateNoticeAcknowledged ? "amber" : level;
}

export function nextDeadline(f: EntryFacts, today: string): NextDeadline | null {
  const po = poDueBy(f);
  switch (f.status) {
    case "draft":
    case "awaiting_signoff": {
      if (!po) return null;
      if (po < today && f.entryDeadline) {
        return {
          label: "Entry deadline",
          date: f.entryDeadline,
          // Owned by H1, which is already past its date.
          tone: capped("red", f),
          relative: relativeTo(f.entryDeadline, today),
        };
      }
      return { label: "PO due", date: po, tone: capped(dateLevel(po, today), f), relative: relativeTo(po, today) };
    }
    case "collecting": {
      if (isReadyForPo(f)) {
        if (!po) return null;
        return { label: "PO due", date: po, tone: capped(dateLevel(po, today), f), relative: relativeTo(po, today) };
      }
      const c = collectBy(f);
      if (!c) return null;
      return { label: "Collect by", date: c, tone: dateLevel(c, today), relative: relativeTo(c, today) };
    }
    case "po_request_sent":
    case "po_received":
      if (!f.entryDeadline) return null;
      return {
        label: "Entry deadline",
        date: f.entryDeadline,
        tone: dateLevel(f.entryDeadline, today),
        relative: relativeTo(f.entryDeadline, today),
      };
    case "entered":
      if (today > f.eventEndDate) {
        return { label: "Complete", date: f.eventEndDate, tone: "amber", relative: "mark completed" };
      }
      return {
        label: "Competition",
        date: f.eventStartDate,
        tone: null,
        relative: relativeTo(f.eventStartDate, today),
      };
    default:
      return null;
  }
}
