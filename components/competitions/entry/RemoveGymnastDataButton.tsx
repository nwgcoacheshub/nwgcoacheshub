"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import { inputClass, rowActionClass, secondaryButtonClass } from "@/components/formStyles";
import { dangerButtonClass, errorClass } from "./styles";
import { rpcResult, useEntryWrite } from "./useEntryWrite";

const CONFIRM_WORD = "REMOVE";

/**
 * Remove gymnast details (0035 comp_entry_remove_gymnast_data), for
 * remove_comp_gymnast_data holders. Disabled before the due date (end date +
 * 12 months), with the date in the label; the RPC checks the date, the stage
 * and the capability again. A typed confirm, because it can't be undone.
 */
export default function RemoveGymnastDataButton({
  entryId,
  title,
  gymnasts,
  due,
  dueLabel,
}: {
  entryId: string;
  /** "Yorkshire Opal, Crystal, Diamond — Leeds" */
  title: string;
  gymnasts: number;
  /** The due date has been reached (London). */
  due: boolean;
  /** "5 Dec 2027" */
  dueLabel: string;
}) {
  const { run, busy, error, setError } = useEntryWrite();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");

  async function remove() {
    const ok = await run(async (supabase) =>
      rpcResult(
        await supabase.rpc("comp_entry_remove_gymnast_data", { p_entry_id: entryId }),
        "remove gymnast details"
      )
    );
    if (ok) setOpen(false);
  }

  function close() {
    setOpen(false);
    setTyped("");
    setError(null);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!due}
        title={due ? undefined : `Available from ${dueLabel}`}
        className={rowActionClass}
      >
        {due ? "Remove gymnast details" : `Remove gymnast details (from ${dueLabel})`}
      </button>

      {open && (
        <Modal title="Remove gymnast details?" onClose={close}>
          <div className="flex flex-col gap-3 text-[13px]">
            <p className="font-semibold">{title}</p>
            <div>
              <p className="mb-1">This permanently blanks, for all {gymnasts === 1 ? "1 gymnast" : `${gymnasts} gymnasts`}:</p>
              <ul className="m-0 list-disc pl-5">
                <li>name and date of birth</li>
                <li>gymnast notes and withdrawal notes</li>
                <li>the entry&apos;s notes, decline reason and withdrawal reason</li>
              </ul>
            </div>
            <div>
              <p className="mb-1">It keeps:</p>
              <ul className="m-0 list-disc pl-5">
                <li>fee levels, extras and each gymnast&apos;s payment record</li>
                <li>the activity log</li>
              </ul>
            </div>
            <p>Gymnasts then show as &ldquo;Gymnast 1, 2 …&rdquo;. This can&apos;t be undone.</p>
            <div>
              <label htmlFor="remove-confirm" className="mb-1 block text-[12.5px] font-semibold text-slate-dark">
                Type {CONFIRM_WORD} to confirm
              </label>
              <input
                id="remove-confirm"
                value={typed}
                autoComplete="off"
                onChange={(e) => setTyped(e.target.value)}
                className={inputClass}
              />
            </div>
            {error && <div className={errorClass}>{error}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={remove}
                disabled={busy || typed.trim() !== CONFIRM_WORD}
                className={dangerButtonClass}
              >
                Remove gymnast details
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
