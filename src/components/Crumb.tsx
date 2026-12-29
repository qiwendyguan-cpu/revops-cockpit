"use client";
import { useEffect, useSyncExternalStore } from "react";

// A 1:1 view lives at /deals but belongs to Rep performance, so the page tells the top bar and the sidebar whose it is.
let current: string | null = null;
const subs = new Set<() => void>();
const set = (v: string | null) => {
  current = v;
  subs.forEach((f) => f());
};

export const useCrumb = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => current, () => null);

export function Crumb({ name }: { name: string }) {
  useEffect(() => {
    set(name);
    return () => set(null);
  }, [name]);
  return null;
}
