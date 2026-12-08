"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Check, Volume2, X } from "lucide-react";
import GrownUpCheck from "../../components/GrownUpCheck";
import NavLogo from "../../components/NavLogo";
import ThemeToggle from "../../components/ThemeToggle";
import { useAuthGuard } from "../../hooks/useAuthGuard";
import { useCalmSettings } from "../../hooks/useCalmSettings";
import { useTheme } from "../../hooks/useTheme";
import { speakText } from "../../lib/audio/ttsHelper";
import { getDayItems, saveDayItems } from "../../lib/db/dayPlan.repository";
import { isGrownUpUnlocked } from "../../lib/grownUp";
import {
  ACTIVITIES, MAX_ITEMS, MAX_LABEL, READY_MADE,
  addItem, firstAndThen, itemsFor, makeItem, moveItem, removeItem, toggleDone,
} from "../../lib/myDay";
import type { DayItem } from "../../types/dayPlan";

const ACTIVE_CHILD_KEY = "autisense-active-child-id";
const OWN_PICTURES = ["⭐", "🎵", "🏊", "🚗", "🐶", "🎂", "💊", "📺"];
const fredoka = "'Fredoka',sans-serif";

const heading: CSSProperties = { fontFamily: fredoka, fontWeight: 600, fontSize: "1.1rem", color: "var(--text-primary)", margin: "0 0 12px" };
const iconButton: CSSProperties = {
  width: 44, height: 44, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
  borderRadius: "var(--r-md)", border: "2px solid var(--border)", background: "transparent", color: "var(--text-primary)", cursor: "pointer",
};

const activeChildId = () => localStorage.getItem(ACTIVE_CHILD_KEY) || "default";

function BigPicture({ title, item, color }: { title: string; item: DayItem; color: string }) {
  return (
    <div style={{ flex: 1, minWidth: 0, textAlign: "center", padding: "18px 10px", borderRadius: "var(--r-lg)", background: color }}>
      <div style={{ fontFamily: fredoka, fontWeight: 700, fontSize: "1rem", color: "var(--text-primary)" }}>{title}</div>
      <div style={{ fontSize: "3rem", lineHeight: 1.3 }} aria-hidden="true">{item.emoji}</div>
      <div style={{ fontFamily: fredoka, fontWeight: 600, fontSize: "1.1rem", color: "var(--text-primary)", overflowWrap: "anywhere" }}>{item.label}</div>
    </div>
  );
}

