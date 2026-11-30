"use client";

import { AlertCircle, CheckCircle2, RefreshCw, ShieldCheck, UserCheck } from "lucide-react";
import { useState, type FormEvent, type RefObject } from "react";
import { ApiError } from "@/lib/api";
import type { VerifiedVoter } from "@/lib/types";

interface VoterVerifyBarProps {
  voter: VerifiedVoter | null;
  onVerify: (fullName: string, mssv: string) => Promise<void>;
  onResetVoter: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}

export function VoterVerifyBar({
  voter,
  onVerify,
  onResetVoter,
  inputRef,
}: VoterVerifyBarProps) {
  const [fullName, setFullName] = useState("");
  const [mssv, setMssv] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedMssv = mssv.trim();
    if (!trimmedName || !trimmedMssv) {
      setErrorMsg("Vui lòng nhập đầy đủ Họ và tên (có dấu) và MSSV của bạn.");
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onVerify(trimmedName, trimmedMssv);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Không thể kết nối máy chủ xác thực. Vui lòng thử lại.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (voter) {
    return (
      <section
        aria-label="Thông tin sinh viên đã xác thực"
        className="glass-panel-elevated rounded-2xl border-emerald-500/25 p-4 sm:p-5"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Cử tri đã xác thực
                </span>
                <span className="rounded-md border border-cyan-400/25 bg-cyan-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-200">
                  {voter.mssv}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-100 sm:text-base">
                Xin chào <strong className="font-bold text-white">{voter.fullName}</strong>{" "}
                <span className="text-slate-400">·</span>{" "}
                <span className="font-mono text-indigo-300">{voter.mssv}</span>{" "}
                <span className="text-slate-400">·</span> Thuộc{" "}
                <strong className="font-semibold text-indigo-200">
                  {voter.blockName} ({voter.teamName})
                </strong>
              </p>
              {voter.alreadyVoted ? (
                <p className="text-xs text-emerald-300 sm:text-sm">
                  Bạn đã hoàn tất bình chọn cho{" "}
                  <strong>{voter.votedTeamName ?? "nhóm đã chọn"}</strong>
                  {voter.receiptCode ? (
                    <>
                      {" "}
                      · Mã biên nhận:{" "}
                      <span className="font-mono font-semibold text-cyan-300">
                        {voter.receiptCode}
                      </span>
                    </>
                  ) : null}
                </p>
              ) : (
                <p className="text-xs text-slate-300">
                  Quy chế: Mỗi sinh viên chỉ có <strong>1 phiếu duy nhất</strong> và{" "}
                  <span className="text-amber-300">không thể tự bầu cho nhóm của mình</span>.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              onResetVoter();
            }}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-800/80 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/25 hover:bg-slate-700/80 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:text-sm"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Đổi cử tri
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Thanh xác thực sinh viên"
      className="glass-panel-elevated rounded-2xl p-4 sm:p-6"
    >
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <UserCheck className="h-5 w-5 text-indigo-400" aria-hidden="true" />
          <h2 className="text-base font-bold text-white sm:text-lg">
            Xác thực sinh viên trước khi bình chọn
          </h2>
        </div>
        <p className="text-xs text-slate-400">
          Nhập đúng Họ và tên có dấu + MSSV theo bảng đăng ký lớp
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-5">
          <label
            htmlFor="voter-fullname"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            Họ và tên sinh viên
          </label>
          <input
            ref={inputRef}
            id="voter-fullname"
            name="fullName"
            type="text"
            autoComplete="name"
            placeholder="Ví dụ: Huỳnh Khắc Kiệt"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-white/12 bg-slate-950/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor="voter-mssv"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            Mã số sinh viên (MSSV)
          </label>
          <input
            id="voter-mssv"
            name="mssv"
            type="text"
            autoComplete="off"
            placeholder="Ví dụ: CE200178"
            value={mssv}
            onChange={(e) => setMssv(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-white/12 bg-slate-950/75 px-3.5 py-2.5 font-mono text-sm uppercase text-white placeholder:font-sans placeholder:normal-case placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>

        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={submitting}
            className="cta-gradient flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {submitting ? "Đang kiểm tra..." : "Xác thực ngay"}
          </button>
        </div>
      </form>

      {errorMsg && (
        <div
          role="alert"
          data-testid="verify-error-alert"
          className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-sm text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}
    </section>
  );
}
