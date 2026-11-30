"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  Award,
  Crown,
  ExternalLink,
  EyeOff,
  Medal,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { LeaderboardEntry, LeaderboardResponse } from "@/lib/types";
import { AnimatedNumber } from "./MotionPrimitives";

interface LeaderboardPodiumProps {
  data: LeaderboardResponse;
}

function PodiumCard({
  entry,
  tier,
}: {
  entry: LeaderboardEntry;
  tier: 1 | 2 | 3;
}) {
  const reduced = useReducedMotion();
  const votes = entry.voteCount ?? 0;
  const pct = entry.percentage ?? 0;

  const styles = {
    1: {
      wrapper:
        "order-1 md:order-2 md:-mt-5 border-amber-400/45 bg-gradient-to-b from-amber-500/15 via-slate-900/80 to-slate-950/90 shadow-2xl shadow-amber-500/15",
      badge: "border-amber-300/45 bg-amber-400/20 text-amber-200",
      label: "Hạng 01 · Quán Quân",
      bar: "bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500",
      icon: Crown,
      iconColor: "text-amber-300",
      scoreColor: "text-amber-200",
    },
    2: {
      wrapper:
        "order-2 md:order-1 md:mt-3 border-slate-300/30 bg-gradient-to-b from-slate-300/10 via-slate-900/75 to-slate-950/85",
      badge: "border-slate-300/35 bg-slate-300/15 text-slate-100",
      label: "Hạng 02 · Á Quân",
      bar: "bg-gradient-to-r from-slate-300 via-slate-100 to-slate-400",
      icon: Medal,
      iconColor: "text-slate-200",
      scoreColor: "text-slate-100",
    },
    3: {
      wrapper:
        "order-3 md:order-3 md:mt-5 border-orange-400/35 bg-gradient-to-b from-orange-500/12 via-slate-900/75 to-slate-950/85",
      badge: "border-orange-400/35 bg-orange-500/15 text-orange-200",
      label: "Hạng 03 · Quý Quân",
      bar: "bg-gradient-to-r from-orange-400 via-amber-500 to-orange-600",
      icon: Award,
      iconColor: "text-orange-300",
      scoreColor: "text-orange-200",
    },
  }[tier];

  const Icon = styles.icon;

  return (
    <motion.article
      layout={!reduced}
      transition={{ type: "spring", stiffness: 260, damping: 28 }}
      className={`relative flex flex-col justify-between rounded-2xl border p-5 backdrop-blur-xl ${styles.wrapper}`}
    >
      <div>
        <div className="mb-4 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${styles.badge}`}
          >
            <Icon className={`h-3.5 w-3.5 ${styles.iconColor}`} aria-hidden="true" />
            {styles.label}
          </span>
          <span className="font-mono text-xs font-semibold text-slate-400">
            {entry.blockName}
          </span>
        </div>

        <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
          {entry.teamName}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-sm text-slate-300">
          {entry.topic || "Sản phẩm Web AI Thực Chiến"}
        </p>
      </div>

      <div className="mt-6 space-y-3">
        <div className="flex items-end justify-between gap-2">
          <div>
            <AnimatedNumber
              value={votes}
              className={`text-3xl font-extrabold ${styles.scoreColor}`}
            />
            <span className="ml-1.5 text-sm text-slate-400">phiếu</span>
          </div>
          <AnimatedNumber
            value={pct}
            decimals={1}
            suffix="%"
            className="rounded-lg border border-white/10 bg-slate-950/75 px-2.5 py-1 text-sm font-bold text-cyan-200"
          />
        </div>

        {/* Animated spring progress bar */}
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
          <motion.div
            initial={false}
            animate={{ width: `${Math.min(100, Math.max(pct, votes > 0 ? 4 : 0))}%` }}
            transition={
              reduced ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 22 }
            }
            className={`h-full rounded-full ${styles.bar}`}
          />
        </div>

        <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {entry.memberCount} thành viên
          </span>
          {entry.demoUrl ? (
            <a
              href={entry.demoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-cyan-300 hover:text-cyan-200"
            >
              Xem Web Demo
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <span className="text-slate-500">Chưa gắn link demo</span>
          )}
        </div>
      </div>
    </motion.article>
  );
}

