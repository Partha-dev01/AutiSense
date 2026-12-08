"use client";

import { useEffect, useState } from "react";
import NavLogo from "../components/NavLogo";
import ThemeToggle from "../components/ThemeToggle";
import { useOnline } from "../hooks/useOnline";
import { useTheme } from "../hooks/useTheme";
import { OFFLINE_PAGES, PAGE_CACHE } from "../lib/offline";

/** The page someone tried to open (?from=), limited to paths on this site. */
function wantedPath(): string {
  const { origin, search } = window.location;
  try {
    const url = new URL(new URLSearchParams(search).get("from") || "/kid-dashboard", origin);
    if (url.origin === origin) return url.pathname + url.search;
  } catch {
    /* not a valid address */
  }
  return "/kid-dashboard";
}

/** Shown by the service worker when a page was never saved on this device. */
export default function OfflinePage() {
  const { theme, toggle } = useTheme();
  const online = useOnline();
  const [saved, setSaved] = useState<typeof OFFLINE_PAGES>([]);

  useEffect(() => {
    (async () => {
      const keys = await (await caches.open(PAGE_CACHE)).keys();
      const paths = new Set(keys.map((req) => new URL(req.url).pathname));
      setSaved(OFFLINE_PAGES.filter((p) => paths.has(p.path)));
    })().catch(() => {});
  }, []);

  // Plain links and reloads on purpose: each one goes through the service worker.
  const tryAgain = () => window.location.assign(wantedPath());

  return (
    <div className="page">
      <nav className="nav">
        <NavLogo />
        <ThemeToggle theme={theme} onToggle={toggle} />
      </nav>
      <main className="main" style={{ textAlign: "center" }}>
        <div style={{ fontSize: "3rem", marginBottom: 12 }} aria-hidden="true">🌙</div>
        <h1 className="page-title">{online ? "This page didn't load" : "You're offline"}</h1>
        <p className="subtitle" style={{ marginBottom: 24 }}>
          {saved.length > 0
            ? "This page needs the internet, but you can still play these:"
            : "This page needs the internet. Try again when you're connected."}
        </p>
        <button className="btn btn-primary" onClick={tryAgain}>Try again</button>

        {saved.length > 0 && (
          <ul
            style={{
              listStyle: "none",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))",
              gap: 12,
              marginTop: 32,
            }}
          >
            {saved.map((p) => (
              <li key={p.path}>
                <a
                  href={p.path}
                  className="card"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 6,
                    padding: "16px 10px",
                    textDecoration: "none",
                    color: "var(--text-primary)",
                    fontFamily: "'Fredoka',sans-serif",
                    fontWeight: 600,
                    fontSize: "0.9rem",
                  }}
                >
                  <span style={{ fontSize: "1.6rem" }} aria-hidden="true">{p.emoji}</span>
                  {p.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
