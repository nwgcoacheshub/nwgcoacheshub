"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import { labelClass, primaryButtonClass, rowActionClass, secondaryButtonClass } from "@/components/formStyles";
import { gbp } from "@/lib/competitions/money";
import type { EntryStatus } from "@/lib/competitions/entries";
import type { DetailExtra, DetailFeeLevel, DetailGymnast } from "@/lib/competitions/loadEntryDetail";
import GymnastModal from "./GymnastModal";
import PaidModal from "./PaidModal";
import { cardClass, cardHeadClass, cardSubClass, errorClass, lockClass, tdClass, thClass } from "./styles";
import { rowsResult, useEntryWrite } from "./useEntryWrite";

export type GymnastRow = DetailGymnast & {
  /** The name, or "Gymnast N" once details are removed. */
  name: string;
  /** "12/03/2015", or "—". */
  dobLabel: string;
  /** "3 Nov", or null. */
  paidDateLabel: string | null;
  /** money.ts gymnastPricePence(): uplifted fee plus ticked extras. */
  pricePence: number;
};

const textareaClass =
  "w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm text-ink placeholder:text-slate-light focus:border-orange focus:outline-none";

/**
 * The gymnast list (plan §5 GymnastsTable). Every write is a plain table
 * write under RLS; the 0033/0034 locks are mirrored as disabled controls with
 * their 🔒 line, and the guard's message is shown if a stale page still
 * sends one. Names, DOBs and notes appear only on this page.
 */
