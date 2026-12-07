"use client";

import { useState } from "react";
import { primaryButtonClass } from "@/components/formStyles";
import { cardBodyClass, cardClass, cardHeadClass, cardSubClass, errorClass } from "./styles";
import { rowsResult, useEntryWrite } from "./useEntryWrite";

/** comp_entries.notes: free text for the club's entry. */
export default function EntryNotes({
  entryId,
  notes,
  canEdit,
}: {
  entryId: string;
  notes: string | null;
  canEdit: boolean;
}) {
  const { run, busy, error } = useEntryWrite();
  const [text, setText] = useState(notes ?? "");
  const changed = (text.trim() || null) !== (notes?.trim() || null);

  async function save() {
    await run(async (supabase) =>
      rowsResult(
        await supabase
          .from("comp_entries")
          .update({ notes: text.trim() || null, updated_at: new Date().toISOString() })
          .eq("id", entryId)
          .select("id"),
        "save the notes"
      )
    );
  }

  return (
    <div className={cardClass}>
      <div className={cardHeadClass}>
        Entry notes <span className={cardSubClass}>Removed with gymnast details, 12 months after the competition</span>
      </div>
      <div className={`${cardBodyClass} flex flex-col gap-2`}>
        {canEdit ? (
          <>
            <textarea
              value={text}
              rows={3}
              onChange={(e) => setText(e.target.value)}
              placeholder="Anything the club needs to remember about this entry"
              className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm text-ink placeholder:text-slate-light focus:border-orange focus:outline-none"
            />
            {error && <div className={errorClass}>{error}</div>}
            <div>
              <button type="button" onClick={save} disabled={busy || !changed} className={primaryButtonClass}>
                {busy ? "Saving…" : "Save notes"}
              </button>
            </div>
          </>
        ) : (
          <p className="whitespace-pre-wrap text-[13px] text-slate">{notes?.trim() || "No notes."}</p>
        )}
      </div>
    </div>
  );
}
