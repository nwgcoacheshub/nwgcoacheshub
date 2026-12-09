"use client";

import { useState } from "react";
import { inputClass, primaryButtonClass, rowActionClass, secondaryButtonClass } from "@/components/formStyles";
import { PO_NUMBER_RED_WORKING_DAYS } from "@/lib/competitions/health";
import type { EntryStatus } from "@/lib/competitions/entries";
import FinancePrompt from "./FinancePrompt";
import RemoveGymnastDataButton from "./RemoveGymnastDataButton";
import SignOffPanel from "./SignOffPanel";
import {
  cardBodyClass,
  cardHeadClass,
  cardSubClass,
  errorClass,
  lockClass,
  nextCardClass,
  okClass,
} from "./styles";
import { rpcResult, useEntryWrite } from "./useEntryWrite";

/** Everything the card shows, worked out on the server (page.tsx). */
export type NextStepData = {
  entryId: string;
  status: EntryStatus;
  /** isReadyForPo() */
  ready: boolean;
  siteName: string;
  canEdit: boolean;
  canSignOff: boolean;
  dataRemoved: boolean;
  /** draft / declined: the sign-off preconditions still missing (0033). */
  signoffBlockers: string[];
  /** declined: "Jamie Harrison · 6 Nov", and the reason. */
  declinedLine: string | null;
  declineNote: string | null;
  /** awaiting_signoff: "Amy Peacock · 30 Oct" */
  requestedLine: string | null;
  signOff: { late: boolean; entryDeadlineLabel: string | null; summary: string };
  collect: {
    /** "3 Nov", or null with no entry deadline. */
    byLabel: string | null;
    passed: boolean;
    done: number;
    total: number;
    withdrawn: number;
    unpaid: string[];
    notMarked: string[];
    noDebt: string[];
  };
  finance: { subject: string; summary: string; lateDays: number | null; pricingConfirmed: boolean };
  /** po_request_sent: "11 Nov" */
  poRequestedLabel: string | null;
  poNumber: string | null;
  /** "1 Dec" */
  entryDeadlineLabel: string | null;
  /** Σ non-withdrawn organiser fees, "£224.00". */
  organiserFeesLabel: string;
  organiserPaid: boolean;
  /** entered: "Sat 5 Dec", and whether today is on or after the end date. */
  startLabel: string;
  endLabel: string;
  canComplete: boolean;
  /** completed / declined / withdrawn: "6 Dec 2026", or "Amy Peacock · 9 Nov". */
  finishedLine: string | null;
  withdrawalNote: string | null;
  /** "5 Dec 2027": end date + 12 months. */
  removalDueLabel: string;
  /** Today is on or after the removal due date. */
  removalDue: boolean;
  /** remove_comp_gymnast_data */
  canRemoveData: boolean;
  /** Every gymnast, withdrawn included (what the removal blanks). */
  gymnastCount: number;
  /** "Yorkshire Opal, Crystal, Diamond — Leeds", for the removal confirm. */
  entryTitle: string;
  /** "Jamie Harrison · 6 Dec 2027", once removed. */
  dataRemovedLine: string | null;
};

const checkClass = "h-[15px] w-[15px] cursor-pointer accent-status-green disabled:cursor-not-allowed";
const smallInput = inputClass.replace("w-full ", "");

/**
 * The stage's next action (plan §5 NextStepCard), wired to the 0033 RPCs.
 * Controls are shown by capability as a convenience only: the RPCs check
 * again and their messages are shown as written.
 */
