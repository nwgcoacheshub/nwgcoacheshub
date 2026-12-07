import { gbp, type EntryTotals } from "@/lib/competitions/money";
import { cardBodyClass, cardClass, cardHeadClass } from "./styles";

/** Expected, collected, organiser fees and net, from money.ts entryTotals(). */
export default function MoneyCard({ totals, gymnasts }: { totals: EntryTotals; gymnasts: number }) {
  const row = "flex justify-between gap-3 py-1 text-[13px]";
  return (
    <div className={cardClass}>
      <div className={cardHeadClass}>Money</div>
      <div className={cardBodyClass}>
        <div className={row}>
          <span>Expected from parents</span>
          <b>{gbp(totals.expectedPence)}</b>
        </div>
        <div className={row}>
          <span>
            Collected so far
            {totals.creditUsedPence > 0 && (
              <span className="text-slate-light"> (+ {gbp(totals.creditUsedPence)} BARS credit used)</span>
            )}
          </span>
          <span>{gbp(totals.collectedPence)}</span>
        </div>
        <div className={row}>
          <span>Organiser fees ({gymnasts} × level fee)</span>
          <span>− {gbp(totals.organiserFeesPence)}</span>
        </div>
        <div className={`${row} mt-1 border-t border-line pt-2 font-bold`}>
          <span>Net to club</span>
          <span>{gbp(totals.netPence)}</span>
        </div>
        <p className="mt-1 text-[11.5px] text-slate-light">
          Covers admin, judging, travel and staffing. Extras are included in the parent total.
        </p>
      </div>
    </div>
  );
}
