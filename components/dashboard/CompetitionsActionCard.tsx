import { createClient } from "@/lib/supabaseServer";
import { getCapabilities, hasSiteCapability } from "@/lib/capabilities";
import { formatWeekDate, londonToday } from "@/lib/rota/week";
import {
  health,
  healthSeverity,
  nextDeadline,
  waitingOn,
  type HealthLevel,
} from "@/lib/competitions/health";
import { loadOpenEntries, loadRemovalDue } from "@/lib/competitions/loadEntries";
import HealthDot from "@/components/competitions/entries/HealthDot";

// Self-fetching async server component, the WhatsNewCard shape: the dashboard
// renders <CompetitionsActionCard /> with no props. Plan §10.
//
// What each viewer sees comes from capabilities only, never job titles:
//   - awaiting your sign-off: sign_off_competitions, every site
//   - judge to approve: approve_judges, every site
//   - parent prices to confirm: confirm_comp_pricing at the site, from
//     awaiting_signoff onward
//   - red/amber entries waiting on the co-ordinator: edit_comp_entries at the
//     viewer's OWN site only (all_sites_scope doesn't make every club's
//     co-ordinator work theirs; Head Office gets none)
//   - gymnast details due for removal: remove_comp_gymnast_data, once due
// RLS decides which entries load at all. Counts and reasons only: the list
// select has no gymnast names, DOBs or notes.
//
// Returns null when there's nothing to do, and on any load error (logged
// server-side): the dashboard must never break because of this card.

type Tile = "signoff" | "judges" | "red" | "amber";

type Row = {
  key: string;
  level: HealthLevel;
  title: string;
  site: string;
  /** What's needed, joined: "Awaiting your sign-off · Parent prices to confirm". */
  needs: string;
  /** The overview tile matching the row's first need, if one exists. */
  tile: Tile | null;
  href: string;
  /** "YYYY-MM-DD", for ordering within a colour. */
  date: string;
};

const MAX_ROWS = 5;
const OVERVIEW = "/competitions/external-entries";

async function loadRows(): Promise<Row[] | null> {
  const today = formatWeekDate(londonToday());
  const capabilities = await getCapabilities();
  const { caps, ownSiteId } = capabilities;
  const supabase = await createClient();

  const canRemove = caps.has("remove_comp_gymnast_data");
  const [entriesRes, sitesRes, removalRes] = await Promise.all([
    loadOpenEntries(supabase),
    supabase.from("rota_sites").select("id, name"),
    canRemove ? loadRemovalDue(supabase, today) : Promise.resolve({ rows: [], error: null }),
  ]);
  const error = entriesRes.error ?? sitesRes.error?.message ?? removalRes.error;
  if (error) {
    console.error("CompetitionsActionCard:", error);
    return null;
  }

  const siteName = new Map(
    ((sitesRes.data ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name])
  );
  const rows: Row[] = [];

  for (const e of entriesRes.entries) {
    const f = e.facts;
    const h = health(f, today);
    const needs: { text: string; tile: Tile | null }[] = [];

    if (caps.has("sign_off_competitions") && f.status === "awaiting_signoff") {
      needs.push({ text: "Awaiting your sign-off", tile: "signoff" });
    }

    const pending = f.judges.filter((j) => !j.approved).length;
    if (caps.has("approve_judges") && pending > 0) {
      needs.push({
        text: pending === 1 ? "Judge to approve" : `${pending} judges to approve`,
        tile: "judges",
      });
    }

    if (
      f.status !== "draft" &&
      !f.pricingConfirmed &&
      hasSiteCapability(capabilities, "confirm_comp_pricing", e.siteId)
    ) {
      needs.push({ text: "Parent prices to confirm", tile: null });
    }

    if (
      ownSiteId !== null &&
      e.siteId === ownSiteId &&
      hasSiteCapability(capabilities, "edit_comp_entries", ownSiteId) &&
      waitingOn(f).party === "coordinator" &&
      (h.level === "red" || h.level === "amber")
    ) {
      const reason = h.reasons.find((r) => !r.info && r.level === h.level);
      needs.push({ text: reason?.text ?? "Needs action", tile: h.level });
    }

    if (needs.length === 0) continue;
    rows.push({
      key: e.id,
      level: h.level,
      title: e.title,
      site: siteName.get(e.siteId) ?? "Unknown club",
      needs: needs.map((n) => n.text).join(" · "),
      tile: needs[0].tile,
      href: `${OVERVIEW}/${e.id}`,
      date: nextDeadline(f, today)?.date ?? e.startDate,
    });
  }

  // Finished entries: health is grey. Only once actually due; the overview's
  // removal card (where the Remove button lives) also lists upcoming ones.
  for (const r of removalRes.rows) {
    if (!r.due) continue;
    rows.push({
      key: `removal:${r.entryId}`,
      level: "grey",
      title: r.title,
      site: siteName.get(r.siteId) ?? "Unknown club",
      needs: "Gymnast details due for removal",
      tile: null,
      href: OVERVIEW,
      date: r.dueDate,
    });
  }

  return rows.sort(
    (a, b) => healthSeverity(b.level) - healthSeverity(a.level) || a.date.localeCompare(b.date)
  );
}

export default async function CompetitionsActionCard() {
  let rows: Row[] | null;
  try {
    rows = await loadRows();
  } catch (err) {
    console.error("CompetitionsActionCard:", err);
    return null;
  }
  if (!rows || rows.length === 0) return null;

  const shown = rows.slice(0, MAX_ROWS);
  const hidden = rows.slice(MAX_ROWS);
  // "+ N more" opens the matching tile only when every hidden row shares one.
  const moreTile =
    hidden.length > 0 && hidden[0].tile && hidden.every((r) => r.tile === hidden[0].tile)
      ? hidden[0].tile
      : null;

  return (
    <div className="mb-5 overflow-hidden rounded-card border border-line bg-card shadow-card">
      <h4 className="flex items-center justify-between border-b border-line px-[18px] py-[15px] text-sm font-bold text-ink">
        Competitions needing action
        <a href={OVERVIEW} className="text-xs font-bold text-orange">
          All
        </a>
      </h4>

      {shown.map((r) => (
        <a
          key={r.key}
          href={r.href}
          className="flex items-start gap-2 border-b border-line px-[18px] py-3 last:border-b-0 hover:bg-background/50"
        >
          <HealthDot level={r.level} className="mt-[4px]" />
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold leading-[1.35] text-ink">
              {r.title} · {r.site}
            </div>
            <div className="mt-0.5 text-[12.5px] leading-[1.45] text-slate">{r.needs}</div>
          </div>
        </a>
      ))}

      {hidden.length > 0 && (
        <a
          href={moreTile ? `${OVERVIEW}?tile=${moreTile}` : OVERVIEW}
          className="block px-[18px] py-2.5 text-xs font-bold text-orange"
        >
          + {hidden.length} more
        </a>
      )}
    </div>
  );
}
