"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "autisense-theme";
const CHANGE_EVENT = "autisense-theme-change";
type Theme = "light" | "dark";

// The inline script in app/layout.tsx puts the saved theme on <html> before the
// first paint, so that attribute is the source of truth. Reading it through
// useSyncExternalStore keeps the first client render equal to the server's
// ("light") and avoids a hydration mismatch for people who use dark mode.
function readTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    document.documentElement.setAttribute("data-theme", e.newValue === "dark" ? "dark" : "light");
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useTheme() {
  const theme = useSyncExternalStore<Theme>(subscribe, readTheme, () => "light");

  const toggle = useCallback(() => {
    const next: Theme = readTheme() === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage unavailable: the theme still applies until the page closes */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return { theme, toggle } as const;
}
