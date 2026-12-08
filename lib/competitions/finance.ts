// The Finance PO request (plan §8): the summary a co-ordinator copies or
// emails to Finance once an entry is Ready for PO. Pure: no Next or Supabase
// imports. The Hub sends nothing itself; this only builds the text and the
// mailto link from data the entry page has already loaded.

import { MONTHS_SHORT, parseWeekDate } from "@/lib/rota/week";
import { dayDateLabel, eventDateLabel } from "@/lib/competitions/entries";
import { daysBetween, FINANCE_EMAILS } from "@/lib/competitions/health";
import { gbp } from "@/lib/competitions/money";

export type FinanceSummaryInput = {
  siteName: string;
  title: string;
  /** "YYYY-MM-DD" */
  startDate: string;
  endDate: string;
  entryDeadline: string | null;
  paymentDeadline: string | null;
  /** Σ non-withdrawn organiser fees (money.ts entryTotals). */
  organiserFeesPence: number;
  /** Non-withdrawn gymnasts. */
  gymnasts: number;
  /** Non-withdrawn gymnasts with debt added, paid and marked paid on BARS. */
  gymnastsDone: number;
  signedOffBy: string | null;
  /** London date of signed_off_at. */
  signedOffDate: string | null;
  lateNoticeAcknowledged: boolean;
  /** The viewer's full name. */
  signedBy: string;
  /** London date, "YYYY-MM-DD". */
  today: string;
};

/** "6 Nov 2026" */
function fullDate(iso: string): string {
  const d = parseWeekDate(iso);
  if (!d) return iso;
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function financeSubject(i: Pick<FinanceSummaryInput, "siteName" | "title">): string {
  return `Competition Entry Payment – PO Request – ${i.siteName} – ${i.title}`;
}

export function financeSummary(i: FinanceSummaryInput): string {
  const signOff = [i.signedOffBy, i.signedOffDate ? fullDate(i.signedOffDate) : null].filter(Boolean).join(", ");
  const lines = [
    "Competition Entry Payment – PO Request",
    `Club: ${i.siteName}`,
    `Competition: ${i.title}`,
    `Competition date: ${eventDateLabel(i.startDate, i.endDate)}`,
    `Entry deadline: ${i.entryDeadline ? dayDateLabel(i.entryDeadline) : "not set"}`,
    `Payment deadline: ${i.paymentDeadline ? dayDateLabel(i.paymentDeadline) : "not set"}`,
    `Estimated total entry cost: ${gbp(i.organiserFeesPence)}`,
    `Number of gymnasts to be entered: ${i.gymnasts}`,
    `All entry fees collected and marked paid on BARS: ${
      i.gymnasts > 0 && i.gymnastsDone === i.gymnasts ? "Yes" : "No"
    } (${i.gymnastsDone}/${i.gymnasts})`,
    `HOG sign-off: ${signOff || "—"}`,
  ];
  if (i.lateNoticeAcknowledged) {
    const days = i.entryDeadline ? daysBetween(i.today, i.entryDeadline) : null;
    lines.push(
      `LATE NOTICE: under the 4-week policy standard (2 weeks is the absolute minimum)${
        days !== null ? ` — ${days} day${days === 1 ? "" : "s"} to the entry deadline` : ""
      }`
    );
  }
  lines.push(`Signed: ${i.signedBy}`);
  return lines.join("\n");
}

/** mailto: to Finance, pre-filled. Newlines go through as %0A. */
export function financeMailto(subject: string, body: string): string {
  return `mailto:${FINANCE_EMAILS.join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
