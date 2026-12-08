// Class strings shared by the entry page's cards. Same card, head and tint
// values as the overview (EntriesOverview) and the 4a stub; no new colours.
// Full literal strings so Tailwind sees every class.

export const cardClass = "mb-3.5 overflow-hidden rounded-card border border-line bg-card shadow-card";
export const cardHeadClass =
  "flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm font-bold text-ink";
export const cardSubClass = "text-xs font-normal text-slate";
export const cardBodyClass = "px-4 py-3";

/** The next-step card: orange to act, red while waiting on sign-off, plain once finished (mockup .next). */
export const nextCardClass = {
  act: "mb-3.5 overflow-hidden rounded-card border-2 border-orange bg-card shadow-card",
  wait: "mb-3.5 overflow-hidden rounded-card border-2 border-[#a02a1c] bg-card shadow-card",
  done: "mb-3.5 overflow-hidden rounded-card border-2 border-line bg-card shadow-card",
} as const;

/** A standard secondary button in the error red: Decline, Withdraw entry, Delete draft. */
export const dangerButtonClass =
  "rounded-lg border border-line bg-white px-3.5 py-2 text-[13px] font-bold text-[#a02a1c] hover:bg-background disabled:cursor-not-allowed disabled:opacity-60";

/** 🔒 explanation under a disabled control. */
export const lockClass = "rounded-lg bg-background px-2.5 py-[7px] text-xs text-slate";
export const errorClass =
  "rounded-lg border border-[#f3c9c4] bg-[#fdecea] px-3 py-[9px] text-[12.5px] text-[#a02a1c]";
export const warnClass = "rounded-lg bg-[#FCF3DD] px-2.5 py-2 text-[12.5px] text-[#B07C0C]";
export const okClass = "rounded-lg bg-[#E6F5EC] px-2.5 py-2 text-[12.5px] text-status-green";

export const thClass =
  "whitespace-nowrap border-b border-line bg-[#FAFBFC] px-2 py-[7px] text-left text-[11.5px] font-semibold text-slate";
export const tdClass = "border-b border-line px-2 py-[7px] align-middle";

export const sectionLabelClass = "text-[11px] font-bold uppercase tracking-[.04em] text-slate-light";