export default function MyDayPage() {
  const { loading, isAuthenticated } = useAuthGuard();
  const { theme, toggle } = useTheme();
  const { voice } = useCalmSettings();
  const [items, setItems] = useState<DayItem[] | null>(null);
  const [mode, setMode] = useState<"view" | "check" | "edit">("view");
  const [ownLabel, setOwnLabel] = useState("");
  const [ownEmoji, setOwnEmoji] = useState(OWN_PICTURES[0]);

  const load = useCallback(() => {
    getDayItems(activeChildId()).then(setItems, () => setItems([]));
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    load();
    // A tablet left open overnight should start the new day with fresh ticks.
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [isAuthenticated, load]);

  if (loading || !isAuthenticated || !items) {
    return (
      <div className="page" style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh" }}>
        <p style={{ color: "var(--text-secondary)" }}>Loading...</p>
      </div>
    );
  }

  const change = (next: DayItem[]) => {
    setItems(next);
    saveDayItems(activeChildId(), next).catch(() => { /* still usable until the page closes */ });
  };
  const startEditing = () => setMode(isGrownUpUnlocked() ? "edit" : "check");
  const addOwn = (e: FormEvent) => {
    e.preventDefault();
    if (!ownLabel.trim()) return;
    change(addItem(items, makeItem({ emoji: ownEmoji, label: ownLabel })));
    setOwnLabel("");
  };

  const { first, then } = firstAndThen(items);
  const full = items.length >= MAX_ITEMS;

  return (
    <div className="page">
      <nav className="nav">
        <NavLogo />
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <ThemeToggle theme={theme} onToggle={toggle} />
          <Link href="/kid-dashboard" className="btn btn-outline" style={{ minHeight: 40, padding: "8px 14px", fontSize: "0.9rem" }}>
            Home
          </Link>
        </div>
      </nav>

      <main className="main" style={{ maxWidth: 620, padding: "32px 20px 80px" }}>
        <h1 className="page-title" style={{ fontSize: "1.8rem" }}>My <em>Day</em></h1>

        {mode === "check" && (
          <GrownUpCheck action="change the day" onPass={() => setMode("edit")} onCancel={() => setMode("view")} />
        )}

        {mode === "view" && items.length === 0 && (
          <div className="card" style={{ textAlign: "center", padding: "32px 24px" }}>
            <div style={{ fontSize: "3rem" }} aria-hidden="true">🗓️</div>
            <p style={{ color: "var(--text-secondary)", margin: "8px 0 20px" }}>
              Show the day in pictures, so it is clear what happens now and what comes next.
            </p>
            <button type="button" className="btn btn-primary" onClick={startEditing}>Plan the day</button>
          </div>
        )}

        {mode === "view" && items.length > 0 && (
          <>
            {first ? (
              <section aria-label="First and then" style={{ display: "flex", alignItems: "stretch", gap: 12, marginBottom: 24 }}>
                <BigPicture title="First" item={first} color="var(--feature-blue)" />
                {then && <BigPicture title="Then" item={then} color="var(--feature-green)" />}
              </section>
            ) : (
              <div className="card" role="status" style={{ textAlign: "center", padding: 24, marginBottom: 24 }}>
                <div style={{ fontSize: "2.6rem" }} aria-hidden="true">🌟</div>
                <div style={{ ...heading, margin: 0 }}>All done for today!</div>
              </div>
            )}

            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
              {items.map((item) => (
                <li key={item.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    aria-pressed={item.done}
                    aria-label={`${item.label}, ${item.done ? "done" : "not done yet"}`}
                    onClick={() => change(toggleDone(items, item.id))}
                    style={{
                      flex: 1, minWidth: 0, minHeight: 68, display: "flex", alignItems: "center", gap: 14, padding: "10px 16px",
                      borderRadius: "var(--r-lg)", cursor: "pointer", textAlign: "left",
                      border: `2.5px solid ${item.id === first?.id ? "var(--sage-500)" : "var(--border)"}`,
                      background: item.done ? "var(--sage-100)" : "var(--card)",
                    }}
                  >
                    <span style={{ fontSize: "2rem" }} aria-hidden="true">{item.emoji}</span>
                    <span
                      style={{
                        flex: 1, fontFamily: fredoka, fontWeight: 600, fontSize: "1.05rem", color: "var(--text-primary)",
                        overflowWrap: "anywhere", textDecoration: item.done ? "line-through" : "none",
                      }}
                    >
                      {item.label}
                    </span>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 34, height: 34, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                        border: `2.5px solid ${item.done ? "var(--sage-500)" : "var(--text-muted)"}`,
                        background: item.done ? "var(--sage-500)" : "transparent", color: "var(--on-primary)",
                      }}
                    >
                      {item.done && <Check size={20} strokeWidth={3} />}
                    </span>
                  </button>
                  {voice && (
                    <button type="button" aria-label={`Say ${item.label}`} onClick={() => void speakText(item.label)} style={iconButton}>
                      <Volume2 size={20} />
                    </button>
                  )}
                </li>
              ))}
            </ul>

            <div style={{ textAlign: "center", marginTop: 24 }}>
              <button type="button" className="btn btn-outline" onClick={startEditing} style={{ minHeight: 48 }}>Change the day</button>
            </div>
          </>
        )}

        {mode === "edit" && (
          <>
            <section className="card" style={{ padding: "18px 20px", marginBottom: 16 }}>
              <h2 style={heading}>The plan</h2>
              {items.length === 0 && (
                <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>Nothing here yet. Start with a ready-made plan or add pictures below.</p>
              )}
              <ol style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
                {items.map((item, i) => (
                  <li key={item.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: "1.5rem" }} aria-hidden="true">{item.emoji}</span>
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 600, color: "var(--text-primary)", overflowWrap: "anywhere" }}>{item.label}</span>
                    <button type="button" aria-label={`Move ${item.label} up`} disabled={i === 0} onClick={() => change(moveItem(items, item.id, -1))} style={{ ...iconButton, opacity: i === 0 ? 0.35 : 1 }}>
                      <ArrowUp size={18} />
                    </button>
                    <button type="button" aria-label={`Move ${item.label} down`} disabled={i === items.length - 1} onClick={() => change(moveItem(items, item.id, 1))} style={{ ...iconButton, opacity: i === items.length - 1 ? 0.35 : 1 }}>
                      <ArrowDown size={18} />
                    </button>
                    <button type="button" aria-label={`Remove ${item.label}`} onClick={() => change(removeItem(items, item.id))} style={iconButton}>
                      <X size={18} />
                    </button>
                  </li>
                ))}
              </ol>
              {items.length === 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
                  {READY_MADE.map((r) => (
                    <button key={r.name} type="button" className="btn btn-secondary" onClick={() => change(itemsFor(r.labels))} style={{ minHeight: 46, padding: "10px 18px", fontSize: "0.95rem" }}>
                      <span aria-hidden="true">{r.emoji}</span> {r.name}
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="card" style={{ padding: "18px 20px", marginBottom: 16 }}>
              <h2 style={heading}>Add a picture</h2>
              {full && <p role="status" style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginBottom: 10 }}>The day is full. Remove something to add more.</p>}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 8 }}>
                {ACTIVITIES.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    disabled={full}
                    aria-label={`Add ${a.label}`}
                    onClick={() => change(addItem(items, makeItem(a)))}
                    style={{
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "10px 6px", cursor: full ? "default" : "pointer",
                      borderRadius: "var(--r-md)", border: "2px solid var(--border)", background: "transparent", color: "var(--text-primary)",
                      fontFamily: "inherit", fontSize: "0.78rem", fontWeight: 600, opacity: full ? 0.5 : 1,
                    }}
                  >
                    <span style={{ fontSize: "1.6rem" }} aria-hidden="true">{a.emoji}</span>
                    {a.label}
                  </button>
                ))}
              </div>

              <form onSubmit={addOwn} style={{ marginTop: 18 }}>
                <h3 style={{ ...heading, fontSize: "0.95rem", marginBottom: 8 }}>Or make your own</h3>
                <div role="radiogroup" aria-label="Picture" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                  {OWN_PICTURES.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      role="radio"
                      aria-checked={emoji === ownEmoji}
                      aria-label={emoji}
                      onClick={() => setOwnEmoji(emoji)}
                      style={{ ...iconButton, fontSize: "1.3rem", borderColor: emoji === ownEmoji ? "var(--sage-500)" : "var(--border)" }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <input className="input" aria-label="What happens" placeholder="e.g. Swimming" value={ownLabel} maxLength={MAX_LABEL} onChange={(e) => setOwnLabel(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
                  <button type="submit" className="btn btn-secondary" disabled={full || !ownLabel.trim()} style={{ minHeight: 48, padding: "10px 22px" }}>Add</button>
                </div>
              </form>
            </section>

            <button type="button" className="btn btn-primary btn-full" onClick={() => setMode("view")}>Done</button>
          </>
        )}
      </main>
    </div>
  );
}
