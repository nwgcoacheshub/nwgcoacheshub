"use client";

import { useEffect, useRef, useState } from "react";
import { secondaryButtonClass } from "@/components/formStyles";
import { financeMailto } from "@/lib/competitions/finance";
import { cardBodyClass, cardHeadClass, cardSubClass, errorClass, lockClass, nextCardClass, warnClass } from "./styles";
import { rpcResult, useEntryWrite } from "./useEntryWrite";

/**
 * Ready for PO (plan §8): the PO request summary to copy or email to Finance,
 * then the tick that records it was sent (comp_entry_po_request_sent). The Hub
 * sends nothing itself. The tick needs confirmed parent prices, as the RPC
 * does, so it's disabled until then.
 */
export default function FinancePrompt({
  entryId,
  subject,
  summary,
  lateDays,
  pricingConfirmed,
  canEdit,
}: {
  entryId: string;
  subject: string;
  /** lib/competitions/finance.ts financeSummary() */
  summary: string;
  /** Days to the entry deadline, when HOG accepted a late notice; otherwise null. */
  lateDays: number | null;
  pricingConfirmed: boolean;
  canEdit: boolean;
}) {
  const { run, busy, error } = useEntryWrite();
  const preRef = useRef<HTMLPreElement>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);

  useEffect(() => {
    if (copyNote !== "Summary copied") return;
    const t = setTimeout(() => setCopyNote(null), 2000);
    return () => clearTimeout(t);
  }, [copyNote]);

  // navigator.clipboard exists only in a secure context (HTTPS or
  // http://localhost). Elsewhere, or if it refuses, select the text instead.
  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(summary);
      setCopyNote("Summary copied");
    } catch {
      const pre = preRef.current;
      const selection = window.getSelection();
      if (pre && selection) {
        const range = document.createRange();
        range.selectNodeContents(pre);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setCopyNote("Text selected. Press Ctrl+C / ⌘C to copy");
    }
  }

  async function markSent() {
    await run(async (supabase) =>
      rpcResult(
        await supabase.rpc("comp_entry_po_request_sent", { p_entry_id: entryId }),
        "mark the PO request as sent"
      )
    );
  }

  return (
    <div className={nextCardClass.act}>
      <div className={cardHeadClass}>
        Next step: email Finance for a PO{" "}
        <span className={cardSubClass}>Do this yourself — the Hub doesn&apos;t send emails</span>
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2.5`}>
        {lateDays !== null && (
          <div className={warnClass}>
            ⚠ Late notice — mention it in your email ({lateDays} day{lateDays === 1 ? "" : "s"} to the entry
            deadline).
          </div>
        )}
        <pre
          ref={preRef}
          className="m-0 whitespace-pre-wrap rounded-lg border border-line bg-background px-3 py-2.5 font-mono text-[12.5px] leading-[1.55] text-ink"
        >
          {summary}
        </pre>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={copy} className={secondaryButtonClass}>
            📋 Copy summary
          </button>
          <a href={financeMailto(subject, summary)} className={secondaryButtonClass}>
            ✉️ Open pre-filled email
          </a>
          {copyNote && <span className="text-xs text-slate">{copyNote}</span>}
        </div>
        {canEdit && (
          <>
            <label className="flex items-center gap-2 text-[13px] font-semibold">
              <input
                type="checkbox"
                checked={false}
                disabled={busy || !pricingConfirmed}
                onChange={markSent}
                className="h-[15px] w-[15px] cursor-pointer accent-status-green disabled:cursor-not-allowed"
              />
              I&apos;ve emailed the PO request to Finance (Luke &amp; Karnika)
            </label>
            {!pricingConfirmed && (
              <div className={lockClass}>
                🔒 Parent prices must be confirmed before the PO request is sent. The Club Head Coach or Head of
                Gymnastics confirms them in Pricing.
              </div>
            )}
          </>
        )}
        {error && <div className={errorClass}>{error}</div>}
      </div>
    </div>
  );
}
