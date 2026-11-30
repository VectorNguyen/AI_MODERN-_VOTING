"use client";

import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";

export function PageTransition({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <motion.main
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-7xl px-4 pb-20 pt-6 sm:px-6 lg:px-8"
    >
      {children}
    </motion.main>
  );
}

export function StaggerGrid({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : "hidden"}
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.055 },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      variants={
        reduced
          ? undefined
          : {
              hidden: { opacity: 0, y: 18 },
              visible: {
                opacity: 1,
                y: 0,
                transition: { duration: 0.38, ease: [0.22, 1, 0.36, 1] },
              },
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function SpotlightCard({
  children,
  className = "",
  disabled = false,
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const reduced = useReducedMotion();
  const [spot, setSpot] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reduced || disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setSpot({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  return (
    <motion.div
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setSpot((prev) => ({ ...prev, active: false }))}
      whileHover={reduced || disabled ? undefined : { y: -4 }}
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      className={`relative overflow-hidden rounded-2xl transition-colors duration-300 ${className}`}
    >
      {!reduced && !disabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: spot.active ? 1 : 0,
            background: `radial-gradient(380px circle at ${spot.x}px ${spot.y}px, rgba(99, 102, 241, 0.16), rgba(34, 211, 238, 0.06) 45%, transparent 72%)`,
          }}
        />
      )}
      <div className="relative z-10 flex h-full flex-col">{children}</div>
    </motion.div>
  );
}

export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = "",
  className = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const spring = useSpring(value, { stiffness: 110, damping: 20 });
  const display = useTransform(spring, (latest) =>
    decimals > 0 ? latest.toFixed(decimals) : Math.round(latest).toString()
  );
  const [rendered, setRendered] = useState<string>(
    decimals > 0 ? value.toFixed(decimals) : Math.round(value).toString()
  );

  useEffect(() => {
    if (reduced) {
      setRendered(decimals > 0 ? value.toFixed(decimals) : Math.round(value).toString());
      return;
    }
    spring.set(value);
  }, [value, decimals, reduced, spring]);

  useEffect(() => {
    if (reduced) return;
    return display.on("change", (v) => setRendered(v));
  }, [display, reduced]);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {rendered}
      {suffix}
    </span>
  );
}

export function ShimmerTeamSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải danh sách nhóm dự thi"
      className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="glass-panel rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="shimmer-box h-6 w-28 rounded-full" />
            <div className="shimmer-box h-5 w-16 rounded-full" />
          </div>
          <div className="shimmer-box mb-2 h-7 w-44 rounded-lg" />
          <div className="shimmer-box mb-4 h-4 w-full rounded" />
          <div className="mb-5 flex flex-wrap gap-2">
            <div className="shimmer-box h-6 w-24 rounded-md" />
            <div className="shimmer-box h-6 w-28 rounded-md" />
            <div className="shimmer-box h-6 w-20 rounded-md" />
          </div>
          <div className="space-y-2.5 pt-2">
            <div className="shimmer-box h-11 w-full rounded-xl" />
            <div className="shimmer-box h-10 w-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}
