"use client";

import React, { useState, useEffect } from "react";
import { useTranslations, useLocale } from "next-intl";
import type {
  Submission,
  EditorReviewView,
  ReviewAssignment,
  Locale,
} from "@/lib/domain/types";
import { BlindCopyCheckPanel } from "./BlindCopyCheckPanel";
import { AssignReviewerDialog } from "./AssignReviewerDialog";
import { DecisionPanel } from "./DecisionPanel";
import { EditorNotesThread } from "./EditorNotesThread";
import { Timeline } from "@/components/shared/Timeline";
import { Button } from "@/components/ui/button";
import {
  FileText,
  Users,
  Search,
  Scale,
  Lock,
  History,
  Info,
  Download,
  Bell,
  Calendar,
  UserX,
  Star,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { stripHonorifics } from "@/lib/utils";
import { api, isOperationAvailable } from "@/lib/api";
import { ComingSoon } from "@/components/portal/ComingSoon";

interface SubmissionDetailTabsProps {
  submission: Submission;
  assignments: ReviewAssignment[];
  reviews: EditorReviewView[];
  isAuthorConflict: boolean;
  onRefresh: () => void;
  onVerifyBlindCopy: (round: number) => Promise<void>;
  onRejectBlindCopy: (round: number, note: string) => Promise<void>;
  onSendReminder: (assignmentId: string) => Promise<void>;
  onExtendDeadline: (assignmentId: string, newDate: string) => Promise<void>;
  onRemoveAssignment: (assignmentId: string) => Promise<void>;
}

export function SubmissionDetailTabs({
  submission,
  assignments,
  reviews,
  isAuthorConflict,
  onRefresh,
  onVerifyBlindCopy,
  onRejectBlindCopy,
  onSendReminder,
  onExtendDeadline,
  onRemoveAssignment,
}: SubmissionDetailTabsProps) {
  const t = useTranslations("editorSubmission");
  const locale = useLocale() as Locale;

  const [manuscriptUrl, setManuscriptUrl] = useState<string | null>(null);
  const [blindCopyUrl, setBlindCopyUrl] = useState<string | null>(null);
  const [fileUrlsLoading, setFileUrlsLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<
    | "overview"
    | "manuscript"
    | "reviewers"
    | "reviews"
    | "decision"
    | "notes"
    | "history"
  >("overview");

  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function fetchFileUrls() {
      if (!isOperationAvailable("getFileUrl")) return;
      setFileUrlsLoading(true);
      try {
        const [m, b] = await Promise.all([
          api.getFileUrl(submission.id, "manuscript", submission.currentRound).catch(() => null),
          api.getFileUrl(submission.id, "blind-copy", submission.currentRound).catch(() => null),
        ]);
        if (!cancelled) {
          setManuscriptUrl(m?.url ?? null);
          setBlindCopyUrl(b?.url ?? null);
        }
      } catch {
        // Ignore errors; file URLs are optional
      } finally {
        if (!cancelled) setFileUrlsLoading(false);
      }
    }
    fetchFileUrls();
    return () => {
      cancelled = true;
    };
  }, [submission.id, submission.currentRound]);

  const tabs = [
    { id: "overview", label: t("tabOverview"), icon: Info },
    { id: "manuscript", label: t("tabManuscript"), icon: FileText },
    {
      id: "reviewers",
      label: t("tabReviewers", { count: assignments.length }),
      icon: Users,
    },
    {
      id: "reviews",
      label: t("tabReviews", { count: reviews.length }),
      icon: Search,
    },
    { id: "decision", label: t("tabDecision"), icon: Scale },
    { id: "notes", label: t("tabNotes", { count: "" }), icon: Lock },
    { id: "history", label: t("tabHistory"), icon: History },
  ] as const;

  const handleReminder = async (assignmentId: string) => {
    try {
      await onSendReminder(assignmentId);
      toast.success(t("reminderSent"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send reminder");
    }
  };

  const handleExtend = async (assignmentId: string) => {
    const defaultDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];
    const newDate = window.prompt("Enter new due date (YYYY-MM-DD):", defaultDate);
    if (!newDate) return;

    try {
      await onExtendDeadline(assignmentId, new Date(newDate).toISOString());
      toast.success(t("deadlineExtended"));
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to extend deadline");
    }
  };

  const handleRemove = async (assignmentId: string) => {
    if (!window.confirm("Are you sure you want to unassign this reviewer?")) return;
    try {
      await onRemoveAssignment(assignmentId);
      toast.success(t("reviewerRemoved"));
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove reviewer");
    }
  };

  // Calculate review score averages
  const avgScores = reviews.length > 0
    ? {
        originality: (reviews.reduce((sum, r) => sum + r.scores.originality, 0) / reviews.length).toFixed(1),
        methodology: (reviews.reduce((sum, r) => sum + r.scores.methodology, 0) / reviews.length).toFixed(1),
        clarity: (reviews.reduce((sum, r) => sum + r.scores.clarity, 0) / reviews.length).toFixed(1),
        significance: (reviews.reduce((sum, r) => sum + r.scores.significance, 0) / reviews.length).toFixed(1),
        relevance: (reviews.reduce((sum, r) => sum + r.scores.relevance, 0) / reviews.length).toFixed(1),
      }
    : null;

  const totalAvg = avgScores
    ? (
        (Number(avgScores.originality) +
          Number(avgScores.methodology) +
          Number(avgScores.clarity) +
          Number(avgScores.significance) +
          Number(avgScores.relevance)) /
        5
      ).toFixed(1)
    : null;

  return (
    <div className="space-y-6">
      {/* Conflict of Interest Banner */}
      {isAuthorConflict && (
        <div className="p-4 rounded bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-start gap-3">
          <ShieldAlert className="h-4 w-4 text-amber-700 flex-shrink-0 mt-0.5" strokeWidth={1.5} />
          <div>
            <span className="font-semibold block">Conflict of Interest Policy Activated</span>
            <p className="mt-0.5">{t("coiWarning")}</p>
          </div>
        </div>
      )}

      {/* Tabs Navigation */}
      <div className="border-b border-rule">
        <nav
          className="flex space-x-1 sm:space-x-2 overflow-x-auto pb-px"
          aria-label="Submission Tabs"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`group inline-flex items-center gap-2 px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${
                  isActive
                    ? "border-accent text-accent font-semibold"
                    : "border-transparent text-muted hover:text-ink hover:border-rule"
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    isActive ? "text-accent" : "text-muted group-hover:text-ink"
                  }`}
                  strokeWidth={1.5}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab Panels */}
      <div>
        {/* Tab 1: Overview */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* Authors Section */}
            <div className="bg-paper rounded border border-rule p-5 space-y-4">
              <h3 className="text-sm font-heading font-semibold text-ink">
                {t("authorIdentity")}
              </h3>
              <div className="divide-y divide-rule border border-rule rounded overflow-hidden">
                {submission.authors.map((au, idx) => (
                  <div key={idx} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-ink flex items-center gap-2">
                        <span>{stripHonorifics(au.fullName)}</span>
                        {au.isCorresponding && (
                          <span className="text-[10px] font-medium bg-accent/15 text-accent px-2 py-0.5 rounded-full">
                            {t("correspondingAuthor")}
                          </span>
                        )}
                      </div>
                      <div className="text-muted text-[11px] mt-0.5">
                        {au.affiliations.join(", ") || "No affiliation specified"}
                      </div>
                    </div>
                    <div className="text-muted text-[11px] space-y-0.5 sm:text-end font-mono">
                      {au.email && <div>{au.email}</div>}
                      {au.orcid && <div>ORCID: {au.orcid}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Multilingual Metadata */}
            <div className="bg-paper rounded border border-rule p-5 space-y-4">
              <h3 className="text-sm font-heading font-semibold text-ink">
                {t("metadataTitle")}
              </h3>
              <div className="space-y-4 text-xs font-body">
                <div>
                  <span className="text-muted font-semibold block text-[11px] uppercase tracking-wider mb-1">
                    {t("abstract")}
                  </span>
                  <p className="text-ink leading-relaxed whitespace-pre-wrap bg-paper-alt/50 p-3 rounded border border-rule">
                    {submission.abstract[locale] ||
                      submission.abstract.en ||
                      submission.abstract.fr ||
                      submission.abstract.ar ||
                      "No abstract provided"}
                  </p>
                </div>

                <div>
                  <span className="text-muted font-semibold block text-[11px] uppercase tracking-wider mb-1">
                    {t("keywords")}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      submission.keywords[locale] ||
                      submission.keywords.en ||
                      submission.keywords.fr ||
                      submission.keywords.ar ||
                      []
                    ).map((kw, i) => (
                      <span
                        key={i}
                        className="bg-paper px-2.5 py-0.5 rounded border border-rule text-xs text-ink"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>

                {submission.coverLetter && (
                  <div>
                    <span className="text-muted font-semibold block text-[11px] uppercase tracking-wider mb-1">
                      Cover Letter
                    </span>
                    <p className="text-ink text-xs leading-relaxed whitespace-pre-wrap bg-paper-alt/30 p-3 rounded border border-rule">
                      {submission.coverLetter}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Manuscript & Blind Copy */}
        {activeTab === "manuscript" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Primary Manuscript Card */}
              <div className="bg-paper rounded border border-rule p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-heading font-semibold text-ink flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-muted" strokeWidth={1.5} />
                    <span>Primary Manuscript (Identified)</span>
                  </span>
                  <span className="text-[10px] font-mono text-muted">Round {submission.currentRound}</span>
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  Full version containing author identities, affiliations, and acknowledgments.
                </p>
                <div className="pt-2">
                  {manuscriptUrl ? (
                    <a
                      href={manuscriptUrl}
                      download
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Download Primary PDF</span>
                    </a>
                  ) : (
                    <span className="text-[10px] text-muted font-mono">
                      {fileUrlsLoading ? "Loading URL…" : "Signed URL unavailable"}
                    </span>
                  )}
                </div>
              </div>

              {/* Anonymized Blind Copy Card */}
              <div className="bg-paper rounded border border-rule p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-heading font-semibold text-ink flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-accent" strokeWidth={1.5} />
                    <span>Anonymized Blind Copy</span>
                  </span>
                  <span className="text-[10px] font-mono text-muted">Round {submission.currentRound}</span>
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  Anonymized version reviewed by peer reviewers. Must not contain author identities.
                </p>
                <div className="pt-2">
                  {blindCopyUrl ? (
                    <a
                      href={blindCopyUrl}
                      download
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Download Blind Copy PDF</span>
                    </a>
                  ) : (
                    <span className="text-[10px] text-muted font-mono">
                      {fileUrlsLoading ? "Loading URL…" : "Signed URL unavailable"}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Blind Copy Verification Tool */}
            <BlindCopyCheckPanel
              submission={submission}
              onUpdated={onRefresh}
              onVerify={onVerifyBlindCopy}
              onReject={onRejectBlindCopy}
              disabled={isAuthorConflict}
            />
          </div>
        )}

        {/* Tab 3: Reviewers */}
        {activeTab === "reviewers" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-heading font-semibold text-ink">
                  Assigned Reviewers (Round {submission.currentRound})
                </h3>
                <p className="text-xs text-muted">
                  Peer reviewer invitations, progress tracking, and deadlines.
                </p>
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => setIsAssignDialogOpen(true)}
                disabled={isAuthorConflict || !isOperationAvailable("assignReviewer")}
                className="text-xs gap-1.5"
              >
                <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{t("inviteReviewerButton")}</span>
              </Button>
            </div>

            {assignments.length === 0 ? (
              <div className="p-8 text-center bg-paper rounded border border-rule text-xs text-muted">
                {t("unassignedReviewers")}
              </div>
            ) : (
              <div className="bg-paper rounded border border-rule divide-y divide-rule overflow-hidden shadow-xs">
                {assignments.map((asg) => (
                  <div
                    key={asg.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-ink">
                          Reviewer {asg.reviewerId}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-paper-alt uppercase">
                          {asg.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted font-mono flex items-center gap-3">
                        <span>Invited: {new Date(asg.invitedAt).toLocaleDateString()}</span>
                        <span>•</span>
                        <span>Due: {new Date(asg.dueAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleReminder(asg.id)}
                        disabled={isAuthorConflict || asg.status === "completed"}
                        className="text-xs gap-1"
                      >
                        <Bell className="h-3 w-3" strokeWidth={1.5} />
                        <span>{t("sendReminder")}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleExtend(asg.id)}
                        disabled={isAuthorConflict || asg.status === "completed"}
                        className="text-xs gap-1"
                      >
                        <Calendar className="h-3 w-3" strokeWidth={1.5} />
                        <span>{t("extendDeadline")}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemove(asg.id)}
                        disabled={isAuthorConflict || asg.status === "completed"}
                        className="text-xs text-danger hover:bg-danger-bg gap-1"
                      >
                        <UserX className="h-3 w-3" strokeWidth={1.5} />
                        <span>{t("removeReviewer")}</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isOperationAvailable("assignReviewer") ? (
              <AssignReviewerDialog
                isOpen={isAssignDialogOpen}
                onClose={() => setIsAssignDialogOpen(false)}
                submissionId={submission.id}
                round={submission.currentRound}
                onAssigned={onRefresh}
              />
            ) : null}
          </div>
        )}

        {/* Tab 4: Reviews */}
        {activeTab === "reviews" && (
          <div className="space-y-6">
            {reviews.length === 0 ? (
              <div className="p-8 text-center bg-paper rounded border border-rule text-xs text-muted">
                {t("noReviewsYet")}
              </div>
            ) : (
              <>
                {/* Aggregate Scores Summary Card */}
                {avgScores && (
                  <div className="bg-paper rounded border border-rule p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-rule pb-3">
                      <div>
                        <h4 className="text-sm font-heading font-semibold text-ink">
                          {t("scoresSummary")}
                        </h4>
                        <p className="text-xs text-muted">
                          Aggregated evaluation across {reviews.length} reviewer reports
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 bg-accent/10 text-accent px-3 py-1 rounded font-mono font-bold text-sm">
                        <Star className="h-4 w-4 fill-accent" strokeWidth={1.5} />
                        <span>{t("averageScore", { score: totalAvg || "0" })}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center text-xs">
                      <div className="p-2.5 rounded bg-paper-alt/50 border border-rule">
                        <div className="text-muted text-[10px] uppercase font-semibold">{t("originality")}</div>
                        <div className="text-base font-mono font-bold text-ink mt-0.5">{avgScores.originality}</div>
                      </div>
                      <div className="p-2.5 rounded bg-paper-alt/50 border border-rule">
                        <div className="text-muted text-[10px] uppercase font-semibold">{t("methodology")}</div>
                        <div className="text-base font-mono font-bold text-ink mt-0.5">{avgScores.methodology}</div>
                      </div>
                      <div className="p-2.5 rounded bg-paper-alt/50 border border-rule">
                        <div className="text-muted text-[10px] uppercase font-semibold">{t("clarity")}</div>
                        <div className="text-base font-mono font-bold text-ink mt-0.5">{avgScores.clarity}</div>
                      </div>
                      <div className="p-2.5 rounded bg-paper-alt/50 border border-rule">
                        <div className="text-muted text-[10px] uppercase font-semibold">{t("significance")}</div>
                        <div className="text-base font-mono font-bold text-ink mt-0.5">{avgScores.significance}</div>
                      </div>
                      <div className="p-2.5 rounded bg-paper-alt/50 border border-rule">
                        <div className="text-muted text-[10px] uppercase font-semibold">{t("relevance")}</div>
                        <div className="text-base font-mono font-bold text-ink mt-0.5">{avgScores.relevance}</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Individual Reviewer Cards */}
                <div className="space-y-4">
                  {reviews.map((rev, index) => (
                    <div
                      key={rev.assignmentId || index}
                      className="bg-paper rounded border border-rule p-5 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-rule pb-3">
                        <div>
                          <div className="text-xs font-heading font-semibold text-ink flex items-center gap-2">
                            <span>Reviewer {index + 1}: {stripHonorifics(rev.reviewerName)}</span>
                            {rev.reviewerAffiliation && (
                              <span className="text-muted text-[11px] font-normal">
                                ({rev.reviewerAffiliation})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted font-mono mt-0.5">
                            Round {rev.round} • Submitted {rev.submittedAt ? new Date(rev.submittedAt).toLocaleDateString() : "Draft"}
                          </div>
                        </div>

                        <span className="text-xs px-2.5 py-1 rounded font-semibold self-start sm:self-auto bg-paper-alt border border-rule">
                          {rev.recommendation.replace("_", " ").toUpperCase()}
                        </span>
                      </div>

                      {/* Comments to Author */}
                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold text-muted uppercase tracking-wider">
                          {t("commentsToAuthor")}
                        </span>
                        <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap bg-paper-alt/40 p-3 rounded border border-rule">
                          {rev.commentsToAuthor}
                        </p>
                      </div>

                      {/* Confidential Comments to Editor */}
                      {rev.confidentialCommentsToEditor && (
                        <div className="space-y-1 bg-amber-50/50 p-3 rounded border border-amber-200">
                          <span className="text-[11px] font-semibold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                            <Lock className="h-3 w-3 text-amber-800" strokeWidth={1.5} />
                            <span>{t("confidentialComments")}</span>
                          </span>
                          <p className="text-xs text-amber-950 leading-relaxed whitespace-pre-wrap mt-1">
                            {rev.confidentialCommentsToEditor}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 5: Decision */}
        {activeTab === "decision" && (
          <>
            {isOperationAvailable("decide") ? (
              <DecisionPanel
                submission={submission}
                reviews={reviews}
                onDecisionMade={onRefresh}
                disabled={isAuthorConflict}
              />
            ) : (
              <ComingSoon role="editor" />
            )}
          </>
        )}

        {/* Tab 6: Notes */}
        {activeTab === "notes" && (
          <>
            {isOperationAvailable("addEditorNote") ? (
              <EditorNotesThread submissionId={submission.id} />
            ) : (
              <ComingSoon role="editor" />
            )}
          </>
        )}

        {/* Tab 7: History */}
        {activeTab === "history" && (
          <div className="bg-paper rounded border border-rule p-5 space-y-4">
            <h3 className="text-sm font-heading font-semibold text-ink flex items-center gap-2">
              <History className="h-4 w-4 text-accent" strokeWidth={1.5} />
              <span>{t("historyHeading")}</span>
            </h3>
            {submission.history && submission.history.length > 0 ? (
              <Timeline events={submission.history} />
            ) : (
              <p className="text-xs text-muted">
                Manuscript submitted on {submission.submittedAt ? new Date(submission.submittedAt).toLocaleDateString() : "Draft"}.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
