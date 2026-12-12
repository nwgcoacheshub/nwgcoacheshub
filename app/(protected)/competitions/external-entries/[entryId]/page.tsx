import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabaseServer";
import { getCapabilities, hasSiteCapability } from "@/lib/capabilities";
import { formatWeekDate, londonToday, parseWeekDate } from "@/lib/rota/week";
import { resolveProfileNames } from "@/lib/clubProfile/names";
import { dayDateLabel, eventDateLabel, isFinished, type EntryStatus } from "@/lib/competitions/entries";
import {
  collectBy,
  daysBetween,
  displayStage,
  health,
  isLate,
  isReadyForPo,
  londonDateOf,
  missingInfo,
  poDueBy,
  removalDueDate,
  shortDate,
  stepIndex,
  waitingOn,
} from "@/lib/competitions/health";
import { entryTotals, gbp, gymnastPricePence } from "@/lib/competitions/money";
import { financeSubject, financeSummary } from "@/lib/competitions/finance";
import { activityProfileIds, buildActivity, loadActivity } from "@/lib/competitions/activity";
import { loadEntryDetail, type Who } from "@/lib/competitions/loadEntryDetail";
import EntryHeader from "@/components/competitions/entry/EntryHeader";
import EntryStepper, { type StepWho } from "@/components/competitions/entry/EntryStepper";
import GymnastsTable, { type GymnastRow } from "@/components/competitions/entry/GymnastsTable";
import PricingCard from "@/components/competitions/entry/PricingCard";
import StaffCard, { type StaffCardRow } from "@/components/competitions/entry/StaffCard";
import EntryNotes from "@/components/competitions/entry/EntryNotes";
import HealthCard from "@/components/competitions/entry/HealthCard";
import KeyDatesCard from "@/components/competitions/entry/KeyDatesCard";
import MoneyCard from "@/components/competitions/entry/MoneyCard";
import NextStepCard, { type NextStepData } from "@/components/competitions/entry/NextStepCard";
import EntryActionsMenu from "@/components/competitions/entry/EntryActionsMenu";
import ActivityCard from "@/components/competitions/entry/ActivityCard";
import { errorClass } from "@/components/competitions/entry/styles";

// The 0033 lock set: the PO amount is fixed from the PO request onward.
const LOCKED: readonly EntryStatus[] = ["po_request_sent", "po_received", "entered", "completed", "withdrawn"];
// Payment ticks: from sign-off to entered (left to the app by 0033).
const PAYMENTS: readonly EntryStatus[] = ["collecting", "po_request_sent", "po_received", "entered"];

