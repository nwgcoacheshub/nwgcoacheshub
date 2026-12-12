"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabaseClient";
import type { SiteOption } from "@/lib/rota/resolveSiteAccess";
import { dayDateLabel, eventTypeShort, EXTERNAL_EVENT_TYPES } from "@/lib/competitions/entries";
import type { EventType } from "@/lib/competitions/calendar";
import { compErrorMessage } from "@/lib/competitions/errors";
import Modal from "@/components/Modal";
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/formStyles";

export type StartEntryProps = {
  /** Clubs the viewer may start an entry for (edit_comp_entries at the site). */
  sites: SiteOption[];
  /** No all_sites_scope: the club is the viewer's own and can't be changed. */
  clubLocked: boolean;
  /** Own site if it's one of `sites`, else null ("Choose a club…"). */
  defaultSiteId: string | null;
  /** Every active site, for "… attending". */
  siteNames: { id: string; name: string }[];
  /** London date, "YYYY-MM-DD". */
  today: string;
  /** Pre-picked competition (?start= from the calendar panel), or null. */
  initialEvent?: PickEvent | null;
  onClose: () => void;
};

export type PickEvent = {
  id: string;
  title: string;
  event_type: EventType;
  start_date: string;
  comp_event_sites: { site_id: string }[] | null;
};

type Duplicate = { id: string; title: string; start_date: string; source: string };

const noteClass = "rounded-lg bg-background px-2.5 py-2 text-xs text-slate";

