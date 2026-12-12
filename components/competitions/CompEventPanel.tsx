"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { SiteOption } from "@/lib/rota/resolveSiteAccess";
import { fullDateLabel, safeHttpUrl, type CompEvent } from "@/lib/competitions/calendar";
import { dayDateLabel } from "@/lib/competitions/entries";
import { poDueFromDeadline, shortDate } from "@/lib/competitions/health";
import type { EntrySummary } from "@/lib/competitions/summary";
import { primaryButtonClass } from "@/components/formStyles";
import { TYPE_STYLES, typeTagClass } from "./eventTypeStyles";
import HealthDot from "./entries/HealthDot";
import StagePill from "./entries/StagePill";

const secClass = "mb-1.5 mt-4 text-[11px] font-bold uppercase tracking-[.04em] text-slate-light";
const noteClass = "rounded-lg bg-background px-2.5 py-2 text-xs text-slate";
const toneClass = { red: "text-[#a02a1c]", amber: "text-[#B07C0C]" } as const;

/**
 * Details for one competition, as a drawer from the right: its deadlines, and
 * for an external competition the club entries the viewer can read, with
 * links to each. It writes nothing. Closes on Escape, the scrim or ✕, and
 * hands focus back to whatever opened it.
 */
export default function CompEventPanel({
  event,
  sites,
  entries,
  entriesFailed,
  today,
  canSignOff,
  startSiteId,
  onClose,
}: {
  event: CompEvent;
  /** Every active site, in sort order. */
  sites: SiteOption[];
  /** This event's entries the viewer can read, by site; null if none. */
  entries: ReadonlyMap<string, EntrySummary> | null;
  entriesFailed: boolean;
  /** London date, "YYYY-MM-DD". */
  today: string;
  canSignOff: boolean;
  /** The viewer's own site, when they can start an entry there; else null. */
  startSiteId: string | null;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const href = safeHttpUrl(event.link);
  const attending = sites.filter((s) => event.siteIds.includes(s.id));
  const isExternal = event.source === "external";
  const poDue = poDueFromDeadline(event.entryDeadline);
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const order = new Map(sites.map((s, i) => [s.id, i]));
  const cards = [...(entries?.values() ?? [])].sort(
    (a, b) => (order.get(a.siteId) ?? 99) - (order.get(b.siteId) ?? 99)
  );
  const canStart =
    isExternal &&
    !entriesFailed &&
    startSiteId !== null &&
    event.endDate >= today &&
    !entries?.has(startSiteId);

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/25" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="comp-event-title"
        className="fixed inset-y-0 right-0 z-50 flex w-[440px] max-w-full flex-col bg-card shadow-[-8px_0_24px_rgba(40,48,56,.12)]"
      >
        <div className="border-b border-line px-[18px] py-4">
          <div className="flex items-center justify-between gap-3">
            <span className={`${typeTagClass} ${TYPE_STYLES[event.eventType].tag}`}>
              {event.eventType}
            </span>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="text-slate-light hover:text-slate-dark"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          <h2 id="comp-event-title" className="mt-2 text-lg font-bold text-ink">
            {event.title}
          </h2>
          <div className="mt-0.5 text-[13px] text-slate">{fullDateLabel(event)}</div>
        </div>

        <div className="flex-1 overflow-y-auto px-[18px] py-3.5">
          <dl className="grid grid-cols-[120px_1fr] gap-x-2.5 gap-y-1.5 text-[13px]">
            <dt className="text-slate-light">Venue</dt>
            <dd className="text-ink">{event.venue || "—"}</dd>
            <dt className="text-slate-light">Organiser</dt>
            <dd className="text-ink">{event.organiser || "—"}</dd>
            <dt className="text-slate-light">Link</dt>
            <dd className="min-w-0 break-words text-ink">
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-orange-dark hover:underline"
                >
                  {event.link}
                </a>
              ) : (
                event.link || "—"
              )}
            </dd>
            <dt className="text-slate-light">Notes</dt>
            <dd className="whitespace-pre-wrap break-words text-ink">{event.notes || "—"}</dd>
            {isExternal && (
              <>
                <dt className="text-slate-light">Entry deadline</dt>
                <dd className="text-ink">
                  {event.entryDeadline ? dayDateLabel(event.entryDeadline) : "—"}
                </dd>
                {poDue && (
                  <>
                    <dt className="text-slate-light">PO due by</dt>
                    <dd className="text-ink">
                      {dayDateLabel(poDue)}{" "}
                      <span className="text-slate-light">(entry deadline − 28 days)</span>
                    </dd>
                  </>
                )}
                <dt className="text-slate-light">Organiser payment</dt>
                <dd className="text-ink">
                  {event.paymentDeadline ? dayDateLabel(event.paymentDeadline) : "—"}
                </dd>
              </>
            )}
          </dl>

          <div className={secClass}>Clubs attending</div>
          <div className="flex flex-wrap gap-1">
            {event.allSites ? (
              <span className="rounded-full border border-line bg-white px-[7px] py-0.5 text-[11px] text-slate">
                All clubs
              </span>
            ) : attending.length > 0 ? (
              attending.map((s) => (
                <span
                  key={s.id}
                  className="rounded-full border border-line bg-white px-[7px] py-0.5 text-[11px] text-slate"
                >
                  {s.name}
                </span>
              ))
            ) : (
              <span className="rounded-full bg-[#EEF0F2] px-[7px] py-0.5 text-[11px] text-status-grey">
                No clubs yet
              </span>
            )}
          </div>

          {!isExternal ? (
            <div className={`${noteClass} mt-4`}>
              NWG-run competition. Details and pricing will live on the{" "}
              {event.source === "nwg" ? "NWG Competitions" : "Club Competitions"} page (coming
              soon).
            </div>
          ) : (
            !entriesFailed && (
              <>
                <div className={secClass}>Club entries ({cards.length})</div>
                {cards.length === 0 ? (
                  <p className="text-xs text-slate-light">No entries you can see.</p>
                ) : (
                  cards.map((x) => (
                    <EntryCard
                      key={x.entryId}
                      x={x}
                      site={siteName.get(x.siteId) ?? "Unknown club"}
                      today={today}
                      canSignOff={canSignOff}
                    />
                  ))
                )}

                {canStart && (
                  <>
                    <div className={secClass}>Your club</div>
                    <div className={noteClass}>
                      Not entering yet?{" "}
                      <Link
                        href={`/competitions/external-entries?start=${event.id}`}
                        className="font-semibold text-orange-dark hover:underline"
                      >
                        + Start an entry for this competition
                      </Link>{" "}
                      — creates a draft for your club; nothing is sent until you request sign-off.
                    </div>
                  </>
                )}
              </>
            )
          )}
        </div>
      </aside>
    </>
  );
}

