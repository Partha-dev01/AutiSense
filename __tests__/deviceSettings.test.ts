import { describe, it, expect, beforeEach, vi } from "vitest";
import { DEFAULT_CALM_SETTINGS, parseCalmSettings } from "../app/lib/calmSettings";
import { isGrownUpAnswer, isGrownUpUnlocked, makeGrownUpQuestion, unlockForGrownUp } from "../app/lib/grownUp";
import { forgetUser, getRememberedUser, isLogoutPending, rememberUser, setLogoutPending } from "../app/lib/auth/rememberedUser";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("sessionStorage", memoryStorage());
});

describe("calm settings", () => {
  it("falls back to the defaults for missing or broken data", () => {
    expect(parseCalmSettings(null)).toEqual(DEFAULT_CALM_SETTINGS);
    expect(parseCalmSettings("not json")).toEqual(DEFAULT_CALM_SETTINGS);
    expect(parseCalmSettings("null")).toEqual(DEFAULT_CALM_SETTINGS);
    expect(parseCalmSettings('{"gameSounds":"no","volume":"loud"}')).toEqual(DEFAULT_CALM_SETTINGS);
  });

  it("keeps valid values and limits the volume", () => {
    expect(parseCalmSettings('{"gameSounds":false,"timers":false,"lessMotion":true}')).toMatchObject({ gameSounds: false, timers: false, lessMotion: true, voice: true });
    expect(parseCalmSettings('{"volume":5}').volume).toBe(1);
    expect(parseCalmSettings('{"volume":0}').volume).toBe(0.1);
  });
});

describe("grown-up check", () => {
  it("asks 12-19 times 3-9", () => {
    expect(makeGrownUpQuestion(() => 0)).toEqual({ a: 12, b: 3 });
    expect(makeGrownUpQuestion(() => 0.9999)).toEqual({ a: 19, b: 9 });
  });

  it("accepts only the right answer", () => {
    const q = { a: 14, b: 6 };
    expect(isGrownUpAnswer(q, " 84 ")).toBe(true);
    for (const wrong of ["", " ", "83", "abc"]) expect(isGrownUpAnswer(q, wrong)).toBe(false);
  });

  it("stays open for ten minutes", () => {
    expect(isGrownUpUnlocked(0)).toBe(false);
    unlockForGrownUp(1000);
    expect(isGrownUpUnlocked(1000 + 9 * 60_000)).toBe(true);
    expect(isGrownUpUnlocked(1000 + 10 * 60_000)).toBe(false);
  });
});

describe("remembered user (offline use)", () => {
  it("keeps only the id and the name", () => {
    rememberUser({ id: "u1", name: "Asha", email: "a@example.com", picture: "p" } as { id: string; name: string });
    expect(getRememberedUser()).toEqual({ id: "u1", name: "Asha" });
    expect(localStorage.getItem("autisense-last-user")).not.toContain("example.com");
  });

  it("expires after 30 days and is gone after sign-out", () => {
    rememberUser({ id: "u1", name: "Asha" });
    expect(getRememberedUser(Date.now() + 29 * 86_400_000)).not.toBeNull();
    expect(getRememberedUser(Date.now() + 31 * 86_400_000)).toBeNull();
    forgetUser();
    expect(getRememberedUser()).toBeNull();
  });

  it("ignores broken data", () => {
    localStorage.setItem("autisense-last-user", "{broken");
    expect(getRememberedUser()).toBeNull();
    localStorage.setItem("autisense-last-user", '{"name":"x"}');
    expect(getRememberedUser()).toBeNull();
  });

  it("remembers a sign-out that still has to reach the server", () => {
    expect(isLogoutPending()).toBe(false);
    setLogoutPending(true);
    expect(isLogoutPending()).toBe(true);
    setLogoutPending(false);
    expect(isLogoutPending()).toBe(false);
  });
});
