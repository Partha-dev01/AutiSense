"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { getDayItems } from "../lib/db/dayPlan.repository";
import { firstAndThen } from "../lib/myDay";
import type { DayItem } from "../types/dayPlan";

/** What is happening now, on the kid home page. */
export default function MyDayCard({ childId }: { childId: string }) {
  const [items, setItems] = useState<DayItem[]>([]);

  useEffect(() => {
    let current = true;
    getDayItems(childId || "default").then((found) => { if (current) setItems(found); }, () => {});
    return () => { current = false; };
  }, [childId]);

  const { first, then } = firstAndThen(items);
  const title = first ? `Now: ${first.label}` : items.length > 0 ? "All done for today!" : "My Day";
  const detail = then ? `Then: ${then.label}` : items.length > 0 ? "See your day in pictures" : "Plan the day with pictures";

  return (
    <Link
      href="/kid-dashboard/my-day"
      className="card reveal"
      style={{ padding: "18px 22px", marginBottom: 24, display: "flex", alignItems: "center", gap: 18, textDecoration: "none" }}
    >
      <span style={{ fontSize: "2rem", width: 56, textAlign: "center" }} aria-hidden="true">
        {first?.emoji ?? (items.length > 0 ? "🌟" : "🗓️")}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontFamily: "'Fredoka',sans-serif", fontWeight: 600, fontSize: "0.95rem", color: "var(--text-primary)" }}>{title}</span>
        <span style={{ display: "block", fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 2 }}>{detail}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" style={{ color: "var(--text-secondary)" }} />
    </Link>
  );
}
