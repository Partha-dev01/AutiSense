/**
 * Calm settings: sound, movement and time pressure in the play area.
 *
 * Stored per device. The screening steps (/intake) deliberately ignore them, so
 * a setting can never change how a screening runs or is scored.
 *
 * Movement, timers and the classic dark colours are applied as attributes on
 * <html>; the inline script in app/layout.tsx sets them before the first paint.
 */
export const CALM_SETTINGS_KEY = "autisense-calm-settings";
const CHANGE_EVENT = "autisense-calm-change";

export interface CalmSettings {
  /** Beeps, chimes and background tones in games. */
  gameSounds: boolean;
  /** Spoken words and instructions. */
  voice: boolean;
  /** 0.1 (quiet) to 1 (normal). */
  volume: number;
  /** null = follow the device's "reduce motion" setting. */
  lessMotion: boolean | null;
  /** Countdowns and clocks in games. */
  timers: boolean;
  /** The dark colours used before December 2026. */
  classicDark: boolean;
}

export const DEFAULT_CALM_SETTINGS: CalmSettings = {
  gameSounds: true,
  voice: true,
  volume: 1,
  lessMotion: null,
  timers: true,
  classicDark: false,
};

export function parseCalmSettings(raw: string | null): CalmSettings {
  const d = DEFAULT_CALM_SETTINGS;
  try {
    const s = (JSON.parse(raw ?? "null") ?? {}) as Partial<Record<keyof CalmSettings, unknown>>;
    const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
    return {
      gameSounds: bool(s.gameSounds, d.gameSounds),
      voice: bool(s.voice, d.voice),
      volume: typeof s.volume === "number" && Number.isFinite(s.volume) ? Math.min(1, Math.max(0.1, s.volume)) : d.volume,
      lessMotion: typeof s.lessMotion === "boolean" ? s.lessMotion : null,
      timers: bool(s.timers, d.timers),
      classicDark: bool(s.classicDark, d.classicDark),
    };
  } catch {
    return d;
  }
}

let cachedRaw: string | null = null;
let cached = DEFAULT_CALM_SETTINGS;

function readRaw(): string | null {
  try {
    return localStorage.getItem(CALM_SETTINGS_KEY);
  } catch {
    return null; // storage unavailable, or running on the server
  }
}

/** Current settings. Returns the same object until something changes. */
export function getCalmSettings(): CalmSettings {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseCalmSettings(raw);
  }
  return cached;
}

export function prefersLessMotion(settings: CalmSettings): boolean {
  return settings.lessMotion ?? window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function applyToPage(settings: CalmSettings): void {
  const html = document.documentElement;
  const set = (name: string, value: string | null) =>
    value === null ? html.removeAttribute(name) : html.setAttribute(name, value);
  set("data-motion", prefersLessMotion(settings) ? "less" : null);
  set("data-timers", settings.timers ? null : "off");
  set("data-dark", settings.classicDark ? "classic" : null);
}

export function updateCalmSettings(change: Partial<CalmSettings>): void {
  const next = { ...getCalmSettings(), ...change };
  try {
    localStorage.setItem(CALM_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: the change lasts until the page closes */
  }
  cachedRaw = readRaw();
  cached = next;
  applyToPage(next);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeToCalmSettings(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== CALM_SETTINGS_KEY) return;
    applyToPage(getCalmSettings());
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
