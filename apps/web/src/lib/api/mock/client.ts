import type {
  ActivityEvent,
  AdminStats,
  Article,
  AuditEntry,
  AuthorFeedbackView,
  ChecklistItem,
  ConflictReport,
  DueDateExtensionRequest,
  EditorDashboardStats,
  EditorNote,
  EditorReviewView,
  EditorSubmissionView,
  EmailTemplate,
  Issue,
  JournalSettings,
  NeedsAttentionItem,
  Notification,
  Review,
  ReviewAssignment,
  ReviewerCandidate,
  ReviewerSubmissionView,
  Role,
  Locale,
  Submission,
  User,
  UserActivity,
  UserProfileUpdate,
} from "@/lib/domain/types";
import {
  ApiClient,
  ApiError,
  ArticleFilters,
  CreateDraftPayload,
  ExtractionResult,
  SearchParams,
  SignInCredentials,
} from "@/lib/api/client";
import {
  loadStore,
  recordAuditEntry,
  resetDemoData as resetStoreDemoData,
  saveStore,
  simulateLatency,
  validateStatusTransition,
} from "./store";

function getCurrentUser(store: ReturnType<typeof loadStore>): User | null {
  if (!store.currentUserId) return null;
  return store.users.find((u) => u.id === store.currentUserId) || null;
}

function requireAuth(store: ReturnType<typeof loadStore>): User {
  const user = getCurrentUser(store);
  if (!user) {
    throw new ApiError("Authentication required.", 401, "UNAUTHORIZED");
  }
  return user;
}

function requireRole(store: ReturnType<typeof loadStore>, roles: Role[]): User {
  const user = requireAuth(store);
  if (!user.role || !roles.includes(user.role)) {
    throw new ApiError(
      `Permission denied. Allowed roles: ${roles.join(", ")}`,
      403,
      "FORBIDDEN"
    );
  }
  return user;
}

