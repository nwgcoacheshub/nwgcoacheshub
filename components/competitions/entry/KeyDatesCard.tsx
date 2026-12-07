"use client";

import { useState } from "react";
import type { EventType } from "@/lib/competitions/calendar";
import { EXTERNAL_EVENT_TYPES } from "@/lib/competitions/entries";
import Modal from "@/components/Modal";
import { inputClass, labelClass, primaryButtonClass, rowActionClass, secondaryButtonClass } from "@/components/formStyles";
import { cardBodyClass, cardClass, cardHeadClass, errorClass, lockClass, warnClass } from "./styles";
import { insertResult, rowsResult, useEntryWrite } from "./useEntryWrite";

export type KeyDatesEvent = {
  id: string;
  title: string;
  eventType: EventType;
  startDate: string;
  endDate: string;
  venue: string | null;
  organiser: string | null;
  entryDeadline: string | null;
  paymentDeadline: string | null;
  /** A comp_external_details row exists: update it, else insert one. */
  detailsExist: boolean;
};

/**
 * Key dates, with the edit for the competition's shared deadlines and
 * details. The deadlines are comp_external_details, shared by every club and
 * editable by any edit_comp_entries holder (0032, Q7). The competition's own
 * fields are comp_events, which only manage_comp_events can update (0031).
 */