export default function NextStepCard({ data }: { data: NextStepData }) {
  const s = data.status;
  if (s === "draft" || s === "declined") return <RequestSignOff data={data} />;
  if (s === "awaiting_signoff") {
    return data.canSignOff ? (
      <SignOffPanel
        entryId={data.entryId}
        requestedLine={data.requestedLine}
        late={data.signOff.late}
        entryDeadlineLabel={data.signOff.entryDeadlineLabel}
        summary={data.signOff.summary}
      />
    ) : (
      <AwaitingSignOff data={data} />
    );
  }
  if (s === "collecting" && data.ready) {
    return (
      <FinancePrompt
        entryId={data.entryId}
        subject={data.finance.subject}
        summary={data.finance.summary}
        lateDays={data.finance.lateDays}
        pricingConfirmed={data.finance.pricingConfirmed}
        canEdit={data.canEdit}
      />
    );
  }
  if (s === "collecting") return <Collecting data={data} />;
  if (s === "po_request_sent") return <RecordPoNumber data={data} />;
  if (s === "po_received" || s === "entered") return <EnterAndPay data={data} />;
  return <Finished data={data} />;
}

function RequestSignOff({ data }: { data: NextStepData }) {
  const { run, busy, error } = useEntryWrite();
  const declined = data.status === "declined";
  const blocked = data.signoffBlockers.length > 0;

  async function request() {
    await run(async (supabase) =>
      rpcResult(await supabase.rpc("comp_entry_request_signoff", { p_entry_id: data.entryId }), "request sign-off")
    );
  }

  return (
    <div className={declined ? nextCardClass.done : nextCardClass.act}>
      <div className={cardHeadClass}>
        {declined ? "Declined — change and resubmit" : "Next step: request sign-off"}
        <span className={cardSubClass}>
          {declined ? (data.declinedLine ? `Declined by ${data.declinedLine}` : "") : `Anyone at ${data.siteName}`}
        </span>
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2.5`}>
        {declined ? (
          data.declineNote && (
            <div className="text-[13px]">
              <span className="text-slate">Reason: </span>
              <span className="whitespace-pre-wrap">{data.declineNote}</span>
            </div>
          )
        ) : (
          <div className="text-[13px]">
            Check the gymnast list, fee levels and staff, then send it to the Head of Gymnastics. Nothing else
            unlocks until it&apos;s signed off.
          </div>
        )}
        {data.canEdit && !data.dataRemoved && (
          <>
            {blocked && (
              <div className={errorClass}>Before you can request sign-off: {data.signoffBlockers.join("; ")}.</div>
            )}
            {error && <div className={errorClass}>{error}</div>}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={request} disabled={busy || blocked} className={primaryButtonClass}>
                {declined ? "Resubmit for sign-off" : "Request sign-off"}
              </button>
              {blocked && <span className="text-xs text-slate-light">Disabled until the missing items are fixed</span>}
            </div>
          </>
        )}
        {declined && <RemovalLine data={data} />}
      </div>
    </div>
  );
}

function AwaitingSignOff({ data }: { data: NextStepData }) {
  return (
    <div className={nextCardClass.wait}>
      <div className={cardHeadClass}>
        Awaiting sign-off from Head of Gymnastics
        {data.requestedLine && <span className={cardSubClass}>Requested by {data.requestedLine}</span>}
      </div>
      <div className={cardBodyClass}>
        <div className={lockClass}>
          🔒 Only the Head of Gymnastics can sign off competition requests. Payments and PO steps unlock once
          it&apos;s signed off.{data.canEdit ? " You can still edit gymnasts and staff." : ""}
        </div>
      </div>
    </div>
  );
}

function Collecting({ data }: { data: NextStepData }) {
  const c = data.collect;
  const pct = c.total > 0 ? Math.round((c.done / c.total) * 100) : 0;
  const lists = [
    c.unpaid.length > 0 ? `Unpaid: ${c.unpaid.join(", ")}` : null,
    c.notMarked.length > 0 ? `Paid but not marked on BARS: ${c.notMarked.join(", ")}` : null,
    c.noDebt.length > 0 ? `Debt not added on BARS: ${c.noDebt.join(", ")}` : null,
  ].filter(Boolean);
  return (
    <div className={nextCardClass.act}>
      <div className={cardHeadClass}>
        Next step: collect parent payments
        {c.byLabel && (
          <span className={cardSubClass}>
            Collect by {c.byLabel}
            {c.passed ? " (passed)" : ""}
          </span>
        )}
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2.5`}>
        <div className="flex flex-wrap justify-between gap-2 text-[13px]">
          <span>
            <b>
              {c.done} of {c.total}
            </b>{" "}
            paid and marked on BARS
          </span>
          {c.withdrawn > 0 && <span className="text-slate-light">{c.withdrawn} withdrawn</span>}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[#EEF0F2]">
          <b className="block h-full bg-status-green" style={{ width: `${pct}%` }} />
        </div>
        {lists.length > 0 && <div className={errorClass}>{lists.join(" · ")}</div>}
        <div className="text-[12.5px] text-slate-light">
          When every active gymnast has debt added, paid and marked paid on BARS, this entry moves to{" "}
          <b>Ready for PO</b> automatically.
        </div>
      </div>
    </div>
  );
}

