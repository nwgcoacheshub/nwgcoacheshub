"use client";

import { useState } from "react";
import { gbp, parentPricePence, parsePoundsToPence, penceToPounds } from "@/lib/competitions/money";
import { inputClass, primaryButtonClass, rowActionClass } from "@/components/formStyles";
import type { DetailExtra, DetailFeeLevel } from "@/lib/competitions/loadEntryDetail";
import {
  cardBodyClass,
  cardClass,
  cardHeadClass,
  cardSubClass,
  errorClass,
  lockClass,
  okClass,
  tdClass,
  thClass,
} from "./styles";
import { insertResult, rowsResult, rpcResult, useEntryWrite } from "./useEntryWrite";

type Kind = "fee" | "extra";

const TABLE: Record<Kind, { table: string; amount: string; noun: string }> = {
  fee: { table: "comp_entry_fee_levels", amount: "organiser_fee", noun: "fee level" },
  extra: { table: "comp_entry_extras", amount: "price", noun: "extra" },
};

const CLEARS_CONFIRMATION =
  "Parent prices are confirmed. This change clears the confirmation, so they'll need confirming again. Continue?";

// inputClass at its natural width, for the inline table editors.
const smallInput = inputClass.replace("w-full ", "");

/**
 * Fee levels, extras and the uplift (plan §5 PricingCard). Adding, removing
 * or repricing a level or extra, or changing the uplift, clears the price
 * confirmation in the database (0033); the page refreshes to show it.
 * Confirm parent prices calls comp_entry_confirm_pricing, for
 * confirm_comp_pricing holders at the entry's site. From the PO request on,
 * fee levels, extras (0033) and the uplift (0037) are locked.
 */
