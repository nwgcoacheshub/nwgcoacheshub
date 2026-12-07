// One mapping from a Supabase/PostgREST error to the message a coach sees, for
// every External Competition Entries write (plan §1.3). Pure.

type DbError = { code?: string; message: string; details?: string | null } | null | undefined;

/**
 * Shown when an update or delete comes back with no error and 0 rows: RLS's
 * using clause filtered it out, so nothing was written. Every direct update
 * and delete selects "id" and checks for this.
 */
export const NOTHING_SAVED =
  "Nothing was saved. You may no longer have access, or the entry has changed. Refresh and try again.";

// Constraint name → message, checked against message and details.
const UNIQUE: [string, string][] = [
  ["comp_entries_event_id_site_id_key", "Your club already has an entry for this competition."],
  ["comp_entry_fee_levels_entry_label_idx", "There's already a fee level called that."],
  ["comp_entry_extras_entry_label_idx", "There's already an extra called that."],
  ["comp_entry_staff_entry_id_profile_id_key", "That person is already on this entry."],
];

const CHECKS: [string, string][] = [
  ["comp_entry_gymnasts_withdrawn_note_check", "Add a note saying why the gymnast was withdrawn."],
  ["comp_entry_gymnasts_full_name_check", "The gymnast's name must be 1–200 characters."],
  ["comp_entry_gymnasts_amount_paid_check", "The amount paid can't be negative."],
  ["comp_entry_gymnasts_credit_used_check", "The credit used can't be negative."],
  ["comp_entry_fee_levels_label_check", "The fee level name must be 1–100 characters."],
  ["comp_entry_fee_levels_organiser_fee_check", "The organiser fee can't be negative."],
  ["comp_entry_extras_label_check", "The extra's name must be 1–100 characters."],
  ["comp_entry_extras_price_check", "The extra's price can't be negative."],
  ["comp_entries_uplift_pct_check", "The uplift must be between 0% and 100%."],
  ["comp_entries_judges_required_check", "Judges required must be between 0 and 20."],
  ["comp_events_title_check", "The competition name must be 1–200 characters."],
  ["comp_events_dates_check", "The end date can't be before the start date."],
];

function matchConstraint(error: NonNullable<DbError>, table: [string, string][]): string | null {
  const text = `${error.message} ${error.details ?? ""}`;
  return table.find(([name]) => text.includes(name))?.[1] ?? null;
}

/**
 * The message to show for a failed write. `context` completes the fallback,
 * "Couldn't {context}: …" (default "save").
 */
export function compErrorMessage(error: DbError, context = "save"): string {
  if (!error) return `Couldn't ${context}.`;
  const code = error.code ?? "";

  // 1. RLS refusal on an insert/update with check. Shares 42501 with the RPC
  //    messages, so it's matched first, on PostgREST's wording.
  if (code === "42501" && /row-level security/i.test(error.message)) {
    return "You don't have permission to make this change.";
  }

  // 2. RPC and guard-trigger errors: written for users (0033, 0035, 0036).
  if (code === "42501" || code === "P0002" || code === "55000" || code === "22023") {
    return error.message;
  }

  // 3. Unique violations.
  if (code === "23505") {
    return matchConstraint(error, UNIQUE) ?? `Couldn't ${context}: ${error.message}`;
  }

  // 4. Check violations.
  if (code === "23514") {
    return matchConstraint(error, CHECKS) ?? `Couldn't ${context}: ${error.message}`;
  }

  // 5. The club isn't attached to the competition.
  if (code === "23503" && `${error.message} ${error.details ?? ""}`.includes("comp_entries_event_site_fkey")) {
    return "This club isn't attached to the competition.";
  }

  return `Couldn't ${context}: ${error.message}`;
}
