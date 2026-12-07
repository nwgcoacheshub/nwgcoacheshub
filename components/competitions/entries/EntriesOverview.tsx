"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { SiteOption } from "@/lib/rota/resolveSiteAccess";
import type { EntryStatus } from "@/lib/competitions/entries";
import { healthSeverity, type DisplayStage, type HealthLevel } from "@/lib/competitions/health";
import { filterChipClass, primaryButtonClass } from "@/components/formStyles";
import HealthDot from "./HealthDot";
import StagePill from "./StagePill";
import StartEntryModal, { type StartEntryProps } from "./StartEntryModal";

/** One entry, fully derived on the server (health.ts). The client only filters. */
export type OverviewRow = {
  id: string;
  siteId: string;
  siteName: string;
  title: string;
  /** "Sat 5 Dec 2026 · Regional/National" */
  meta: string;
  startDate: string;
  finished: boolean;
  status: EntryStatus;
  stage: DisplayStage;
  health: HealthLevel;
  reasons: { level: "red" | "amber"; text: string }[];
  /** Declined / withdrawn line, muted. */
  note: string | null;
  /** Compact waiting-on label, or null for "—". */
  waiting: string | null;
  waitingOnYou: boolean;
  /** Non-withdrawn gymnasts paid and marked paid on BARS. */
  paid: number;
  /** Non-withdrawn gymnasts. */
  total: number;
  next: { label: string; date: string; tone: "red" | "amber" | null; relative: string } | null;
  missing: string[];
  judgePending: boolean;
};

export type OverviewRemovalRow = {
  entryId: string;
  siteName: string;
  title: string;
  dateLabel: string;
  gymnasts: number;
  dueLabel: string;
  due: boolean;
};

type Tile = "signoff" | "red" | "amber" | "missing" | "judges";

const TILE_TITLES: Record<Tile, string> = {
  signoff: "Awaiting your sign-off",
  red: "Overdue",
  amber: "Due soon",
  missing: "Missing info",
  judges: "Judges to approve",
};

// The mockup's stage chips, in its order. "All open" is the null filter.
const STAGE_CHIPS: { key: DisplayStage; label: string }[] = [
  { key: "awaiting_signoff", label: "Awaiting sign-off" },
  { key: "collecting", label: "Collecting" },
  { key: "ready", label: "Ready for PO" },
  { key: "po_request_sent", label: "PO requested" },
  { key: "entered", label: "Entered" },
  { key: "draft", label: "Draft" },
];

const toneClass = { red: "text-[#a02a1c]", amber: "text-[#B07C0C]" } as const;

const lblClass = "mr-1 text-[11px] font-semibold uppercase tracking-[.04em] text-slate-light";
const clubPillClass =
  "inline-block whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold text-white";
const missClass =
  "inline-block whitespace-nowrap rounded-full bg-[#FCF3DD] px-[7px] py-0.5 text-[11px] font-bold text-[#B07C0C]";
const cardClass = "mb-3.5 overflow-hidden rounded-card border border-line bg-card shadow-card";
const cardHeadClass =
  "flex items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm font-bold text-ink";

function entryHref(id: string) {
  return `/competitions/external-entries/${id}`;
}

