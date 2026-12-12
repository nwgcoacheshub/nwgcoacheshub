import Link from "next/link";
import type { EventType } from "@/lib/competitions/calendar";
import type { DisplayStage, HealthLevel, WaitingParty } from "@/lib/competitions/health";
import { TYPE_STYLES, typeTagClass } from "@/components/competitions/eventTypeStyles";
import HealthDot from "@/components/competitions/entries/HealthDot";
import StagePill from "@/components/competitions/entries/StagePill";

/** Crumb, club and type pills, title, date · venue · organiser, and the status box. */
export default function EntryHeader({
  siteName,
  title,
  eventType,
  subline,
  calendarYear,
  health,
  stage,
  waitingLabel,
  waitingParty,
}: {
  siteName: string;
  title: string;
  eventType: EventType;
  /** "Sat 5 Dec 2026 · venue · organiser" */
  subline: string;
  calendarYear: string;
  health: HealthLevel;
  stage: DisplayStage;
  waitingLabel: string;
  waitingParty: WaitingParty;
}) {
  return (
    <>
      <div className="mb-1.5 text-[13px] text-slate-light">
        Home / Competitions /{" "}
        <Link href="/competitions/external-entries" className="hover:text-slate">
          External Competition Entries
        </Link>{" "}
        /{" "}
        <b className="font-bold text-orange">
          {title} — {siteName}
        </b>
      </div>

      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-block rounded-full bg-ink px-2 py-0.5 text-[10.5px] font-bold uppercase text-white">
              {siteName}
            </span>
            <span className={`${typeTagClass} ${TYPE_STYLES[eventType].tag}`}>{eventType}</span>
          </div>
          <h1 className="mt-1.5 text-[22px] font-extrabold tracking-[-0.3px] text-slate-dark">{title}</h1>
          <div className="mt-[3px] text-[13px] text-slate">
            {subline} ·{" "}
            <Link href={`/competitions/calendar?year=${calendarYear}`} className="font-semibold text-orange-dark">
              View on calendar
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-line bg-white px-3 py-2 text-[13px]">
          <HealthDot level={health} />
          <StagePill stage={stage} />
          {waitingParty !== "none" && (
            <span>
              Waiting on: <b>{waitingLabel}</b>
            </span>
          )}
        </div>
      </div>
    </>
  );
}