export default function KeyDatesCard({
  event,
  rows,
  poNumber,
  canEditDeadlines,
  canEditEvent,
}: {
  event: KeyDatesEvent;
  /** Display rows, already formatted on the server. */
  rows: { label: string; value: string }[];
  poNumber: string | null;
  canEditDeadlines: boolean;
  canEditEvent: boolean;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div className={cardClass}>
      <div className={cardHeadClass}>
        Key dates
        {(canEditDeadlines || canEditEvent) && (
          <button type="button" onClick={() => setEditing(true)} className={rowActionClass}>
            Edit
          </button>
        )}
      </div>
      <div className={cardBodyClass}>
        <dl className="m-0 grid grid-cols-[150px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          {rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-slate-light">{r.label}</dt>
              <dd className="m-0">{r.value}</dd>
            </div>
          ))}
          <dt className="text-slate-light">PO number</dt>
          <dd className="m-0">{poNumber ? <b>{poNumber}</b> : "—"}</dd>
        </dl>
      </div>
      {editing && (
        <EditDetailsModal
          event={event}
          canEditDeadlines={canEditDeadlines}
          canEditEvent={canEditEvent}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function EditDetailsModal({
  event,
  canEditDeadlines,
  canEditEvent,
  onClose,
}: {
  event: KeyDatesEvent;
  canEditDeadlines: boolean;
  canEditEvent: boolean;
  onClose: () => void;
}) {
  const { run, busy, error, setError } = useEntryWrite();
  const [entryDeadline, setEntryDeadline] = useState(event.entryDeadline ?? "");
  const [paymentDeadline, setPaymentDeadline] = useState(event.paymentDeadline ?? "");
  const [title, setTitle] = useState(event.title);
  const [eventType, setEventType] = useState<EventType>(event.eventType);
  const [startDate, setStartDate] = useState(event.startDate);
  const [endDate, setEndDate] = useState(event.endDate);
  const [venue, setVenue] = useState(event.venue ?? "");
  const [organiser, setOrganiser] = useState(event.organiser ?? "");

  const deadlinesChanged =
    (entryDeadline || null) !== event.entryDeadline || (paymentDeadline || null) !== event.paymentDeadline;
  const eventChanged =
    title.trim() !== event.title ||
    eventType !== event.eventType ||
    startDate !== event.startDate ||
    endDate !== event.endDate ||
    (venue.trim() || null) !== event.venue ||
    (organiser.trim() || null) !== event.organiser;

  async function save() {
    if (canEditEvent && eventChanged) {
      if (!title.trim()) return setError("Enter the competition name.");
      if (!startDate || !endDate) return setError("Enter the competition's start and end dates.");
      if (endDate < startDate) return setError("The end date can't be before the start date.");
    }
    const ok = await run(async (supabase) => {
      const now = new Date().toISOString();
      if (canEditDeadlines && deadlinesChanged) {
        const values = {
          entry_deadline: entryDeadline || null,
          organiser_payment_deadline: paymentDeadline || null,
        };
        const msg = event.detailsExist
          ? rowsResult(
              await supabase
                .from("comp_external_details")
                .update({ ...values, updated_at: now })
                .eq("event_id", event.id)
                .select("event_id"),
              "save the deadlines"
            )
          : insertResult(
              await supabase.from("comp_external_details").insert({ event_id: event.id, ...values }),
              "save the deadlines"
            );
        if (msg) return msg;
      }
      if (canEditEvent && eventChanged) {
        const msg = rowsResult(
          await supabase
            .from("comp_events")
            .update({
              title: title.trim(),
              event_type: eventType,
              start_date: startDate,
              end_date: endDate,
              venue: venue.trim() || null,
              organiser: organiser.trim() || null,
              updated_at: now,
            })
            .eq("id", event.id)
            .select("id"),
          "save the competition details"
        );
        if (msg) {
          return deadlinesChanged && canEditDeadlines ? `The deadlines were saved, but ${msg}` : msg;
        }
      }
      return null;
    });
    if (ok) onClose();
  }

  return (
    <Modal title="Edit competition details" onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <div className={warnClass}>
          These are the competition&apos;s details, not just your club&apos;s entry. Changes apply to every club
          entering.
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="kd-entry">
              Entry deadline
            </label>
            <input
              id="kd-entry"
              type="date"
              value={entryDeadline}
              disabled={!canEditDeadlines}
              onChange={(e) => setEntryDeadline(e.target.value)}
              className={`${inputClass} disabled:bg-background disabled:text-slate`}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="kd-payment">
              Organiser payment deadline
            </label>
            <input
              id="kd-payment"
              type="date"
              value={paymentDeadline}
              disabled={!canEditDeadlines}
              onChange={(e) => setPaymentDeadline(e.target.value)}
              className={`${inputClass} disabled:bg-background disabled:text-slate`}
            />
          </div>
        </div>
        <p className="text-xs text-slate">Changes this deadline for every club entering.</p>

        <div className="border-t border-line pt-3">
          {!canEditEvent && (
            <div className={`${lockClass} mb-2.5`}>
              🔒 Only the Head of Gymnastics, Head of Operations or a Regional GM can change the competition&apos;s
              name, type, dates, venue or organiser. Deadlines can be updated by any coach.
            </div>
          )}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="kd-title">
                Competition name
              </label>
              <input
                id="kd-title"
                value={title}
                maxLength={200}
                disabled={!canEditEvent}
                onChange={(e) => setTitle(e.target.value)}
                className={`${inputClass} disabled:bg-background disabled:text-slate`}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="kd-type">
                Type
              </label>
              <select
                id="kd-type"
                value={eventType}
                disabled={!canEditEvent}
                onChange={(e) => setEventType(e.target.value as EventType)}
                className={`${inputClass} disabled:bg-background disabled:text-slate`}
              >
                {EXTERNAL_EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="kd-organiser">
                Organiser
              </label>
              <input
                id="kd-organiser"
                value={organiser}
                disabled={!canEditEvent}
                onChange={(e) => setOrganiser(e.target.value)}
                className={`${inputClass} disabled:bg-background disabled:text-slate`}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="kd-start">
                Start date
              </label>
              <input
                id="kd-start"
                type="date"
                value={startDate}
                disabled={!canEditEvent}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (!endDate || endDate < e.target.value) setEndDate(e.target.value);
                }}
                className={`${inputClass} disabled:bg-background disabled:text-slate`}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="kd-end">
                End date
              </label>
              <input
                id="kd-end"
                type="date"
                value={endDate}
                min={startDate || undefined}
                disabled={!canEditEvent}
                onChange={(e) => setEndDate(e.target.value)}
                className={`${inputClass} disabled:bg-background disabled:text-slate`}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="kd-venue">
                Venue
              </label>
              <input
                id="kd-venue"
                value={venue}
                disabled={!canEditEvent}
                onChange={(e) => setVenue(e.target.value)}
                className={`${inputClass} disabled:bg-background disabled:text-slate`}
              />
            </div>
          </div>
        </div>

        {error && <div className={errorClass}>{error}</div>}

        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy || !((canEditDeadlines && deadlinesChanged) || (canEditEvent && eventChanged))}
            className={primaryButtonClass}
          >
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
