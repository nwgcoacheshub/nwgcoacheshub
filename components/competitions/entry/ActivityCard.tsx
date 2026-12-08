import Link from "next/link";
import type { ActivityLine } from "@/lib/competitions/activity";
import { cardBodyClass, cardClass, cardHeadClass, cardSubClass, errorClass } from "./styles";

/**
 * The activity timeline (plan §6), read-only. Lines come from
 * lib/competitions/activity.ts, newest first; a key step has the orange dot.
 */
export default function ActivityCard({
  lines,
  truncated,
  olderHref,
  error,
}: {
  lines: ActivityLine[];
  /** More rows exist than were loaded. */
  truncated: boolean;
  /** Reloads the page with every row. */
  olderHref: string;
  error: string | null;
}) {
  return (
    <div className={cardClass}>
      <div className={cardHeadClass}>
        Activity <span className={cardSubClass}>{lines.length === 1 ? "1 action" : `${lines.length} actions`}</span>
      </div>
      <div className={cardBodyClass}>
        {error && <div className={errorClass}>{error}</div>}
        {lines.length === 0 && !error ? (
          <p className="text-[12.5px] text-slate">Nothing logged yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {lines.map((l) => (
              <li key={l.id} className="grid grid-cols-[14px_1fr] gap-2 py-1.5 text-[12.5px]">
                <span className={`mt-[5px] h-2 w-2 rounded-full ${l.key ? "bg-orange" : "bg-line"}`} />
                <div>
                  {l.text}
                  {l.secondary && <span className="text-slate"> · {l.secondary}</span>}
                  <div className="text-[11.5px] text-slate-light">
                    <b className="font-semibold text-slate">{l.actor}</b> · {l.when}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {truncated && (
          <Link href={olderHref} scroll={false} className="mt-1 inline-block text-xs font-semibold text-orange-dark">
            Show older
          </Link>
        )}
        <p className="mt-1.5 text-[11.5px] text-slate-light">
          Read-only. Gymnast names are looked up live, not stored in the log, so they disappear when gymnast details
          are removed.
        </p>
      </div>
    </div>
  );
}