function RecordPoNumber({ data }: { data: NextStepData }) {
  const { run, busy, error } = useEntryWrite();
  const [po, setPo] = useState("");

  async function save() {
    await run(async (supabase) =>
      rpcResult(
        await supabase.rpc("comp_entry_record_po_number", { p_entry_id: data.entryId, p_po_number: po }),
        "record the PO number"
      )
    );
  }

  async function undo() {
    if (!window.confirm("Undo the PO request? The entry goes back to collecting payments, and the gymnast list and prices unlock.")) return;
    await run(async (supabase) =>
      rpcResult(await supabase.rpc("comp_entry_undo_po_request", { p_entry_id: data.entryId }), "undo the PO request")
    );
  }

  return (
    <div className={nextCardClass.act}>
      <div className={cardHeadClass}>
        Next step: record the PO number
        {data.poRequestedLabel && <span className={cardSubClass}>Emailed to Finance {data.poRequestedLabel}</span>}
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2.5`}>
        {data.canEdit ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input
                aria-label="PO number"
                value={po}
                maxLength={100}
                onChange={(e) => setPo(e.target.value)}
                placeholder="PO number e.g. PO-2026-0412"
                className={`${smallInput} max-w-[240px]`}
              />
              <button type="button" onClick={save} disabled={busy || po.trim() === ""} className={primaryButtonClass}>
                Save PO number
              </button>
            </div>
            <div className="text-[12.5px] text-slate-light">
              No PO after {PO_NUMBER_RED_WORKING_DAYS} working days turns this entry red. Chase Finance by email.
            </div>
            {error && <div className={errorClass}>{error}</div>}
            <div>
              <button type="button" onClick={undo} disabled={busy} className={rowActionClass}>
                Undo PO request
              </button>
            </div>
          </>
        ) : (
          <div className={lockClass}>🔒 Waiting for Finance to send the PO number.</div>
        )}
      </div>
    </div>
  );
}

function EnterAndPay({ data }: { data: NextStepData }) {
  const { run, busy, error } = useEntryWrite();
  const entered = data.status === "entered";
  const [editingPo, setEditingPo] = useState(false);
  const [po, setPo] = useState(data.poNumber ?? "");

  async function call(fn: string, context: string, args: Record<string, unknown> = {}) {
    return run(async (supabase) => rpcResult(await supabase.rpc(fn, { p_entry_id: data.entryId, ...args }), context));
  }

  function toggleEntered(checked: boolean) {
    if (checked) return call("comp_entry_mark_entered", "mark the entry as entered");
    if (!window.confirm("Undo 'entered with organiser'?")) return;
    return call("comp_entry_undo_entered", "undo entered");
  }

  function togglePaid(checked: boolean) {
    if (checked) return call("comp_entry_mark_organiser_paid", "mark the organiser as paid");
    if (!window.confirm("Undo 'organiser paid'?")) return;
    return call("comp_entry_undo_organiser_paid", "undo organiser paid");
  }

  async function savePo() {
    const ok = await call("comp_entry_record_po_number", "correct the PO number", { p_po_number: po });
    if (ok) setEditingPo(false);
  }

  async function complete() {
    await call("comp_entry_complete", "mark the entry completed");
  }

  return (
    <div className={nextCardClass.act}>
      <div className={cardHeadClass}>
        {entered ? "Ready for competition day" : "Next step: enter and pay the organiser"}
        <span className={cardSubClass}>
          {entered
            ? data.startLabel
            : [data.poNumber, data.entryDeadlineLabel ? `Entry deadline ${data.entryDeadlineLabel}` : null]
                .filter(Boolean)
                .join(" · ")}
        </span>
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2.5`}>
        {entered && data.organiserPaid && <div className={okClass}>✓ Entered · organiser paid</div>}
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={entered}
            disabled={!data.canEdit || busy}
            onChange={(e) => toggleEntered(e.target.checked)}
            className={checkClass}
          />
          Entered with organiser
        </label>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={data.organiserPaid}
            disabled={!data.canEdit || busy}
            onChange={(e) => togglePaid(e.target.checked)}
            className={checkClass}
          />
          Organiser paid ({data.organiserFeesLabel})
        </label>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-slate">PO number</span>
          {editingPo ? (
            <>
              <input
                aria-label="PO number"
                value={po}
                maxLength={100}
                onChange={(e) => setPo(e.target.value)}
                className={`${smallInput} max-w-[220px]`}
              />
              <button type="button" onClick={savePo} disabled={busy || po.trim() === ""} className={rowActionClass}>
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingPo(false);
                  setPo(data.poNumber ?? "");
                }}
                className={rowActionClass}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <b>{data.poNumber ?? "—"}</b>
              {data.canEdit && (
                <button type="button" onClick={() => setEditingPo(true)} className={rowActionClass}>
                  Edit
                </button>
              )}
            </>
          )}
        </div>
        {entered && data.canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={complete}
              disabled={busy || !data.canComplete}
              className={data.canComplete ? primaryButtonClass : `${secondaryButtonClass} disabled:cursor-not-allowed disabled:opacity-60`}
            >
              Mark completed
            </button>
            {!data.canComplete && <span className="text-xs text-slate-light">Available from {data.endLabel}</span>}
          </div>
        )}
        {error && <div className={errorClass}>{error}</div>}
      </div>
    </div>
  );
}

