"use client";

import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Lock,
  Sparkles,
  Users,
  Vote,
} from "lucide-react";
import type { Group, VerifiedVoter } from "@/lib/types";
import { SpotlightCard } from "./MotionPrimitives";

interface TeamCardProps {
  group: Group;
  voter: VerifiedVoter | null;
  votingOpen: boolean;
  onSelectVote: (group: Group) => void;
  onRequireVerify: () => void;
}

const ACCENT_GRADIENTS = [
  "from-indigo-500/25 via-violet-500/15 to-cyan-500/20",
  "from-cyan-500/25 via-sky-500/15 to-indigo-500/20",
  "from-violet-500/25 via-fuchsia-500/15 to-indigo-500/20",
  "from-emerald-500/20 via-teal-500/15 to-cyan-500/20",
  "from-amber-500/20 via-orange-500/10 to-rose-500/20",
  "from-blue-500/25 via-indigo-500/15 to-cyan-500/20",
  "from-purple-500/25 via-indigo-500/15 to-emerald-500/20",
] as const;

export function TeamCard({
  group,
  voter,
  votingOpen,
  onSelectVote,
  onRequireVerify,
}: TeamCardProps) {
  const isOwnGroup = Boolean(voter && voter.groupId === group.id);
  const isVotedForThis = Boolean(voter?.alreadyVoted && voter.votedGroupId === group.id);
  const alreadyVotedOther = Boolean(voter?.alreadyVoted && voter.votedGroupId !== group.id);
  const accent = ACCENT_GRADIENTS[(group.sortOrder - 1) % ACCENT_GRADIENTS.length] ?? ACCENT_GRADIENTS[0];

  const cardBorderClass = isOwnGroup
    ? "glass-panel border-amber-400/30 bg-slate-900/50"
    : isVotedForThis
      ? "glass-panel border-emerald-400/45 shadow-lg shadow-emerald-500/10"
      : "glass-panel hover:border-indigo-400/45";

  return (
    <SpotlightCard disabled={isOwnGroup} className={`h-full ${cardBorderClass}`}>
      {/* Subtle luxury header ribbon (zero external images -> zero 404 risk) */}
      <div
        className={`relative border-b border-white/[0.06] bg-gradient-to-r px-5 py-4 ${
          isOwnGroup ? "from-amber-500/12 via-slate-800/40 to-slate-900/40" : accent
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              isOwnGroup
                ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                : "border-white/15 bg-slate-950/60 text-indigo-200"
            }`}
          >
            {isOwnGroup ? (
              <>
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                {group.blockName} · Nhóm của bạn
              </>
            ) : (
              <>
                <Sparkles className="h-3 w-3 shrink-0 text-cyan-300" aria-hidden="true" />
                {group.blockName}
              </>
            )}
          </span>

          {group.voteCount !== null && (
            <span className="rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-1 font-mono text-xs font-semibold text-slate-200">
              {String(group.voteCount).padStart(2, "0")} phiếu
            </span>
          )}
        </div>

        <h3 className="mt-3 text-xl font-bold tracking-tight text-white">
          {group.teamName}
        </h3>
        <p className="mt-1 line-clamp-2 text-sm font-medium text-cyan-200/90">
          {group.topic || "Sản phẩm Web AI Thực Chiến — Đang cập nhật tên đề tài"}
        </p>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          {group.description ? (
            <p className="mb-4 text-sm leading-relaxed text-slate-300">
              {group.description}
            </p>
          ) : (
            <p className="mb-4 text-sm leading-relaxed text-slate-400">
              Trình diễn sản phẩm ứng dụng AI thực chiến của đội {group.teamName} ({group.blockName}).
            </p>
          )}

          {/* Member list */}
          <div className="mb-5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Thành viên ({group.members.length})</span>
            </div>
            <ul className="flex flex-wrap gap-1.5" aria-label={`Thành viên nhóm ${group.teamName}`}>
              {group.members.map((m) => {
                const isSelfMember = Boolean(
                  voter && m.fullName.toLocaleLowerCase("vi-VN") === voter.fullName.toLocaleLowerCase("vi-VN")
                );
                return (
                  <li
                    key={m.id}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                      isSelfMember
                        ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                        : "border-white/[0.08] bg-slate-800/65 text-slate-200"
                    }`}
                  >
                    {m.fullName}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5 pt-1">
          {isOwnGroup ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              data-testid={`vote-btn-${group.id}`}
              className="flex min-h-[46px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-amber-400/25 bg-slate-800/75 px-4 py-2.5 text-sm font-semibold text-amber-200/90"
            >
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              Nhóm của bạn — Không thể tự vote
            </button>
          ) : isVotedForThis ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              data-testid={`vote-btn-${group.id}`}
              className="flex min-h-[46px] w-full cursor-default items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-sm font-semibold text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Đã bình chọn cho nhóm này
            </button>
          ) : alreadyVotedOther ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              data-testid={`vote-btn-${group.id}`}
              className="flex min-h-[46px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/10 bg-slate-800/60 px-4 py-2.5 text-sm font-medium text-slate-400"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Bạn đã sử dụng quyền bình chọn
            </button>
          ) : !votingOpen ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              data-testid={`vote-btn-${group.id}`}
              className="flex min-h-[46px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-950/35 px-4 py-2.5 text-sm font-semibold text-rose-300/90"
            >
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              Cổng bình chọn đã đóng
            </button>
          ) : !voter ? (
            <button
              type="button"
              onClick={onRequireVerify}
              data-testid={`vote-btn-${group.id}`}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-4 py-2.5 text-sm font-semibold text-indigo-100 transition hover:border-indigo-300/60 hover:bg-indigo-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
              Xác thực để bình chọn
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelectVote(group)}
              data-testid={`vote-btn-${group.id}`}
              className="cta-gradient flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
              Bình chọn ngay
            </button>
          )}

          {group.demoUrl ? (
            <a
              href={group.demoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-slate-900/80 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/40 hover:bg-slate-800/90 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:text-sm"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
              Xem Web Demo
            </a>
          ) : (
            <div className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-slate-950/40 px-4 py-2 text-xs font-medium text-slate-400">
              <Globe className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              Link Web Demo chưa cập nhật
            </div>
          )}
        </div>
      </div>
    </SpotlightCard>
  );
}
