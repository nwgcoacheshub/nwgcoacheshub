"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { SiteOption } from "@/lib/rota/resolveSiteAccess";
import {
  EVENT_TYPES,
  EVENT_TYPE_SHORT,
  eventsInYear,
  groupByStartMonth,
  type CompEvent,
  type EventType,
  type SeasonWeek,
} from "@/lib/competitions/calendar";
import { groupByEvent, type EntriesByEvent, type EntrySummary } from "@/lib/competitions/summary";
import { filterChipClass } from "@/components/formStyles";
import { TYPE_STYLES } from "./eventTypeStyles";
import SeasonGrid from "./SeasonGrid";
import CompList from "./CompList";
import CompEventPanel from "./CompEventPanel";
import HealthLegend from "./HealthLegend";

// The house filter chip, plus inline-flex so a type chip's swatch sits
// centred beside its label.
function chipClass(selected: boolean): string {
  return `inline-flex items-center gap-1.5 ${filterChipClass(selected)}`;
}

const toggleClass = "inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] text-slate";

/** At least one red or amber entry at a shown club (plan §9, "Needs attention only"). */
function needsAttention(byEvent: EntriesByEvent, eventId: string, siteFilter: Set<string>): boolean {
  const bySite = byEvent.get(eventId);
  if (!bySite) return false;
  for (const s of bySite.values()) {
    if (siteFilter.has(s.siteId) && (s.health === "red" || s.health === "amber")) return true;
  }
  return false;
}

/**
 * The calendar's client side: site and type filters, the deadline and
 * attention toggles, the Season grid or List, and the details panel. Filters
 * live here only; year and view come from the URL via the page. Entry health
 * arrives already worked out (`summaries`, one per entry the viewer can read).
 */
