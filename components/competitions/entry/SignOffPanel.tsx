"use client";

import { useState } from "react";
import { primaryButtonClass } from "@/components/formStyles";
import { cardBodyClass, cardHeadClass, cardSubClass, dangerButtonClass, errorClass, nextCardClass, warnClass } from "./styles";
import { rpcResult, useEntryWrite } from "./useEntryWrite";

const textareaClass =
  "w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm text-ink placeholder:text-slate-light focus:border-orange focus:outline-none";

/**
 * Awaiting sign-off, for a sign_off_competitions holder (plan §5). Sign off
 * calls comp_entry_sign_off with the late-notice acknowledgement; Decline
 * calls comp_entry_decline with the reason. The textarea feeds Decline only:
 * sign-off stores no note (C2).
 */
export default function SignOffPanel({
  entryId,
  requestedLine,
  late,
  entryDeadlineLabel,
  summary,
}: {
  entryId: string;
  /** "Amy Peacock · 30 Oct" */
  requestedLine: string | null;
  /** isLate(): the PO request will be under 4 weeks before the entry deadline. */
  late: boolean;
  /** "1 Dec" */
  entryDeadlineLabel: string | null;
  /** "9 gymnasts · organiser fees £224.00 · 1 coach · 1 judge (pending RGM/HOG approval)" */
  summary: string;
}) {
  const { run, busy, error } = useEntryWrite();
  const [ack, setAck] = useState(false);
  const [reason, setReason] = useState("");

  async function signOff() {
    await run(async (supabase) =>
      rpcResult(
        await supabase.rpc("comp_entry_sign_off", { p_entry_id: entryId, p_acknowledge_late: late && ack }),
        "sign off"
      )
    );
  }

  async function decline() {
    if (!window.confirm("Decline this entry? The club can change it and resubmit it for sign-off.")) return;
    const ok = await run(async (supabase) =>
      rpcResult(await supabase.rpc("comp_entry_decline", { p_entry_id: entryId, p_note: reason }), "decline")
    );
    if (ok) setReason("");
  }

  return (
    <div className={nextCardClass.wait}>
      <div className={cardHeadClass}>
        Awaiting your sign-off
        {requestedLine && <span className={cardSubClass}>Requested by {requestedLine}</span>}
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2.5`}>
        {late && (
          <div className={warnClass}>
            ⚠ Late notice — the PO request will be <b>under the 4-week policy standard</b> (2 weeks is the absolute
            minimum) before the {entryDeadlineLabel ?? "entry"} deadline. Signing off confirms you accept this.
          </div>
        )}
        <div className="text-[13px]">{summary}</div>
        {late && (
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
              className="h-[15px] w-[15px] cursor-pointer accent-status-green"
            />
            I acknowledge the late notice
          </label>
        )}
        <div>
          <label htmlFor="decline-reason" className="mb-1 block text-[12.5px] font-semibold text-slate-dark">
            Reason (required to decline)
          </label>
          <textarea
            id="decline-reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={textareaClass}
          />
        </div>
        {error && <div className={errorClass}>{error}</div>}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={signOff}
            disabled={busy || (late && !ack)}
            className={primaryButtonClass}
          >
            Sign off
          </button>
          <button
            type="button"
            onClick={decline}
            disabled={busy || reason.trim() === ""}
            className={dangerButtonClass}
          >
            Decline
          </button>
          {late && !ack && <span className="text-xs text-slate-light">Tick the acknowledgement to sign off</span>}
        </div>
      </div>
    </div>
  );
}
