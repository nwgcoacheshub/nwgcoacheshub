"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Modal from "@/components/Modal";
import { secondaryButtonClass } from "@/components/formStyles";
import type { EntryStatus } from "@/lib/competitions/entries";
import { dangerButtonClass, errorClass } from "./styles";
import { rowsResult, rpcResult, useEntryWrite } from "./useEntryWrite";

const WITHDRAWABLE: readonly EntryStatus[] = ["awaiting_signoff", "collecting", "po_request_sent", "po_received", "entered"];

const textareaClass =
  "w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm text-ink placeholder:text-slate-light focus:border-orange focus:outline-none";

/**
 * Withdraw entry and Delete draft (plan §5 EntryActionsMenu, C14). Not in the
 * mockup. Shown only to edit_comp_entries holders at the entry's site; RLS
 * and comp_entry_withdraw decide.
 *
 * Delete draft deletes the entry, then the club's comp_event_sites row
 * (§13.3, risk 3), so the calendar stops showing the club as attending. That
 * second delete is only tried where RLS allows it (an external event and the
 * viewer's own site, or manage_comp_events); a 0-row result is ignored. The
 * competition itself is never deleted here.
 */
export default function EntryActionsMenu({
  entryId,
  eventId,
  siteId,
  status,
  canDetachSite,
}: {
  entryId: string;
  eventId: string;
  siteId: string;
  status: EntryStatus;
  /** external event and own site, or manage_comp_events */
  canDetachSite: boolean;
}) {
  const router = useRouter();
  const { supabase, run, busy, error, setError } = useEntryWrite();
  const [open, setOpen] = useState<"withdraw" | "delete" | null>(null);
  const [reason, setReason] = useState("");
  const [deleting, setDeleting] = useState(false);

  const canWithdraw = WITHDRAWABLE.includes(status);
  const canDelete = status === "draft";
  if (!canWithdraw && !canDelete) return null;

  async function withdraw() {
    const ok = await run(async (sb) =>
      rpcResult(await sb.rpc("comp_entry_withdraw", { p_entry_id: entryId, p_reason: reason }), "withdraw the entry")
    );
    if (ok) setOpen(null);
  }

  // Not through run(): it refreshes, and this page is gone once the delete lands.
  async function deleteDraft() {
    setDeleting(true);
    setError(null);
    const message = rowsResult(
      await supabase.from("comp_entries").delete().eq("id", entryId).select("id"),
      "delete the draft"
    );
    if (message) {
      setDeleting(false);
      setError(message);
      router.refresh();
      return;
    }
    if (canDetachSite) {
      // 0 rows (already detached, or RLS says no) is fine: the draft is gone either way.
      await supabase.from("comp_event_sites").delete().eq("event_id", eventId).eq("site_id", siteId).select("event_id");
    }
    router.push("/competitions/external-entries");
    router.refresh();
  }

  function close() {
    setOpen(null);
    setError(null);
  }

  return (
    <div className="-mt-1 mb-3.5 flex justify-end">
      {canWithdraw && (
        <button type="button" onClick={() => setOpen("withdraw")} className={dangerButtonClass}>
          Withdraw entry
        </button>
      )}
      {canDelete && (
        <button type="button" onClick={() => setOpen("delete")} className={dangerButtonClass}>
          Delete draft
        </button>
      )}

      {open === "withdraw" && (
        <Modal title="Withdraw this entry?" onClose={close}>
          <div className="flex flex-col gap-3 text-[13px]">
            <p>
              Withdrawing is final. The entry can&apos;t be reopened, and it keeps your club&apos;s place for this
              competition, so a new entry can&apos;t be started for it.
            </p>
            <div>
              <label htmlFor="withdraw-reason" className="mb-1 block text-[12.5px] font-semibold text-slate-dark">
                Reason (required)
              </label>
              <textarea
                id="withdraw-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={textareaClass}
              />
            </div>
            {error && <div className={errorClass}>{error}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={withdraw}
                disabled={busy || reason.trim() === ""}
                className={dangerButtonClass}
              >
                Withdraw entry
              </button>
            </div>
          </div>
        </Modal>
      )}

      {open === "delete" && (
        <Modal title="Delete this draft?" onClose={close}>
          <div className="flex flex-col gap-3 text-[13px]">
            <p>
              This deletes the draft entry with its gymnasts, fee levels, extras and staff, and takes your club off
              the competition&apos;s attending list. The competition stays on the calendar.
            </p>
            {error && <div className={errorClass}>{error}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className={secondaryButtonClass}>
                Cancel
              </button>
              <button type="button" onClick={deleteDraft} disabled={deleting} className={dangerButtonClass}>
                {deleting ? "Deleting…" : "Delete draft"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