export default function CompCalendar({
  year,
  view,
  today,
  weeks,
  sites,
  events,
  summaries,
  entriesFailed,
  canSignOff,
  startSiteId,
}: {
  year: number;
  view: "grid" | "list";
  /** London date, "YYYY-MM-DD". */
  today: string;
  weeks: SeasonWeek[];
  /** Every active site, in sort order. */
  sites: SiteOption[];
  /** Every event overlapping the grid's weeks. */
  events: CompEvent[];
  /** Entries the viewer can read on those events, any status. */
  summaries: EntrySummary[];
  /** The entries load failed: no dots, no summary line. */
  entriesFailed: boolean;
  /** sign_off_competitions: the "awaiting my sign-off" count shows. */
  canSignOff: boolean;
  /** The viewer's own site, when they can start an entry there; else null. */
  startSiteId: string | null;
}) {
  const [siteFilter, setSiteFilter] = useState<Set<string>>(
    () => new Set(sites.map((s) => s.id))
  );
  const [typeFilter, setTypeFilter] = useState<Set<EventType>>(() => new Set(EVENT_TYPES));
  const [openId, setOpenId] = useState<string | null>(null);
  const [showDeadlines, setShowDeadlines] = useState(false);
  const [attentionOnly, setAttentionOnly] = useState(false);
  const closePanel = useCallback(() => setOpenId(null), []);

  // A site id no longer in `sites` can't be clicked off again, so only count
  // the current ones.
  const visibleSites = sites.filter((s) => siteFilter.has(s.id));
  const allSitesShown = visibleSites.length === sites.length;
  const allTypesShown = EVENT_TYPES.every((t) => typeFilter.has(t));

  function clickSite(id: string) {
    setSiteFilter((prev) => {
      // All on: a click means "just this one".
      if (sites.every((s) => prev.has(s.id))) return new Set([id]);
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return sites.some((s) => next.has(s.id)) ? next : new Set(sites.map((s) => s.id));
    });
  }

  function clickType(t: EventType) {
    setTypeFilter((prev) => {
      // All on: a click means "just this one", as for sites.
      if (EVENT_TYPES.every((x) => prev.has(x))) return new Set([t]);
      const next = new Set(prev);
      if (next.has(t)) {
        next.delete(t);
      } else {
        next.add(t);
      }
      return next.size > 0 ? next : new Set(EVENT_TYPES);
    });
  }

  const byEvent = useMemo(() => groupByEvent(summaries), [summaries]);
  const yearEvents = useMemo(() => eventsInYear(events, year), [events, year]);
  const typed = events.filter(
    (e) =>
      typeFilter.has(e.eventType) &&
      (!attentionOnly || needsAttention(byEvent, e.id, siteFilter))
  );

  const listMonths = useMemo(() => {
    const shown = yearEvents.filter(
      (e) =>
        typeFilter.has(e.eventType) &&
        (!attentionOnly || needsAttention(byEvent, e.id, siteFilter)) &&
        (e.allSites ||
          e.siteIds.some((id) => siteFilter.has(id)) ||
          (e.siteIds.length === 0 && allSitesShown))
    );
    return groupByStartMonth(shown, today);
  }, [yearEvents, typeFilter, siteFilter, allSitesShown, attentionOnly, byEvent, today]);

  // Every loaded entry at a shown club, whatever the type filter: the counts
  // cover this calendar's range, which is why the links say so.
  const counts = useMemo(() => {
    let red = 0;
    let amber = 0;
    let signoff = 0;
    for (const s of summaries) {
      if (!siteFilter.has(s.siteId)) continue;
      if (s.health === "red") red++;
      if (s.health === "amber") amber++;
      if (s.status === "awaiting_signoff") signoff++;
    }
    return { red, amber, signoff };
  }, [summaries, siteFilter]);

  const openEvent = openId ? events.find((e) => e.id === openId) ?? null : null;

  if (yearEvents.length === 0) {
    return (
      <div className="rounded-card border border-line bg-card px-5 py-10 text-center text-sm text-slate shadow-card">
        No competitions in {year} yet.
      </div>
    );
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-[18px] gap-y-2.5 rounded-card border border-line bg-card px-3 py-2.5 shadow-card">
        <div className="flex flex-wrap items-center gap-[5px]">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-[.04em] text-slate-light">
            Clubs
          </span>
          <button
            type="button"
            aria-pressed={allSitesShown}
            onClick={() => setSiteFilter(new Set(sites.map((s) => s.id)))}
            className={chipClass(allSitesShown)}
          >
            All
          </button>
          {sites.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={!allSitesShown && siteFilter.has(s.id)}
              onClick={() => clickSite(s.id)}
              className={chipClass(!allSitesShown && siteFilter.has(s.id))}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-[5px]">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-[.04em] text-slate-light">
            Type
          </span>
          <button
            type="button"
            aria-pressed={allTypesShown}
            onClick={() => setTypeFilter(new Set(EVENT_TYPES))}
            className={chipClass(allTypesShown)}
          >
            All
          </button>
          {EVENT_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={!allTypesShown && typeFilter.has(t)}
              onClick={() => clickType(t)}
              className={chipClass(!allTypesShown && typeFilter.has(t))}
            >
              <span className={`inline-block h-[9px] w-[9px] rounded-[3px] ${TYPE_STYLES[t].swatch}`} />
              {EVENT_TYPE_SHORT[t]}
            </button>
          ))}
        </div>
        {!entriesFailed && (
          <>
            {view === "grid" && (
              <label className={toggleClass}>
                <input
                  type="checkbox"
                  checked={showDeadlines}
                  onChange={(e) => setShowDeadlines(e.target.checked)}
                />
                Show deadlines
              </label>
            )}
            <label className={toggleClass}>
              <input
                type="checkbox"
                checked={attentionOnly}
                onChange={(e) => setAttentionOnly(e.target.checked)}
              />
              Needs attention only
            </label>
            <div className="text-[12.5px] text-slate min-[860px]:ml-auto">
              <Link
                href="/competitions/external-entries?tile=red"
                title="Counts entries on this calendar"
                className="font-bold text-ink hover:underline"
              >
                {counts.red} overdue
              </Link>
              {" · "}
              <Link
                href="/competitions/external-entries?tile=amber"
                title="Counts entries on this calendar"
                className="text-[#B07C0C] hover:underline"
              >
                {counts.amber} due soon
              </Link>
              {canSignOff && (
                <>
                  {" · "}
                  <Link
                    href="/competitions/external-entries?tile=signoff"
                    title="Counts entries on this calendar"
                    className="font-semibold text-[#a02a1c] hover:underline"
                  >
                    {counts.signoff} awaiting my sign-off
                  </Link>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {!entriesFailed && <HealthLegend />}

      {view === "grid" ? (
        <SeasonGrid
          year={year}
          weeks={weeks}
          sites={visibleSites}
          allSitesShown={allSitesShown}
          events={typed}
          entries={byEvent}
          showDeadlines={showDeadlines && !entriesFailed}
          today={today}
          onOpen={setOpenId}
        />
      ) : (
        <CompList
          months={listMonths}
          sites={visibleSites}
          allSitesShown={allSitesShown}
          entries={byEvent}
          onOpen={setOpenId}
        />
      )}

      {openEvent && (
        <CompEventPanel
          event={openEvent}
          sites={sites}
          entries={byEvent.get(openEvent.id) ?? null}
          entriesFailed={entriesFailed}
          today={today}
          canSignOff={canSignOff}
          startSiteId={startSiteId}
          onClose={closePanel}
        />
      )}
    </>
  );
}
