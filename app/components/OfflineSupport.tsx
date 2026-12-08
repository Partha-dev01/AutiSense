"use client";

import { useEffect } from "react";
import { WifiOff } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useOnline } from "../hooks/useOnline";
import { savePagesForOffline } from "../lib/offline";

/** Saves the kid pages for offline use and shows a calm note while offline. */
export default function OfflineSupport() {
  const { isAuthenticated, isOffline } = useAuth();
  const online = useOnline();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !isAuthenticated || isOffline) return;
    // Wait until the page has settled, so saving never competes with playing.
    const timer = setTimeout(() => savePagesForOffline().catch(() => {}), 4000);
    return () => clearTimeout(timer);
  }, [isAuthenticated, isOffline]);

  if (online && !isOffline) return null;

  return (
    <div
      role="status"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        padding: "8px 16px",
        fontSize: "0.85rem",
        fontWeight: 600,
        background: "var(--sky-100)",
        color: "var(--text-primary)",
      }}
    >
      <WifiOff size={16} aria-hidden="true" />
      You&apos;re offline. Games still work.
    </div>
  );
}