export default function GymnastsTable({
  entryId,
  status,
  gymnasts,
  feeLevels,
  extras,
  expectedPence,
  collectedPence,
  canEdit,
  locked,
  paymentsUnlocked,
  dataRemoved,
  today,
}: {
  entryId: string;
  status: EntryStatus;
  gymnasts: GymnastRow[];
  feeLevels: DetailFeeLevel[];
  extras: DetailExtra[];
  /** money.ts entryTotals(), the same figures as the Money card. */
  expectedPence: number;
  collectedPence: number;
  canEdit: boolean;
  locked: boolean;
  paymentsUnlocked: boolean;
  dataRemoved: boolean;
  today: string;
}) {
  const { run, busy, error } = useEntryWrite();
  const [editing, setEditing] = useState<DetailGymnast | "new" | null>(null);
  const [paying, setPaying] = useState<GymnastRow | null>(null);
  const [withdrawing, setWithdrawing] = useState<GymnastRow | null>(null);

  const readOnly = !canEdit || dataRemoved;
  const isDraft = status === "draft";
  const ticksDisabled = readOnly || !paymentsUnlocked || busy;
  const levelName = new Map(feeLevels.map((f) => [f.id, f.label]));
  const active = gymnasts.filter((g) => !g.withdrawn);
  const withdrawnCount = gymnasts.length - active.length;
  const noDebt = active.filter((g) => !g.debtAdded);

  async function tick(g: GymnastRow, column: "debt_added" | "marked_paid_bars", value: boolean) {
    await run(async (supabase) =>
      rowsResult(
        await supabase
          .from("comp_entry_gymnasts")
          .update({ [column]: value, updated_at: new Date().toISOString() })
          .eq("id", g.id)
          .select("id"),
        "save the tick"
      )
    );
  }

  async function untickPaid(g: GymnastRow) {
    if (!window.confirm("Untick paid for this gymnast? The amount, credit and date paid are cleared.")) return;
    await run(async (supabase) =>
      rowsResult(
        await supabase
          .from("comp_entry_gymnasts")
          .update({
            paid: false,
            amount_paid: null,
            credit_used: null,
            paid_date: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", g.id)
          .select("id"),
        "save the tick"
      )
    );
  }

  // One request, so the activity log groups it into one line (plan §6.2).
  async function tickAllDebt() {
    await run(async (supabase) =>
      rowsResult(
        await supabase
          .from("comp_entry_gymnasts")
          .update({ debt_added: true, updated_at: new Date().toISOString() })
          .in(
            "id",
            noDebt.map((g) => g.id)
          )
          .select("id"),
        "save the ticks"
      )
    );
  }

  async function remove(g: GymnastRow) {
    if (!window.confirm("Delete this gymnast from the entry?")) return;
    await run(async (supabase) =>
      rowsResult(await supabase.from("comp_entry_gymnasts").delete().eq("id", g.id).select("id"), "delete the gymnast")
    );
  }

  async function reinstate(g: GymnastRow) {
    await run(async (supabase) =>
      rowsResult(
        await supabase
          .from("comp_entry_gymnasts")
          .update({ withdrawn: false, withdrawn_note: null, updated_at: new Date().toISOString() })
          .eq("id", g.id)
          .select("id"),
        "reinstate the gymnast"
      )
    );
  }

  const check = "h-[15px] w-[15px] cursor-pointer accent-status-green disabled:cursor-not-allowed";
  const cols = 10 + extras.length + (readOnly ? 0 : 1);

  return (
    <div className={cardClass}>
      <div className={cardHeadClass}>
        Gymnasts{" "}
        <span className={cardSubClass}>
          {active.length} entered{withdrawnCount > 0 ? ` · ${withdrawnCount} withdrawn` : ""}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr>
              <th className={thClass}>Name</th>
              <th className={thClass}>DOB</th>
              <th className={thClass}>Fee level</th>
              {extras.map((x) => (
                <th key={x.id} className={`${thClass} text-center`}>
                  {x.label}
                </th>
              ))}
              <th className={`${thClass} text-right`}>Parent price</th>
              <th className={`${thClass} text-center`}>Debt on BARS</th>
              <th className={`${thClass} text-center`}>Paid</th>
              <th className={`${thClass} text-right`}>Amount</th>
              <th className={`${thClass} text-right`}>Credit</th>
              <th className={thClass}>Date paid</th>
              <th className={`${thClass} text-center`}>Marked paid on BARS</th>
              {!readOnly && <th className={thClass} />}
            </tr>
          </thead>
          <tbody>
            {gymnasts.length === 0 && (
              <tr>
                <td colSpan={cols} className={`${tdClass} text-slate`}>
                  No gymnasts yet.
                </td>
              </tr>
            )}
            {gymnasts.map((g) => {
              const level = g.feeLevelId ? levelName.get(g.feeLevelId) : null;
              return (
                <tr key={g.id} className={g.withdrawn ? "text-slate-light" : ""}>
                  <td className={`${tdClass} whitespace-nowrap font-bold ${g.withdrawn ? "line-through" : "text-ink"}`}>
                    {g.name}
                  </td>
                  <td className={`${tdClass} whitespace-nowrap`}>{g.dobLabel}</td>
                  <td className={`${tdClass} whitespace-nowrap`}>
                    {level ?? <span className={g.withdrawn ? "" : "font-semibold text-[#a02a1c]"}>Not set</span>}
                  </td>
                  {extras.map((x) => (
                    <td key={x.id} className={`${tdClass} text-center`}>
                      {g.extraIds.includes(x.id) ? "✓" : "—"}
                    </td>
                  ))}
                  <td className={`${tdClass} whitespace-nowrap text-right`}>{gbp(g.pricePence)}</td>
                  {g.withdrawn ? (
                    <td colSpan={6} className={`${tdClass} italic text-slate`}>
                      Withdrawn{g.withdrawnNote ? ` — ${g.withdrawnNote}` : ""}
                    </td>
                  ) : (
                    <>
                      <td className={`${tdClass} text-center`}>
                        <input
                          type="checkbox"
                          aria-label="Debt added on BARS"
                          checked={g.debtAdded}
                          disabled={ticksDisabled}
                          onChange={(e) => tick(g, "debt_added", e.target.checked)}
                          className={check}
                        />
                      </td>
                      <td className={`${tdClass} text-center`}>
                        <input
                          type="checkbox"
                          aria-label="Paid"
                          checked={g.paid}
                          disabled={ticksDisabled}
                          onChange={(e) => (e.target.checked ? setPaying(g) : untickPaid(g))}
                          className={check}
                        />
                      </td>
                      <td className={`${tdClass} whitespace-nowrap text-right`}>
                        {g.paid && g.amountPaidPence !== null ? (
                          ticksDisabled ? (
                            gbp(g.amountPaidPence)
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPaying(g)}
                              title="Correct the payment"
                              className="font-semibold text-orange-dark hover:underline"
                            >
                              {gbp(g.amountPaidPence)}
                            </button>
                          )
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={`${tdClass} whitespace-nowrap text-right`}>
                        {g.creditUsedPence ? gbp(g.creditUsedPence) : "—"}
                      </td>
                      <td className={`${tdClass} whitespace-nowrap`}>{g.paidDateLabel ?? "—"}</td>
                      <td className={`${tdClass} text-center`}>
                        <input
                          type="checkbox"
                          aria-label="Marked paid on BARS"
                          checked={g.markedPaidBars}
                          disabled={ticksDisabled}
                          onChange={(e) => tick(g, "marked_paid_bars", e.target.checked)}
                          className={check}
                        />
                      </td>
                    </>
                  )}
                  {!readOnly && (
                    <td className={`${tdClass} whitespace-nowrap text-right`}>
                      <span className="inline-flex gap-1">
                        <button type="button" onClick={() => setEditing(g)} disabled={busy} className={rowActionClass}>
                          Edit
                        </button>
                        {g.withdrawn ? (
                          <button
                            type="button"
                            onClick={() => reinstate(g)}
                            disabled={busy || locked}
                            title={locked ? "Locked once the PO request is sent" : undefined}
                            className={rowActionClass}
                          >
                            Reinstate
                          </button>
                        ) : isDraft ? (
                          <button type="button" onClick={() => remove(g)} disabled={busy} className={rowActionClass}>
                            Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setWithdrawing(g)}
                            disabled={busy}
                            className={rowActionClass}
                          >
                            Withdraw
                          </button>
                        )}
                      </span>
                    </td>
                  )}
                </tr>
              );
            })}
            {gymnasts.length > 0 && (
              <tr className="bg-[#FAFBFC] font-bold">
                <td colSpan={3 + extras.length} className={tdClass}>
                  Totals (excl. withdrawn)
                </td>
                <td className={`${tdClass} whitespace-nowrap text-right`}>{gbp(expectedPence)}</td>
                <td colSpan={2} className={tdClass} />
                <td className={`${tdClass} whitespace-nowrap text-right`}>{gbp(collectedPence)}</td>
                <td colSpan={readOnly ? 3 : 4} className={tdClass} />
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-2 px-4 py-3">
        {error && <div className={errorClass}>{error}</div>}
        {dataRemoved && (
          <div className={lockClass}>
            Gymnast details have been removed (12 months after the competition). Payment records are kept.
          </div>
        )}
        {!readOnly && locked && (
          <div className={lockClass}>
            🔒 Gymnast list locked once the PO request is sent — undo the PO request to change it. Withdrawing and
            payment ticks still work.
          </div>
        )}
        {!readOnly && !paymentsUnlocked && ["draft", "awaiting_signoff", "declined"].includes(status) && (
          <div className={lockClass}>🔒 Payment ticks unlock after sign-off</div>
        )}
        {!readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setEditing("new")}
              disabled={busy || locked}
              className={rowActionClass}
            >
              + Add gymnast
            </button>
            {paymentsUnlocked && noDebt.length > 0 && (
              <button type="button" onClick={tickAllDebt} disabled={busy} className={rowActionClass}>
                Tick debt added for all ({noDebt.length})
              </button>
            )}
          </div>
        )}
        {!isDraft && !readOnly && (
          <p className="text-xs text-slate">
            Once sign-off has been requested, gymnasts are withdrawn rather than deleted.
          </p>
        )}
      </div>

      {editing && (
        <GymnastModal
          entryId={entryId}
          gymnast={editing === "new" ? null : editing}
          feeLevels={feeLevels}
          extras={extras}
          locked={locked}
          onClose={() => setEditing(null)}
        />
      )}
      {paying && (
        <PaidModal
          gymnastId={paying.id}
          pricePence={paying.pricePence}
          current={
            paying.paid
              ? { amountPence: paying.amountPaidPence, creditPence: paying.creditUsedPence, date: paying.paidDate }
              : null
          }
          today={today}
          onClose={() => setPaying(null)}
        />
      )}
      {withdrawing && <WithdrawModal gymnast={withdrawing} onClose={() => setWithdrawing(null)} />}
    </div>
  );
}

/** Withdraw a gymnast: strike through, with a required note (Q6, withdrawn_note check). */
function WithdrawModal({ gymnast, onClose }: { gymnast: GymnastRow; onClose: () => void }) {
  const { run, busy, error, setError } = useEntryWrite();
  const [note, setNote] = useState("");

  async function save() {
    if (!note.trim()) return setError("Add a note saying why the gymnast was withdrawn.");
    const ok = await run(async (supabase) =>
      rowsResult(
        await supabase
          .from("comp_entry_gymnasts")
          .update({ withdrawn: true, withdrawn_note: note.trim(), updated_at: new Date().toISOString() })
          .eq("id", gymnast.id)
          .select("id"),
        "withdraw the gymnast"
      )
    );
    if (ok) onClose();
  }

  return (
    <Modal title={`Withdraw ${gymnast.name}`} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-slate">
          They stay on the list, struck through, and drop out of the totals. Their payment record is kept.
        </p>
        <div>
          <label className={labelClass} htmlFor="withdraw-note">
            Why withdrawn (required)
          </label>
          <textarea
            id="withdraw-note"
            value={note}
            rows={3}
            placeholder="e.g. Injury — refunded as BARS credit"
            onChange={(e) => setNote(e.target.value)}
            className={textareaClass}
          />
        </div>
        {error && <div className={errorClass}>{error}</div>}
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={busy || !note.trim()} className={primaryButtonClass}>
            {busy ? "Saving…" : "Withdraw"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
