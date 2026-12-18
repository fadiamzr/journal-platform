import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "../../messages/en.json";
import type { Role, User } from "@/lib/domain/types";

// Live mode must be set before any module reads it (lib/api picks its client at import time).
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_MODE = "live";
});

// Router hooks need a mounted app router; stub them (Link keeps working as in other tests).
vi.mock("@/i18n/routing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/i18n/routing")>();
  return {
    ...actual,
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
    usePathname: () => "/portal",
  };
});

// Controllable session: no Supabase client is ever created in these tests.
const session = vi.hoisted(() => ({
  value: {
    user: null as unknown,
    isLoading: false,
    liveConfigMissing: false,
    signIn: async () => ({}),
    register: async () => ({}),
    signOut: async () => {},
    switchPersona: async () => ({}),
    refreshSession: async () => {},
  },
}));

vi.mock("@/lib/auth/session-context", () => ({
  useSession: () => session.value,
  SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { api, isLiveMode } from "@/lib/api";
import { ComingSoon } from "@/components/portal/ComingSoon";
import { ComingSoonLive } from "@/components/portal/ComingSoonLive";
import { AccountNotReady } from "@/components/portal/AccountNotReady";
import { LiveConfigError } from "@/components/auth/LiveConfigError";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { LiveGate } from "@/components/portal/LiveGate";
import { PipelineCard } from "@/components/editor/PipelineCard";
import ResetPasswordPage from "@/app/[locale]/(auth)/reset-password/page";
import AdminOverviewPage from "@/app/[locale]/admin/page";
import AdminUsersPage from "@/app/[locale]/admin/users/page";
import AdminSettingsPage from "@/app/[locale]/admin/settings/page";
import AdminAuditPage from "@/app/[locale]/admin/audit/page";
import EditorIssuesPage from "@/app/[locale]/editor/issues/page";
import EditorIssueDetailPage from "@/app/[locale]/editor/issues/[id]/page";
import EditorReviewersPage from "@/app/[locale]/editor/reviewers/page";
import ReviewWorkspacePage from "@/app/[locale]/reviewer/[assignmentId]/page";
import ReviewerProfilePage from "@/app/[locale]/reviewer/profile/page";
import AuthorProfilePage from "@/app/[locale]/author/profile/page";

const portal = enMessages.portal as unknown as Record<string, string>;
const COMING_SOON_LIVE_TITLE = portal.comingSoonLiveTitle;

function makeUser(role: Role | null): User {
  return {
    id: "33333333-3333-3333-3333-333333333333",
    email: "someone@example.org",
    fullName: "Someone",
    role,
    preferredLocale: "en",
  } as User;
}

function renderUi(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {ui}
    </NextIntlClientProvider>
  );
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  session.value.user = makeUser("admin");
  session.value.isLoading = false;
  session.value.liveConfigMissing = false;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Live mode: Package 1-4 pages load real data instead of ComingSoonLive", () => {
  it("runs in live mode", () => {
    expect(isLiveMode()).toBe(true);
  });

  // A params promise React.use() can read synchronously (already fulfilled).
  const idParams = () => {
    const value = { id: "x", assignmentId: "x", locale: "en" };
    return Object.assign(Promise.resolve(value), { status: "fulfilled", value });
  };

  // [path, page, role, API method the page must call to load its data (null: session only)]
  const cases: Array<[string, () => React.ReactElement, Role, string | null]> = [
    ["/admin", () => <AdminOverviewPage />, "admin", "getAdminStats"],
    ["/admin/users", () => <AdminUsersPage />, "admin", "listUsers"],
    ["/admin/settings", () => <AdminSettingsPage />, "admin", "getSettings"],
    ["/admin/audit", () => <AdminAuditPage />, "admin", "getAuditLog"],
    ["/editor/issues", () => <EditorIssuesPage />, "editor", "listIssuesAdmin"],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ["/editor/issues/[id]", () => <EditorIssueDetailPage params={idParams() as any} />, "editor", "listIssuesAdmin"],
    ["/editor/reviewers", () => <EditorReviewersPage />, "editor", "listReviewerCandidates"],
    // Any user may be invited as a reviewer: an author reaches the review workspace.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ["/reviewer/[assignmentId]", () => <ReviewWorkspacePage params={idParams() as any} />, "author", "getAssignment"],
    ["/reviewer/profile", () => <ReviewerProfilePage />, "editor", null],
    ["/author/profile", () => <AuthorProfilePage />, "author", null],
  ];

  it.each(cases)("%s", async (_path, page, role, primary) => {
    session.value.user = makeUser(role);
    const defaults: Record<string, unknown> = {
      getAdminStats: {
        totalUsers: 0,
        totalSubmissions: 0,
        totalArticles: 0,
        totalIssues: 0,
        usersThisMonth: 0,
        submissionsThisMonth: 0,
      },
      getAuditLog: [],
      listUsers: [],
      getSettings: {
        journalName: "J",
        issnPrint: "",
        issnOnline: "",
        publisherName: "",
        contactEmail: "",
        allowOpenSubmissions: true,
        defaultRoundDurationDays: 21,
        requiredReviewsPerRound: 2,
        blindMode: "double_blind",
      },
      getEmailTemplates: [],
      listIssuesAdmin: [],
      listPipeline: [],
      listEditorSubmissions: [],
      listReviewerCandidates: [],
      getAssignment: null,
      getReview: null,
      getNotifications: [],
    };
    const spies = Object.fromEntries(
      Object.entries(defaults).map(([m, v]) => [
        m,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        vi.spyOn(api, m as any).mockResolvedValue(v as never),
      ])
    );
    fetchMock.mockResolvedValue(new Response("[]", { status: 200 }));
    // Radix primitives (tabs, switches) need ResizeObserver, which jsdom lacks.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );

    // Pages read their route params with React.use(), which suspends once.
    renderUi(<React.Suspense fallback={null}>{page()}</React.Suspense>);

    if (primary) {
      await vi.waitFor(() => expect(spies[primary]).toHaveBeenCalled(), { timeout: 3000 });
    }
    expect(screen.queryByText(COMING_SOON_LIVE_TITLE)).not.toBeInTheDocument();
    // Live mode never falls back to the mock store or demo personas.
    for (const name of ["Harriet Vance", "Arthur Pendelton", "Hélène Vance", "Tariq Al-Mansoor"]) {
      expect(screen.queryByText(new RegExp(name))).not.toBeInTheDocument();
    }
  });
});

describe("Live mode: LiveGate still blocks operations without a backend", () => {
  it("shows ComingSoonLive and never mounts the page body", () => {
    session.value.user = makeUser("admin");
    const body = vi.fn(() => <p>body</p>);
    const Body = () => body();
    renderUi(
      <LiveGate operation="resetDemoData" allowedRoles={["admin"]}>
        <Body />
      </LiveGate>
    );
    expect(screen.getByText(COMING_SOON_LIVE_TITLE)).toBeInTheDocument();
    expect(body).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Live mode: no demo personas", () => {
  it("ComingSoon renders the live panel without the persona switcher", () => {
    const { container } = renderUi(<ComingSoon role="editor" />);
    const text = container.textContent || "";
    expect(text).toContain(COMING_SOON_LIVE_TITLE);
    expect(text).not.toContain(portal.switchPersona);
    for (const name of ["Harriet Vance", "Arthur Pendelton", "Hélène Vance", "Tariq Al-Mansoor"]) {
      expect(text).not.toContain(name);
    }
  });
});

describe("Live mode: session states in PortalLayout", () => {
  it("shows AccountNotReady when user_role is null", () => {
    session.value.user = makeUser(null);
    renderUi(
      <PortalLayout allowedRoles={["author"]}>
        <div>secret content</div>
      </PortalLayout>
    );
    expect(screen.getByText(portal.accountNotReadyTitle)).toBeInTheDocument();
    expect(screen.queryByText("secret content")).not.toBeInTheDocument();
  });

  it("shows LiveConfigError when Supabase env is missing", () => {
    session.value.liveConfigMissing = true;
    renderUi(
      <PortalLayout allowedRoles={["author"]}>
        <div>secret content</div>
      </PortalLayout>
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("secret content")).not.toBeInTheDocument();
  });
});

describe("Pipeline COI flag", () => {
  it("shows the own-submission badge when the editor authored the paper", () => {
    const base = {
      id: "sub-1",
      authorId: "33333333-3333-3333-3333-333333333333",
      status: "submitted" as const,
      manuscriptLanguage: "en" as const,
      title: { en: "My paper" },
      abstract: {},
      keywords: {},
      authors: [],
      currentRound: 1,
      extractionStatus: "not_started" as const,
      createdAt: "2026-11-01T10:00:00Z",
      assignmentCount: 0,
      completedReviewCount: 0,
      pendingReviewCount: 0,
      daysInCurrentStatus: 1,
      isOverdue: false,
    };
    const badge = enMessages.editorPipeline.ownSubmissionBadge;

    const own = renderUi(<PipelineCard submission={{ ...base, isOwnSubmission: true }} />);
    expect(own.container.textContent).toContain(badge);
    own.unmount();

    const other = renderUi(<PipelineCard submission={{ ...base, isOwnSubmission: false }} />);
    expect(other.container.textContent).not.toContain(badge);
  });
});

describe("Accessibility (vitest-axe) for new live-mode screens", () => {
  it("ResetPasswordPage", async () => {
    const { container } = renderUi(<ResetPasswordPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("AccountNotReady", async () => {
    const { container } = renderUi(<AccountNotReady onRetry={() => {}} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("ComingSoonLive", async () => {
    const { container } = renderUi(<ComingSoonLive />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("LiveConfigError", async () => {
    const { container } = renderUi(<LiveConfigError />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