export function LeaderboardPodium({ data }: LeaderboardPodiumProps) {
  const reduced = useReducedMotion();

  if (data.hideResults) {
    return (
      <div className="space-y-8">
        <section className="glass-panel-elevated rounded-2xl border-indigo-400/30 p-8 text-center sm:p-12">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
            <EyeOff className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-bold text-white sm:text-3xl">
            Chế độ Ẩn Kết Quả đang bật
          </h2>
          <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Số phiếu và thứ hạng chi tiết của từng nhóm đang được giữ bí mật ở máy chủ cho đến khi
            Ban tổ chức chính thức công bố kết quả.
          </p>
          <div className="mx-auto mt-6 grid max-w-lg grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-slate-950/70 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Tổng phiếu đã ghi nhận
              </div>
              <div className="mt-1.5 text-2xl font-bold text-cyan-300">
                <AnimatedNumber value={data.totalVotes} /> / {data.totalEligibleVoters}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-950/70 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Tỷ lệ cử tri tham gia
              </div>
              <div className="mt-1.5 text-2xl font-bold text-indigo-300">
                <AnimatedNumber value={data.participationRate} decimals={1} suffix="%" />
              </div>
            </div>
          </div>
        </section>

        {/* Public audit log still shows masked MSSV timestamps without leaking team names */}
        <PublicAuditSection logs={data.recentPublicAudit} blindMode />
      </div>
    );
  }

  const top3 = data.entries.slice(0, 3);
  const rest = data.entries.slice(3);

  return (
    <div className="space-y-10">
      {/* Top 3 Metallic Podium Stage */}
      {top3.length > 0 && (
        <section aria-labelledby="podium-heading">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="podium-heading" className="text-xl font-bold text-white sm:text-2xl">
                Sân Khấu Top 3 Vinh Danh
              </h2>
              <p className="text-sm text-slate-400">
                Thứ hạng tự động cập nhật theo thời gian thực ngay khi có phiếu hợp lệ mới
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3 md:items-end">
            {top3[0] && <PodiumCard key={top3[0].groupId} entry={top3[0]} tier={1} />}
            {top3[1] && <PodiumCard key={top3[1].groupId} entry={top3[1]} tier={2} />}
            {top3[2] && <PodiumCard key={top3[2].groupId} entry={top3[2]} tier={3} />}
          </div>
        </section>
      )}

      {/* Remaining Groups (#4 .. #N) */}
      {rest.length > 0 && (
        <section aria-labelledby="other-ranks-heading" className="space-y-3">
          <h2 id="other-ranks-heading" className="text-lg font-bold text-white sm:text-xl">
            Các Nhóm Đang Tranh Tài (#4 – #{data.entries.length})
          </h2>
          <div className="space-y-3">
            {rest.map((entry) => {
              const votes = entry.voteCount ?? 0;
              const pct = entry.percentage ?? 0;
              return (
                <motion.div
                  key={entry.groupId}
                  layout={!reduced}
                  transition={{ type: "spring", stiffness: 280, damping: 28 }}
                  className="glass-panel rounded-2xl p-4 sm:p-5"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-950/80 font-mono text-sm font-bold text-slate-300">
                        #{entry.rank ?? "-"}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-bold text-white">
                            {entry.teamName}
                          </h3>
                          <span className="rounded-md border border-white/10 bg-slate-800/80 px-2 py-0.5 text-xs text-slate-300">
                            {entry.blockName}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-400 sm:text-sm">
                          {entry.topic || "Sản phẩm Web AI Thực Chiến"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:w-72 sm:shrink-0">
                      <div className="flex items-center justify-between text-xs sm:text-sm">
                        <span className="font-mono font-bold text-white">
                          <AnimatedNumber value={votes} /> phiếu
                        </span>
                        <AnimatedNumber
                          value={pct}
                          decimals={1}
                          suffix="%"
                          className="font-semibold text-cyan-300"
                        />
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                        <motion.div
                          initial={false}
                          animate={{
                            width: `${Math.min(100, Math.max(pct, votes > 0 ? 3 : 0))}%`,
                          }}
                          transition={
                            reduced
                              ? { duration: 0 }
                              : { type: "spring", stiffness: 120, damping: 22 }
                          }
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400"
                        />
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      )}

      <PublicAuditSection logs={data.recentPublicAudit} blindMode={false} />
    </div>
  );
}

function PublicAuditSection({
  logs,
  blindMode,
}: {
  logs: LeaderboardResponse["recentPublicAudit"];
  blindMode: boolean;
}) {
  return (
    <section
      aria-labelledby="public-audit-heading"
      className="glass-panel rounded-2xl p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden="true" />
          <div>
            <h2 id="public-audit-heading" className="text-base font-bold text-white sm:text-lg">
              Nhật Ký Bình Chọn Minh Bạch (Công khai)
            </h2>
            <p className="text-xs text-slate-400">
              MSSV được tự động che một phần để bảo vệ danh tính cử tri
            </p>
          </div>
        </div>
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs font-medium text-emerald-300">
          {logs.length} phiếu gần nhất
        </span>
      </div>

      {logs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 bg-slate-950/40 p-6 text-center text-sm text-slate-400">
          Chưa có phiếu bầu nào được ghi nhận. Hãy là người đầu tiên bình chọn!
        </p>
      ) : (
        <ul className="divide-y divide-white/[0.06]">
          {logs.map((log) => (
            <li
              key={log.id}
              className="flex flex-col gap-1.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:text-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-emerald-300">
                  {new Date(log.createdAt).toLocaleTimeString("vi-VN", {
                    hour12: false,
                  })}
                </span>
                <span className="text-slate-300">
                  Cử tri <strong className="font-mono text-white">{log.mssvMasked}</strong> đã bỏ
                  phiếu hợp lệ
                  {!blindMode && log.targetTeamName ? (
                    <>
                      {" "}
                      cho <strong className="text-cyan-300">{log.targetTeamName}</strong>
                    </>
                  ) : (
                    <span className="text-slate-400"> (nhóm đang ẩn)</span>
                  )}
                </span>
              </div>
              <span className="w-fit rounded-md border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-200">
                {log.receiptCode}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
