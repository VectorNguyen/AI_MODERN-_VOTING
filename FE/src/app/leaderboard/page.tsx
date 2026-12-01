"use client";

import { AlertCircle, Radio, RefreshCw, Trophy } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { LeaderboardPodium } from "@/components/LeaderboardPodium";
import { AnimatedNumber, PageTransition } from "@/components/MotionPrimitives";
import { Navbar } from "@/components/Navbar";
import { api, ApiError } from "@/lib/api";
import { LeaderboardResponseSchema, type LeaderboardResponse } from "@/lib/types";

export default function LeaderboardPage() {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  const loadLeaderboard = useCallback(async () => {
    setError(null);
    try {
      const res = await api.getLeaderboard();
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Không thể tải bảng xếp hạng. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard();

    // Subscribe to Realtime SSE stream
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/leaderboard/stream");
      es.addEventListener("leaderboard", (event) => {
        try {
          const parsed = LeaderboardResponseSchema.safeParse(
            JSON.parse((event as MessageEvent<string>).data)
          );
          if (parsed.success) {
            setData(parsed.data);
            setLoading(false);
            setLiveConnected(true);
          }
        } catch {
          // ignore malformed event frames
        }
      });
      es.onopen = () => setLiveConnected(true);
      es.onerror = () => setLiveConnected(false);
    } catch {
      setLiveConnected(false);
    }

    // Polling refresh every 5s so realtime rankings stay snappy on both SSE and Vercel Serverless
    const poll = setInterval(() => {
      void loadLeaderboard();
    }, 5_000);

    return () => {
      es?.close();
      clearInterval(poll);
    };
  }, [loadLeaderboard]);

  return (
    <div className="min-h-screen">
      <Navbar votingOpen={data?.votingOpen ?? true} hideResults={data?.hideResults} />

      <PageTransition>
        {/* Header */}
        <section className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-200">
              <Trophy className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Bảng Xếp Hạng Gala · Realtime
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              <span className="gradient-text">Bảng Xếp Hạng Bình Chọn Trực Tiếp</span>
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              Tổng hợp tức thì từ các phiếu bầu hợp lệ đã xác thực danh tính sinh viên.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-xs font-medium ${
                liveConnected
                  ? "border-cyan-400/35 bg-cyan-500/10 text-cyan-200"
                  : "border-white/10 bg-slate-900/70 text-slate-400"
              }`}
            >
              <Radio
                className={`h-3.5 w-3.5 ${liveConnected ? "animate-pulse text-cyan-300" : ""}`}
                aria-hidden="true"
              />
              {liveConnected ? "Realtime SSE · Trực tiếp" : "Đang đồng bộ"}
            </span>

            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/12 bg-slate-900/80 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-400/40 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Làm mới
            </button>
          </div>
        </section>

        {/* Summary KPI Bar */}
        {data && (
          <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="glass-panel rounded-2xl p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Tổng phiếu hợp lệ
              </div>
              <div className="mt-1 text-2xl font-extrabold text-white">
                <AnimatedNumber value={data.totalVotes} />{" "}
                <span className="font-mono text-xs font-normal text-slate-400">
                  / {data.totalEligibleVoters}
                </span>
              </div>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Tỷ lệ tham gia
              </div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-300">
                <AnimatedNumber value={data.participationRate} decimals={1} suffix="%" />
              </div>
            </div>
            <div className="glass-panel col-span-2 rounded-2xl p-4 sm:col-span-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Số nhóm tranh tài
              </div>
              <div className="mt-1 text-2xl font-extrabold text-cyan-300">
                <AnimatedNumber value={data.entries.length} />
              </div>
            </div>
          </div>
        )}

        {/* Body States */}
        {loading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="glass-panel rounded-2xl p-6">
                <div className="shimmer-box mb-4 h-6 w-32 rounded-full" />
                <div className="shimmer-box mb-2 h-8 w-44 rounded-lg" />
                <div className="shimmer-box mb-6 h-4 w-full rounded" />
                <div className="shimmer-box h-3 w-full rounded-full" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="glass-panel rounded-2xl border-rose-500/30 p-8 text-center">
            <AlertCircle className="mx-auto mb-3 h-10 w-10 text-rose-400" aria-hidden="true" />
            <p className="text-base font-bold text-white">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadLeaderboard();
              }}
              className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-slate-800 px-4 py-2 text-sm font-semibold text-white"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Thử lại
            </button>
          </div>
        ) : data ? (
          <LeaderboardPodium data={data} />
        ) : null}
      </PageTransition>
    </div>
  );
}
