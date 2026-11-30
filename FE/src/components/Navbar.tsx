"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Award, ShieldCheck, Sparkles, Trophy } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavbarProps {
  votingOpen?: boolean;
  hideResults?: boolean;
}

const NAV_ITEMS = [
  { href: "/", label: "Bình chọn", shortLabel: "Bình chọn", icon: Award },
  { href: "/leaderboard", label: "Bảng xếp hạng", shortLabel: "Xếp hạng", icon: Trophy },
  { href: "/admin", label: "Quản trị", shortLabel: "Quản trị", icon: ShieldCheck },
] as const;

export function Navbar({ votingOpen = true }: NavbarProps) {
  const pathname = usePathname();
  const reduced = useReducedMotion();

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#070A12]/80 backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link
          href="/"
          className="flex min-w-0 items-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-xl"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-4.5 w-4.5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold tracking-tight text-slate-50 sm:text-base">
                AI THỰC CHIẾN
              </span>
              <span className="hidden rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-indigo-300 sm:inline-block">
                Awards
              </span>
            </div>
            <p className="hidden truncate text-[11px] text-slate-400 sm:block">
              Showcase &amp; Gala Bình Chọn
            </p>
          </div>
        </Link>

        {/* Desktop Nav Tabs with sliding layoutId indicator */}
        <nav
          aria-label="Điều hướng chính"
          className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-slate-900/70 p-1 md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                  isActive ? "text-white" : "text-slate-300 hover:text-white"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={reduced ? undefined : "nav-active-pill"}
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full border border-indigo-400/35 bg-gradient-to-r from-indigo-500/25 via-violet-500/20 to-cyan-500/20"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="relative z-10 whitespace-nowrap">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Live Voting Portal Status Pill */}
        <div
          className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
            votingOpen
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          <span className="relative flex h-2 w-2 shrink-0">
            {votingOpen && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex h-2 w-2 rounded-full ${
                votingOpen ? "bg-emerald-400" : "bg-rose-400"
              }`}
            />
          </span>
          <span className="hidden sm:inline">Cổng bình chọn:</span>
          <span className="font-semibold">{votingOpen ? "Đang mở" : "Đã đóng"}</span>
        </div>
      </div>

      {/* Mobile Segmented Tab Bar (clean 3-col, 44px tap targets, zero overflow at 375px) */}
      <nav
        aria-label="Điều hướng di động"
        className="border-t border-white/[0.06] px-4 py-2 md:hidden"
      >
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-slate-900/80 p-1">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? "bg-gradient-to-r from-indigo-500/30 to-cyan-500/25 text-white ring-1 ring-indigo-400/40"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
