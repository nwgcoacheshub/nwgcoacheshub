"use client";

import { useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/formStyles";
import type { StaffRole, Transport } from "@/lib/competitions/loadEntryDetail";
import { errorClass } from "./styles";
import { insertResult, useEntryWrite } from "./useEntryWrite";

export type Candidate = { id: string; full_name: string; site: string };

export const TRANSPORT_LABELS: Record<Transport, string> = {
  own_car: "Own car",
  carpool: "Carpool",
  public_transport: "Public transport",
  taxi: "Taxi",
};

/**
 * Add a coach or judge (plan §7). Candidates come from comp_staff_candidates()
 * (0032): every active profile, Head Office included, with site only. People
 * already on the entry are left out ((entry_id, profile_id) is unique).
 * Own-site people first. A judge is added pending; the insert policy forces
 * the approval columns empty.
 */
export default function StaffPicker({
  entryId,
  role,
  candidates,
  candidatesError,
  excludeIds,
  ownSiteName,
  onClose,
}: {
  entryId: string;
  role: StaffRole;
  /** null while loading. */
  candidates: Candidate[] | null;
  candidatesError: string | null;
  excludeIds: string[];
  /** The entry's club name, listed first. */
  ownSiteName: string;
  onClose: () => void;
}) {
  const { run, busy, error, setError } = useEntryWrite();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [transport, setTransport] = useState<Transport | "">("");

  const shown = useMemo(() => {
    const exclude = new Set(excludeIds);
    const q = query.trim().toLowerCase();
    return (candidates ?? [])
      .filter((c) => !exclude.has(c.id) && (!q || c.full_name.toLowerCase().includes(q)))
      .sort(
        (a, b) =>
          Number(b.site === ownSiteName) - Number(a.site === ownSiteName) || a.full_name.localeCompare(b.full_name)
      );
  }, [candidates, excludeIds, query, ownSiteName]);

  async function add() {
    if (!picked) return setError(`Choose a ${role}.`);
    const ok = await run(async (supabase) =>
      insertResult(
        await supabase.from("comp_entry_staff").insert({
          entry_id: entryId,
          profile_id: picked,
          staff_role: role,
          transport: transport || null,
        }),
        `add the ${role}`
      )
    );
    if (ok) onClose();
  }

  return (
    <Modal title={role === "coach" ? "Add coach" : "Add judge"} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div>
          <label className={labelClass} htmlFor="staff-find">
            Find a person
          </label>
          <input
            id="staff-find"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a name"
            className={inputClass}
          />
          <div className="mt-2 flex max-h-[260px] flex-col gap-1.5 overflow-y-auto">
            {candidatesError ? (
              <p className="text-[12.5px] text-[#a02a1c]">{candidatesError}</p>
            ) : candidates === null ? (
              <p className="text-[12.5px] text-slate">Loading…</p>
            ) : shown.length === 0 ? (
              <p className="text-[12.5px] text-slate">No one matches.</p>
            ) : (
              shown.map((c) => (
                <label
                  key={c.id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2 text-[13px] ${
                    picked === c.id ? "border-orange bg-orange-pale" : "border-line"
                  }`}
                >
                  <input type="radio" name="staff-pick" checked={picked === c.id} onChange={() => setPicked(c.id)} />
                  <span>
                    <b className="text-ink">{c.full_name}</b> <span className="text-xs text-slate">· {c.site}</span>
                  </span>
                </label>
              ))
            )}
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="staff-transport">
            Transport
          </label>
          <select
            id="staff-transport"
            value={transport}
            onChange={(e) => setTransport(e.target.value as Transport | "")}
            className={inputClass}
          >
            <option value="">Not set</option>
            {(Object.keys(TRANSPORT_LABELS) as Transport[]).map((t) => (
              <option key={t} value={t}>
                {TRANSPORT_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        {role === "judge" && (
          <p className="text-xs text-slate">Judges are added pending approval by an RGM or the Head of Gymnastics.</p>
        )}

        {error && <div className={errorClass}>{error}</div>}

        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="button" onClick={add} disabled={busy || !picked} className={primaryButtonClass}>
            {busy ? "Adding…" : role === "coach" ? "Add coach" : "Add judge"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
