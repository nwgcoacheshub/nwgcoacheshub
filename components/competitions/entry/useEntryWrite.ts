"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabaseClient";
import { compErrorMessage, NOTHING_SAVED } from "@/lib/competitions/errors";

type Result = { error: { code?: string; message: string; details?: string | null } | null; data: unknown };

/**
 * The message for a direct update or delete that selected "id": the mapped
 * error, NOTHING_SAVED when RLS's using clause filtered every row out (no
 * error, 0 rows), or null when it saved.
 */
export function rowsResult(res: Result, context = "save"): string | null {
  if (res.error) return compErrorMessage(res.error, context);
  if (!Array.isArray(res.data) || res.data.length === 0) return NOTHING_SAVED;
  return null;
}

/** An insert's message: the mapped error, or null when it saved. */
export function insertResult(res: Pick<Result, "error">, context = "save"): string | null {
  return res.error ? compErrorMessage(res.error, context) : null;
}

/**
 * An entry action's message (a 0033/0035 RPC): the mapped error, which for
 * the RPCs' own codes is their message word for word, or null when it ran.
 */
export function rpcResult(res: Pick<Result, "error">, context = "save"): string | null {
  return res.error ? compErrorMessage(res.error, context) : null;
}

/**
 * One section's writes on the entry page (plan §5 write pattern): the browser
 * client, a busy flag, the section's inline error, and a refresh after every
 * write, failed or not, so a stale page picks up what the guard saw. Every
 * error reaching `error` has been through compErrorMessage.
 */
export function useEntryWrite() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  /** Runs `write`; it returns a user message on failure, or null. True if it saved. */
  async function run(write: (supabase: SupabaseClient) => Promise<string | null>): Promise<boolean> {
    setSaving(true);
    setError(null);
    const message = await write(supabase);
    setSaving(false);
    if (message) setError(message);
    startTransition(() => router.refresh());
    return message === null;
  }

  return { supabase, run, busy: saving || refreshing, error, setError };
}
