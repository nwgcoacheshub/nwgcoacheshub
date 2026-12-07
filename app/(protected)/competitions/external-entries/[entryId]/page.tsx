import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabaseServer";
import { formatWeekDate, londonToday } from "@/lib/rota/week";
import { eventDateLabel } from "@/lib/competitions/entries";
import { displayStage, health, waitingOn } from "@/lib/competitions/health";
import { loadEntry } from "@/lib/competitions/loadEntries";
import { TYPE_STYLES, typeTagClass } from "@/components/competitions/eventTypeStyles";
import HealthDot from "@/components/competitions/entries/HealthDot";
import StagePill from "@/components/competitions/entries/StagePill";

/**
 * /competitions/external-entries/[entryId]: header-only stub (Phase 4a), so
 * the overview's rows link somewhere. The full entry page is 4b. 404s when
 * the entry doesn't exist or RLS hides it (another site's entry, for a viewer
 * without view_all_sites). No gymnast names are loaded here.
 */
export default async function ExternalEntryPage({
  params,
}: {
  params: Promise<{ entryId: string }>;
}) {
  const { entryId } = await params;
  const today = formatWeekDate(londonToday());
  const supabase = await createClient();

  const [{ entry, error }, siteRes] = await Promise.all([
    loadEntry(supabase, entryId),
    supabase.from("rota_sites").select("id, name"),
  ]);

  if (error) {
    return (
      <main className="mx-auto max-w-[1280px] p-6">
        <div className="rounded-lg border border-[#f3c9c4] bg-[#fdecea] px-3 py-[9px] text-[12.5px] text-[#a02a1c]">
          {error}
        </div>
      </main>
    );
  }
  if (!entry) notFound();

  const siteName =
    ((siteRes.data ?? []) as { id: string; name: string }[]).find((s) => s.id === entry.siteId)?.name ??
    "Unknown club";
  const h = health(entry.facts, today);
  const w = waitingOn(entry.facts);
  const sub = [eventDateLabel(entry.startDate, entry.endDate), entry.venue, entry.organiser].filter(Boolean);

  return (
    <main className="mx-auto max-w-[1280px] p-6">
      <div className="mb-1.5 text-[13px] text-slate-light">
        Home / Competitions /{" "}
        <Link href="/competitions/external-entries" className="hover:text-slate">
          External Competition Entries
        </Link>{" "}
        /{" "}
        <b className="font-bold text-orange">
          {entry.title} — {siteName}
        </b>
      </div>

      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-block rounded-full bg-ink px-2 py-0.5 text-[10.5px] font-bold uppercase text-white">
              {siteName}
            </span>
            <span className={`${typeTagClass} ${TYPE_STYLES[entry.eventType].tag}`}>{entry.eventType}</span>
          </div>
          <h1 className="mt-1.5 text-[22px] font-extrabold tracking-[-0.3px] text-slate-dark">{entry.title}</h1>
          <div className="mt-[3px] text-[13px] text-slate">
            {sub.join(" · ")} ·{" "}
            <Link
              href={`/competitions/calendar?year=${entry.startDate.slice(0, 4)}`}
              className="font-semibold text-orange-dark"
            >
              View on calendar
            </Link>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-[10px] border border-line bg-white px-3 py-2 text-[13px]">
          <HealthDot level={h.level} />
          <StagePill stage={displayStage(entry.facts)} />
          <span>
            Waiting on: <b>{w.label}</b>
          </span>
        </div>
      </div>

      <div className="rounded-card border border-line bg-card px-5 py-8 text-center text-[13px] text-slate shadow-card">
        The full entry page is coming next. Gymnasts, pricing, staff and actions aren&apos;t shown yet.
      </div>
    </main>
  );
}
