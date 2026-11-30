"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  Lock,
  LogOut,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { AdminAuditLog, AdminOverview, FraudStats } from "@/lib/types";
import { AnimatedNumber } from "./MotionPrimitives";

interface GroupDraft {
  topic: string;
  demoUrl: string;
  description: string;
}

export function AdminConsole() {
  const [authLoading, setAuthLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState<string>("");

  // Login state
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Dashboard state
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [fraudStats, setFraudStats] = useState<FraudStats | null>(null);
  const [auditFilter, setAuditFilter] = useState<"ALL" | "SUCCESS" | "REJECTED">("ALL");
  const [drafts, setDrafts] = useState<Record<string, GroupDraft>>({});
  const [savingGroupId, setSavingGroupId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [updatingSetting, setUpdatingSetting] = useState(false);

  const loadDashboard = useCallback(async (filter: "ALL" | "SUCCESS" | "REJECTED") => {
    const [ov, logsRes] = await Promise.all([
      api.getAdminOverview(),
      api.getAdminAuditLogs({
        outcome: filter === "ALL" ? undefined : filter,
        limit: 150,
      }),
    ]);
    setOverview(ov);
    setAuditLogs(logsRes.logs);
    setFraudStats(logsRes.fraudStats);
    const nextDrafts: Record<string, GroupDraft> = {};
    for (const g of ov.groups) {
      nextDrafts[g.id] = {
        topic: g.topic,
        demoUrl: g.demoUrl,
        description: g.description,
      };
    }
    setDrafts(nextDrafts);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await api.getAdminSession();
        if (!active) return;
        if (session.authenticated) {
          setAuthenticated(true);
          setAdminUser(session.username ?? "admin");
          await loadDashboard("ALL");
        }
      } catch {
        // stay unauthenticated
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await api.adminLogin(username, password);
      if (res.authenticated) {
        setAuthenticated(true);
        setAdminUser(res.username ?? username);
        setPassword("");
        await loadDashboard(auditFilter);
        toast.success("Đăng nhập quản trị thành công (HttpOnly Cookie)");
      }
    } catch (err) {
      setLoginError(err instanceof ApiError ? err.message : "Đăng nhập thất bại.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await api.adminLogout();
    setAuthenticated(false);
    setOverview(null);
    setAuditLogs([]);
    toast.info("Đã đăng xuất phiên quản trị.");
  };

  const handleToggleSetting = async (patch: { votingOpen?: boolean; hideResults?: boolean }) => {
    setUpdatingSetting(true);
    try {
      await api.adminUpdateSettings(patch);
      await loadDashboard(auditFilter);
      toast.success("Đã cập nhật cấu hình cổng bình chọn.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Không thể cập nhật cấu hình.");
    } finally {
      setUpdatingSetting(false);
    }
  };

  const handleSyncSheet = async () => {
    setSyncing(true);
    try {
      const summary = await api.adminSyncSheet();
      await loadDashboard(auditFilter);
      toast.success(
        `Đồng bộ thành công: ${summary.groupCount} nhóm · ${summary.totalEligibleVoters}/${summary.totalMembers} cử tri hợp lệ`
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Đồng bộ Google Sheet thất bại.");
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveGroup = async (groupId: string) => {
    const draft = drafts[groupId];
    if (!draft) return;
    setSavingGroupId(groupId);
    try {
      await api.adminUpdateGroup(groupId, draft);
      await loadDashboard(auditFilter);
      toast.success("Đã lưu thông tin sản phẩm & Link Web Demo.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Không thể lưu thông tin nhóm.");
    } finally {
      setSavingGroupId(null);
    }
  };

  const handleFilterChange = async (next: "ALL" | "SUCCESS" | "REJECTED") => {
    setAuditFilter(next);
    try {
      const res = await api.getAdminAuditLogs({
        outcome: next === "ALL" ? undefined : next,
        limit: 150,
      });
      setAuditLogs(res.logs);
      setFraudStats(res.fraudStats);
    } catch {
      toast.error("Không thể tải lại Audit Log.");
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-md py-16">
        <div className="glass-panel rounded-2xl p-8">
          <div className="shimmer-box mx-auto mb-4 h-12 w-12 rounded-xl" />
          <div className="shimmer-box mx-auto mb-6 h-6 w-48 rounded" />
          <div className="space-y-3">
            <div className="shimmer-box h-11 w-full rounded-xl" />
            <div className="shimmer-box h-11 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <section
        aria-labelledby="admin-login-heading"
        className="mx-auto max-w-md py-10 sm:py-16"
      >
        <div className="glass-panel-elevated rounded-2xl border-indigo-400/25 p-6 sm:p-8">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 id="admin-login-heading" className="text-2xl font-bold text-white">
              Đăng Nhập Quản Trị
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Phiên bảo mật bằng Cookie HttpOnly · Dành riêng cho Ban tổ chức
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="admin-username"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Tài khoản quản trị
              </label>
              <input
                id="admin-username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-white/12 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Mật khẩu
              </label>
              <input
                id="admin-password"
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="Nhập mật khẩu quản trị"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-white/12 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            {loginError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-sm text-rose-200"
              >
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              data-testid="admin-login-submit"
              className="cta-gradient min-h-[46px] w-full rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition disabled:opacity-60"
            >
              {loginLoading ? "Đang xác thực..." : "Đăng nhập vào /admin"}
            </button>
          </form>
        </div>
      </section>
    );
  }

  const settings = overview?.settings;
  const stats = overview?.stats;

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Phiên Admin ({adminUser}) · HttpOnly Cookie Secured
          </div>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Trung Tâm Điều Hành &amp; Giám Sát Bình Chọn
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Kiểm soát mở/đóng cổng, đồng bộ Google Sheet, gắn Link Web Demo và giám sát Audit Log
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleSyncSheet()}
            disabled={syncing}
            data-testid="admin-sync-btn"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-slate-800/80 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-cyan-400/45 hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 text-cyan-300 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
            {syncing ? "Đang đồng bộ..." : "Đồng bộ Google Sheet"}
          </button>

          <a
            href="/api/admin/report.html?preview=1"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="admin-preview-html"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-4 py-2 text-sm font-semibold text-indigo-100 transition hover:border-indigo-300/60 hover:bg-indigo-500/25"
          >
            <Eye className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            Xem trước Báo cáo
          </a>

          <a
            href="/api/admin/report.html"
            data-testid="admin-export-html"
            className="cta-gradient inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition"
          >
            <FileCode2 className="h-4 w-4" aria-hidden="true" />
            Tải xuống Báo cáo HTML
          </a>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/12 bg-slate-900/70 px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:border-rose-400/40 hover:text-rose-200"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Đăng xuất
          </button>
        </div>
      </div>

      {/* Control Center Cards (Clean stacked layout -> zero line-wrap cramping) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Toggle 1: Voting Open / Closed */}
        <div className="glass-panel flex flex-col justify-between gap-3 rounded-2xl p-5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Cổng bình chọn
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-lg font-bold whitespace-nowrap text-white">
                {settings?.votingOpen ? "Đang mở" : "Đã đóng"}
              </span>
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  settings?.votingOpen ? "bg-emerald-400" : "bg-rose-400"
                }`}
              />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {settings?.votingOpen
                ? "Sinh viên có thể bỏ phiếu"
                : "Mọi yêu cầu vote bị chặn 403"}
            </p>
          </div>
          <button
            type="button"
            disabled={updatingSetting || !settings}
            onClick={() => void handleToggleSetting({ votingOpen: !settings?.votingOpen })}
            data-testid="toggle-voting-open"
            className={`inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              settings?.votingOpen
                ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                : "border-rose-400/40 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
            }`}
          >
            {settings?.votingOpen ? (
              <>
                <Unlock className="h-4 w-4" aria-hidden="true" />
                Đóng cổng bình chọn
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" aria-hidden="true" />
                Mở cổng bình chọn
              </>
            )}
          </button>
        </div>

        {/* Toggle 2: Blind Mode */}
        <div className="glass-panel flex flex-col justify-between gap-3 rounded-2xl p-5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Hiển thị kết quả
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-lg font-bold whitespace-nowrap text-white">
                {settings?.hideResults ? "Đang ẩn (Blind)" : "Đang công khai"}
              </span>
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  settings?.hideResults ? "bg-amber-400" : "bg-cyan-400"
                }`}
              />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {settings?.hideResults
                ? "Ẩn số phiếu ở tầng API"
                : "Bảng xếp hạng hiển thị realtime"}
            </p>
          </div>
          <button
            type="button"
            disabled={updatingSetting || !settings}
            onClick={() => void handleToggleSetting({ hideResults: !settings?.hideResults })}
            data-testid="toggle-hide-results"
            className={`inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              settings?.hideResults
                ? "border-amber-400/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                : "border-indigo-400/40 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30"
            }`}
          >
            {settings?.hideResults ? (
              <>
                <Eye className="h-4 w-4" aria-hidden="true" />
                Công bố kết quả
              </>
            ) : (
              <>
                <EyeOff className="h-4 w-4" aria-hidden="true" />
                Bật chế độ ẩn kết quả
              </>
            )}
          </button>
        </div>

        {/* KPI: Votes */}
        <div className="glass-panel rounded-2xl p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Tổng phiếu hợp lệ
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-cyan-300">
            <AnimatedNumber value={stats?.totalVotes ?? 0} />{" "}
            <span className="font-mono text-sm font-normal text-slate-400">
              / {stats?.totalEligibleVoters ?? 0} cử tri
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Tỷ lệ tham gia:{" "}
            <span className="font-mono font-semibold text-emerald-300">
              {(stats?.participationRate ?? 0).toFixed(1)}%
            </span>
          </p>
        </div>

        {/* KPI: Blocked Fraud */}
        <div className="glass-panel rounded-2xl p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Nỗ lực gian lận bị chặn
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-rose-300">
            <AnimatedNumber value={fraudStats?.totalBlocked ?? 0} />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Đồng bộ Sheet:{" "}
            <span className="font-mono text-slate-300">
              {settings?.lastSyncedAt
                ? new Date(settings.lastSyncedAt).toLocaleTimeString("vi-VN", {
                    hour12: false,
                  })
                : "Chưa đồng bộ"}
            </span>
          </p>
        </div>
      </div>

      {/* Sync Warnings Banner (e.g., Row 15 missing MSSV) */}
      {settings && settings.lastSyncWarnings.length > 0 && (
        <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
            <div className="space-y-1 text-sm text-amber-100">
              <div className="font-bold">
                Cảnh báo dữ liệu Google Sheet ({settings.lastSyncWarnings.length})
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-200/90 sm:text-sm">
                {settings.lastSyncWarnings.map((w, idx) => (
                  <li key={idx}>{w.message}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Group Demo URL & Topic Editor Table */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white">
              Quản Lý Link Web Demo &amp; Đề Tài Các Nhóm
            </h2>
            <p className="text-xs text-slate-400">
              Mọi chỉnh sửa tại đây được bảo toàn nguyên vẹn khi bấm Đồng bộ lại Google Sheet
            </p>
          </div>
          <span className="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 font-mono text-xs font-semibold text-indigo-200">
            {overview?.groups.length ?? 0} nhóm chính thức
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-3 font-semibold">Nhóm</th>
                <th className="px-3 py-3 font-semibold">Đề tài</th>
                <th className="px-3 py-3 font-semibold">Link Web Demo (https://)</th>
                <th className="px-3 py-3 text-right font-semibold">Phiếu</th>
                <th className="py-3 pl-3 text-right font-semibold">Lưu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {(overview?.groups ?? []).map((g) => {
                const draft = drafts[g.id] ?? {
                  topic: g.topic,
                  demoUrl: g.demoUrl,
                  description: g.description,
                };
                return (
                  <tr key={g.id} className="align-middle">
                    <td className="py-3.5 pr-3">
                      <div className="font-bold text-white">{g.teamName}</div>
                      <div className="text-xs text-slate-400">
                        {g.blockName} · {g.members.length} TV
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <input
                        type="text"
                        aria-label={`Đề tài của ${g.teamName}`}
                        placeholder="Nhập tên đề tài..."
                        value={draft.topic}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [g.id]: { ...draft, topic: e.target.value },
                          }))
                        }
                        className="min-h-[40px] w-full min-w-[200px] rounded-lg border border-white/12 bg-slate-950/75 px-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-3.5">
                      <input
                        type="url"
                        aria-label={`Link Web Demo của ${g.teamName}`}
                        placeholder="https://ten-nhom.vercel.app"
                        value={draft.demoUrl}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [g.id]: { ...draft, demoUrl: e.target.value },
                          }))
                        }
                        className="min-h-[40px] w-full min-w-[240px] rounded-lg border border-white/12 bg-slate-950/75 px-3 py-1.5 font-mono text-xs text-cyan-200 placeholder:font-sans placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono font-bold text-white">
                      {g.voteCount ?? 0}
                    </td>
                    <td className="py-3.5 pl-3 text-right">
                      <button
                        type="button"
                        disabled={savingGroupId === g.id}
                        onClick={() => void handleSaveGroup(g.id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        {savingGroupId === g.id ? "Đang lưu" : "Lưu"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom 2-col: Anti-Cheating Fraud Breakdown + Full Audit Log */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Fraud Breakdown */}
        <section className="glass-panel rounded-2xl p-5 lg:col-span-4">
          <div className="mb-4 flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-rose-400" aria-hidden="true" />
            <h2 className="text-base font-bold text-white">Thống Kê Gian Lận Bị Chặn</h2>
          </div>

          <div className="space-y-3">
            {[
              {
                label: "Tự vote nhóm mình",
                code: "SELF_VOTE_FORBIDDEN",
                count: fraudStats?.byErrorCode.SELF_VOTE_FORBIDDEN ?? 0,
                color: "text-rose-300 border-rose-500/25 bg-rose-500/10",
              },
              {
                label: "Vote trùng / Race-condition",
                code: "ALREADY_VOTED",
                count: fraudStats?.byErrorCode.ALREADY_VOTED ?? 0,
                color: "text-amber-300 border-amber-500/25 bg-amber-500/10",
              },
              {
                label: "Sai cặp Họ tên / MSSV",
                code: "VOTER_NOT_FOUND",
                count: fraudStats?.byErrorCode.VOTER_NOT_FOUND ?? 0,
                color: "text-indigo-300 border-indigo-500/25 bg-indigo-500/10",
              },
              {
                label: "Rate Limit / Cổng đóng",
                code: "RATE_LIMITED + VOTING_CLOSED",
                count:
                  (fraudStats?.byErrorCode.RATE_LIMITED ?? 0) +
                  (fraudStats?.byErrorCode.VOTING_CLOSED ?? 0),
                color: "text-cyan-300 border-cyan-500/25 bg-cyan-500/10",
              },
            ].map((item) => (
              <div
                key={item.code}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-slate-950/60 p-3.5"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white">{item.label}</div>
                  <div className="truncate font-mono text-[11px] text-slate-400">{item.code}</div>
                </div>
                <span
                  className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-base font-bold ${item.color}`}
                >
                  {String(item.count).padStart(2, "0")}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Full Audit Log */}
        <section className="glass-panel rounded-2xl p-5 lg:col-span-8">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Bảng Audit Log Hệ Thống</h2>
              <p className="text-xs text-slate-400">
                Ghi nhận đầy đủ mọi lượt bình chọn hợp lệ và nỗ lực gian lận
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["ALL", "SUCCESS", "REJECTED"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => void handleFilterChange(tab)}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    auditFilter === tab
                      ? "bg-indigo-500/25 text-white ring-1 ring-indigo-400/45"
                      : "bg-slate-900/70 text-slate-400 hover:text-white"
                  }`}
                >
                  {tab === "ALL" ? "Tất cả" : tab === "SUCCESS" ? "Hợp lệ" : "Bị chặn"}
                </button>
              ))}
              <a
                href="/api/admin/report.html"
                download="ai-thuc-chien-voting-report.html"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/12 bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:border-cyan-400/40"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                HTML
              </a>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3 font-semibold">Thời gian</th>
                  <th className="px-3 py-2.5 font-semibold">MSSV / Cử tri</th>
                  <th className="px-3 py-2.5 font-semibold">Nhóm đích</th>
                  <th className="py-2.5 pl-3 font-semibold">Kết quả</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Chưa có nhật ký nào khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="align-middle">
                      <td className="whitespace-nowrap py-3 pr-3 font-mono text-xs text-slate-300">
                        {new Date(log.createdAt).toLocaleTimeString("vi-VN", {
                          hour12: false,
                        })}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono text-xs font-semibold text-white">
                          {log.mssvRaw || log.mssvMasked || "—"}
                        </div>
                        {log.fullNameInput && (
                          <div className="max-w-[180px] truncate text-xs text-slate-400">
                            {log.fullNameInput}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-200">
                        {log.targetTeamName ?? "—"}
                      </td>
                      <td className="whitespace-nowrap py-3 pl-3">
                        {log.outcome === "SUCCESS" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                            HỢP LỆ{log.receiptCode ? ` · ${log.receiptCode}` : ""}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-300">
                            BỊ CHẶN · {log.errorCode || "REJECTED"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
