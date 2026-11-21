import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { axe } from "vitest-axe";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "../../messages/en.json";
import { SessionProvider } from "@/lib/auth/session-context";
import { resetDemoData, validateStatusTransition } from "@/lib/api/mock/store";
import { mockApiClient } from "@/lib/api/mock/client";
import { DashboardQueueCards } from "@/components/editor/DashboardQueueCards";
import { StatusBarChart } from "@/components/editor/StatusBarChart";
import { UsersTable } from "@/components/admin/UsersTable";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import type {
  EditorDashboardStats,
  Submission,
  SubmissionStatus,
  User,
  AuditEntry,
} from "@/lib/domain/types";

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <SessionProvider>{ui}</SessionProvider>
    </NextIntlClientProvider>
  );
}

describe("Part F3: Editor Portal, Admin Portal & Workflow Rules", () => {
  beforeEach(() => {
    resetDemoData();
  });

  /* ─────────────────────────────────────────────────────────────────────────────
     1. STATE MACHINE & WORKFLOW RULES
  ────────────────────────────────────────────────────────────────────────────── */
  describe("State Machine Transition Rules", () => {
    const baseSub: Submission = {
      id: "sub-sm-test",
      authorId: "usr-author-01",
      status: "submitted",
      manuscriptLanguage: "en",
      title: { en: "State Machine Submission" },
      abstract: {},
      keywords: {},
      authors: [{ fullName: "Author", affiliations: [] }],
      currentRound: 1,
      extractionStatus: "not_started",
      createdAt: new Date().toISOString(),
      versions: [
        {
          round: 1,
          hasManuscript: true,
          hasBlindCopy: true,
          blindCopyVerified: false,
        },
      ],
    };

    it("prevents moving to in_review if blind copy is not verified", () => {
      expect(() => validateStatusTransition(baseSub, "in_review")).toThrowError(
        /verified blind copy/i
      );
    });

    it("allows moving to in_review once blind copy is verified", () => {
      const verifiedSub: Submission = {
        ...baseSub,
        versions: [
          {
            round: 1,
            hasManuscript: true,
            hasBlindCopy: true,
            blindCopyVerified: true,
          },
        ],
      };
      expect(() => validateStatusTransition(verifiedSub, "in_review")).not.toThrow();
    });

    it("allows desk rejection directly from submitted to rejected", async () => {
      await mockApiClient.signIn({ persona: "editor" });
      const deskRejected = await mockApiClient.deskReject(
        "sub-submitted-unverified",
        "Out of journal scope."
      );
      expect(deskRejected.status).toBe("rejected");
    });

    it("forbids accepted to published directly via validateStatusTransition (must go through issue publish)", () => {
      const acceptedSub: Submission = {
        ...baseSub,
        status: "accepted",
      };
      expect(() => validateStatusTransition(acceptedSub, "published")).toThrowError(
        /invalid transition/i
      );
    });

    it("allows accepted to rejected for editorial corrections", () => {
      const acceptedSub: Submission = {
        ...baseSub,
        status: "accepted",
      };
      expect(() => validateStatusTransition(acceptedSub, "rejected")).not.toThrow();
    });
  });

  /* ─────────────────────────────────────────────────────────────────────────────
     2. CONFLICT OF INTEREST (COI) GUARDS
  ────────────────────────────────────────────────────────────────────────────── */
  describe("Conflict of Interest Guards", () => {
    it("prevents an editor from verifying blind copy of their own submission", async () => {
      await mockApiClient.signIn({ persona: "editor" });
      // sub-coi-editor has authorId: "usr-editor-01"
      await expect(
        mockApiClient.verifyBlindCopy("sub-coi-editor", 1)
      ).rejects.toThrowError(/conflict of interest/i);
    });

    it("prevents an editor from deciding on their own submission", async () => {
      await mockApiClient.signIn({ persona: "editor" });
      await expect(
        mockApiClient.decide("sub-coi-editor", "accepted", "Accepting my own paper")
      ).rejects.toThrowError(/conflict of interest/i);
    });

    it("prevents an editor from assigning reviewers to their own submission", async () => {
      await mockApiClient.signIn({ persona: "editor" });
      await expect(
        mockApiClient.assignReviewer("sub-coi-editor", 1, "usr-rev-01")
      ).rejects.toThrowError(/conflict of interest/i);
    });

    it("prevents assigning an author as reviewer to their own submission", async () => {
      await mockApiClient.signIn({ persona: "editor" });
      // Harriet Vance is author of sub-submitted-verified
      await expect(
        mockApiClient.assignReviewer("sub-submitted-verified", 1, "usr-author-01")
      ).rejects.toThrowError(/author cannot be assigned/i);
    });

    it("prevents duplicate active reviewer assignment in the same round", async () => {
      await mockApiClient.signIn({ persona: "editor" });
      // In seed, usr-rev-01 is accepted for sub-in-review-01
      await expect(
        mockApiClient.assignReviewer("sub-in-review-01", 1, "usr-rev-01")
      ).rejects.toThrowError(/already assigned/i);
    });
  });

  /* ─────────────────────────────────────────────────────────────────────────────
     3. ISSUE BUILDER & PUBLISHING WORKFLOW
  ────────────────────────────────────────────────────────────────────────────── */
  describe("Issue Builder & Publishing Workflow", () => {
    it("creates an issue, adds accepted articles, and publishes with DOIs", async () => {
      await mockApiClient.signIn({ persona: "editor" });

      // 1. Create a draft issue
      const issue = await mockApiClient.createIssue({
        volume: 15,
        number: 2,
        year: 2026,
        title: { en: "Special Issue on Open Scholarship" },
      });
      expect(issue.id).toBeDefined();
      expect(issue.status).toBe("draft");

      // 2. Add accepted submission
      await mockApiClient.addToIssue(issue.id, "sub-accepted-01");
      const subs = await mockApiClient.listEditorSubmissions();
      const added = subs.find((s) => s.id === "sub-accepted-01");
      expect(added?.issueId).toBe(issue.id);

      // 3. Reorder issue articles
      await mockApiClient.reorderIssue(issue.id, ["sub-accepted-01"]);

      // 4. Publish issue
      const published = await mockApiClient.publishIssue(issue.id);
      expect(published.status).toBe("published");
      expect(published.publishedAt).toBeDefined();

      // 5. Verify published articles have DOIs and appear in public catalog
      const articles = await mockApiClient.listArticles();
      const publishedArticle = articles.find((a) => a.submissionId === "sub-accepted-01");
      expect(publishedArticle).toBeDefined();
      expect(publishedArticle?.doi).toContain("10.5555/");
    });
  });

  /* ─────────────────────────────────────────────────────────────────────────────
     4. ADMIN GOVERNANCE & AUDIT LOGGING
  ────────────────────────────────────────────────────────────────────────────── */
  describe("Admin Governance & Audit Logging", () => {
    it("updates user role and records an immutable audit entry", async () => {
      await mockApiClient.signIn({ persona: "admin" });

      const updatedUser = await mockApiClient.setUserRole(
        "usr-rev-01",
        "editor"
      );
      expect(updatedUser.role).toBe("editor");

      const auditLogs = await mockApiClient.getAuditLog({ action: "role_changed" });
      expect(auditLogs.length).toBeGreaterThan(0);
      expect(auditLogs[0].targetId).toBe("usr-rev-01");
    });

    it("deactivates and reactivates a user with audit tracking", async () => {
      await mockApiClient.signIn({ persona: "admin" });

      await mockApiClient.deactivateUser("usr-author-01");
      let users = await mockApiClient.listUsers();
      let author = users.find((u) => u.id === "usr-author-01");
      expect(author?.status).toBe("deactivated");

      await mockApiClient.reactivateUser("usr-author-01");
      users = await mockApiClient.listUsers();
      author = users.find((u) => u.id === "usr-author-01");
      expect(author?.status).toBe("active");

      const deactLogs = await mockApiClient.getAuditLog({ action: "user_deactivated" });
      expect(deactLogs.length).toBeGreaterThan(0);
    });

    it("updates journal settings and persists changes", async () => {
      await mockApiClient.signIn({ persona: "admin" });

      const updatedSettings = await mockApiClient.updateSettings({
        defaultRoundDurationDays: 28,
        requiredReviewsPerRound: 3,
      });
      expect(updatedSettings.defaultRoundDurationDays).toBe(28);
      expect(updatedSettings.requiredReviewsPerRound).toBe(3);

      const fetched = await mockApiClient.getSettings();
      expect(fetched.defaultRoundDurationDays).toBe(28);
    });
  });

  /* ─────────────────────────────────────────────────────────────────────────────
     5. ACCESSIBILITY (vitest-axe)
  ────────────────────────────────────────────────────────────────────────────── */
  describe("Accessibility (vitest-axe)", () => {
    it("DashboardQueueCards renders with no accessibility violations", async () => {
      const stats: EditorDashboardStats = {
        totalSubmissions: 12,
        awaitingBlindCopy: 2,
        readyToStartReview: 2,
        inReview: 4,
        awaitingDecision: 2,
        accepted: 2,
        revisionsRequested: 1,
        medianDaysToDecision: 18,
        byStatus: {
          draft: 1,
          submitted: 4,
          in_review: 4,
          revisions_requested: 1,
          accepted: 2,
          published: 5,
          rejected: 1,
        },
      };

      const { container } = renderWithProviders(<DashboardQueueCards stats={stats} />);
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("StatusBarChart renders accessible SVG/CSS with text alternative", async () => {
      const byStatus: Record<SubmissionStatus, number> = {
        draft: 0,
        submitted: 4,
        in_review: 4,
        revisions_requested: 1,
        accepted: 2,
        published: 5,
        rejected: 1,
      };

      const { container } = renderWithProviders(<StatusBarChart byStatus={byStatus} />);
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("UsersTable renders accessible tabular data with no violations", async () => {
      const mockUsers: User[] = [
        {
          id: "u-1",
          fullName: "Salma Bennani",
          email: "salma@example.org",
          role: "editor",
          preferredLocale: "fr",
        },
        {
          id: "u-2",
          fullName: "James Ward",
          email: "james@example.org",
          role: "author",
          preferredLocale: "en",
        },
      ];

      const { container } = renderWithProviders(
        <UsersTable initialUsers={mockUsers} />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("AuditLogTable renders accessible table with no violations", async () => {
      const mockLogs: AuditEntry[] = [
        {
          id: "aud-1",
          at: new Date().toISOString(),
          actorId: "usr-admin-01",
          actorName: "Tariq Al-Mansoor",
          action: "role_changed",
          target: "user",
          targetId: "usr-rev-01",
          details: "Changed role to editor",
        },
      ];

      const { container } = renderWithProviders(<AuditLogTable entries={mockLogs} />);
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });
  });
});
