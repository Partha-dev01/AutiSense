"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import GrownUpCheck from "./GrownUpCheck";
import { useAuth } from "../hooks/useAuth";
import { clearAllLocalData, purgeOldLocalData } from "../lib/db/privacy";
import { isGrownUpUnlocked } from "../lib/grownUp";

export default function UserMenu() {
  const { user, isAuthenticated, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [checking, setChecking] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Retention purge: once per browser session, drop on-device data older than
  // the retention window so stale personal/health data doesn't linger.
  useEffect(() => {
    try {
      if (!sessionStorage.getItem("autisense-purged")) {
        sessionStorage.setItem("autisense-purged", "1");
        purgeOldLocalData().catch(() => {});
      }
    } catch { /* storage unavailable */ }
  }, []);

  const handleDeleteData = async () => {
    setChecking(false);
    if (!window.confirm(
      "Delete ALL AutiSense data stored on this device (child profiles, screening results, chat history)? This cannot be undone.",
    )) return;
    setDeleting(true);
    try {
      await clearAllLocalData();
    } finally {
      window.location.reload();
    }
  };

  if (!isAuthenticated || !user) return null;

  return (
    <div ref={menuRef} style={{ position: "relative" }}>
      {checking && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Grown-up check"
          style={{ position: "fixed", inset: 0, zIndex: 300, display: "flex", alignItems: "center", padding: 20, background: "rgba(0,0,0,0.5)" }}
        >
          <GrownUpCheck action="delete the data on this device" onPass={handleDeleteData} onCancel={() => setChecking(false)} />
        </div>,
        document.body,
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="User menu"
        aria-expanded={open}
        aria-haspopup="true"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "4px 10px",
          borderRadius: "var(--r-full, 50px)",
          border: "2px solid var(--border)",
          background: "var(--card)",
          cursor: "pointer",
          minHeight: 40,
          fontFamily: "inherit",
        }}
      >
        {user.picture ? (
          <Image
            src={user.picture}
            alt=""
            width={28}
            height={28}
            referrerPolicy="no-referrer"
            style={{ borderRadius: "50%" }}
          />
        ) : (
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              background: "var(--sage-200)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "0.75rem",
              fontWeight: 700,
              color: "var(--sage-600)",
            }}
          >
            {user.name?.[0]?.toUpperCase() || "?"}
          </span>
        )}
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ color: "var(--text-muted)" }}>
          <path d="M3 5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <>
          <div
            onClick={() => setOpen(false)}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.18)", zIndex: 199 }}
          />
          <div
            role="menu"
            onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
            style={{
              position: "absolute",
              top: "calc(100% + 6px)",
              right: 0,
              minWidth: 180,
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: "var(--r-lg, 16px)",
              boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
              zIndex: 200,
              overflow: "hidden",
            }}
          >
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
              <div
                style={{
                  fontWeight: 600,
                  fontSize: "0.88rem",
                  color: "var(--text-primary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {user.name}
              </div>
              <div
                style={{
                  fontSize: "0.75rem",
                  color: "var(--text-muted)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {user.email}
              </div>
            </div>
            <Link
              role="menuitem"
              href="/kid-dashboard/settings"
              onClick={() => setOpen(false)}
              style={{
                display: "block",
                padding: "12px 16px",
                borderBottom: "1px solid var(--border)",
                fontSize: "0.82rem",
                fontWeight: 600,
                color: "var(--text-secondary)",
                textDecoration: "none",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sage-50, #f5f5f5)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
            >
              Calm settings
            </Link>
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                if (isGrownUpUnlocked()) handleDeleteData();
                else setChecking(true);
              }}
              disabled={deleting}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: "100%",
                padding: "12px 16px",
                border: "none",
                borderBottom: "1px solid var(--border)",
                background: "transparent",
                cursor: deleting ? "default" : "pointer",
                fontSize: "0.82rem",
                fontWeight: 600,
                color: "var(--text-secondary)",
                fontFamily: "inherit",
                textAlign: "left",
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "var(--sage-50, #f5f5f5)"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}
            >
              {deleting ? "Deleting…" : "Delete my data (this device)"}
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                logout();
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: "100%",
                padding: "12px 16px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
                fontSize: "0.88rem",
                fontWeight: 600,
                color: "var(--danger)",
                fontFamily: "inherit",
                textAlign: "left",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.background = "var(--sage-50, #f5f5f5)";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.background = "transparent";
              }}
            >
              Sign Out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
