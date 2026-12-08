import type { DayItem, DayPlan } from "../types/dayPlan";

/** Rules of the My Day picture schedule. No storage or UI in here. */

export const MAX_ITEMS = 15;
export const MAX_LABEL = 40;

export interface Activity {
  emoji: string;
  label: string;
}

export const ACTIVITIES: Activity[] = [
  { emoji: "☀️", label: "Wake up" },
  { emoji: "🚽", label: "Toilet" },
  { emoji: "🪥", label: "Brush teeth" },
  { emoji: "🧼", label: "Wash hands" },
  { emoji: "👕", label: "Get dressed" },
  { emoji: "🥣", label: "Breakfast" },
  { emoji: "🎒", label: "Pack bag" },
  { emoji: "🚌", label: "Travel" },
  { emoji: "🏫", label: "School" },
  { emoji: "🧩", label: "Therapy" },
  { emoji: "🍱", label: "Lunch" },
  { emoji: "😌", label: "Quiet time" },
  { emoji: "🍎", label: "Snack" },
  { emoji: "✏️", label: "Homework" },
  { emoji: "🧸", label: "Play" },
  { emoji: "🎮", label: "Games" },
  { emoji: "🌳", label: "Go outside" },
  { emoji: "🛒", label: "Shopping" },
  { emoji: "👪", label: "Visit family" },
  { emoji: "🩺", label: "Doctor" },
  { emoji: "🍽️", label: "Dinner" },
  { emoji: "🛁", label: "Bath" },
  { emoji: "📖", label: "Story" },
  { emoji: "🛏️", label: "Bedtime" },
];

export const READY_MADE: { name: string; emoji: string; labels: string[] }[] = [
  { name: "Morning", emoji: "☀️", labels: ["Wake up", "Toilet", "Brush teeth", "Get dressed", "Breakfast"] },
  { name: "School day", emoji: "🏫", labels: ["Wake up", "Breakfast", "School", "Snack", "Play", "Dinner", "Bedtime"] },
  { name: "Evening", emoji: "🌙", labels: ["Dinner", "Bath", "Brush teeth", "Story", "Bedtime"] },
];

/** The family's own calendar day (not UTC), as YYYY-MM-DD. */
export function localDay(date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function makeItem(activity: Activity, id: string = crypto.randomUUID()): DayItem {
  return { id, emoji: activity.emoji, label: activity.label.trim().slice(0, MAX_LABEL), done: false };
}

export function itemsFor(labels: string[]): DayItem[] {
  return labels.flatMap((label) => ACTIVITIES.filter((a) => a.label === label).map((a) => makeItem(a)));
}

/** A plan is reused every day; the ticks start again on a new day. */
export function forToday(plan: DayPlan, today = localDay()): DayPlan {
  if (plan.day === today) return plan;
  return { ...plan, day: today, items: plan.items.map((i) => ({ ...i, done: false })) };
}

export function toggleDone(items: DayItem[], id: string): DayItem[] {
  return items.map((i) => (i.id === id ? { ...i, done: !i.done } : i));
}

export function addItem(items: DayItem[], item: DayItem): DayItem[] {
  return items.length >= MAX_ITEMS || !item.label ? items : [...items, item];
}

export function removeItem(items: DayItem[], id: string): DayItem[] {
  return items.filter((i) => i.id !== id);
}

/** Moves an item one place up (-1) or down (1); the ends stay where they are. */
export function moveItem(items: DayItem[], id: string, by: -1 | 1): DayItem[] {
  const from = items.findIndex((i) => i.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** "First … then …": the next two things that are not done yet. */
export function firstAndThen(items: DayItem[]): { first: DayItem | null; then: DayItem | null } {
  const open = items.filter((i) => !i.done);
  return { first: open[0] ?? null, then: open[1] ?? null };
}