function Finished({ data }: { data: NextStepData }) {
  const completed = data.status === "completed";
  return (
    <div className={nextCardClass.done}>
      <div className={cardHeadClass}>
        {completed ? "Completed" : "Withdrawn"}
        {data.finishedLine && <span className={cardSubClass}>{data.finishedLine}</span>}
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2.5`}>
        {completed ? (
          <div className={lockClass}>
            Reminder: coaches log TOIL in Zelt. Judge and travel expenses also go through Zelt.
          </div>
        ) : (
          data.withdrawalNote && (
            <div className="text-[13px]">
              <span className="text-slate">Reason: </span>
              <span className="whitespace-pre-wrap">{data.withdrawalNote}</span>
            </div>
          )
        )}
        <RemovalLine data={data} />
      </div>
    </div>
  );
}

/** Completed, declined and withdrawn entries: when gymnast details are due for removal. */
function RemovalLine({ data }: { data: NextStepData }) {
  if (data.dataRemovedLine) {
    return <div className="text-[13px] text-slate">Gymnast details removed by {data.dataRemovedLine}.</div>;
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
      <span>
        Gymnast details due for removal: <b>{data.removalDueLabel}</b>
      </span>
      {data.canRemoveData && (
        <RemoveGymnastDataButton
          entryId={data.entryId}
          title={data.entryTitle}
          gymnasts={data.gymnastCount}
          due={data.removalDue}
          dueLabel={data.removalDueLabel}
        />
      )}
    </div>
  );
}