export default function PricingCard({
  entryId,
  feeLevels,
  extras,
  upliftPct,
  usage,
  canEdit,
  locked,
  pricingConfirmed,
  confirmedLine,
  canConfirmPrices,
  isOpen,
}: {
  entryId: string;
  feeLevels: DetailFeeLevel[];
  extras: DetailExtra[];
  upliftPct: number;
  /** Per fee level / extra id: active gymnasts using it, and whether any gymnast (withdrawn too) does. */
  usage: Record<string, { active: number; any: boolean }>;
  canEdit: boolean;
  /** po_request_sent onward: the 0033 lock on adding, removing and repricing, and the 0037 uplift lock. */
  locked: boolean;
  pricingConfirmed: boolean;
  /** "Jamie Harrison · 6 Nov 2026", when confirmed. */
  confirmedLine: string | null;
  /** confirm_comp_pricing at the entry's site. */
  canConfirmPrices: boolean;
  /** Not completed, declined or withdrawn. */
  isOpen: boolean;
}) {
  const { run, busy, error, setError } = useEntryWrite();
  const [uplift, setUplift] = useState(String(upliftPct));
  const [editing, setEditing] = useState<{ kind: Kind; id: string; label: string; amount: string } | null>(null);
  const [adding, setAdding] = useState<Record<Kind, { label: string; amount: string }>>({
    fee: { label: "", amount: "" },
    extra: { label: "", amount: "" },
  });

  function warnClears(): boolean {
    return !pricingConfirmed || window.confirm(CLEARS_CONFIRMATION);
  }

  async function saveUplift() {
    const n = Number(uplift);
    if (uplift.trim() === "" || Number.isNaN(n) || n < 0 || n > 100) {
      return setError("The uplift must be between 0% and 100%.");
    }
    if (n === upliftPct || !warnClears()) return;
    await run(async (supabase) =>
      rowsResult(
        await supabase
          .from("comp_entries")
          .update({ uplift_pct: n, updated_at: new Date().toISOString() })
          .eq("id", entryId)
          .select("id"),
        "save the uplift"
      )
    );
  }

  async function confirmPrices() {
    await run(async (supabase) =>
      rpcResult(await supabase.rpc("comp_entry_confirm_pricing", { p_entry_id: entryId }), "confirm parent prices")
    );
  }

  async function add(kind: Kind) {
    const { label, amount } = adding[kind];
    const pence = parsePoundsToPence(amount);
    if (!label.trim()) return setError(`Enter a name for the ${TABLE[kind].noun}.`);
    if (pence === null) return setError("Enter an amount in pounds, e.g. 24 or 24.50.");
    if (!warnClears()) return;
    const ok = await run(async (supabase) =>
      insertResult(
        await supabase
          .from(TABLE[kind].table)
          .insert({ entry_id: entryId, label: label.trim(), [TABLE[kind].amount]: penceToPounds(pence) }),
        `add the ${TABLE[kind].noun}`
      )
    );
    if (ok) setAdding((prev) => ({ ...prev, [kind]: { label: "", amount: "" } }));
  }

  async function saveEdit() {
    if (!editing) return;
    const { kind, id, label, amount } = editing;
    const current = kind === "fee" ? feeLevels.find((f) => f.id === id) : extras.find((x) => x.id === id);
    if (!current) return;
    const currentPence = "feePence" in current ? current.feePence : current.pricePence;
    const pence = locked ? currentPence : parsePoundsToPence(amount);
    if (!label.trim()) return setError(`Enter a name for the ${TABLE[kind].noun}.`);
    if (pence === null) return setError("Enter an amount in pounds, e.g. 24 or 24.50.");
    const update: Record<string, string> = {};
    if (label.trim() !== current.label) update.label = label.trim();
    if (pence !== currentPence) update[TABLE[kind].amount] = penceToPounds(pence);
    if (Object.keys(update).length === 0) return setEditing(null);
    if (update[TABLE[kind].amount] !== undefined && !warnClears()) return;
    const ok = await run(async (supabase) =>
      rowsResult(
        await supabase.from(TABLE[kind].table).update(update).eq("id", id).select("id"),
        `save the ${TABLE[kind].noun}`
      )
    );
    if (ok) setEditing(null);
  }

  async function remove(kind: Kind, id: string) {
    const sure = pricingConfirmed
      ? window.confirm(CLEARS_CONFIRMATION)
      : window.confirm(`Remove this ${TABLE[kind].noun}?`);
    if (!sure) return;
    await run(async (supabase) =>
      rowsResult(
        await supabase.from(TABLE[kind].table).delete().eq("id", id).select("id"),
        `remove the ${TABLE[kind].noun}`
      )
    );
  }

  function rows(kind: Kind) {
    const items =
      kind === "fee"
        ? feeLevels.map((f) => ({ id: f.id, label: f.label, pence: f.feePence }))
        : extras.map((x) => ({ id: x.id, label: x.label, pence: x.pricePence }));
    return items.map((it) => {
      const use = usage[it.id] ?? { active: 0, any: false };
      const isEditing = editing?.kind === kind && editing.id === it.id;
      return (
        <tr key={it.id}>
          <td className={tdClass}>
            {isEditing ? (
              <input
                aria-label="Name"
                value={editing.label}
                maxLength={100}
                onChange={(e) => setEditing({ ...editing, label: e.target.value })}
                className={`${smallInput} max-w-[160px]`}
              />
            ) : kind === "extra" ? (
              `Extra: ${it.label}`
            ) : (
              it.label
            )}
          </td>
          <td className={`${tdClass} whitespace-nowrap text-right`}>
            {kind === "extra" ? (
              "—"
            ) : isEditing ? (
              <input
                aria-label="Organiser fee"
                value={editing.amount}
                disabled={locked}
                inputMode="decimal"
                onChange={(e) => setEditing({ ...editing, amount: e.target.value })}
                className={`${smallInput} max-w-[90px] text-right disabled:bg-background disabled:text-slate`}
              />
            ) : (
              gbp(it.pence)
            )}
          </td>
          <td className={`${tdClass} whitespace-nowrap text-right`}>
            {kind === "extra" && isEditing ? (
              <input
                aria-label="Price"
                value={editing.amount}
                disabled={locked}
                inputMode="decimal"
                onChange={(e) => setEditing({ ...editing, amount: e.target.value })}
                className={`${smallInput} max-w-[90px] text-right disabled:bg-background disabled:text-slate`}
              />
            ) : (
              <b>{gbp(kind === "fee" ? parentPricePence(it.pence, upliftPct) : it.pence)}</b>
            )}
          </td>
          <td className={`${tdClass} text-right`}>{use.active}</td>
          {canEdit && (
            <td className={`${tdClass} whitespace-nowrap text-right`}>
              {isEditing ? (
                <span className="inline-flex gap-1">
                  <button type="button" onClick={saveEdit} disabled={busy} className={rowActionClass}>
                    Save
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className={rowActionClass}>
                    Cancel
                  </button>
                </span>
              ) : (
                <span className="inline-flex gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing({ kind, id: it.id, label: it.label, amount: penceToPounds(it.pence) })}
                    className={rowActionClass}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(kind, it.id)}
                    disabled={busy || locked || use.any}
                    title={
                      locked
                        ? "Locked once the PO request is sent"
                        : use.any
                          ? `In use — ${kind === "fee" ? "change those gymnasts' level" : "untick it on every gymnast"} first`
                          : undefined
                    }
                    className={rowActionClass}
                  >
                    Delete
                  </button>
                </span>
              )}
            </td>
          )}
        </tr>
      );
    });
  }

  function addRow(kind: Kind) {
    const a = adding[kind];
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          aria-label={kind === "fee" ? "New fee level name" : "New extra name"}
          placeholder={kind === "fee" ? "Fee level, e.g. Opal" : "Extra, e.g. T-shirt"}
          value={a.label}
          maxLength={100}
          disabled={locked}
          onChange={(e) => setAdding((p) => ({ ...p, [kind]: { ...a, label: e.target.value } }))}
          className={`${smallInput} max-w-[170px] disabled:bg-background`}
        />
        <input
          aria-label={kind === "fee" ? "Organiser fee (£)" : "Price (£)"}
          placeholder={kind === "fee" ? "Organiser fee £" : "Price £"}
          value={a.amount}
          inputMode="decimal"
          disabled={locked}
          onChange={(e) => setAdding((p) => ({ ...p, [kind]: { ...a, amount: e.target.value } }))}
          className={`${smallInput} max-w-[120px] disabled:bg-background`}
        />
        <button type="button" onClick={() => add(kind)} disabled={busy || locked} className={rowActionClass}>
          + Add {TABLE[kind].noun}
        </button>
      </div>
    );
  }

  return (
    <div className={cardClass}>
      <div className={cardHeadClass}>
        Pricing <span className={cardSubClass}>Organiser fee + {upliftPct}% uplift</span>
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2.5`}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr>
                <th className={thClass}>Fee level</th>
                <th className={`${thClass} text-right`}>Organiser fee</th>
                <th className={`${thClass} text-right`}>Parent price</th>
                <th className={`${thClass} text-right`}>Gymnasts</th>
                {canEdit && <th className={thClass} />}
              </tr>
            </thead>
            <tbody>
              {feeLevels.length === 0 && extras.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 5 : 4} className={`${tdClass} text-slate`}>
                    No fee levels yet.
                  </td>
                </tr>
              ) : (
                <>
                  {rows("fee")}
                  {rows("extra")}
                </>
              )}
            </tbody>
          </table>
        </div>

        {canEdit && (
          <>
            {addRow("fee")}
            {addRow("extra")}
            <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
              <label htmlFor="pricing-uplift" className="text-slate">
                Uplift
              </label>
              <input
                id="pricing-uplift"
                value={uplift}
                inputMode="decimal"
                disabled={locked}
                onChange={(e) => setUplift(e.target.value)}
                className={`${smallInput} max-w-[80px] text-right disabled:bg-background disabled:text-slate`}
              />
              <span className="text-slate">%</span>
              <button
                type="button"
                onClick={saveUplift}
                disabled={busy || locked || Number(uplift) === upliftPct}
                className={rowActionClass}
              >
                Save uplift
              </button>
            </div>
            {locked && (
              <div className={lockClass}>
                🔒 Fee levels, extras and the uplift are locked once the PO request is sent — undo the PO request to
                change them. Names can still be corrected.
              </div>
            )}
          </>
        )}

        {error && <div className={errorClass}>{error}</div>}

        {pricingConfirmed ? (
          <div className={okClass}>✓ Parent prices confirmed{confirmedLine ? ` by ${confirmedLine}` : ""}</div>
        ) : !isOpen ? (
          <div className={lockClass}>Parent prices weren&apos;t confirmed.</div>
        ) : canConfirmPrices ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={confirmPrices}
              disabled={busy || feeLevels.length === 0}
              className={primaryButtonClass}
            >
              Confirm parent prices
            </button>
            <span className="text-xs text-slate-light">
              {feeLevels.length === 0 ? "Add a fee level first" : "Confirm before telling parents the price"}
            </span>
          </div>
        ) : (
          <div className={lockClass}>
            🔒 Parent prices must be confirmed by the Club Head Coach or Head of Gymnastics before you tell parents.
          </div>
        )}
      </div>
    </div>
  );
}
