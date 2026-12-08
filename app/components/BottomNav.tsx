"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Gamepad2, MessageCircle, BarChart3, MapPin } from "lucide-react";

const tabs = [
  { href: "/kid-dashboard", label: "Home", Icon: Home },
  { href: "/kid-dashboard/games", label: "Games", Icon: Gamepad2 },
  { href: "/kid-dashboard/chat", label: "Chat", Icon: MessageCircle },
  { href: "/kid-dashboard/progress", label: "Progress", Icon: BarChart3 },
  { href: "/kid-dashboard/nearby-help", label: "Help", Icon: MapPin },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <>
    {/* Fades page content out behind the bar, so cards never look cut off by it */}
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        height: "calc(112px + env(safe-area-inset-bottom, 0px))",
        zIndex: 99,
        pointerEvents: "none",
        background: "linear-gradient(to top, var(--bg) 55%, transparent)",
      }}
    />
    <nav
      aria-label="Bottom navigation"
      style={{
        position: "fixed",
        bottom: 0,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 100,
        background: "var(--bottom-nav-bg)",
        border: "1px solid var(--bottom-nav-edge)",
        borderBottom: "none",
        borderRadius: "20px 20px 0 0",
        display: "flex",
        justifyContent: "space-around",
        alignItems: "center",
        minHeight: 64,
        width: "100%",
        maxWidth: 600,
        paddingBottom: "max(8px, env(safe-area-inset-bottom, 8px))",
        boxShadow: "0 -4px 18px rgba(0,0,0,0.12)",
      }}
    >
      {tabs.map((tab) => {
        const isActive =
          tab.href === "/kid-dashboard"
            ? pathname === "/kid-dashboard"
            : pathname.startsWith(tab.href);

        return (
          <Link
            key={tab.href}
            href={tab.href}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              textDecoration: "none",
              color: isActive ? "var(--sage-600)" : "var(--text-secondary)",
              minWidth: 56,
              minHeight: 56,
              justifyContent: "center",
              borderRadius: "var(--r-md)",
              transition: "color 200ms var(--ease)",
            }}
          >
            <tab.Icon size={22} strokeWidth={isActive ? 2.5 : 2} />
            <span
              style={{
                fontSize: "0.65rem",
                fontWeight: isActive ? 700 : 500,
                fontFamily: "'Fredoka',sans-serif",
                letterSpacing: "0.02em",
              }}
            >
              {tab.label}
            </span>
          </Link>
        );
      })}
    </nav>
    </>
  );
}
