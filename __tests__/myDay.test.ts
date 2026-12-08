import { describe, it, expect } from "vitest";
import {
  ACTIVITIES, MAX_ITEMS, MAX_LABEL, READY_MADE,
  addItem, firstAndThen, forToday, itemsFor, localDay, makeItem, moveItem, removeItem, toggleDone,
} from "../app/lib/myDay";
import type { DayItem } from "../app/types/dayPlan";

const item = (id: string, done = false): DayItem => ({ id, emoji: "⭐", label: id, done });
const ids = (items: DayItem[]) => items.map((i) => i.id).join("");

describe("My Day schedule", () => {
  it("uses the local calendar day, not UTC", () => {
    expect(localDay(new Date(2026, 11, 8, 0, 30))).toBe("2026-12-08");
    expect(localDay(new Date(2026, 0, 1, 23, 59))).toBe("2026-01-01");
  });

  it("clears the ticks on a new day and keeps the plan", () => {
    const plan = { childId: "c", day: "2026-12-07", items: [item("a", true), item("b")] };
    const today = forToday(plan, "2026-12-08");
    expect(ids(today.items)).toBe("ab");
    expect(today.items.some((i) => i.done)).toBe(false);
    expect(today.day).toBe("2026-12-08");
    expect(plan.items[0].done).toBe(true); // the original is not changed
  });

  it("keeps the ticks on the same day", () => {
    const plan = { childId: "c", day: "2026-12-08", items: [item("a", true)] };
    expect(forToday(plan, "2026-12-08")).toBe(plan);
  });

  it("shows the next two open items as first and then", () => {
    expect(firstAndThen([item("a", true), item("b"), item("c", true), item("d")])).toMatchObject({ first: { id: "b" }, then: { id: "d" } });
    expect(firstAndThen([item("a", true), item("b")])).toMatchObject({ first: { id: "b" }, then: null });
    expect(firstAndThen([item("a", true)])).toEqual({ first: null, then: null });
  });

  it("toggles, moves and removes by id", () => {
    const items = [item("a"), item("b"), item("c")];
    expect(toggleDone(items, "b")[1].done).toBe(true);
    expect(ids(moveItem(items, "c", -1))).toBe("acb");
    expect(ids(moveItem(items, "a", -1))).toBe("abc"); // already first
    expect(ids(moveItem(items, "c", 1))).toBe("abc"); // already last
    expect(ids(moveItem(items, "x", 1))).toBe("abc"); // unknown
    expect(ids(removeItem(items, "b"))).toBe("ac");
  });

  it("limits the number of items and the label length, and refuses empty labels", () => {
    const full = Array.from({ length: MAX_ITEMS }, (_, i) => item(String(i)));
    expect(addItem(full, item("x"))).toHaveLength(MAX_ITEMS);
    expect(makeItem({ emoji: "⭐", label: "x".repeat(100) }, "1").label).toHaveLength(MAX_LABEL);
    expect(addItem([], makeItem({ emoji: "⭐", label: "   " }, "1"))).toHaveLength(0);
  });

  it("every ready-made plan only uses known pictures", () => {
    const known = new Set(ACTIVITIES.map((a) => a.label));
    for (const plan of READY_MADE) {
      expect(plan.labels.filter((l) => !known.has(l))).toEqual([]);
      expect(itemsFor(plan.labels)).toHaveLength(plan.labels.length);
    }
  });
});