/** Escapes % and _ (and the escape itself) for an ilike pattern. */
function likeEscape(q: string): string {
  return q.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Start an entry (plan §4): pick an external competition on the calendar or
 * create a new one, for one club, as a draft. One call to
 * comp_start_external_entry (0036), which does every insert in a single
 * transaction under the caller's own RLS, so a failure leaves nothing behind.
 */
export default function StartEntryModal({
  sites,
  clubLocked,
  defaultSiteId,
  siteNames,
  today,
  initialEvent = null,
  onClose,
}: StartEntryProps) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();

  const [siteId, setSiteId] = useState(clubLocked ? (sites[0]?.id ?? "") : (defaultSiteId ?? ""));
  const [mode, setMode] = useState<"pick" | "new">("pick");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pick mode.
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickEvent[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [picked, setPicked] = useState<PickEvent | null>(initialEvent);
  // The lookup below, keyed by "eventId:siteId" so a stale answer for another
  // pair is never shown.
  const [existing, setExisting] = useState<{ key: string; id: string | null } | null>(null);

  // New mode.
  const [title, setTitle] = useState("");
  const [eventType, setEventType] = useState<EventType>(EXTERNAL_EVENT_TYPES[0]);
  const [organiser, setOrganiser] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [entryDeadline, setEntryDeadline] = useState("");
  const [paymentDeadline, setPaymentDeadline] = useState("");
  const [venue, setVenue] = useState("");
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);

  const nameOf = useMemo(() => new Map(siteNames.map((s) => [s.id, s.name])), [siteNames]);

  // Search external competitions that haven't finished, debounced.
  useEffect(() => {
    if (mode !== "pick") return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setSearching(true);
      let q = supabase
        .from("comp_events")
        .select("id, title, event_type, start_date, comp_event_sites(site_id)")
        .eq("source", "external")
        .in("event_type", EXTERNAL_EVENT_TYPES as unknown as string[])
        .gte("end_date", today)
        .order("start_date")
        .order("title")
        .limit(20);
      const term = query.trim();
      if (term) q = q.ilike("title", `%${likeEscape(term)}%`);
      const { data, error: err } = await q;
      if (cancelled) return;
      setSearching(false);
      if (err) {
        setSearchError(`Couldn't search competitions: ${err.message}`);
        return;
      }
      setSearchError(null);
      setResults((data ?? []) as unknown as PickEvent[]);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [supabase, query, mode, today]);

  // Does the chosen club already have an entry for the chosen competition?
  // It's the viewer's own (or an all-sites holder's) club, so RLS lets them
  // read it.
  const existingKey = picked && siteId ? `${picked.id}:${siteId}` : null;
  useEffect(() => {
    if (!picked || !siteId) return;
    let cancelled = false;
    const key = `${picked.id}:${siteId}`;
    supabase
      .from("comp_entries")
      .select("id")
      .eq("event_id", picked.id)
      .eq("site_id", siteId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setExisting({ key, id: (data as { id: string } | null)?.id ?? null });
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, picked, siteId]);
  // The picked competition stays listed (first) even when the search's first
  // 20 don't include it.
  const shownResults =
    picked && !results.some((e) => e.id === picked.id) ? [picked, ...results] : results;

  // Which of the listed competitions the chosen club has already entered,
  // keyed by club and the listed ids so a stale answer is never shown. An
  // error shows no labels; the "Open it" button still guards duplicates.
  const resultIds = shownResults.map((e) => e.id);
  const resultIdsKey = resultIds.join(",");
  const enteredKey = siteId && resultIds.length > 0 ? `${siteId}|${resultIdsKey}` : null;
  const [entered, setEntered] = useState<{ key: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!siteId || resultIds.length === 0) return;
    let cancelled = false;
    const key = `${siteId}|${resultIdsKey}`;
    supabase
      .from("comp_entries")
      .select("event_id")
      .eq("site_id", siteId)
      .in("event_id", resultIds)
      .then(({ data, error: err }) => {
        if (cancelled || err) return;
        setEntered({ key, ids: new Set(((data ?? []) as { event_id: string }[]).map((r) => r.event_id)) });
      });
    return () => {
      cancelled = true;
    };
    // resultIdsKey stands for resultIds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, siteId, resultIdsKey]);
  const enteredIds = entered && entered.key === enteredKey ? entered.ids : null;
  const existingEntryId = existing && existing.key === existingKey ? existing.id : null;

  // Same title (ignoring case and spaces) on the same start date: a warning
  // only. The database allows duplicates (0031).
  async function checkDuplicate() {
    const t = title.trim().toLowerCase();
    if (!t || !startDate) {
      setDuplicate(null);
      return;
    }
    const { data } = await supabase
      .from("comp_events")
      .select("id, title, start_date, source")
      .eq("start_date", startDate);
    const match = ((data ?? []) as Duplicate[]).find((e) => e.title.trim().toLowerCase() === t);
    setDuplicate(match ?? null);
  }

  async function useDuplicate() {
    if (!duplicate) return;
    const { data } = await supabase
      .from("comp_events")
      .select("id, title, event_type, start_date, comp_event_sites(site_id)")
      .eq("id", duplicate.id)
      .maybeSingle();
    if (!data) return;
    const ev = data as unknown as PickEvent;
    setResults((prev) => [ev, ...prev.filter((e) => e.id !== ev.id)]);
    setPicked(ev);
    setMode("pick");
    setError(null);
  }

  function attendingLine(e: PickEvent): string {
    const names = (e.comp_event_sites ?? [])
      .map((s) => nameOf.get(s.site_id))
      .filter((n): n is string => !!n);
    return names.length > 0 ? `${names.join(", ")} attending` : "no clubs yet";
  }

  function validate(): string | null {
    if (!siteId) return "Choose a club for this entry.";
    if (mode === "pick") return picked ? null : "Choose a competition.";
    const t = title.trim();
    if (!t) return "Enter the competition name.";
    if (t.length > 200) return "The competition name must be 200 characters or fewer.";
    if (!startDate || !endDate) return "Enter the competition's start and end dates.";
    if (endDate < startDate) return "The end date can't be before the start date.";
    return null;
  }

  async function create() {
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    setError(null);
    const args =
      mode === "pick"
        ? { p_site_id: siteId, p_event_id: picked!.id }
        : {
            p_site_id: siteId,
            p_title: title.trim(),
            p_event_type: eventType,
            p_start_date: startDate,
            p_end_date: endDate,
            p_venue: venue.trim() || null,
            p_organiser: organiser.trim() || null,
            p_entry_deadline: entryDeadline || null,
            p_payment_deadline: paymentDeadline || null,
          };
    const { data, error: err } = await supabase.rpc("comp_start_external_entry", args);
    if (err || !data) {
      setSaving(false);
      setError(compErrorMessage(err, "start the entry"));
      return;
    }
    router.push(`/competitions/external-entries/${data as string}`);
  }

  const segClass = (on: boolean) =>
    `px-3 py-[7px] text-[13px] ${on ? "bg-orange font-semibold text-white" : "bg-white text-slate hover:bg-background"}`;

  return (
    <Modal title="Start an entry" onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <div>
          <label className={labelClass} htmlFor="start-club">
            Club
          </label>
          <select
            id="start-club"
            value={siteId}
            disabled={clubLocked}
            onChange={(e) => setSiteId(e.target.value)}
            className={`${inputClass} disabled:bg-background disabled:text-slate`}
          >
            {!clubLocked && <option value="">Choose a club…</option>}
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex self-start overflow-hidden rounded-lg border border-line">
          <button type="button" className={segClass(mode === "pick")} onClick={() => { setMode("pick"); setError(null); }}>
            Competition on the calendar
          </button>
          <button type="button" className={segClass(mode === "new")} onClick={() => { setMode("new"); setError(null); }}>
            New competition
          </button>
        </div>

        {mode === "pick" ? (
          <div>
            <label className={labelClass} htmlFor="start-find">
              Find the competition
            </label>
            <input
              id="start-find"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Yorkshire, Longridge…"
              className={inputClass}
            />
            <div className="mt-2 flex max-h-[280px] flex-col gap-1.5 overflow-y-auto">
              {searchError ? (
                <p className="text-[12.5px] text-[#a02a1c]">{searchError}</p>
              ) : shownResults.length === 0 ? (
                <p className="text-[12.5px] text-slate">
                  {searching ? "Searching…" : "No upcoming external competitions match."}
                </p>
              ) : (
                shownResults.map((e) => {
                  const on = picked?.id === e.id;
                  return (
                    <label
                      key={e.id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2.5 ${
                        on ? "border-orange bg-orange-pale" : "border-line"
                      }`}
                    >
                      <input type="radio" name="start-event" checked={on} onChange={() => setPicked(e)} />
                      <div className="text-[13px]">
                        <b className="text-ink">{e.title}</b>
                        <div className="text-xs text-slate">
                          {dayDateLabel(e.start_date)} · {eventTypeShort(e.event_type)} · {attendingLine(e)}
                          {enteredIds?.has(e.id) && (
                            <span className="text-slate-light">
                              {" "}· {nameOf.get(siteId) ?? "Your club"} has an entry
                            </span>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
            <div className={`${noteClass} mt-2`}>
              Not listed? Switch to <b>New competition</b>. External competitions only — NWG-run
              competitions come from their own pages.
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <label className={labelClass} htmlFor="start-title">
                Competition name
              </label>
              <input
                id="start-title"
                value={title}
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={checkDuplicate}
                className={inputClass}
              />
            </div>
            {duplicate && (
              <div className="rounded-lg bg-[#FCF3DD] px-2.5 py-2 text-[12.5px] text-[#B07C0C]">
                ⚠ <b>{duplicate.title}</b> on {dayDateLabel(duplicate.start_date)} is already on the calendar.{" "}
                {duplicate.source === "external" ? (
                  <>
                    <button type="button" onClick={useDuplicate} className="font-semibold underline">
                      Use that one
                    </button>{" "}
                    so clubs share one competition.
                  </>
                ) : (
                  "It's an NWG-run competition, so it can't have an external entry."
                )}
              </div>
            )}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="start-type">
                  Type
                </label>
                <select
                  id="start-type"
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as EventType)}
                  className={inputClass}
                >
                  {EXTERNAL_EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="start-organiser">
                  Organiser
                </label>
                <input id="start-organiser" value={organiser} onChange={(e) => setOrganiser(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass} htmlFor="start-start">
                  Start date
                </label>
                <input
                  id="start-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (!endDate || endDate < e.target.value) setEndDate(e.target.value);
                  }}
                  onBlur={checkDuplicate}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="start-end">
                  End date
                </label>
                <input id="start-end" type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass} htmlFor="start-deadline">
                  Entry deadline
                </label>
                <input id="start-deadline" type="date" value={entryDeadline} onChange={(e) => setEntryDeadline(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass} htmlFor="start-payment">
                  Organiser payment deadline
                </label>
                <input id="start-payment" type="date" value={paymentDeadline} onChange={(e) => setPaymentDeadline(e.target.value)} className={inputClass} />
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="start-venue">
                Venue
              </label>
              <input id="start-venue" value={venue} onChange={(e) => setVenue(e.target.value)} className={inputClass} />
            </div>
            <div className={noteClass}>
              Only the Head of Gymnastics, Head of Operations or a Regional GM can edit or delete a
              competition once it&apos;s created. Deadlines can be updated by any coach.
            </div>
          </div>
        )}

        <div className={noteClass}>
          Creates a <b>draft</b> for your club. Nothing goes to the Head of Gymnastics until you
          request sign-off.
        </div>

        {error && (
          <div className="rounded-lg border border-[#f3c9c4] bg-[#fdecea] px-3 py-[9px] text-[12.5px] text-[#a02a1c]">
            {error}
          </div>
        )}

        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          {mode === "pick" && existingEntryId ? (
            <Link href={`/competitions/external-entries/${existingEntryId}`} className={primaryButtonClass}>
              Your club already has an entry → Open it
            </Link>
          ) : (
            <button type="button" onClick={create} disabled={saving} className={primaryButtonClass}>
              {saving ? "Creating…" : "Create draft entry"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