/** One club's entry on this competition (the mockup's .site card). */
function EntryCard({
  x,
  site,
  today,
  canSignOff,
}: {
  x: EntrySummary;
  site: string;
  today: string;
  canSignOff: boolean;
}) {
  const href = `/competitions/external-entries/${x.entryId}`;
  let finishedLine: string | null = null;
  if (x.status === "declined") {
    finishedLine = x.declinedDate ? `Declined ${shortDate(x.declinedDate, today)}` : "Declined";
  } else if (x.status === "withdrawn") {
    finishedLine = x.withdrawnDate ? `Withdrawn ${shortDate(x.withdrawnDate, today)}` : "Withdrawn";
  }

  return (
    <div className="mb-2 rounded-[10px] border border-line px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <HealthDot level={x.health} small />
        <span className="flex-1 font-bold text-ink">{site}</span>
        <StagePill stage={x.stage} />
        {x.missingCount > 0 && (
          <span className="rounded-full bg-[#FCF3DD] px-[7px] py-px text-[11px] font-bold text-[#B07C0C]">
            ⚠ {x.missingCount} missing
          </span>
        )}
      </div>
      {finishedLine ? (
        <div className="mt-1 text-[11.5px] text-slate-light">{finishedLine}</div>
      ) : (
        <div className="mt-1 text-[11.5px] text-slate">
          {x.gymnastCount} gymnast{x.gymnastCount === 1 ? "" : "s"}
          {x.waitingParty !== "none" && (
            <>
              {" "}· Waiting on: <b className="font-semibold">{x.waitingOn}</b>
            </>
          )}
        </div>
      )}
      {x.reasons.length > 0 && (
        <ul className="mt-1.5 list-disc pl-4 text-xs">
          {x.reasons.map((r, i) => (
            <li key={i} className={toneClass[r.level]}>
              {r.text}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Link href={href} className="text-[12.5px] font-semibold text-orange-dark hover:underline">
          Open {site} entry →
        </Link>
        {canSignOff && x.status === "awaiting_signoff" && (
          <Link href={href} className={`inline-block ${primaryButtonClass}`}>
            Review &amp; sign off
          </Link>
        )}
      </div>
    </div>
  );
}
