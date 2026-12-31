"use client";

import * as React from "react";

// Storage can be blocked (private windows): then a choice lasts for this page load only.
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

/**
 * A value remembered in this browser (localStorage), e.g. a view someone last
 * chose. Read during render, so a remembered choice shows without a flash
 * (except on a full page load, where the server render can't know it). Null
 * when nothing is stored.
 */
export function useStoredValue(key: string): [string | null, (value: string) => void] {
  const value = React.useSyncExternalStore(subscribe, () => read(key), () => null);

  function store(next: string) {
    try {
      window.localStorage.setItem(key, next);
    } catch {
      memory.set(key, next);
    }
    for (const notify of listeners) notify();
  }

  return [value, store];
}
