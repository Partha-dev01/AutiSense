"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import GrownUpCheck from "../../components/GrownUpCheck";
import NavLogo from "../../components/NavLogo";
import ThemeToggle from "../../components/ThemeToggle";
import { useAuthGuard } from "../../hooks/useAuthGuard";
import { useCalmSettings } from "../../hooks/useCalmSettings";
import { useOnline } from "../../hooks/useOnline";
import { useTheme } from "../../hooks/useTheme";
import { getGameAudio } from "../../lib/audio/gameAudio";
import { prefersLessMotion, updateCalmSettings } from "../../lib/calmSettings";
import { isGrownUpUnlocked } from "../../lib/grownUp";
import { isCameraSaved, saveCameraForOffline } from "../../lib/offline";

const fredoka = "'Fredoka',sans-serif";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card" style={{ padding: "18px 22px", marginBottom: 16 }}>
      <h2 style={{ fontFamily: fredoka, fontWeight: 600, fontSize: "1.1rem", color: "var(--text-primary)", marginBottom: 6 }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "10px 0" }}>
      <div style={{ flex: 1 }}>
        <div id={id} style={{ fontWeight: 700, color: "var(--text-primary)" }}>{label}</div>
        <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{hint}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        onClick={() => onChange(!on)}
        style={{
          width: 60,
          height: 34,
          flexShrink: 0,
          borderRadius: "var(--r-full)",
          border: `2px solid ${on ? "var(--sage-500)" : "var(--text-muted)"}`,
          background: on ? "var(--sage-500)" : "transparent",
          position: "relative",
          cursor: "pointer",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            top: 4,
            left: on ? 30 : 4,
            width: 22,
            height: 22,
            borderRadius: "50%",
            background: on ? "var(--on-primary)" : "var(--text-muted)",
            transition: "left 200ms var(--ease)",
          }}
        />
      </button>
    </div>
  );
}

function playSample() {
  const audio = getGameAudio();
  if (!audio) return;
  const { ctx, out } = audio;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 523;
  gain.gain.setValueAtTime(0.2, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
  osc.connect(gain).connect(out);
  osc.start();
  osc.stop(ctx.currentTime + 0.5);
}

type CameraState = "checking" | "no" | "saving" | "saved" | "error";

function CameraOffline() {
  const online = useOnline();
  const [state, setState] = useState<CameraState>("checking");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    isCameraSaved().then((saved) => setState(saved ? "saved" : "no"));
  }, []);

  const save = async () => {
    setState("saving");
    setProgress(0);
    setState((await saveCameraForOffline(setProgress)) ? "saved" : "error");
  };

  return (
    <div style={{ padding: "8px 0" }}>
      <div style={{ fontWeight: 700, color: "var(--text-primary)" }}>Camera screening</div>
      <p role="status" style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: 12 }}>
        {state === "saved" && "Saved on this device. Screening works without the internet."}
        {state === "saving" && `Saving… ${Math.round(progress * 100)}%`}
        {state === "error" && "That didn't finish. Check the connection and try again."}
        {(state === "no" || state === "checking") && "Download about 74 MB once to run the screening without the internet."}
      </p>
      {(state === "no" || state === "error") && (
        <button type="button" className="btn btn-secondary" onClick={save} disabled={!online} style={{ minHeight: 46, padding: "10px 22px", fontSize: "0.95rem" }}>
          {online ? "Save for offline" : "Connect to the internet first"}
        </button>
      )}
    </div>
  );
}

export default function CalmSettingsPage() {
  const router = useRouter();
  const { loading, isAuthenticated } = useAuthGuard();
  const { theme, toggle } = useTheme();
  const settings = useCalmSettings();
  const [unlocked, setUnlocked] = useState(false);

  if (loading || !isAuthenticated) {
    return (
      <div className="page" style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh" }}>
        <p style={{ color: "var(--text-secondary)" }}>Loading...</p>
      </div>
    );
  }

  const open = unlocked || isGrownUpUnlocked();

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
        <h1 className="page-title" style={{ fontSize: "1.8rem" }}>Calm <em>settings</em></h1>
        <p className="subtitle" style={{ marginBottom: 24, fontSize: "0.95rem" }}>
          Make playing quieter, stiller or slower. The screening steps always stay the same.
        </p>

        {!open ? (
          <GrownUpCheck action="change the settings" onPass={() => setUnlocked(true)} onCancel={() => router.push("/kid-dashboard")} />
        ) : (
          <>
            <Section title="Sound">
              <Switch
                label="Game sounds"
                hint="Beeps, chimes and background tones"
                on={settings.gameSounds}
                onChange={(gameSounds) => updateCalmSettings({ gameSounds })}
              />
              <Switch
                label="Reading voice"
                hint="Spoken words and instructions"
                on={settings.voice}
                onChange={(voice) => updateCalmSettings({ voice })}
              />
              <label style={{ display: "block", padding: "10px 0" }}>
                <span style={{ fontWeight: 700, color: "var(--text-primary)" }}>Volume</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.1}
                  value={settings.volume}
                  onChange={(e) => updateCalmSettings({ volume: Number(e.target.value) })}
                  onPointerUp={playSample}
                  onKeyUp={playSample}
                  disabled={!settings.gameSounds && !settings.voice}
                  aria-valuetext={`${Math.round(settings.volume * 100)}%`}
                  style={{ width: "100%", height: 32, accentColor: "var(--sage-500)" }}
                />
                <span aria-hidden="true" style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                  <span>Quiet</span>
                  <span>Normal</span>
                </span>
              </label>
            </Section>

            <Section title="Movement and time">
              <Switch
                label="Less movement"
                hint="Stops bouncing, floating and fading. The breathing circle still moves."
                on={prefersLessMotion(settings)}
                onChange={(lessMotion) => updateCalmSettings({ lessMotion })}
              />
              <Switch
                label="Clocks and countdowns"
                hint="Turn off to play every game without time pressure"
                on={settings.timers}
                onChange={(timers) => updateCalmSettings({ timers })}
              />
            </Section>

            <Section title="Colours">
              <Switch
                label="Classic dark colours"
                hint="The green-black dark mode from before, for anyone who prefers no change"
                on={settings.classicDark}
                onChange={(classicDark) => updateCalmSettings({ classicDark })}
              />
            </Section>

            <Section title="Without the internet">
              <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", padding: "4px 0 8px" }}>
                Home, My Day and all games are saved on this device automatically.
              </p>
              <CameraOffline />
            </Section>
          </>
        )}
      </main>
    </div>
  );
}
