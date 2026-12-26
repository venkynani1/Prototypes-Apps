"use client";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/app/host/actions";

/**
 * Wraps a server action: prevents double submission, shows a toast on failure
 * (and optionally on success) and returns the data or null.
 */
export function useAction() {
  const [pending, setPending] = useState<string | null>(null);
  const inflight = useRef(new Set<string>());

  const run = useCallback(async <T,>(key: string, fn: () => Promise<ActionResult<T>>, success?: string): Promise<T | null> => {
    if (inflight.current.has(key)) return null;
    inflight.current.add(key);
    setPending(key);
    try {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.error);
        return null;
      }
      if (success) toast.success(success);
      return res.data;
    } catch {
      toast.error("Connection problem — check the network and try again. Nothing was lost.");
      return null;
    } finally {
      inflight.current.delete(key);
      setPending((p) => (p === key ? null : p));
    }
  }, []);

  return { run, pending, isPending: (key: string) => pending === key };
}
