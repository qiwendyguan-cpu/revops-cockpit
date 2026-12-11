"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
/** "Back" that returns to the exact filtered view the user came from (falls back to a fixed link on a fresh tab). */
export function BackLink({ fallback, label = "Back" }: { fallback: string; label?: string }) {
  const router = useRouter();
  const hasHistory = useSyncExternalStore(subscribe, () => window.history.length > 1, () => false);
  if (!hasHistory) return <Link href={fallback} className="font-medium text-series-1 hover:underline">← {label}</Link>;
  return (
    <button type="button" onClick={() => router.back()} className="font-medium text-series-1 hover:underline">
      ← {label}
    </button>
  );
}
