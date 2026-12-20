"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function useStoredUser() {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem("user"),
    () => null
  );
  return raw ? JSON.parse(raw) : null;
}