export const mockApiClient: ApiClient = {
  // ── Public Site Operations ───────────────────────────────────────────────────

  async listIssues(): Promise<Issue[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    return store.issues
      .filter((i) => i.status === "published")
      .sort((a, b) => b.year - a.year || b.volume - a.volume || b.number - a.number);
  },

  async getIssue(id: string): Promise<Issue | null> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const issue = store.issues.find((i) => i.id === id);
    if (!issue) return null;

    const issueArticles = store.articles
      .filter((a) => a.issueId === id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    return {
      ...issue,
      articles: issueArticles,
    };
  },

  async listArticles(filters?: ArticleFilters): Promise<Article[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    let result = [...store.articles];

    if (filters?.issueId) {
      result = result.filter((a) => a.issueId === filters.issueId);
    }
    if (filters?.year) {
      result = result.filter((a) => a.year === filters.year);
    }
    if (filters?.language) {
      result = result.filter((a) => a.manuscriptLanguage === filters.language);
    }

    return result.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  },

  async getArticle(id: string): Promise<Article | null> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const article = store.articles.find((a) => a.id === id || a.doi === id);
    return article ?? null;
  },

  async searchArticles(params: SearchParams): Promise<Article[]> {
    await simulateLatency(200, 400);
    const store = loadStore();
    let results = [...store.articles];

    if (params.year) {
      results = results.filter((a) => a.year === params.year);
    }
    if (params.issueId) {
      results = results.filter((a) => a.issueId === params.issueId);
    }
    if (params.language) {
      results = results.filter((a) => a.manuscriptLanguage === params.language);
    }

    if (params.query && params.query.trim().length > 0) {
      const q = params.query.trim().toLowerCase();
      results = results.filter((art) => {
        // Match in any language title
        const titleMatches = Object.values(art.title).some((t) =>
          t?.toLowerCase().includes(q)
        );
        // Match in any language abstract
        const abstractMatches = Object.values(art.abstract).some((ab) =>
          ab?.toLowerCase().includes(q)
        );
        // Match in authors
        const authorMatches = art.authors.some(
          (au) =>
            au.fullName.toLowerCase().includes(q) ||
            au.affiliations.some((aff) => aff.toLowerCase().includes(q))
        );
        // Match in keywords
        const keywordMatches = Object.values(art.keywords).some((kwList) =>
          kwList?.some((kw) => kw.toLowerCase().includes(q))
        );

        return titleMatches || abstractMatches || authorMatches || keywordMatches;
      });
    }

    return results;
  },

  // ── Authentication & Session ─────────────────────────────────────────────────

  async signIn(credentials: SignInCredentials): Promise<User> {
    await simulateLatency(200, 400);
    const store = loadStore();

    // 1. Mock preview persona shortcut
    if (credentials.persona) {
      const match = store.users.find((u) => u.role === credentials.persona);
      if (!match) {
        throw new ApiError(`Persona ${credentials.persona} not found.`, 404, "NOT_FOUND");
      }
      store.currentUserId = match.id;
      saveStore(store);
      return match;
    }

    // 2. Email login against mock users
    if (credentials.email) {
      const match = store.users.find(
        (u) => u.email.toLowerCase() === credentials.email?.toLowerCase().trim()
      );
      if (!match) {
        throw new ApiError("The email address or password entered is incorrect.", 401, "INVALID_CREDENTIALS");
      }
      store.currentUserId = match.id;
      saveStore(store);
      return match;
    }

    throw new ApiError("Email or demo persona required.", 400, "MISSING_CREDENTIALS");
  },

  async signOut(): Promise<void> {
    await simulateLatency(100, 200);
    const store = loadStore();
    store.currentUserId = null;
    saveStore(store);
  },

  async getSession(): Promise<User | null> {
    const store = loadStore();
    return getCurrentUser(store);
  },

  async getCurrentUser(): Promise<User | null> {
    const store = loadStore();
    return getCurrentUser(store);
  },

  async requestPasswordReset(_email: string): Promise<void> {
    void _email;
    await simulateLatency(150, 300);
  },

  async resetPassword(_newPassword: string): Promise<void> {
    void _newPassword;
    await simulateLatency(150, 300);
  },

  async register(payload: {
    fullName: string;
    email: string;
    password?: string;
    preferredLocale?: Locale;
    affiliation?: string;
  }): Promise<User> {
    await simulateLatency(250, 450);
    const store = loadStore();

    const existing = store.users.find(
      (u) => u.email.toLowerCase() === payload.email.toLowerCase().trim()
    );
    if (existing) {
      throw new ApiError("An account with this email address already exists.", 409, "USER_EXISTS");
    }

    const newUser: User = {
      id: `usr-author-${Date.now()}`,
      fullName: payload.fullName,
      email: payload.email.trim(),
      role: "author",
      preferredLocale: payload.preferredLocale || "en",
      affiliation: payload.affiliation,
    };

    store.users.push(newUser);
    store.currentUserId = newUser.id;
    saveStore(store);
    return newUser;
  },

  async updateProfile(userId: string, payload: UserProfileUpdate): Promise<User> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireAuth(store);
    if (user.id !== userId && user.role !== "admin") {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }
    const target = store.users.find((u) => u.id === userId);
    if (!target) throw new ApiError("User not found", 404, "NOT_FOUND");

    if (payload.fullName !== undefined) target.fullName = payload.fullName;
    if (payload.affiliation !== undefined) target.affiliation = payload.affiliation;
    if (payload.orcid !== undefined) target.orcid = payload.orcid;
    if (payload.preferredLocale !== undefined) target.preferredLocale = payload.preferredLocale;
    if (payload.notificationPreferences !== undefined) {
      target.notificationPreferences = {
        ...target.notificationPreferences,
        ...payload.notificationPreferences,
      };
    }
    saveStore(store);
    return target;
  },

  async changePassword(userId: string, _payload: { currentPassword?: string; newPassword?: string }): Promise<void> {
    void _payload;
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireAuth(store);
    if (user.id !== userId && user.role !== "admin") {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }
  },

  async getNotifications(): Promise<Notification[]> {
    await simulateLatency(100, 200);
    const store = loadStore();
    const user = requireAuth(store);
    return (store.notifications || [])
      .filter((n) => n.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async markNotificationAsRead(id: string): Promise<void> {
    await simulateLatency(50, 150);
    const store = loadStore();
    const user = requireAuth(store);
    const notif = (store.notifications || []).find((n) => n.id === id);
    if (notif && notif.userId === user.id) {
      notif.read = true;
      saveStore(store);
    }
  },

  async markAllNotificationsAsRead(): Promise<void> {
    await simulateLatency(50, 150);
    const store = loadStore();
    const user = requireAuth(store);
    (store.notifications || []).forEach((n) => {
      if (n.userId === user.id) {
        n.read = true;
      }
    });
    saveStore(store);
  },

  // ── Author Portal Operations ─────────────────────────────────────────────────

  async listMySubmissions(): Promise<Submission[]> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireAuth(store);
    return store.submissions.filter((s) => s.authorId === user.id);
  },

  async createDraft(payload: CreateDraftPayload): Promise<Submission> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireAuth(store);

    const newSub: Submission = {
      id: `sub-${Date.now()}`,
      authorId: user.id,
      status: "draft",
      manuscriptLanguage: payload.manuscriptLanguage,
      title: payload.title,
      abstract: {},
      keywords: {},
      authors: [
        {
          fullName: user.fullName,
          affiliations: user.affiliation ? [user.affiliation] : [],
          email: user.email,
          isCorresponding: true,
        },
      ],
      currentRound: 1,
      extractionStatus: "not_started",
      createdAt: new Date().toISOString(),
      versions: [
        {
          round: 1,
          hasManuscript: false,
          hasBlindCopy: false,
          blindCopyVerified: false,
        },
      ],
    };

    store.submissions.unshift(newSub);
    saveStore(store);
    return newSub;
  },

  async saveDraft(submissionId: string, payload: Partial<Submission>): Promise<Submission> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireAuth(store);
    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    if (payload.title) sub.title = { ...sub.title, ...payload.title };
    if (payload.abstract) sub.abstract = { ...sub.abstract, ...payload.abstract };
    if (payload.keywords) sub.keywords = { ...sub.keywords, ...payload.keywords };
    if (payload.manuscriptLanguage) sub.manuscriptLanguage = payload.manuscriptLanguage;
    if (payload.authors) sub.authors = payload.authors;
    if (payload.declarations) sub.declarations = payload.declarations;
    if (payload.coverLetter !== undefined) sub.coverLetter = payload.coverLetter;
    if (payload.suggestedReviewers !== undefined) sub.suggestedReviewers = payload.suggestedReviewers;
    if (payload.excludedReviewers !== undefined) sub.excludedReviewers = payload.excludedReviewers;
    if (payload.step !== undefined) sub.step = payload.step;
    if (payload.blindCopyWarnings !== undefined) sub.blindCopyWarnings = payload.blindCopyWarnings;

    saveStore(store);
    return sub;
  },

  async deleteDraft(submissionId: string): Promise<void> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireAuth(store);
    const idx = store.submissions.findIndex((s) => s.id === submissionId);
    if (idx === -1) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    const sub = store.submissions[idx];
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }
    if (sub.status !== "draft") {
      throw new ApiError("Only drafts can be deleted.", 400, "CANNOT_DELETE_NON_DRAFT");
    }
    store.submissions.splice(idx, 1);
    saveStore(store);
  },

  async getSubmission(id: string): Promise<Submission | null> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireAuth(store);

    const sub = store.submissions.find((s) => s.id === id);
    if (!sub) return null;

    // Authors may only see their own submissions
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Permission denied: You do not own this submission.", 403, "FORBIDDEN");
    }

    return sub;
  },

  async uploadManuscript(
    submissionId: string,
    file: File | { name: string; size: number }
  ): Promise<Submission> {
    await simulateLatency(300, 600);
    const store = loadStore();
    const user = requireAuth(store);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    const version = sub.versions?.find((v) => v.round === sub.currentRound);
    if (version) {
      version.hasManuscript = true;
      version.sizeBytes = file.size;
    }

    saveStore(store);
    return sub;
  },

  async uploadBlindCopy(
    submissionId: string,
    file: File | { name: string; size: number }
  ): Promise<Submission> {
    await simulateLatency(300, 600);
    const store = loadStore();
    const user = requireAuth(store);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    const version = sub.versions?.find((v) => v.round === sub.currentRound);
    if (version) {
      version.hasBlindCopy = true;
      version.sizeBytes = file.size;
      // Resets verification when re-uploaded
      version.blindCopyVerified = false;
      version.blindCopyReviewNote = undefined;
    }

    saveStore(store);
    return sub;
  },

  async replaceBlindCopy(
    submissionId: string,
    file: File | { name: string; size: number }
  ): Promise<Submission> {
    return this.uploadBlindCopy(submissionId, file);
  },

  async getFileUrl(
    submissionId: string,
    kind: "manuscript" | "blind-copy",
    round?: number
  ) {
    await simulateLatency(100, 200);
    const store = loadStore();
    const user = requireAuth(store);
    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Submission not found", 404, "NOT_FOUND");
    }
    const targetRound = round ?? sub.currentRound;
    const prefix = kind === "manuscript" ? "manuscript" : "anonymized";
    return {
      url: `/mock-storage/${prefix}/${submissionId}/v${targetRound}.pdf`,
      expiresIn: 300,
    };
  },

  async runExtraction(submissionId: string): Promise<ExtractionResult> {
    const store = loadStore();
    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");

    // Demo failure condition: if filename or title contains fail_extraction
    const titleText = Object.values(sub.title).join(" ").toLowerCase();
    if (titleText.includes("fail_extraction") || titleText.includes("corrupt")) {
      const failedResult: ExtractionResult = {
        status: "failed",
        error: "AI metadata extraction failed: document contains unparseable raster scan.",
      };
      sub.extractionStatus = "failed";
      sub.extractionError = failedResult.error;
      store.extractions[submissionId] = failedResult;
      saveStore(store);
      return failedResult;
    }

    // Set pending
    sub.extractionStatus = "pending";
    const pendingResult: ExtractionResult = { status: "pending" };
    store.extractions[submissionId] = pendingResult;
    saveStore(store);

    // Simulated async completion after delay
    setTimeout(() => {
      const updatedStore = loadStore();
      const targetSub = updatedStore.submissions.find((s) => s.id === submissionId);
      if (targetSub) {
        targetSub.extractionStatus = "succeeded";
        // Pre-fill extracted metadata
        const extracted: ExtractionResult = {
          status: "succeeded",
          title: {
            ...targetSub.title,
            en: targetSub.title.en || "Extracted Title: Maritime Transits in Mediterranean History",
            fr: targetSub.title.fr || "Titre extrait : Transits maritimes dans l'histoire méditerranéenne",
          },
          abstract: {
            en: "Extracted abstract demonstrating AI parsing of manuscript headers, references, and archival citations.",
          },
          keywords: {
            en: ["Mediterranean history", "maritime trade", "archival methodology"],
          },
        };
        targetSub.title = extracted.title!;
        targetSub.abstract = extracted.abstract!;
        targetSub.keywords = extracted.keywords!;
        updatedStore.extractions[submissionId] = extracted;
        saveStore(updatedStore);
      }
    }, 4000);

    return pendingResult;
  },

  async getExtraction(submissionId: string): Promise<ExtractionResult> {
    const store = loadStore();
    return store.extractions[submissionId] || { status: "not_started" };
  },

  async updateMetadata(submissionId, metadata): Promise<Submission> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireAuth(store);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    if (metadata.title) sub.title = { ...sub.title, ...metadata.title };
    if (metadata.abstract) sub.abstract = { ...sub.abstract, ...metadata.abstract };
    if (metadata.keywords) sub.keywords = { ...sub.keywords, ...metadata.keywords };
    if (metadata.manuscriptLanguage) sub.manuscriptLanguage = metadata.manuscriptLanguage;

    saveStore(store);
    return sub;
  },

  async updateAuthors(submissionId, authors): Promise<Submission> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireAuth(store);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    sub.authors = authors;
    saveStore(store);
    return sub;
  },

  async submit(submissionId: string, options?: { responseToReviewers?: string }): Promise<Submission> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireAuth(store);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    if (sub.status === "revisions_requested" && options?.responseToReviewers) {
      return this.resubmitRevision(submissionId, options.responseToReviewers);
    }

    validateStatusTransition(sub, "submitted", options);

    sub.status = "submitted";
    sub.submittedAt = new Date().toISOString();
    saveStore(store);
    return sub;
  },

  async getFeedback(submissionId: string): Promise<AuthorFeedbackView | null> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireAuth(store);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) return null;
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    // Double-blind feedback synthesis:
    // Reviewers are labelled deterministically ("Reviewer 1", "Reviewer 2")
    // Strictly omit reviewerId, reviewer names, and confidentialCommentsToEditor!
    const subAssignments = store.assignments.filter((a) => a.submissionId === submissionId);
    const anonymizedReviews = subAssignments
      .filter((a) => a.status === "completed")
      .map((a, idx) => {
        const rev = store.reviews.find((r) => r.assignmentId === a.id);
        if (!rev || !rev.submittedAt) return null;

        return {
          round: a.round,
          reviewerLabel: `Reviewer ${idx + 1}`,
          recommendation: rev.recommendation,
          scores: rev.scores,
          commentsToAuthor: rev.commentsToAuthor,
          submittedAt: rev.submittedAt,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      submissionId: sub.id,
      currentRound: sub.currentRound,
      status: sub.status,
      decisionNote: sub.decisionNote,
      reviews: anonymizedReviews,
    };
  },

  async resubmitRevision(submissionId: string, responseToReviewers: string): Promise<Submission> {
    await simulateLatency(250, 500);
    const store = loadStore();
    const user = requireAuth(store);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (user.role === "author" && sub.authorId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    validateStatusTransition(sub, "submitted", { responseToReviewers });

    sub.currentRound += 1;
    sub.status = "submitted";
    sub.submittedAt = new Date().toISOString();

    if (!sub.versions) sub.versions = [];
    sub.versions.push({
      round: sub.currentRound,
      hasManuscript: true,
      hasBlindCopy: true,
      blindCopyVerified: false, // New round requires re-verification
      responseToReviewers,
    });

    saveStore(store);
    return sub;
  },

  // ── Reviewer Portal Operations ───────────────────────────────────────────────

  async listAssignments(): Promise<ReviewerSubmissionView[]> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireRole(store, ["reviewer", "editor", "admin"]);

    const myAssignments = store.assignments.filter((a) => a.reviewerId === user.id);

    return myAssignments.map((a) => {
      const sub = store.submissions.find((s) => s.id === a.submissionId)!;
      const ver = sub.versions?.find((v) => v.round === a.round);
      const isVerified = ver?.blindCopyVerified ?? false;
      const isAcceptedOrCompleted = a.status === "accepted" || a.status === "completed";

      return {
        assignmentId: a.id,
        submissionId: sub.id,
        round: a.round,
        assignmentStatus: a.status,
        dueAt: a.dueAt,
        manuscriptLanguage: sub.manuscriptLanguage,
        title: sub.title,
        abstract: sub.abstract,
        keywords: sub.keywords,
        blindCopyVerified: isVerified,
        // Anonymized path revealed ONLY when assignment is accepted/completed AND blind copy is verified
        anonymizedPath:
          isAcceptedOrCompleted && isVerified
            ? `/mock-storage/anonymized/${sub.id}/v${a.round}.pdf`
            : undefined,
        // STRICT DOUBLE BLIND: NO authorId, NO authors list, NO manuscript_path
      };
    });
  },

  async getAssignment(assignmentId: string): Promise<ReviewerSubmissionView | null> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireRole(store, ["reviewer", "editor", "admin"]);

    const a = store.assignments.find((asg) => asg.id === assignmentId);
    if (!a) return null;
    if (user.role === "reviewer" && a.reviewerId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    const sub = store.submissions.find((s) => s.id === a.submissionId)!;
    const ver = sub.versions?.find((v) => v.round === a.round);
    const isVerified = ver?.blindCopyVerified ?? false;
    const isAcceptedOrCompleted = a.status === "accepted" || a.status === "completed";

    return {
      assignmentId: a.id,
      submissionId: sub.id,
      round: a.round,
      assignmentStatus: a.status,
      dueAt: a.dueAt,
      manuscriptLanguage: sub.manuscriptLanguage,
      title: sub.title,
      abstract: sub.abstract,
      keywords: sub.keywords,
      blindCopyVerified: isVerified,
      anonymizedPath:
        isAcceptedOrCompleted && isVerified
          ? `/mock-storage/anonymized/${sub.id}/v${a.round}.pdf`
          : undefined,
    };
  },

  async respondToInvitation(
    assignmentId: string,
    accept: boolean,
    _declineReason?: string
  ): Promise<ReviewAssignment> {
    void _declineReason;
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireRole(store, ["reviewer", "editor", "admin"]);

    const a = store.assignments.find((asg) => asg.id === assignmentId);
    if (!a) throw new ApiError("Assignment not found", 404, "NOT_FOUND");
    if (user.role === "reviewer" && a.reviewerId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    a.status = accept ? "accepted" : "declined";
    saveStore(store);
    return a;
  },

  async requestDueDateExtension(
    assignmentId: string,
    payload: { proposedDate: string; reason: string }
  ): Promise<DueDateExtensionRequest> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireRole(store, ["reviewer", "editor", "admin"]);
    const a = store.assignments.find((asg) => asg.id === assignmentId);
    if (!a) throw new ApiError("Assignment not found", 404, "NOT_FOUND");
    if (user.role === "reviewer" && a.reviewerId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    return {
      assignmentId,
      proposedDate: payload.proposedDate,
      reason: payload.reason,
      requestedAt: new Date().toISOString(),
    };
  },

  async reportConflict(assignmentId: string, reason: string): Promise<ConflictReport> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireRole(store, ["reviewer", "editor", "admin"]);
    const a = store.assignments.find((asg) => asg.id === assignmentId);
    if (!a) throw new ApiError("Assignment not found", 404, "NOT_FOUND");
    if (user.role === "reviewer" && a.reviewerId !== user.id) {
      throw new ApiError("Forbidden", 403, "FORBIDDEN");
    }

    // Automatically decline/unassign on conflict report
    a.status = "declined";
    saveStore(store);

    return {
      assignmentId,
      reason,
      reportedAt: new Date().toISOString(),
    };
  },

  async getReview(assignmentId: string): Promise<Review | null> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const rev = store.reviews.find((r) => r.assignmentId === assignmentId);
    return rev ?? null;
  },

  async saveReviewDraft(assignmentId, draft): Promise<Review> {
    await simulateLatency(200, 400);
    const store = loadStore();
    let rev = store.reviews.find((r) => r.assignmentId === assignmentId);

    if (!rev) {
      rev = {
        assignmentId,
        scores: { originality: 3, methodology: 3, clarity: 3, significance: 3, relevance: 3 },
        recommendation: "minor_revisions",
        commentsToAuthor: "",
        confidentialCommentsToEditor: "",
      };
      store.reviews.push(rev);
    }

    if (draft.scores) rev.scores = { ...rev.scores, ...draft.scores };
    if (draft.recommendation) rev.recommendation = draft.recommendation;
    if (draft.commentsToAuthor !== undefined) rev.commentsToAuthor = draft.commentsToAuthor;
    if (draft.confidentialCommentsToEditor !== undefined) {
      rev.confidentialCommentsToEditor = draft.confidentialCommentsToEditor;
    }

    saveStore(store);
    return rev;
  },

  async submitReview(assignmentId, review): Promise<Review> {
    await simulateLatency(250, 500);
    const store = loadStore();
    const assignment = store.assignments.find((a) => a.id === assignmentId);
    if (!assignment) throw new ApiError("Assignment not found", 404, "NOT_FOUND");

    let rev = store.reviews.find((r) => r.assignmentId === assignmentId);
    if (!rev) {
      rev = { assignmentId, ...review, submittedAt: new Date().toISOString() };
      store.reviews.push(rev);
    } else {
      Object.assign(rev, review, { submittedAt: new Date().toISOString() });
    }

    assignment.status = "completed";
    saveStore(store);
    return rev;
  },

  // ── Editor Portal Operations ─────────────────────────────────────────────────

  async getEditorDashboardStats(): Promise<EditorDashboardStats> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const byStatus = {
      draft: store.submissions.filter((s) => s.status === "draft").length,
      submitted: store.submissions.filter((s) => s.status === "submitted").length,
      in_review: store.submissions.filter((s) => s.status === "in_review").length,
      revisions_requested: store.submissions.filter((s) => s.status === "revisions_requested").length,
      accepted: store.submissions.filter((s) => s.status === "accepted").length,
      rejected: store.submissions.filter((s) => s.status === "rejected").length,
      published: store.submissions.filter((s) => s.status === "published").length,
    };

    const awaitingBlindCopy = store.submissions.filter(
      (s) =>
        s.status === "submitted" &&
        !s.versions?.find((v) => v.round === s.currentRound)?.blindCopyVerified
    ).length;

    const readyToStartReview = store.submissions.filter(
      (s) =>
        s.status === "submitted" &&
        Boolean(s.versions?.find((v) => v.round === s.currentRound)?.blindCopyVerified)
    ).length;

    const inReview = byStatus.in_review;

    const awaitingDecision = store.submissions.filter((s) => {
      if (s.status !== "in_review") return false;
      const asgs = store.assignments.filter(
        (a) => a.submissionId === s.id && a.round === s.currentRound
      );
      return asgs.length > 0 && asgs.some((a) => a.status === "completed");
    }).length;

    return {
      totalSubmissions: store.submissions.length,
      awaitingBlindCopy,
      readyToStartReview,
      inReview,
      awaitingDecision,
      accepted: byStatus.accepted,
      revisionsRequested: byStatus.revisions_requested,
      medianDaysToDecision: 24,
      byStatus,
    };
  },

  async getAttentionList(): Promise<NeedsAttentionItem[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const items: NeedsAttentionItem[] = [];
    const now = Date.now();

    for (const sub of store.submissions) {
      const v = sub.versions?.find((ver) => ver.round === sub.currentRound);
      const days = Math.max(
        1,
        Math.floor(
          (now - new Date(sub.submittedAt || sub.createdAt).getTime()) /
            (1000 * 60 * 60 * 24)
        )
      );

      if (sub.status === "submitted" && !v?.blindCopyVerified) {
        items.push({
          submissionId: sub.id,
          title: sub.title,
          status: sub.status,
          daysWaiting: days,
          reason: "Anonymized manuscript requires editorial verification",
          urgency: days > 5 ? "high" : "medium",
        });
      } else if (sub.status === "submitted" && v?.blindCopyVerified) {
        items.push({
          submissionId: sub.id,
          title: sub.title,
          status: sub.status,
          daysWaiting: days,
          reason: "Blind copy verified; ready to start peer review",
          urgency: "medium",
        });
      } else if (sub.status === "in_review") {
        const asgs = store.assignments.filter(
          (a) => a.submissionId === sub.id && a.round === sub.currentRound
        );
        const completed = asgs.filter((a) => a.status === "completed");
        const hasOverdue = asgs.some(
          (a) =>
            a.status !== "completed" &&
            a.status !== "declined" &&
            new Date(a.dueAt).getTime() < now
        );
        if (completed.length >= 2) {
          items.push({
            submissionId: sub.id,
            title: sub.title,
            status: sub.status,
            daysWaiting: days,
            reason: `${completed.length} reviews completed; decision pending`,
            urgency: "high",
          });
        } else if (hasOverdue) {
          items.push({
            submissionId: sub.id,
            title: sub.title,
            status: sub.status,
            daysWaiting: days,
            reason: "Review assignment is overdue",
            urgency: "high",
          });
        }
      }
    }

    return items.sort((a, b) => {
      const uOrder = { high: 0, medium: 1, low: 2 };
      return uOrder[a.urgency] - uOrder[b.urgency] || b.daysWaiting - a.daysWaiting;
    });
  },

  async getEditorActivity(): Promise<ActivityEvent[]> {
    await simulateLatency(100, 200);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    return (store.auditLog || []).slice(0, 15).map((aud) => {
      let subTitle: Partial<Record<Locale, string>> | undefined;
      if (aud.target === "submission" && aud.targetId) {
        const s = store.submissions.find((sub) => sub.id === aud.targetId);
        if (s) subTitle = s.title;
      }
      return {
        id: aud.id,
        at: aud.at,
        submissionId: aud.target === "submission" ? aud.targetId : undefined,
        submissionTitle: subTitle,
        event: aud.action,
        actor: aud.actorName,
        meta: aud.details,
      };
    });
  },

  async listPipeline(): Promise<Submission[]> {
    await simulateLatency(200, 400);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);
    return store.submissions;
  },

  async listEditorSubmissions(filters?: { status?: string; search?: string }): Promise<EditorSubmissionView[]> {
    await simulateLatency(200, 400);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    let subs = [...store.submissions];
    if (filters?.status && filters.status !== "all") {
      subs = subs.filter((s) => s.status === filters.status);
    }
    if (filters?.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      subs = subs.filter((s) => {
        const titleMatch = Object.values(s.title).some((t) => t?.toLowerCase().includes(q));
        const authorMatch = s.authors.some((a) => a.fullName.toLowerCase().includes(q));
        const idMatch = s.id.toLowerCase().includes(q);
        return titleMatch || authorMatch || idMatch;
      });
    }

    const now = Date.now();
    return subs.map((s) => {
      const asgs = store.assignments.filter(
        (a) => a.submissionId === s.id && a.round === s.currentRound
      );
      const completed = asgs.filter((a) => a.status === "completed").length;
      const pending = asgs.filter((a) => a.status === "invited" || a.status === "accepted").length;
      const isOverdue = asgs.some(
        (a) =>
          a.status !== "completed" &&
          a.status !== "declined" &&
          new Date(a.dueAt).getTime() < now
      );
      const dateRef = s.decidedAt || s.submittedAt || s.createdAt;
      const daysInCurrentStatus = Math.max(
        0,
        Math.floor((now - new Date(dateRef).getTime()) / (1000 * 60 * 60 * 24))
      );

      return {
        ...s,
        assignmentCount: asgs.length,
        completedReviewCount: completed,
        pendingReviewCount: pending,
        daysInCurrentStatus,
        isOverdue,
      };
    });
  },

  async getSubmissionAdmin(id: string): Promise<Submission | null> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);
    return store.submissions.find((s) => s.id === id) || null;
  },

  async verifyBlindCopy(submissionId: string, round: number): Promise<Submission> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (
      sub.authorId === user.id ||
      sub.authors.some((a) => a.email && a.email.toLowerCase() === user.email.toLowerCase())
    ) {
      throw new ApiError(
        "Conflict of interest: You are an author of this submission and cannot act as its editor.",
        403,
        "CONFLICT_OF_INTEREST"
      );
    }

    const ver = sub.versions?.find((v) => v.round === round);
    if (!ver) throw new ApiError(`Version round ${round} not found`, 404, "NOT_FOUND");

    ver.blindCopyVerified = true;
    ver.blindCopyReviewNote = undefined;

    recordAuditEntry(
      store,
      user,
      "blind_copy_verified",
      "submission",
      sub.id,
      `Verified round ${round} blind copy`
    );

    saveStore(store);
    return sub;
  },

  async rejectBlindCopy(submissionId: string, round: number, note: string): Promise<Submission> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (
      sub.authorId === user.id ||
      sub.authors.some((a) => a.email && a.email.toLowerCase() === user.email.toLowerCase())
    ) {
      throw new ApiError(
        "Conflict of interest: You are an author of this submission and cannot act as its editor.",
        403,
        "CONFLICT_OF_INTEREST"
      );
    }

    const ver = sub.versions?.find((v) => v.round === round);
    if (!ver) throw new ApiError(`Version round ${round} not found`, 404, "NOT_FOUND");

    ver.blindCopyVerified = false;
    ver.blindCopyReviewNote = note;

    recordAuditEntry(
      store,
      user,
      "blind_copy_rejected",
      "submission",
      sub.id,
      `Rejected round ${round} blind copy: ${note}`
    );

    saveStore(store);
    return sub;
  },

  async deskReject(submissionId: string, reason: string): Promise<Submission> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (
      sub.authorId === user.id ||
      sub.authors.some((a) => a.email && a.email.toLowerCase() === user.email.toLowerCase())
    ) {
      throw new ApiError(
        "Conflict of interest: You are an author of this submission and cannot act as its editor.",
        403,
        "CONFLICT_OF_INTEREST"
      );
    }

    validateStatusTransition(sub, "rejected");
    sub.status = "rejected";
    sub.decidedAt = new Date().toISOString();
    sub.decisionNote = reason;

    recordAuditEntry(
      store,
      user,
      "desk_rejected",
      "submission",
      sub.id,
      `Desk rejected: ${reason}`
    );

    saveStore(store);
    return sub;
  },

  async startReview(submissionId: string): Promise<Submission> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (
      sub.authorId === user.id ||
      sub.authors.some((a) => a.email && a.email.toLowerCase() === user.email.toLowerCase())
    ) {
      throw new ApiError(
        "Conflict of interest: You are an author of this submission and cannot act as its editor.",
        403,
        "CONFLICT_OF_INTEREST"
      );
    }

    validateStatusTransition(sub, "in_review");

    sub.status = "in_review";

    recordAuditEntry(
      store,
      user,
      "review_started",
      "submission",
      sub.id,
      `Started peer review round ${sub.currentRound}`
    );

    saveStore(store);
    return sub;
  },

  async listReviewerCandidates(submissionId?: string): Promise<ReviewerCandidate[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const reviewers = store.users.filter((u) => u.role === "reviewer");
    const sub = submissionId ? store.submissions.find((s) => s.id === submissionId) : undefined;

    return reviewers.map((r) => {
      const activeAssignments = store.assignments.filter(
        (a) => a.reviewerId === r.id && (a.status === "invited" || a.status === "accepted")
      ).length;
      const completedReviews = store.assignments.filter(
        (a) => a.reviewerId === r.id && a.status === "completed"
      ).length;

      let hasConflict = false;
      let conflictReason: string | undefined;

      if (sub) {
        const isAuthor =
          sub.authorId === r.id ||
          sub.authors.some((a) => a.email && a.email.toLowerCase() === r.email.toLowerCase());
        if (isAuthor) {
          hasConflict = true;
          conflictReason = "Contributing author on this manuscript";
        }
      }

      return {
        ...r,
        activeAssignments,
        completedReviews,
        hasConflict,
        conflictReason,
      };
    });
  },

  async assignReviewer(submissionId: string, round: number, reviewerId: string): Promise<ReviewAssignment> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (
      sub.authorId === user.id ||
      sub.authors.some((a) => a.email && a.email.toLowerCase() === user.email.toLowerCase())
    ) {
      throw new ApiError(
        "Conflict of interest: You are an author of this submission and cannot act as its editor.",
        403,
        "CONFLICT_OF_INTEREST"
      );
    }

    const reviewer = store.users.find((u) => u.id === reviewerId);
    if (!reviewer) throw new ApiError("Reviewer not found", 404, "NOT_FOUND");

    if (
      sub.authorId === reviewerId ||
      sub.authors.some((a) => a.email && a.email.toLowerCase() === reviewer.email.toLowerCase())
    ) {
      throw new ApiError(
        "Conflict of interest: A contributing author cannot be assigned as peer reviewer.",
        400,
        "REVIEWER_IS_AUTHOR"
      );
    }

    const existing = store.assignments.find(
      (a) => a.submissionId === submissionId && a.round === round && a.reviewerId === reviewerId
    );
    if (existing) {
      if (existing.status === "accepted" || existing.status === "completed") {
        throw new ApiError(
          "Reviewer is already assigned to this submission in this round.",
          400,
          "DUPLICATE_ASSIGNMENT"
        );
      }
      existing.invitedAt = new Date().toISOString();
      saveStore(store);
      return existing;
    }

    const newAssignment: ReviewAssignment = {
      id: `asg-${Date.now()}`,
      submissionId,
      round,
      reviewerId,
      status: "invited",
      invitedAt: new Date().toISOString(),
      dueAt: new Date(Date.now() + 28 * 24 * 60 * 60 * 1000).toISOString(),
    };

    store.assignments.push(newAssignment);

    recordAuditEntry(
      store,
      user,
      "reviewer_assigned",
      "submission",
      sub.id,
      `Assigned ${reviewer.fullName} for round ${round}`
    );

    saveStore(store);
    return newAssignment;
  },

  async sendReminder(assignmentId: string): Promise<void> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const asg = store.assignments.find((a) => a.id === assignmentId);
    if (!asg) throw new ApiError("Assignment not found", 404, "NOT_FOUND");

    recordAuditEntry(
      store,
      user,
      "review_reminder_sent",
      "assignment",
      assignmentId,
      "Review reminder dispatched to reviewer"
    );

    saveStore(store);
  },

  async extendDeadline(assignmentId: string, newDate: string): Promise<ReviewAssignment> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const asg = store.assignments.find((a) => a.id === assignmentId);
    if (!asg) throw new ApiError("Assignment not found", 404, "NOT_FOUND");

    asg.dueAt = newDate;

    recordAuditEntry(
      store,
      user,
      "deadline_extended",
      "assignment",
      assignmentId,
      `Due date extended to ${newDate}`
    );

    saveStore(store);
    return asg;
  },

  async removeAssignment(assignmentId: string): Promise<void> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const idx = store.assignments.findIndex((a) => a.id === assignmentId);
    if (idx !== -1) {
      store.assignments.splice(idx, 1);
      recordAuditEntry(
        store,
        user,
        "reviewer_unassigned",
        "assignment",
        assignmentId,
        "Review assignment revoked"
      );
      saveStore(store);
    }
  },

  async getReviews(submissionId: string, round?: number): Promise<Review[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const matchingAssignmentIds = store.assignments
      .filter((a) => a.submissionId === submissionId && (round === undefined || a.round === round))
      .map((a) => a.id);

    return store.reviews.filter((r) => matchingAssignmentIds.includes(r.assignmentId));
  },

  async getEditorReviews(submissionId: string, round?: number): Promise<EditorReviewView[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const matchingAssignments = store.assignments.filter(
      (a) => a.submissionId === submissionId && (round === undefined || a.round === round)
    );

    const result: EditorReviewView[] = [];
    for (const asg of matchingAssignments) {
      const rev = store.reviews.find((r) => r.assignmentId === asg.id);
      const reviewer = store.users.find((u) => u.id === asg.reviewerId);
      if (rev) {
        result.push({
          ...rev,
          reviewerName: reviewer ? reviewer.fullName : "Reviewer",
          reviewerAffiliation: reviewer?.affiliation,
          assignmentStatus: asg.status,
          dueAt: asg.dueAt,
          round: asg.round,
        });
      }
    }
    return result;
  },

  async decide(submissionId, decision, decisionNote): Promise<Submission> {
    await simulateLatency(250, 500);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (
      sub.authorId === user.id ||
      sub.authors.some((a) => a.email && a.email.toLowerCase() === user.email.toLowerCase())
    ) {
      throw new ApiError(
        "Conflict of interest: You are an author of this submission and cannot act as its editor.",
        403,
        "CONFLICT_OF_INTEREST"
      );
    }

    validateStatusTransition(sub, decision);

    sub.status = decision;
    sub.decidedAt = new Date().toISOString();
    sub.decisionNote = decisionNote;

    recordAuditEntry(
      store,
      user,
      "editorial_decision",
      "submission",
      sub.id,
      `Decision: ${decision}. Note: ${decisionNote}`
    );

    saveStore(store);
    return sub;
  },

  async addEditorNote(submissionId: string, content: string): Promise<EditorNote> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const note: EditorNote = {
      id: `note-${Date.now()}`,
      submissionId,
      authorId: user.id,
      authorName: user.fullName,
      content,
      createdAt: new Date().toISOString(),
    };

    if (!store.editorNotes) store.editorNotes = [];
    store.editorNotes.unshift(note);
    saveStore(store);
    return note;
  },

  async getEditorNotes(submissionId: string): Promise<EditorNote[]> {
    await simulateLatency(100, 200);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    return (store.editorNotes || []).filter((n) => n.submissionId === submissionId);
  },

  async deleteEditorNote(noteId: string): Promise<void> {
    await simulateLatency(100, 200);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const idx = (store.editorNotes || []).findIndex((n) => n.id === noteId);
    if (idx !== -1) {
      store.editorNotes.splice(idx, 1);
      saveStore(store);
    }
  },

  // ── Issues & Publishing ──────────────────────────────────────────────────────

  async listIssuesAdmin(): Promise<Issue[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);
    return store.issues;
  },

  async createIssue(payload): Promise<Issue> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const newIssue: Issue = {
      id: `iss-${payload.year}-v${payload.volume}-n${payload.number}`,
      volume: payload.volume,
      number: payload.number,
      year: payload.year,
      title: payload.title,
      status: "draft",
    };

    store.issues.unshift(newIssue);

    recordAuditEntry(
      store,
      user,
      "issue_created",
      "issue",
      newIssue.id,
      `Created draft Volume ${payload.volume}, Issue ${payload.number} (${payload.year})`
    );

    saveStore(store);
    return newIssue;
  },

  async addToIssue(issueId: string, submissionId: string): Promise<void> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    sub.issueId = issueId;
    saveStore(store);
  },

  async removeFromIssue(issueId: string, submissionId: string): Promise<void> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const sub = store.submissions.find((s) => s.id === submissionId);
    if (!sub) throw new ApiError("Submission not found", 404, "NOT_FOUND");
    if (sub.issueId === issueId) {
      sub.issueId = undefined;
    }
    saveStore(store);
  },

  async reorderIssue(issueId: string, orderedArticleIds: string[]): Promise<void> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    orderedArticleIds.forEach((id, index) => {
      const art = store.articles.find((a) => a.id === id);
      if (art) art.order = index + 1;
      const sub = store.submissions.find((s) => s.id === id || `sub-${s.id}` === id || s.issueId === issueId);
      if (sub && sub.id === id) sub.articleOrder = index + 1;
    });

    saveStore(store);
  },

  async publishIssue(issueId: string): Promise<Issue> {
    await simulateLatency(300, 600);
    const store = loadStore();
    const user = requireRole(store, ["editor", "admin"]);

    const issue = store.issues.find((i) => i.id === issueId);
    if (!issue) throw new ApiError("Issue not found", 404, "NOT_FOUND");

    issue.status = "published";
    issue.publishedAt = new Date().toISOString();

    // Convert accepted submissions assigned to this issue into published articles
    const assignedSubs = store.submissions.filter(
      (s) => s.issueId === issueId && s.status === "accepted"
    );

    assignedSubs.forEach((sub, idx) => {
      validateStatusTransition(sub, "published", { issueId: issue.id });
      sub.status = "published";
      sub.publishedAt = issue.publishedAt;
      const doi = `10.5555/journal.${issue.year}.${String(issue.volume).padStart(2, "0")}.${String(issue.number).padStart(2, "0")}.${String(idx + 1).padStart(3, "0")}`;
      sub.doi = doi;

      const newArticle: Article = {
        id: `art-${sub.id}`,
        submissionId: sub.id,
        issueId: issue.id,
        doi,
        volume: issue.volume,
        number: issue.number,
        year: issue.year,
        order: idx + 1,
        manuscriptLanguage: sub.manuscriptLanguage,
        publishedAt: issue.publishedAt!,
        pdfUrl: `/mock-storage/published/${sub.id}.pdf`,
        title: sub.title,
        abstract: sub.abstract,
        keywords: sub.keywords,
        authors: sub.authors,
      };

      store.articles.push(newArticle);
    });

    recordAuditEntry(
      store,
      user,
      "issue_published",
      "issue",
      issue.id,
      `Published Volume ${issue.volume}, Issue ${issue.number} with ${assignedSubs.length} articles`
    );

    saveStore(store);
    return issue;
  },

  async getPublishChecklist(issueId: string): Promise<ChecklistItem[]> {
    await simulateLatency(100, 200);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const issue = store.issues.find((i) => i.id === issueId);
    if (!issue) throw new ApiError("Issue not found", 404, "NOT_FOUND");

    const assignedSubs = store.submissions.filter(
      (s) => s.issueId === issueId && (s.status === "accepted" || s.status === "published")
    );
    const assignedArticles = store.articles.filter((a) => a.issueId === issueId);
    const totalCount = assignedSubs.length + assignedArticles.length;

    return [
      {
        id: "chk-articles-present",
        label: "At least one accepted manuscript assigned to issue",
        status: totalCount > 0 ? "ok" : "error",
        detail: totalCount > 0 ? `${totalCount} articles assigned` : "No articles assigned yet",
        fixHref: `/editor/issues/${issueId}`,
      },
      {
        id: "chk-issue-metadata",
        label: "Volume, number, and publication year configured",
        status: issue.volume > 0 && issue.number > 0 && issue.year > 0 ? "ok" : "error",
        detail: `Vol. ${issue.volume}, No. ${issue.number} (${issue.year})`,
      },
      {
        id: "chk-issue-title",
        label: "Issue thematic title provided (trilingual recommended)",
        status:
          issue.title && (issue.title.en || issue.title.fr || issue.title.ar)
            ? "ok"
            : "warning",
        detail: issue.title?.en || "No title defined",
      },
      {
        id: "chk-dois",
        label: "Digital Object Identifiers (DOIs) ready for assignment",
        status: "ok",
        detail: `Prefix 10.5555/journal.${issue.year}.${String(issue.volume).padStart(2, "0")}.${String(issue.number).padStart(2, "0")}.*`,
      },
    ];
  },

  async updateArticleMetadata(issueId: string, articleId: string, metadata: { doi?: string; order?: number }): Promise<void> {
    await simulateLatency(100, 200);
    const store = loadStore();
    requireRole(store, ["editor", "admin"]);

    const art = store.articles.find((a) => a.id === articleId && a.issueId === issueId);
    if (art) {
      if (metadata.doi) art.doi = metadata.doi;
      if (metadata.order !== undefined) art.order = metadata.order;
    }
    const sub = store.submissions.find((s) => s.id === articleId && s.issueId === issueId);
    if (sub) {
      if (metadata.doi) sub.doi = metadata.doi;
      if (metadata.order !== undefined) sub.articleOrder = metadata.order;
    }
    saveStore(store);
  },

  // ── Admin Operations ─────────────────────────────────────────────────────────

  async getAdminStats(): Promise<AdminStats> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["admin"]);

    return {
      totalUsers: store.users.length,
      totalSubmissions: store.submissions.length,
      totalArticles: store.articles.length,
      totalIssues: store.issues.length,
      usersThisMonth: 2,
      submissionsThisMonth: 4,
    };
  },

  async listUsers(): Promise<User[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["admin"]);
    return store.users;
  },

  async setUserRole(userId: string, role: Role): Promise<User> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const adminUser = requireRole(store, ["admin"]);

    const targetUser = store.users.find((u) => u.id === userId);
    if (!targetUser) throw new ApiError("User not found", 404, "NOT_FOUND");

    const oldRole = targetUser.role ?? "author";
    targetUser.role = role;

    recordAuditEntry(
      store,
      adminUser,
      "role_changed",
      "user",
      targetUser.id,
      `Changed role of ${targetUser.fullName} from ${oldRole} to ${role}`
    );

    saveStore(store);
    return targetUser;
  },

  async inviteUser(payload): Promise<User> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const adminUser = requireRole(store, ["admin"]);

    const newUser: User = {
      id: `usr-${Date.now()}`,
      fullName: payload.fullName,
      email: payload.email,
      role: payload.role,
      preferredLocale: "en",
    };

    store.users.push(newUser);

    recordAuditEntry(
      store,
      adminUser,
      "user_invited",
      "user",
      newUser.id,
      `Invited ${payload.fullName} (${payload.email}) with role ${payload.role}`
    );

    saveStore(store);
    return newUser;
  },

  async deactivateUser(userId: string): Promise<void> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const adminUser = requireRole(store, ["admin"]);

    const user = store.users.find((u) => u.id === userId);
    if (!user) throw new ApiError("User not found", 404, "NOT_FOUND");

    user.status = "deactivated";

    recordAuditEntry(
      store,
      adminUser,
      "user_deactivated",
      "user",
      user.id,
      `Deactivated account for ${user.fullName}`
    );

    saveStore(store);
  },

  async reactivateUser(userId: string): Promise<void> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const adminUser = requireRole(store, ["admin"]);

    const user = store.users.find((u) => u.id === userId);
    if (!user) throw new ApiError("User not found", 404, "NOT_FOUND");

    user.status = "active";

    recordAuditEntry(
      store,
      adminUser,
      "user_reactivated",
      "user",
      user.id,
      `Reactivated account for ${user.fullName}`
    );

    saveStore(store);
  },

  async getUserActivity(userId: string): Promise<UserActivity> {
    await simulateLatency(100, 200);
    const store = loadStore();
    requireRole(store, ["admin"]);

    const submissions = store.submissions.filter((s) => s.authorId === userId).length;
    const reviews = store.assignments.filter(
      (a) => a.reviewerId === userId && a.status === "completed"
    ).length;

    return {
      userId,
      submissions,
      reviews,
      lastSeen: new Date().toISOString(),
    };
  },

  async getSettings(): Promise<JournalSettings> {
    await simulateLatency(100, 200);
    const store = loadStore();
    return store.settings;
  },

  async updateSettings(settings): Promise<JournalSettings> {
    await simulateLatency(200, 400);
    const store = loadStore();
    const adminUser = requireRole(store, ["admin"]);

    store.settings = { ...store.settings, ...settings };

    recordAuditEntry(
      store,
      adminUser,
      "settings_updated",
      "system",
      "settings",
      `Updated journal configuration: ${Object.keys(settings).join(", ")}`
    );

    saveStore(store);
    return store.settings;
  },

  async getAuditLog(filters?: { actorId?: string; action?: string }): Promise<AuditEntry[]> {
    await simulateLatency(150, 300);
    const store = loadStore();
    requireRole(store, ["admin"]);

    let logs = [...(store.auditLog || [])];
    if (filters?.actorId) {
      logs = logs.filter((l) => l.actorId === filters.actorId);
    }
    if (filters?.action) {
      logs = logs.filter((l) => l.action === filters.action);
    }

    return logs.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  },

  async getEmailTemplates(): Promise<EmailTemplate[]> {
    await simulateLatency(100, 200);
    const store = loadStore();
    requireRole(store, ["admin"]);
    return store.emailTemplates || [];
  },

  async updateEmailTemplate(id: string, payload: Partial<EmailTemplate>): Promise<EmailTemplate> {
    await simulateLatency(150, 300);
    const store = loadStore();
    const adminUser = requireRole(store, ["admin"]);

    const tmpl = (store.emailTemplates || []).find((t) => t.id === id);
    if (!tmpl) throw new ApiError("Email template not found", 404, "NOT_FOUND");

    if (payload.subject !== undefined) tmpl.subject = payload.subject;
    if (payload.body !== undefined) tmpl.body = payload.body;

    recordAuditEntry(
      store,
      adminUser,
      "email_template_updated",
      "template",
      tmpl.id,
      `Updated email template: ${tmpl.key}`
    );

    saveStore(store);
    return tmpl;
  },

  async resetDemoData(): Promise<void> {
    await simulateLatency(150, 300);
    resetStoreDemoData();
  },
};