export default function EntriesOverview({
  today,
  rows,
  sites,
  showClubChips,
  canSignOff,
  canApproveJudges,
  removal,
  finishedAll,
  start,
  subline,
}: {
  /** London date, "YYYY-MM-DD". */
  today: string;
  rows: OverviewRow[];
  /** Active sites, in sort order. */
  sites: SiteOption[];
  /** view_all_sites: club chips are shown. */
  showClubChips: boolean;
  canSignOff: boolean;
  canApproveJudges: boolean;
  /** remove_comp_gymnast_data holders only; null hides the card. */
  removal: OverviewRemovalRow[] | null;
  /** Loaded with ?finished=all (no 6-month limit on finished entries). */
  finishedAll: boolean;
  start: Omit<StartEntryProps, "onClose" | "today">;
  subline: string;
}) {
  const router = useRouter();
  const [clubs, setClubs] = useState<Set<string>>(() => new Set(sites.map((s) => s.id)));
  const [stage, setStage] = useState<DisplayStage | null>(null);
  const [showFinished, setShowFinished] = useState(finishedAll);
  const [query, setQuery] = useState("");
  const [tile, setTile] = useState<Tile | null>(null);
  const [starting, setStarting] = useState(false);

  const allClubs = sites.every((s) => clubs.has(s.id));
  const open = rows.filter((r) => !r.finished);

  const tiles: { key: Tile; label: string; n: number; className: string }[] = [];
  if (canSignOff) {
    tiles.push({
      key: "signoff",
      label: "Awaiting my sign-off",
      n: open.filter((r) => r.status === "awaiting_signoff").length,
      className: "border-2 border-[#a02a1c] [&_b]:text-[#a02a1c]",
    });
  }
  tiles.push(
    { key: "red", label: "Overdue", n: open.filter((r) => r.health === "red").length, className: "[&_b]:text-[#a02a1c]" },
    { key: "amber", label: "Due soon", n: open.filter((r) => r.health === "amber").length, className: "[&_b]:text-[#B07C0C]" },
    { key: "missing", label: "Missing info", n: open.filter((r) => r.missing.length > 0).length, className: "[&_b]:text-[#B07C0C]" }
  );
  if (canApproveJudges) {
    tiles.push({ key: "judges", label: "Judges to approve", n: open.filter((r) => r.judgePending).length, className: "" });
  }

  const shown = useMemo(() => {
    let r = rows;
    if (showClubChips) r = r.filter((e) => clubs.has(e.siteId));
    if (!showFinished && !stage) r = r.filter((e) => !e.finished);
    if (stage) r = r.filter((e) => e.stage === stage);
    const q = query.trim().toLowerCase();
    if (q) r = r.filter((e) => e.title.toLowerCase().includes(q));
    if (tile === "signoff") r = r.filter((e) => e.status === "awaiting_signoff");
    if (tile === "red") r = r.filter((e) => !e.finished && e.health === "red");
    if (tile === "amber") r = r.filter((e) => !e.finished && e.health === "amber");
    if (tile === "missing") r = r.filter((e) => e.missing.length > 0);
    if (tile === "judges") r = r.filter((e) => e.judgePending);
    return [...r].sort(
      (a, b) =>
        healthSeverity(b.health) - healthSeverity(a.health) ||
        Number(b.status === "awaiting_signoff") - Number(a.status === "awaiting_signoff") ||
        a.startDate.localeCompare(b.startDate) ||
        a.siteName.localeCompare(b.siteName)
    );
  }, [rows, showClubChips, clubs, showFinished, stage, query, tile]);

  function clickClub(id: string) {
    setClubs((prev) => {
      // All on: a click means "just this one" (CompCalendar's rule).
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

  function toggleFinished(on: boolean) {
    setShowFinished(on);
    // The default load has finished entries from the last 6 months; turning
    // the toggle off again from ?finished=all drops back to that.
    if (!on && finishedAll) router.push("/competitions/external-entries", { scroll: false });
  }

  const count = `${shown.length} entr${shown.length === 1 ? "y" : "ies"}${showFinished || stage ? "" : " · finished hidden"}`;

  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-slate">{subline}</p>
        {start.sites.length > 0 ? (
          <button type="button" onClick={() => setStarting(true)} className={primaryButtonClass}>
            + Start an entry
          </button>
        ) : (
          <p className="text-[12.5px] text-slate-light">
            You&apos;re not based at a club, so you can&apos;t start an entry.
          </p>
        )}
      </div>

      <div className="mb-3.5 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5">
        {tiles.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={tile === t.key}
            onClick={() => setTile((prev) => (prev === t.key ? null : t.key))}
            className={`rounded-xl border border-line bg-card px-3.5 py-3 text-left shadow-card ${t.className} ${
              tile === t.key ? "outline-2 -outline-offset-1 outline-orange" : ""
            }`}
          >
            <b className="block text-2xl font-extrabold leading-tight text-ink">{t.n}</b>
            <span className="mt-0.5 block text-xs text-slate">{t.label}</span>
          </button>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-x-[18px] gap-y-2.5 rounded-card border border-line bg-card px-3 py-2.5 shadow-card">
        {showClubChips && (
          <div className="flex flex-wrap items-center gap-[5px]">
            <span className={lblClass}>Clubs</span>
            <button
              type="button"
              aria-pressed={allClubs}
              onClick={() => setClubs(new Set(sites.map((s) => s.id)))}
              className={filterChipClass(allClubs)}
            >
              All
            </button>
            {sites.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={!allClubs && clubs.has(s.id)}
                onClick={() => clickClub(s.id)}
                className={filterChipClass(!allClubs && clubs.has(s.id))}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-[5px]">
          <span className={lblClass}>Stage</span>
          <button type="button" aria-pressed={!stage} onClick={() => setStage(null)} className={filterChipClass(!stage)}>
            All open
          </button>
          {STAGE_CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={stage === c.key}
              onClick={() => setStage(c.key)}
              className={filterChipClass(stage === c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] text-slate">
          <input type="checkbox" checked={showFinished} onChange={(e) => toggleFinished(e.target.checked)} />
          Show finished
        </label>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search competitions…"
          aria-label="Search competitions"
          className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm text-ink placeholder:text-slate-light focus:border-orange focus:outline-none min-[860px]:ml-auto min-[860px]:w-auto min-[860px]:min-w-[200px]"
        />
      </div>

      <div className={cardClass}>
        <h3 className={cardHeadClass}>
          <span>{tile ? TILE_TITLES[tile] : "Entries"}</span>
          <small className="text-xs font-normal text-slate">{count}</small>
        </h3>

        <table className="hidden w-full border-collapse text-[13px] min-[860px]:table">
          <thead>
            <tr>
              {["", "Competition", "Club", "Stage", "Waiting on", "Gymnasts paid", "Next deadline", "", ""].map(
                (h, i) => (
                  <th
                    key={i}
                    className="whitespace-nowrap border-b border-line bg-[#FAFBFC] px-2.5 py-2 text-left text-[11.5px] font-semibold text-slate"
                  >
                    {h}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-7 text-center text-slate">
                  Nothing here 🎉
                </td>
              </tr>
            ) : (
              shown.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => router.push(entryHref(r.id))}
                  className={`cursor-pointer hover:bg-[#FBFBFC] ${r.finished ? "text-slate-light" : ""}`}
                >
                  <td className="border-b border-line p-2.5 align-middle">
                    <HealthDot level={r.health} />
                  </td>
                  <td className="border-b border-line p-2.5 align-middle">
                    <Link
                      href={entryHref(r.id)}
                      onClick={(e) => e.stopPropagation()}
                      className={`block font-bold ${r.finished ? "text-slate-light" : "text-ink"}`}
                    >
                      {r.title}
                    </Link>
                    <span className="text-xs text-slate">{r.meta}</span>
                    <Why row={r} />
                  </td>
                  <td className="border-b border-line p-2.5 align-middle">
                    <span className={clubPillClass}>{r.siteName}</span>
                  </td>
                  <td className="border-b border-line p-2.5 align-middle">
                    <StagePill stage={r.stage} />
                  </td>
                  <td className="border-b border-line p-2.5 align-middle">
                    <Waiting row={r} />
                  </td>
                  <td className="border-b border-line p-2.5 align-middle">
                    <Paid row={r} />
                  </td>
                  <td className="border-b border-line p-2.5 align-middle">
                    <Next row={r} />
                  </td>
                  <td className="border-b border-line p-2.5 align-middle">
                    {r.missing.length > 0 && (
                      <span className={missClass} title={r.missing.join("\n")}>
                        ⚠ {r.missing.length} missing
                      </span>
                    )}
                  </td>
                  <td className="border-b border-line p-2.5 align-middle text-lg text-slate-light">›</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="min-[860px]:hidden">
          {shown.length === 0 ? (
            <div className="p-7 text-center text-slate">Nothing here 🎉</div>
          ) : (
            shown.map((r) => (
              <Link
                key={r.id}
                href={entryHref(r.id)}
                className="grid grid-cols-[14px_1fr_auto] gap-x-2.5 gap-y-1 border-b border-line px-3.5 py-3"
              >
                <HealthDot level={r.health} className="mt-[5px]" />
                <div className={`font-semibold ${r.finished ? "text-slate-light" : "text-ink"}`}>
                  {r.title}
                  <div className="text-xs font-normal text-slate">{r.meta}</div>
                </div>
                <span className="text-lg text-slate-light">›</span>
                <div className="col-start-2 col-end-4 flex flex-wrap items-center gap-1.5 text-xs text-slate">
                  <span className={clubPillClass}>{r.siteName}</span>
                  <StagePill stage={r.stage} />
                  <Waiting row={r} />
                  {r.total > 0 && (
                    <span>
                      {r.paid}/{r.total} paid
                    </span>
                  )}
                  {r.missing.length > 0 && (
                    <span className={missClass} title={r.missing.join("\n")}>
                      ⚠ {r.missing.length}
                    </span>
                  )}
                </div>
                <div className="col-start-2 col-end-4">
                  <Why row={r} />
                </div>
              </Link>
            ))
          )}
        </div>

        {showFinished && !finishedAll && (
          <p className="px-4 py-2.5 text-xs text-slate">
            Finished entries from the last 6 months.{" "}
            <Link href="/competitions/external-entries?finished=all" className="font-semibold text-orange-dark">
              Show all finished
            </Link>
          </p>
        )}
      </div>

      {removal && (
        <div className={cardClass}>
          <h3 className={cardHeadClass}>
            <span>Due for gymnast data removal</span>
            <small className="text-xs font-normal text-slate">12 months after the competition · RGM / HOG</small>
          </h3>
          {removal.length === 0 ? (
            <div className="p-5 text-center text-[13px] text-slate">Nothing due for removal.</div>
          ) : (
            <table className="w-full border-collapse text-[12.5px]">
              <tbody>
                {removal.map((x) => (
                  <tr key={x.entryId}>
                    <td className="border-b border-line p-2.5">
                      <Link href={entryHref(x.entryId)} className="font-bold text-ink">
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
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {starting && <StartEntryModal {...start} today={today} onClose={() => setStarting(false)} />}
    </>
  );
}

function Why({ row }: { row: OverviewRow }) {
  if (row.reasons.length === 0 && !row.note) return null;
  return (
    <div className="mt-0.5 max-w-[340px] text-xs text-slate">
      {row.reasons.map((r, i) => (
        <span key={i} className={toneClass[r.level]}>
          {i > 0 && " · "}
          {r.text}
        </span>
      ))}
      {row.note && (
        <span>
          {row.reasons.length > 0 && " · "}
          {row.note}
        </span>
      )}
    </div>
  );
}

function Waiting({ row }: { row: OverviewRow }) {
  if (!row.waiting) return <span className="text-[12.5px]">—</span>;
  return (
    <span className="whitespace-nowrap text-[12.5px]">
      <b className={`font-semibold ${row.waitingOnYou ? "text-[#a02a1c]" : ""}`}>
        {row.waitingOnYou ? "You" : row.waiting}
      </b>
    </span>
  );
}

function Paid({ row }: { row: OverviewRow }) {
  if (row.total === 0) return <span className="text-xs text-slate">—</span>;
  const pct = Math.round((row.paid / row.total) * 100);
  return (
    <div className="whitespace-nowrap text-xs text-slate">
      {row.paid} / {row.total}
      <div className="mt-[3px] h-[5px] w-[70px] overflow-hidden rounded-full bg-[#EEF0F2]">
        <i className="block h-full bg-status-green" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Next({ row }: { row: OverviewRow }) {
  if (!row.next) return <span>—</span>;
  const n = row.next;
  return (
    <div className="whitespace-nowrap text-[12.5px]">
      {n.label} <b>{n.date}</b>
      <div className={`text-[11.5px] ${n.tone ? `font-semibold ${toneClass[n.tone]}` : "text-slate"}`}>
        {n.relative}
      </div>
    </div>
  );
}
