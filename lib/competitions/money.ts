// Money for external competition entries, in integer pence so totals can't
// drift (plan §2.4). Pure: no Next or Supabase imports. The database stores
// numeric(8,2) pounds; nothing here is stored, it's all computed for display
// and for the Finance PO request.

/** A numeric(8,2) pounds value from PostgREST (number or string) → pence. */
export function toPence(pounds: number | string | null | undefined): number {
  if (pounds === null || pounds === undefined || pounds === "") return 0;
  return Math.round(Number(pounds) * 100);
}

/** Integer n / d rounded half up (n, d ≥ 0), without float division. */
function divRoundHalfUp(n: number, d: number): number {
  return Math.floor((2 * n + d) / (2 * d));
}

/**
 * Parent price for an organiser fee: fee × (1 + uplift / 100), rounded to the
 * penny, half up. uplift_pct is numeric(5,2), so it's taken in hundredths of a
 * percent to keep the sum in integers: £19.99 at 17.5% → 2348.825p → 2349p.
 */
export function parentPricePence(feePence: number, upliftPct: number): number {
  const bp = Math.round(upliftPct * 100);
  return divRoundHalfUp(feePence * (10000 + bp), 10000);
}

/** Uplifted fee plus ticked extras. Extras aren't uplifted (0032). */
export function gymnastPricePence(
  feePence: number | null,
  upliftPct: number,
  extrasPence: number[]
): number {
  const fee = feePence === null ? 0 : parentPricePence(feePence, upliftPct);
  return extrasPence.reduce((sum, p) => sum + p, fee);
}

export type MoneyGymnast = {
  withdrawn: boolean;
  /** The gymnast's fee level's organiser fee, or null with no level set. */
  feePence: number | null;
  /** Prices of the extras ticked for this gymnast. */
  extrasPence: number[];
  paid: boolean;
  amountPaidPence: number;
  creditUsedPence: number;
};

export type EntryTotals = {
  /** Σ non-withdrawn gymnast prices */
  expectedPence: number;
  /** Σ amount_paid where paid */
  collectedPence: number;
  /** Σ credit_used */
  creditUsedPence: number;
  /** Σ non-withdrawn organiser fees */
  organiserFeesPence: number;
  /** expected − organiser fees */
  netPence: number;
};

export function entryTotals(gymnasts: MoneyGymnast[], upliftPct: number): EntryTotals {
  let expected = 0;
  let collected = 0;
  let credit = 0;
  let organiser = 0;
  for (const g of gymnasts) {
    if (!g.withdrawn) {
      expected += gymnastPricePence(g.feePence, upliftPct, g.extrasPence);
      organiser += g.feePence ?? 0;
    }
    if (g.paid) collected += g.amountPaidPence;
    credit += g.creditUsedPence;
  }
  return {
    expectedPence: expected,
    collectedPence: collected,
    creditUsedPence: credit,
    organiserFeesPence: organiser,
    netPence: expected - organiser,
  };
}

/** 2880 → "£28.80"; −500 → "−£5.00". */
export function gbp(pence: number): string {
  const sign = pence < 0 ? "−" : "";
  const abs = Math.abs(pence);
  const pounds = Math.floor(abs / 100).toLocaleString("en-GB");
  return `${sign}£${pounds}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * A typed pounds amount ("24", "24.5", "£24.50") → pence, or null if it isn't
 * a non-negative amount with at most 2 decimal places.
 */
export function parsePoundsToPence(input: string): number | null {
  const s = input.trim().replace(/^£/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** 2880 → "28.80": a numeric(8,2) value to send, or to prefill an input. */
export function penceToPounds(pence: number): string {
  return `${Math.floor(pence / 100)}.${String(pence % 100).padStart(2, "0")}`;
}
