/** One picture in the My Day schedule. */
export interface DayItem {
  id: string;
  emoji: string;
  label: string;
  done: boolean;
}

/** A child's picture schedule. Stays on the device; never synced. */
export interface DayPlan {
  childId: string;
  /** The day (YYYY-MM-DD, local time) the `done` ticks belong to. */
  day: string;
  items: DayItem[];
}
