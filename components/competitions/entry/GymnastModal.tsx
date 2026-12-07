"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/formStyles";
import { gbp } from "@/lib/competitions/money";
import type { DetailExtra, DetailFeeLevel, DetailGymnast } from "@/lib/competitions/loadEntryDetail";
import { errorClass, lockClass } from "./styles";
import { insertResult, rowsResult, useEntryWrite } from "./useEntryWrite";

/**
 * Add or edit one gymnast: name, DOB, fee level, extras, notes, and the
 * withdrawal note on a withdrawn gymnast. Name and DOB are required (the
 * insert/update policies refuse either blank). Once the PO request is sent
 * the fee level (of a gymnast still in) and the extras are locked (0033);
 * name, DOB and notes stay editable.
 */
export default function GymnastModal({
  entryId,
  gymnast,
  feeLevels,
  extras,
  locked,
  onClose,
}: {
  entryId: string;
  /** null: add a new gymnast. */
  gymnast: DetailGymnast | null;
  feeLevels: DetailFeeLevel[];
  extras: DetailExtra[];
  locked: boolean;
  onClose: () => void;
}) {
  const { run, busy, error, setError } = useEntryWrite();
  const [fullName, setFullName] = useState(gymnast?.fullName ?? "");
  const [dob, setDob] = useState(gymnast?.dob ?? "");
  const [feeLevelId, setFeeLevelId] = useState(gymnast?.feeLevelId ?? "");
  const [extraIds, setExtraIds] = useState<Set<string>>(() => new Set(gymnast?.extraIds ?? []));
  const [notes, setNotes] = useState(gymnast?.notes ?? "");
  const [withdrawnNote, setWithdrawnNote] = useState(gymnast?.withdrawnNote ?? "");

  const feeLocked = locked && !gymnast?.withdrawn;
  const withdrawn = gymnast?.withdrawn ?? false;

  function toggleExtra(id: string) {
    setExtraIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function save() {
    const name = fullName.trim();
    if (!name) return setError("Enter the gymnast's name.");
    if (name.length > 200) return setError("The gymnast's name must be 200 characters or fewer.");
    if (!dob) return setError("Enter the gymnast's date of birth.");
    if (withdrawn && !withdrawnNote.trim()) return setError("Add a note saying why the gymnast was withdrawn.");

    const values: Record<string, string | null> = {
      full_name: name,
      dob,
      notes: notes.trim() || null,
    };
    if (!feeLocked) values.fee_level_id = feeLevelId || null;
    if (withdrawn) values.withdrawn_note = withdrawnNote.trim();

    const before = new Set(gymnast?.extraIds ?? []);
    const added = locked ? [] : [...extraIds].filter((id) => !before.has(id));
    const removed = locked ? [] : [...before].filter((id) => !extraIds.has(id));

    const ok = await run(async (supabase) => {
      let gymnastId = gymnast?.id ?? null;
      if (gymnast) {
        const msg = rowsResult(
          await supabase
            .from("comp_entry_gymnasts")
            .update({ ...values, updated_at: new Date().toISOString() })
            .eq("id", gymnast.id)
            .select("id"),
          "save the gymnast"
        );
        if (msg) return msg;
      } else {
        const res = await supabase
          .from("comp_entry_gymnasts")
          .insert({ entry_id: entryId, ...values })
          .select("id")
          .single();
        const msg = insertResult(res, "add the gymnast");
        if (msg) return msg;
        gymnastId = (res.data as { id: string }).id;
      }

      if (added.length > 0) {
        const msg = insertResult(
          await supabase
            .from("comp_entry_gymnast_extras")
            .insert(added.map((extra_id) => ({ entry_id: entryId, gymnast_id: gymnastId, extra_id }))),
          "save the extras"
        );
        if (msg) return gymnast ? msg : `The gymnast was added, but ${msg}`;
      }
      if (removed.length > 0) {
        const msg = rowsResult(
          await supabase
            .from("comp_entry_gymnast_extras")
            .delete()
            .eq("entry_id", entryId)
            .eq("gymnast_id", gymnastId!)
            .in("extra_id", removed)
            .select("extra_id"),
          "save the extras"
        );
        if (msg) return msg;
      }
      return null;
    });
    if (ok) onClose();
  }

  return (
    <Modal title={gymnast ? "Edit gymnast" : "Add gymnast"} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div>
          <label className={labelClass} htmlFor="gym-name">
            Name
          </label>
          <input
            id="gym-name"
            value={fullName}
            maxLength={200}
            autoComplete="off"
            onChange={(e) => setFullName(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="gym-dob">
            Date of birth
          </label>
          <input id="gym-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className={labelClass} htmlFor="gym-level">
            Fee level
          </label>
          <select
            id="gym-level"
            value={feeLevelId}
            disabled={feeLocked}
            onChange={(e) => setFeeLevelId(e.target.value)}
            className={`${inputClass} disabled:bg-background disabled:text-slate`}
          >
            <option value="">— Not set —</option>
            {feeLevels.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label} ({gbp(f.feePence)} organiser fee)
              </option>
            ))}
          </select>
          {feeLevels.length === 0 && (
            <p className="mt-1 text-xs text-slate">Add fee levels in the Pricing card first.</p>
          )}
        </div>
        {extras.length > 0 && (
          <div>
            <span className={labelClass}>Extras</span>
            <div className="flex flex-col gap-1">
              {extras.map((x) => (
                <label key={x.id} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={extraIds.has(x.id)}
                    disabled={locked}
                    onChange={() => toggleExtra(x.id)}
                  />
                  {x.label} ({gbp(x.pricePence)})
                </label>
              ))}
            </div>
          </div>
        )}
        {locked && (
          <div className={lockClass}>
            🔒 Gymnast list locked once the PO request is sent — undo the PO request to change it. Name, date of
            birth and notes can still be corrected.
          </div>
        )}
        <div>
          <label className={labelClass} htmlFor="gym-notes">
            Notes
          </label>
          <textarea
            id="gym-notes"
            value={notes}
            rows={2}
            onChange={(e) => setNotes(e.target.value)}
            className={inputClass}
          />
        </div>
        {withdrawn && (
          <div>
            <label className={labelClass} htmlFor="gym-withdrawn-note">
              Why withdrawn
            </label>
            <textarea
              id="gym-withdrawn-note"
              value={withdrawnNote}
              rows={2}
              onChange={(e) => setWithdrawnNote(e.target.value)}
              className={inputClass}
            />
          </div>
        )}

        {error && <div className={errorClass}>{error}</div>}

        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={busy} className={primaryButtonClass}>
            {busy ? "Saving…" : gymnast ? "Save changes" : "Add gymnast"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
