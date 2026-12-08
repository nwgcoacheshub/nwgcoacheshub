"use client";

import Link from "next/link";
import RemoveGymnastDataButton from "@/components/competitions/entry/RemoveGymnastDataButton";

export type OverviewRemovalRow = {
  entryId: string;
  siteName: string;
  title: string;
  dateLabel: string;
  gymnasts: number;
  dueLabel: string;
  due: boolean;
};

// The overview's card and club pill classes (EntriesOverview), as full literal strings.
const cardClass = "mb-3.5 overflow-hidden rounded-card border border-line bg-card shadow-card";
const cardHeadClass =
  "flex items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm font-bold text-ink";
const clubPillClass =
  "inline-block whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold text-white";

/**
 * Entries due (or due within 3 months) for gymnast data removal, shown only to
 * remove_comp_gymnast_data holders (plan §3, §5). Each row has the Remove
 * button, disabled until its due date; comp_entry_remove_gymnast_data (0035)
 * checks again. A removed entry drops off on the refresh.
 */
export default function RemovalCard({ rows }: { rows: OverviewRemovalRow[] }) {
  return (
    <div className={cardClass}>
      <h3 className={cardHeadClass}>
        <span>Due for gymnast data removal</span>
        <small className="text-xs font-normal text-slate">12 months after the competition · RGM / HOG</small>
      </h3>
      {rows.length === 0 ? (
        <div className="p-5 text-center text-[13px] text-slate">Nothing due for removal.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12.5px]">
            <tbody>
              {rows.map((x) => (
                <tr key={x.entryId}>
                  <td className="border-b border-line p-2.5">
                    <Link href={`/competitions/external-entries/${x.entryId}`} className="font-bold text-ink">
                      {x.title}
                    </Link>
                    <div className="text-xs text-slate">
                      {x.dateLabel} · {x.gymnasts} gymnast{x.gymnasts === 1 ? "" : "s"}
                    </div>
                  </td>
                  <td className="border-b border-line p-2.5">
                    <span className={clubPillClass}>{x.siteName}</span>
                  </td>
                  <td className="border-b border-line p-2.5">
                    {x.due ? (
                      <span className="font-semibold text-[#a02a1c]">Due since {x.dueLabel}</span>
                    ) : (
                      <span className="text-slate">Due {x.dueLabel}</span>
                    )}
                  </td>
                  <td className="border-b border-line p-2.5 text-right">
                    <RemoveGymnastDataButton
                      entryId={x.entryId}
                      title={`${x.title} — ${x.siteName}`}
                      gymnasts={x.gymnasts}
                      due={x.due}
                      dueLabel={x.dueLabel}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
