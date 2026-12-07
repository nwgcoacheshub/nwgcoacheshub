import { createClient } from "@/lib/supabaseServer";
import { getCapabilities, hasSiteCapability } from "@/lib/capabilities";
import { formatWeekDate, londonToday } from "@/lib/rota/week";
import type { SiteOption } from "@/lib/rota/resolveSiteAccess";
import { dayDateLabel, eventDateLabel, eventTypeShort, isFinished } from "@/lib/competitions/entries";
import {
  displayStage,
  health,
  isWaitingOnViewer,
  missingInfo,
  nextDeadline,
  shortDate,
  waitingOn,
} from "@/lib/competitions/health";
import { loadEntries, loadRemovalDue } from "@/lib/competitions/loadEntries";
import EntriesOverview, {
  type OverviewRemovalRow,
  type OverviewRow,
} from "@/components/competitions/entries/EntriesOverview";

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * /competitions/external-entries: every entry the viewer can read (RLS: own
 * site, or every site with view_all_sites), most urgent first. Health, waiting
 * on, missing info and next deadline are all worked out here, on the server,
 * from lib/competitions/health.ts with London's "today"; the client only
 * filters. The one write is Start an entry (comp_start_external_entry, 0036).
 */
export default async function ExternalEntriesPage({
  searchParams,
}: {
  searchParams: Promise<{ finished?: string | string[] }>;
}) {
  const { finished: finishedParam } = await searchParams;
  const finished = first(finishedParam) === "all" ? "all" : "recent";

  const today = formatWeekDate(londonToday());
  const supabase = await createClient();
  const capabilities = await getCapabilities();
  const { caps } = capabilities;
  const canRemove = caps.has("remove_comp_gymnast_data");

  const [sitesRes, entriesRes, removalRes] = await Promise.all([
    // Inactive sites too, so an old entry still shows its club's name.
    supabase.from("rota_sites").select("id, name, slug, active").order("sort_order"),
    loadEntries(supabase, { today, finished }),
    canRemove ? loadRemovalDue(supabase, today) : Promise.resolve({ rows: [], error: null }),
  ]);

  const errors: string[] = [];
  if (sitesRes.error) errors.push(`Couldn't load clubs: ${sitesRes.error.message}`);
  if (entriesRes.error) errors.push(entriesRes.error);
  if (removalRes.error) errors.push(removalRes.error);

  const allSites = (sitesRes.data ?? []) as (SiteOption & { active: boolean })[];
  const siteName = new Map(allSites.map((s) => [s.id, s.name]));
  const sites: SiteOption[] = allSites
    .filter((s) => s.active)
    .map(({ id, name, slug }) => ({ id, name, slug }));

  const rows: OverviewRow[] = entriesRes.entries.map((e) => {
    const h = health(e.facts, today);
    const w = waitingOn(e.facts);
    const next = nextDeadline(e.facts, today);
    const active = e.facts.gymnasts.filter((g) => !g.withdrawn);
    const finishedEntry = isFinished(e.status);

    let note: string | null = null;
    if (e.status === "declined" && e.declinedDate) {
      note = `Declined ${shortDate(e.declinedDate, today)}${e.declineNote ? `: “${e.declineNote}”` : ""}`;
    } else if (e.status === "withdrawn" && e.withdrawnDate) {
      note = `Withdrawn ${shortDate(e.withdrawnDate, today)}`;
    }

    return {
      id: e.id,
      siteId: e.siteId,
      siteName: siteName.get(e.siteId) ?? "Unknown club",
      title: e.title,
      meta: `${eventDateLabel(e.startDate, e.endDate)} · ${eventTypeShort(e.eventType)}`,
      startDate: e.startDate,
      finished: finishedEntry,
      status: e.status,
      stage: displayStage(e.facts),
      health: h.level,
      reasons: h.reasons.map((r) => ({ level: r.level, text: r.text })),
      note,
      waiting: w.party === "none" ? null : w.short,
      waitingOnYou: isWaitingOnViewer(e.facts, capabilities, e.siteId),
      paid: active.filter((g) => g.paid && g.markedPaidBars).length,
      total: active.length,
      next: next
        ? {
            label: next.label,
            date: shortDate(next.date, today),
            tone: next.tone,
            relative: next.relative,
          }
        : null,
      missing: missingInfo(e.facts),
      judgePending: !finishedEntry && e.facts.judges.some((j) => !j.approved),
    };
  });

  const removal: OverviewRemovalRow[] = removalRes.rows.map((r) => ({
    entryId: r.entryId,
    siteName: siteName.get(r.siteId) ?? "Unknown club",
    title: r.title,
    dateLabel: eventDateLabel(r.startDate, r.endDate),
    gymnasts: r.gymnasts,
    dueLabel: dayDateLabel(r.dueDate),
    due: r.due,
  }));

  // Start an entry: clubs where the viewer holds edit_comp_entries. A
  // Coach/Lead Coach/CHC gets their own site only; all_sites_scope gets every
  // active site. The RPC repeats the check, so this is presentation only.
  const startSites = sites.filter((s) => hasSiteCapability(capabilities, "edit_comp_entries", s.id));
  const allScope = caps.has("all_sites_scope");
  const viewAll = caps.has("view_all_sites");

  return (
    <main className="mx-auto max-w-[1280px] p-6">
      <div className="mb-1.5 flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-[26px] font-extrabold tracking-[-0.3px] text-slate-dark">
          External Competition Entries
        </h1>
        <div className="text-[13px] text-slate-light">
          Home / Competitions /{" "}
          <b className="font-bold text-orange">External Competition Entries</b>
        </div>
      </div>

      {errors.length > 0 && (
        <div className="mb-4 rounded-lg border border-[#f3c9c4] bg-[#fdecea] px-3 py-[9px] text-[12.5px] text-[#a02a1c]">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}

      <EntriesOverview
        today={today}
        rows={rows}
        sites={sites}
        showClubChips={viewAll}
        canSignOff={caps.has("sign_off_competitions")}
        canApproveJudges={caps.has("approve_judges")}
        removal={canRemove ? removal : null}
        finishedAll={finished === "all"}
        start={{
          sites: startSites,
          clubLocked: !allScope,
          defaultSiteId:
            capabilities.ownSiteId && startSites.some((s) => s.id === capabilities.ownSiteId)
              ? capabilities.ownSiteId
              : null,
          siteNames: sites.map((s) => ({ id: s.id, name: s.name })),
        }}
        subline={
          viewAll
            ? "Every club's entries to external competitions. Most urgent first."
            : "Your club's entries to external competitions. Most urgent first."
        }
      />
    </main>
  );
}