/** "12/03/2015" */
function dobLabel(iso: string | null): string {
  const d = iso ? parseWeekDate(iso) : null;
  if (!d) return "—";
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * /competitions/external-entries/[entryId]: one club's entry (plan §5), with
 * its direct edits (4b-i), and its stage actions, Finance prompt, activity
 * timeline and gymnast data removal (4b-ii).
 * Controls follow capabilities as a convenience; RLS and the 0033 RPCs
 * enforce every write. 404s when the entry doesn't
 * exist or RLS hides it. Health, stage, missing info and money come from
 * health.ts and money.ts, as on the overview. The only page that loads
 * gymnast names, DOBs and notes.
 */
export default async function ExternalEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ entryId: string }>;
  searchParams: Promise<{ activity?: string | string[] }>;
}) {
  const { entryId } = await params;
  const { activity: activityParam } = await searchParams;
  const allActivity = (Array.isArray(activityParam) ? activityParam[0] : activityParam) === "all";
  const today = formatWeekDate(londonToday());
  const supabase = await createClient();

  const [{ detail, error }, siteRes, capabilities, userRes] = await Promise.all([
    loadEntryDetail(supabase, entryId),
    supabase.from("rota_sites").select("id, name"),
    getCapabilities(),
    supabase.auth.getUser(),
  ]);
  const viewerId = userRes.data.user?.id ?? null;

  if (error) {
    return (
      <main className="mx-auto max-w-[1280px] p-6">
        <div className={errorClass}>{error}</div>
      </main>
    );
  }
  if (!detail) notFound();

  const { item, status, who } = detail;
  const facts = item.facts;
  const siteName =
    ((siteRes.data ?? []) as { id: string; name: string }[]).find((s) => s.id === item.siteId)?.name ??
    "Unknown club";

  const { caps } = capabilities;
  const canEdit = hasSiteCapability(capabilities, "edit_comp_entries", item.siteId);
  const external = detail.eventSource === "external";
  // comp_external_details: any edit_comp_entries holder, any site (0032, Q7).
  const canEditDeadlines = external && caps.has("edit_comp_entries");
  // comp_events update: manage_comp_events only (0031).
  const canEditEvent = caps.has("manage_comp_events");
  const locked = LOCKED.includes(status);
  const paymentsUnlocked = PAYMENTS.includes(status);
  const dataRemoved = facts.dataRemoved;
  const isOpen = !isFinished(status);

  const activity = await loadActivity(supabase, {
    entryId: item.id,
    eventId: detail.eventId,
    siteId: item.siteId,
    all: allActivity,
  });

  const names = await resolveProfileNames(supabase, [
    viewerId,
    ...activityProfileIds(activity.rows),
    ...Object.values(who).map((w) => w.by),
    ...detail.staff.flatMap((s) => [s.profileId, s.approvedBy]),
  ]);
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  const whoLine = (w: Who) => {
    const date = londonDateOf(w.at);
    if (!date) return null;
    return [nameOf(w.by), shortDate(date, today)].filter(Boolean).join(" · ");
  };

  // Money: one entryTotals() call feeds the gymnast totals row and the Money card.
  const feeOf = new Map(detail.feeLevels.map((f) => [f.id, f.feePence]));
  const priceOf = new Map(detail.extras.map((x) => [x.id, x.pricePence]));
  const moneyGymnasts = detail.gymnasts.map((g) => ({
    withdrawn: g.withdrawn,
    feePence: g.feeLevelId ? (feeOf.get(g.feeLevelId) ?? null) : null,
    extrasPence: g.extraIds.map((id) => priceOf.get(id) ?? 0),
    paid: g.paid,
    amountPaidPence: g.amountPaidPence ?? 0,
    creditUsedPence: g.creditUsedPence ?? 0,
  }));
  const totals = entryTotals(moneyGymnasts, detail.upliftPct);

  const gymnastRows: GymnastRow[] = detail.gymnasts.map((g, i) => ({
    ...g,
    name: dataRemoved || !g.fullName ? `Gymnast ${g.position}` : g.fullName,
    dobLabel: dataRemoved ? "—" : dobLabel(g.dob),
    paidDateLabel: g.paidDate ? shortDate(g.paidDate, today) : null,
    pricePence: gymnastPricePence(moneyGymnasts[i].feePence, detail.upliftPct, moneyGymnasts[i].extrasPence),
    // Removed details are null in the database anyway; never pass them on.
    fullName: dataRemoved ? null : g.fullName,
    dob: dataRemoved ? null : g.dob,
    notes: dataRemoved ? null : g.notes,
    withdrawnNote: dataRemoved ? null : g.withdrawnNote,
  }));

  const usage: Record<string, { active: number; any: boolean }> = {};
  for (const g of detail.gymnasts) {
    for (const id of [g.feeLevelId, ...g.extraIds]) {
      if (!id) continue;
      const u = (usage[id] ??= { active: 0, any: false });
      u.any = true;
      if (!g.withdrawn) u.active++;
    }
  }

  const staffRows: StaffCardRow[] = detail.staff.map((s) => {
    const approvedDate = londonDateOf(s.approvedAt);
    return {
      id: s.id,
      profileId: s.profileId,
      role: s.role,
      transport: s.transport,
      name: nameOf(s.profileId) ?? "Unknown",
      approved: s.approvedAt !== null,
      approvedLine: approvedDate
        ? [nameOf(s.approvedBy), shortDate(approvedDate, today)].filter(Boolean).join(" ")
        : null,
    };
  });

  // Stepper: who/when under each done step, where the database keeps one.
  // Payments has no stored moment (Ready for PO is derived).
  const stepWho = (w: Who | null): StepWho => {
    const date = w ? londonDateOf(w.at) : null;
    if (!w || !date) return null;
    const name = nameOf(w.by);
    return { name: name ? name.split(" ")[0] : null, date: shortDate(date, today) };
  };
  const steps: StepWho[] = [
    stepWho(who.created),
    stepWho(who.signed_off),
    null,
    stepWho(who.po_requested),
    stepWho(who.po_received),
    stepWho(who.entered),
    stepWho(who.completed),
  ];

  const h = health(facts, today);
  const po = poDueBy(facts);
  const collect = collectBy(facts);
  const keyDateRows = [
    { label: "Competition", value: eventDateLabel(item.startDate, item.endDate) },
    { label: "Entry deadline", value: facts.entryDeadline ? dayDateLabel(facts.entryDeadline) : "—" },
    { label: "Organiser payment", value: facts.paymentDeadline ? dayDateLabel(facts.paymentDeadline) : "—" },
    { label: "PO due by", value: po ? dayDateLabel(po) : "—" },
    { label: "Collect payments by", value: collect ? dayDateLabel(collect) : "—" },
  ];

  // Next step (plan §5): every figure and name the card shows, worked out here.
  const active = gymnastRows.filter((g) => !g.withdrawn);
  const activeFacts = facts.gymnasts.filter((g) => !g.withdrawn);
  const signoffBlockers: string[] = [];
  if (activeFacts.length === 0) signoffBlockers.push("add at least one gymnast");
  const noLevel = activeFacts.filter((g) => !g.feeLevelSet).length;
  if (noLevel > 0) signoffBlockers.push(`set a fee level for every gymnast (${noLevel} missing)`);
  if (!facts.entryDeadline) signoffBlockers.push("set the competition's entry deadline in Key dates");

  const pendingJudges = facts.judges.filter((j) => !j.approved).length;
  const signOffSummary = [
    plural(active.length, "gymnast"),
    `organiser fees ${gbp(totals.organiserFeesPence)}`,
    `${facts.coaches} coach${facts.coaches === 1 ? "" : "es"}`,
    `${plural(facts.judges.length, "judge")}${pendingJudges > 0 ? ` (${pendingJudges} pending RGM/HOG approval)` : ""}`,
  ].join(" · ");

  const gymnastsDone = active.filter((g) => g.debtAdded && g.paid && g.markedPaidBars).length;
  const finishedWho = status === "completed" ? who.completed : status === "withdrawn" ? who.withdrawn : null;
  const nextStep: NextStepData = {
    entryId: item.id,
    status,
    ready: isReadyForPo(facts),
    siteName,
    canEdit,
    canSignOff: caps.has("sign_off_competitions"),
    dataRemoved,
    signoffBlockers,
    declinedLine: whoLine(who.declined),
    declineNote: detail.item.declineNote,
    requestedLine: whoLine(who.signoff_requested),
    signOff: {
      late: isLate(facts, today),
      entryDeadlineLabel: facts.entryDeadline ? shortDate(facts.entryDeadline, today) : null,
      summary: signOffSummary,
    },
    collect: {
      byLabel: collect ? shortDate(collect, today) : null,
      passed: collect !== null && today > collect,
      done: active.filter((g) => g.paid && g.markedPaidBars).length,
      total: active.length,
      withdrawn: gymnastRows.length - active.length,
      unpaid: active.filter((g) => !g.paid).map((g) => g.name),
      notMarked: active.filter((g) => g.paid && !g.markedPaidBars).map((g) => g.name),
      noDebt: active.filter((g) => !g.debtAdded).map((g) => g.name),
    },
    finance: {
      subject: financeSubject({ siteName, title: item.title }),
      summary: financeSummary({
        siteName,
        title: item.title,
        startDate: item.startDate,
        endDate: item.endDate,
        entryDeadline: facts.entryDeadline,
        paymentDeadline: facts.paymentDeadline,
        organiserFeesPence: totals.organiserFeesPence,
        gymnasts: active.length,
        gymnastsDone,
        signedOffBy: nameOf(who.signed_off.by),
        signedOffDate: londonDateOf(who.signed_off.at),
        lateNoticeAcknowledged: facts.lateNoticeAcknowledged,
        signedBy: nameOf(viewerId) ?? "",
        today,
      }),
      lateDays:
        facts.lateNoticeAcknowledged && facts.entryDeadline ? daysBetween(today, facts.entryDeadline) : null,
      pricingConfirmed: facts.pricingConfirmed,
    },
    poRequestedLabel: facts.poRequestedDate ? shortDate(facts.poRequestedDate, today) : null,
    poNumber: detail.poNumber,
    entryDeadlineLabel: facts.entryDeadline ? shortDate(facts.entryDeadline, today) : null,
    organiserFeesLabel: gbp(totals.organiserFeesPence),
    organiserPaid: facts.organiserPaid,
    startLabel: dayDateLabel(item.startDate),
    endLabel: shortDate(item.endDate, today),
    canComplete: today >= item.endDate,
    finishedLine: finishedWho ? whoLine(finishedWho) : null,
    withdrawalNote: dataRemoved ? null : detail.withdrawalNote,
    removalDueLabel: shortDate(removalDueDate(item.endDate), today),
    removalDue: removalDueDate(item.endDate) <= today,
    canRemoveData: caps.has("remove_comp_gymnast_data"),
    gymnastCount: gymnastRows.length,
    entryTitle: `${item.title} — ${siteName}`,
    dataRemovedLine: whoLine(who.data_removed),
  };
  // Names in the timeline are live: gymnasts from the rows above ("Gymnast N"
  // once removed), people from resolve_profile_names. Nothing is read from the log's redacted columns.
  const activityLines = buildActivity(activity.rows, {
    today,
    people: names,
    staffProfile: new Map(detail.staff.map((s) => [s.id, s.profileId])),
    gymnasts: new Map(gymnastRows.map((g) => [g.id, g.name])),
    feeLevels: new Map(detail.feeLevels.map((f) => [f.id, f.label])),
    extras: new Map(detail.extras.map((x) => [x.id, x.label])),
    upliftPct: detail.upliftPct,
  });

  const canDetachSite =
    (external && capabilities.ownSiteId === item.siteId) || caps.has("manage_comp_events");

  const sub = [eventDateLabel(item.startDate, item.endDate), item.venue, item.organiser].filter(Boolean).join(" · ");

  return (
    <main className="mx-auto max-w-[1280px] p-4 sm:p-6">
      <EntryHeader
        siteName={siteName}
        title={item.title}
        eventType={detail.eventType}
        subline={sub}
        calendarYear={item.startDate.slice(0, 4)}
        health={h.level}
        stage={displayStage(facts)}
        waitingLabel={waitingOn(facts).label}
        waitingParty={waitingOn(facts).party}
      />

      <EntryStepper current={stepIndex(facts)} allDone={status === "completed"} who={steps} />

      <div className="grid grid-cols-1 gap-4 min-[980px]:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <NextStepCard data={nextStep} />
          {canEdit && (
            <EntryActionsMenu
              entryId={item.id}
              eventId={detail.eventId}
              siteId={item.siteId}
              status={status}
              canDetachSite={canDetachSite}
            />
          )}
          <GymnastsTable
            entryId={item.id}
            status={status}
            gymnasts={gymnastRows}
            feeLevels={detail.feeLevels}
            extras={detail.extras}
            expectedPence={totals.expectedPence}
            collectedPence={totals.collectedPence}
            canEdit={canEdit}
            locked={locked}
            paymentsUnlocked={paymentsUnlocked}
            dataRemoved={dataRemoved}
            today={today}
          />
          <PricingCard
            entryId={item.id}
            feeLevels={detail.feeLevels}
            extras={detail.extras}
            upliftPct={detail.upliftPct}
            usage={usage}
            canEdit={canEdit}
            locked={locked}
            pricingConfirmed={facts.pricingConfirmed}
            confirmedLine={whoLine(who.pricing_confirmed)}
            canConfirmPrices={hasSiteCapability(capabilities, "confirm_comp_pricing", item.siteId)}
            isOpen={isOpen}
          />
          <StaffCard
            entryId={item.id}
            staff={staffRows}
            judgesRequired={detail.judgesRequired}
            canEdit={canEdit}
            canApproveJudges={caps.has("approve_judges")}
            isOpen={isOpen}
            siteName={siteName}
          />
          {!dataRemoved && <EntryNotes entryId={item.id} notes={detail.notes} canEdit={canEdit} />}
        </div>

        <div className="min-w-0">
          <HealthCard health={h} missing={missingInfo(facts)} />
          <KeyDatesCard
            event={{
              id: detail.eventId,
              title: item.title,
              eventType: detail.eventType,
              startDate: item.startDate,
              endDate: item.endDate,
              venue: item.venue,
              organiser: item.organiser,
              entryDeadline: facts.entryDeadline,
              paymentDeadline: facts.paymentDeadline,
              detailsExist: detail.detailsExist,
            }}
            rows={keyDateRows}
            poNumber={detail.poNumber}
            canEditDeadlines={canEditDeadlines}
            canEditEvent={canEditEvent}
          />
          <MoneyCard totals={totals} gymnasts={facts.gymnasts.filter((g) => !g.withdrawn).length} />
          <ActivityCard
            lines={activityLines}
            truncated={activity.truncated}
            olderHref={`/competitions/external-entries/${item.id}?activity=all`}
            error={activity.error}
          />
        </div>
      </div>
    </main>
  );
}
