import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminConsole } from "@/components/AdminConsole";
import { LeaderboardPodium } from "@/components/LeaderboardPodium";
import { TeamCard } from "@/components/TeamCard";
import { VoterVerifyBar } from "@/components/VoterVerifyBar";
import { api } from "@/lib/api";
import type { Group, LeaderboardResponse, VerifiedVoter } from "@/lib/types";

const SAMPLE_GROUP: Group = {
  id: "nhom-1",
  blockName: "Nhóm 1",
  sortOrder: 1,
  teamName: "Anti-Antigravity",
  topic: "Trợ lý học tập AI đa phương thức",
  description: "Hỗ trợ học tập thông minh.",
  demoUrl: "https://anti-antigravity.vercel.app/",
  members: [
    { id: 1, slotLabel: "1", fullName: "Huỳnh Khắc Kiệt", hasMssv: true, isEligibleVoter: true },
    { id: 2, slotLabel: "2", fullName: "Nguyễn Khắc Thành", hasMssv: true, isEligibleVoter: true },
  ],
  voteCount: 5,
};

const SAMPLE_VOTER: VerifiedVoter = {
  ok: true,
  fullName: "Huỳnh Khắc Kiệt",
  mssv: "CE200178",
  mssvMasked: "CE20****78",
  groupId: "nhom-1",
  blockName: "Nhóm 1",
  teamName: "Anti-Antigravity",
  alreadyVoted: false,
  votedGroupId: null,
  votedTeamName: null,
  receiptCode: null,
  votedAt: null,
};

describe("TeamCard anti-cheating UI states", () => {
  it("disables vote button for voter's own team with clear locked label", () => {
    render(
      <TeamCard
        group={SAMPLE_GROUP}
        voter={SAMPLE_VOTER}
        votingOpen={true}
        onSelectVote={vi.fn()}
        onRequireVerify={vi.fn()}
      />
    );
    const btn = screen.getByTestId("vote-btn-nhom-1");
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent(/Nhóm của bạn/i);
  });

  it("enables voting on a different team and triggers callback", () => {
    const onSelectVote = vi.fn();
    const otherGroup: Group = {
      ...SAMPLE_GROUP,
      id: "nhom-2",
      blockName: "Nhóm 2",
      teamName: "VETERAN",
    };
    render(
      <TeamCard
        group={otherGroup}
        voter={SAMPLE_VOTER}
        votingOpen={true}
        onSelectVote={onSelectVote}
        onRequireVerify={vi.fn()}
      />
    );
    const btn = screen.getByTestId("vote-btn-nhom-2");
    expect(btn).not.toBeDisabled();
    fireEvent.click(btn);
    expect(onSelectVote).toHaveBeenCalledWith(otherGroup);
  });

  it("locks voting when voting portal is closed", () => {
    const otherGroup: Group = { ...SAMPLE_GROUP, id: "nhom-2", teamName: "VETERAN" };
    render(
      <TeamCard
        group={otherGroup}
        voter={SAMPLE_VOTER}
        votingOpen={false}
        onSelectVote={vi.fn()}
        onRequireVerify={vi.fn()}
      />
    );
    const btn = screen.getByTestId("vote-btn-nhom-2");
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent(/Cổng bình chọn đã đóng/i);
  });
});

describe("VoterVerifyBar", () => {
  it("shows verified student identity bar with MSSV and group", () => {
    render(
      <VoterVerifyBar
        voter={SAMPLE_VOTER}
        onVerify={vi.fn()}
        onResetVoter={vi.fn()}
      />
    );
    expect(screen.getByText(/Huỳnh Khắc Kiệt/)).toBeInTheDocument();
    expect(screen.getAllByText(/CE200178/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Nhóm 1 \(Anti-Antigravity\)/)).toBeInTheDocument();
  });
});

describe("LeaderboardPodium", () => {
  it("renders Blind Mode suspense view when hideResults is true", () => {
    const blindData: LeaderboardResponse = {
      votingOpen: true,
      hideResults: true,
      totalVotes: 12,
      totalEligibleVoters: 33,
      participationRate: 36.4,
      updatedAt: new Date().toISOString(),
      entries: [],
      recentPublicAudit: [],
    };
    render(<LeaderboardPodium data={blindData} />);
    expect(screen.getByText(/Chế độ Ẩn Kết Quả đang bật/i)).toBeInTheDocument();
  });
});

describe("AdminConsole HTML report controls", () => {
  it("renders both Preview Report and Download HTML Report buttons when authenticated", async () => {
    vi.spyOn(api, "getAdminSession").mockResolvedValue({
      authenticated: true,
      username: "admin",
    });
    vi.spyOn(api, "getAdminOverview").mockResolvedValue({
      settings: {
        votingOpen: true,
        hideResults: false,
        lastSyncedAt: new Date().toISOString(),
        lastSyncWarnings: [],
        updatedAt: new Date().toISOString(),
      },
      stats: {
        totalGroups: 7,
        totalMembers: 34,
        totalEligibleVoters: 33,
        totalVotes: 4,
        participationRate: 12.1,
      },
      groups: [SAMPLE_GROUP],
      leaderboard: {
        votingOpen: true,
        hideResults: false,
        totalVotes: 4,
        totalEligibleVoters: 33,
        participationRate: 12.1,
        updatedAt: new Date().toISOString(),
        entries: [],
        recentPublicAudit: [],
      },
      fraudStats: {
        totalBlocked: 2,
        byErrorCode: {
          VOTER_NOT_FOUND: 1,
          SELF_VOTE_FORBIDDEN: 1,
          ALREADY_VOTED: 0,
          VOTING_CLOSED: 0,
          RATE_LIMITED: 0,
        },
      },
    });
    vi.spyOn(api, "getAdminAuditLogs").mockResolvedValue({
      logs: [],
      fraudStats: {
        totalBlocked: 2,
        byErrorCode: {
          VOTER_NOT_FOUND: 1,
          SELF_VOTE_FORBIDDEN: 1,
          ALREADY_VOTED: 0,
          VOTING_CLOSED: 0,
          RATE_LIMITED: 0,
        },
      },
    });

    render(<AdminConsole />);
    await waitFor(() => {
      expect(screen.getByTestId("admin-preview-html")).toBeInTheDocument();
    });

    const previewLink = screen.getByTestId("admin-preview-html");
    const downloadLink = screen.getByTestId("admin-export-html");
    expect(previewLink).toHaveAttribute("href", "/api/admin/report.html?preview=1");
    expect(previewLink).toHaveAttribute("target", "_blank");
    expect(downloadLink).toHaveAttribute("href", "/api/admin/report.html");
  });
});
