import type { DayItem } from "../../types/dayPlan";
import { forToday, localDay } from "../myDay";
import { db } from "./schema";

/** Today's schedule for a child, with yesterday's ticks cleared. */
export async function getDayItems(childId: string): Promise<DayItem[]> {
  const plan = await db.dayPlans.get(childId);
  return plan ? forToday(plan).items : [];
}

export async function saveDayItems(childId: string, items: DayItem[]): Promise<void> {
  await db.dayPlans.put({ childId, day: localDay(), items });
}
