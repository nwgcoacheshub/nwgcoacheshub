"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/formStyles";
import { gbp, parsePoundsToPence, penceToPounds } from "@/lib/competitions/money";
import { errorClass } from "./styles";
import { rowsResult, useEntryWrite } from "./useEntryWrite";

/**
 * Mark one gymnast paid (plan §5 paid tick): amount, BARS credit used and the
 * date, saved with paid = true in one update. The amount defaults to the
 * parent price less any credit; the date to today (London, from the server).
 */
export default function PaidModal({
  gymnastId,
  pricePence,
  current,
  today,
  onClose,
}: {
  gymnastId: string;
  pricePence: number;
  /** The saved payment, when correcting one. */
  current: { amountPence: number | null; creditPence: number | null; date: string | null } | null;
  today: string;
  onClose: () => void;
}) {
  const { run, busy, error, setError } = useEntryWrite();
  const [credit, setCredit] = useState(current?.creditPence ? penceToPounds(current.creditPence) : "");
  const [amount, setAmount] = useState(penceToPounds(current?.amountPence ?? pricePence));
  const [amountTouched, setAmountTouched] = useState(current !== null);
  const [date, setDate] = useState(current?.date ?? today);

  function changeCredit(value: string) {
    setCredit(value);
    if (amountTouched) return;
    const c = value.trim() === "" ? 0 : parsePoundsToPence(value);
    if (c !== null) setAmount(penceToPounds(Math.max(0, pricePence - c)));
  }

  async function save() {
    const amountPence = parsePoundsToPence(amount);
    const creditPence = credit.trim() === "" ? 0 : parsePoundsToPence(credit);
    if (amountPence === null) return setError("Enter the amount paid in pounds, e.g. 28.80.");
    if (creditPence === null) return setError("Enter the credit used in pounds, e.g. 6.00, or leave it blank.");
    if (!date) return setError("Enter the date paid.");
    const ok = await run(async (supabase) =>
      rowsResult(
        await supabase
          .from("comp_entry_gymnasts")
          .update({
            paid: true,
            amount_paid: penceToPounds(amountPence),
            credit_used: creditPence > 0 ? penceToPounds(creditPence) : null,
            paid_date: date,
            updated_at: new Date().toISOString(),
          })
          .eq("id", gymnastId)
          .select("id"),
        "save the payment"
      )
    );
    if (ok) onClose();
  }

  return (
    <Modal title="Mark paid" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-slate">
          Parent price <b className="text-ink">{gbp(pricePence)}</b>
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="paid-credit">
              BARS credit used (£)
            </label>
            <input
              id="paid-credit"
              value={credit}
              inputMode="decimal"
              placeholder="0.00"
              onChange={(e) => changeCredit(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="paid-amount">
              Amount paid (£)
            </label>
            <input
              id="paid-amount"
              value={amount}
              inputMode="decimal"
              onChange={(e) => {
                setAmount(e.target.value);
                setAmountTouched(true);
              }}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="paid-date">
              Date paid
            </label>
            <input id="paid-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </div>
        </div>

        {error && <div className={errorClass}>{error}</div>}

        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={busy} className={primaryButtonClass}>
            {busy ? "Saving…" : "Save payment"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
