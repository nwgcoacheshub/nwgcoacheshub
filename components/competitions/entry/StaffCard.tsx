"use client";

import { useEffect, useState } from "react";
import { primaryButtonClass, rowActionClass } from "@/components/formStyles";
import type { StaffRole, Transport } from "@/lib/competitions/loadEntryDetail";
import {
  cardBodyClass,
  cardClass,
  cardHeadClass,
  cardSubClass,
  errorClass,
  lockClass,
  sectionLabelClass,
} from "./styles";
import StaffPicker, { TRANSPORT_LABELS, type Candidate } from "./StaffPicker";
import { rowsResult, rpcResult, useEntryWrite } from "./useEntryWrite";

export type StaffCardRow = {
  id: string;
  profileId: string;
  role: StaffRole;
  transport: Transport | null;
  /** resolve_profile_names(): covers deactivated people too. */
  name: string;
  /** "Jamie Harrison · 6 Nov 2026" once approved (judges only). */
  approvedLine: string | null;
  approved: boolean;
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/**
 * Coaches and judges (plan §5 StaffCard, §7). Add, remove, transport and
 * judges required are direct writes. Approve calls comp_entry_approve_judge
 * (0033), shown to approve_judges holders on a pending judge of an open
 * entry. Self-approval is allowed.
 */
export default function StaffCard({
  entryId,
  staff,
  judgesRequired,
  canEdit,
  canApproveJudges,
  isOpen,
  siteName,
}: {
  entryId: string;
  staff: StaffCardRow[];
  judgesRequired: number;
  canEdit: boolean;
  canApproveJudges: boolean;
  /** Not completed, declined or withdrawn: judges can still be approved. */
  isOpen: boolean;
  /** The entry's club: its people are listed first in the picker. */
  siteName: string;
}) {
  const { supabase, run, busy, error, setError } = useEntryWrite();
  const [picking, setPicking] = useState<StaffRole | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [candidatesError, setCandidatesError] = useState<string | null>(null);
  const [required, setRequired] = useState(String(judgesRequired));

  // Loaded from the browser, not on every page load (plan §5): when the
  // picker opens, or straight away if there are staff to show a site for.
  const needCandidates = picking !== null || staff.length > 0;
  const loaded = candidates !== null || candidatesError !== null;
  useEffect(() => {
    if (!needCandidates || loaded) return;
    let cancelled = false;
    supabase.rpc("comp_staff_candidates").then(({ data, error: err }) => {
      if (cancelled) return;
      if (err) {
        setCandidatesError(`Couldn't load people: ${err.message}`);
      } else {
        setCandidates((data ?? []) as Candidate[]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [supabase, needCandidates, loaded]);

  const byId = new Map((candidates ?? []).map((c) => [c.id, c]));

  async function setTransport(id: string, transport: Transport | "") {
    await run(async (sb) =>
      rowsResult(
        await sb
          .from("comp_entry_staff")
          .update({ transport: transport || null })
          .eq("id", id)
          .select("id"),
        "save the transport"
      )
    );
  }

  async function remove(row: StaffCardRow) {
    if (!window.confirm(`Remove ${row.name} from this entry?`)) return;
    await run(async (sb) =>
      rowsResult(await sb.from("comp_entry_staff").delete().eq("id", row.id).select("id"), "remove them")
    );
  }

  async function saveRequired() {
    const n = Number(required);
    if (!Number.isInteger(n) || n < 0 || n > 20) return setError("Judges required must be between 0 and 20.");
    await run(async (sb) =>
      rowsResult(
        await sb
          .from("comp_entries")
          .update({ judges_required: n, updated_at: new Date().toISOString() })
          .eq("id", entryId)
          .select("id"),
        "save judges required"
      )
    );
  }

  async function approve(row: StaffCardRow) {
    await run(async (sb) =>
      rpcResult(await sb.rpc("comp_entry_approve_judge", { p_staff_id: row.id }), "approve the judge")
    );
  }

  function person(row: StaffCardRow) {
    const c = byId.get(row.profileId);
    const inactive = candidates !== null && !c;
    return (
      <div key={row.id} className="flex flex-wrap items-center gap-2.5 border-b border-line py-2 last:border-b-0">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-pale text-[11px] font-bold text-orange-dark">
          {initials(row.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-ink">{row.name}</div>
          <div className="text-xs text-slate">
            {inactive ? (
              <span className="rounded-full bg-[#EEF0F2] px-2 py-0.5 text-[10.5px] font-bold text-status-grey">
                Inactive
              </span>
            ) : (
              (c?.site ?? "")
            )}
          </div>
        </div>
        {canEdit ? (
          <select
            aria-label={`Transport for ${row.name}`}
            value={row.transport ?? ""}
            disabled={busy}
            onChange={(e) => setTransport(row.id, e.target.value as Transport | "")}
            className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm text-ink focus:border-orange focus:outline-none"
          >
            <option value="">Transport not set</option>
            {(Object.keys(TRANSPORT_LABELS) as Transport[]).map((t) => (
              <option key={t} value={t}>
                {TRANSPORT_LABELS[t]}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-xs text-slate">{row.transport ? TRANSPORT_LABELS[row.transport] : "Transport not set"}</span>
        )}
        {row.role === "judge" &&
          (row.approved ? (
            <span className="rounded-full bg-[#E6F5EC] px-2 py-0.5 text-[10.5px] font-bold text-status-green">
              Approved{row.approvedLine ? ` · ${row.approvedLine}` : ""}
            </span>
          ) : (
            <>
              <span className="rounded-full bg-[#FCF3DD] px-2 py-0.5 text-[10.5px] font-bold text-[#B07C0C]">
                Pending approval
              </span>
              {canApproveJudges && isOpen && (
                <button type="button" onClick={() => approve(row)} disabled={busy} className={primaryButtonClass}>
                  Approve
                </button>
              )}
            </>
          ))}
        {canEdit && (
          <button type="button" onClick={() => remove(row)} disabled={busy} className={rowActionClass}>
            Remove
          </button>
        )}
      </div>
    );
  }

  const coaches = staff.filter((s) => s.role === "coach");
  const judges = staff.filter((s) => s.role === "judge");
  const pending = judges.some((j) => !j.approved);

  return (
    <div className={cardClass}>
      <div className={cardHeadClass}>
        Staff <span className={cardSubClass}>Judges required: {judgesRequired}</span>
      </div>
      <div className={cardBodyClass}>
        <div className={sectionLabelClass}>Coaches</div>
        {coaches.length === 0 ? <p className="py-2 text-[13px] text-slate">No coaches yet.</p> : coaches.map(person)}
        {canEdit && (
          <button type="button" onClick={() => setPicking("coach")} className={`${rowActionClass} mb-3 mt-1.5`}>
            + Add coach
          </button>
        )}

        <div className={`${sectionLabelClass} mt-2`}>Judges</div>
        {judges.length === 0 ? <p className="py-2 text-[13px] text-slate">No judges yet.</p> : judges.map(person)}
        {pending && !canApproveJudges && (
          <div className={`${lockClass} mt-1.5`}>🔒 Judges are approved by an RGM or the Head of Gymnastics.</div>
        )}
        {canEdit && (
          <button type="button" onClick={() => setPicking("judge")} className={`${rowActionClass} mt-2`}>
            + Add judge
          </button>
        )}

        {canEdit && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[13px]">
            <label htmlFor="judges-required" className="text-slate">
              Judges required
            </label>
            <input
              id="judges-required"
              type="number"
              min={0}
              max={20}
              value={required}
              onChange={(e) => setRequired(e.target.value)}
              className="w-[70px] rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm text-ink focus:border-orange focus:outline-none"
            />
            <button
              type="button"
              onClick={saveRequired}
              disabled={busy || Number(required) === judgesRequired}
              className={rowActionClass}
            >
              Save
            </button>
          </div>
        )}

        {error && <div className={`${errorClass} mt-2`}>{error}</div>}

        <p className="mt-2 text-xs text-slate">
          Travel and judge expenses are claimed in Zelt. Transport is for planning carpools only.
        </p>
      </div>

      {picking && (
        <StaffPicker
          entryId={entryId}
          role={picking}
          candidates={candidates}
          candidatesError={candidatesError}
          excludeIds={staff.map((s) => s.profileId)}
          ownSiteName={siteName}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
