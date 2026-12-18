"use client";

import React, { useEffect, useState, useCallback, use } from "react";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { useTranslations, useLocale } from "next-intl";
import { api, isOperationAvailable } from "@/lib/api";
import { useSession } from "@/lib/auth/session-context";
import type {
  Submission,
  EditorReviewView,
  ReviewAssignment,
  Locale,
} from "@/lib/domain/types";
import { SubmissionDetailTabs } from "@/components/editor/SubmissionDetailTabs";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { RefreshCw, ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/routing";

interface EditorSubmissionDetailPageProps {
  params: Promise<{ id: string; locale: string }>;
}

export default function EditorSubmissionDetailPage({
  params,
}: EditorSubmissionDetailPageProps) {
  const resolvedParams = use(params);
  const submissionId = resolvedParams.id;
  const locale = useLocale() as Locale;
  const { user } = useSession();
  const tPages = useTranslations("liveKeys.pages");
  const tCommon = useTranslations("common");
  const tNav = useTranslations("portalNav");

  const [submission, setSubmission] = useState<Submission | null>(null);
  const [assignments, setAssignments] = useState<ReviewAssignment[]>([]);
  const [reviews, setReviews] = useState<EditorReviewView[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const sub = await api.getSubmissionAdmin(submissionId);
      if (!sub) {
        setError(tPages("submissionNotFound"));
        return;
      }
      setSubmission(sub);

      const [reviewsData] = await Promise.all([
        isOperationAvailable("getEditorReviews")
          ? api.getEditorReviews(submissionId).catch(() => [])
          : ([] as EditorReviewView[]),
      ]);
      setReviews(reviewsData);
      setAssignments([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load submission");
    } finally {
      setIsLoading(false);
    }
  }, [submissionId, tPages]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const isAuthorConflict = Boolean(
    user &&
      submission &&
      (submission.authorId === user.id ||
        submission.authors.some(
          (a) => a.email && a.email.toLowerCase() === user.email.toLowerCase()
        ))
  );

  const handleVerifyBlindCopy = async (round: number) => {
    await api.verifyBlindCopy(submissionId, round);
    loadData();
  };

  const handleRejectBlindCopy = async (round: number, note: string) => {
    await api.rejectBlindCopy(submissionId, round, note);
    loadData();
  };

  const handleSendReminder = async (assignmentId: string) => {
    if (!isOperationAvailable("sendReminder")) {
      toast.error(tCommon("notAvailableYet"));
      return;
    }
    await api.sendReminder(assignmentId);
    loadData();
  };

  const handleExtendDeadline = async (assignmentId: string, newDate: string) => {
    if (!isOperationAvailable("extendDeadline")) {
      toast.error(tCommon("notAvailableYet"));
      return;
    }
    await api.extendDeadline(assignmentId, newDate);
    loadData();
  };

  const handleRemoveAssignment = async (assignmentId: string) => {
    if (!isOperationAvailable("removeAssignment")) {
      toast.error(tCommon("notAvailableYet"));
      return;
    }
    await api.removeAssignment(assignmentId);
    loadData();
  };

  const titleText = submission
    ? submission.title[locale] ||
      submission.title.en ||
      submission.title.fr ||
      submission.title.ar ||
      submission.id
    : "Manuscript";

  return (
    <PortalLayout
      allowedRoles={["editor", "admin"]}
      breadcrumbs={[
        { label: tNav("editorDashboard"), href: "/editor" },
        { label: "Pipeline", href: "/editor/pipeline" },
        { label: submission?.id || "Manuscript" },
      ]}
    >
      <div className="space-y-6">
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-rule">
          <div className="space-y-1">
            <Link
              href="/editor/pipeline"
              className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink transition-colors mb-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Back to Pipeline</span>
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs text-muted">
                {submission?.id}
              </span>
              {submission && <StatusBadge status={submission.status} />}
              {submission && (
                <span className="text-xs text-muted font-mono">
                  Round {submission.currentRound}
                </span>
              )}
            </div>
            <h1 className="text-xl md:text-2xl font-heading font-bold text-ink leading-snug max-w-3xl">
              {titleText}
            </h1>
          </div>
        </div>

        {/* Loading / Error States */}
        {isLoading && (
          <div className="p-12 text-center text-xs text-muted animate-pulse">
            {tCommon("loading")}
          </div>
        )}

        {error && (
          <div className="p-6 rounded bg-danger-bg border border-danger/30 text-center space-y-3">
            <p className="text-xs text-danger font-medium">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={loadData}
              className="text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{tCommon("retry")}</span>
            </Button>
          </div>
        )}

        {submission && !isLoading && (
          <SubmissionDetailTabs
            submission={submission}
            assignments={assignments}
            reviews={reviews}
            isAuthorConflict={isAuthorConflict}
            onRefresh={loadData}
            onVerifyBlindCopy={handleVerifyBlindCopy}
            onRejectBlindCopy={handleRejectBlindCopy}
            onSendReminder={handleSendReminder}
            onExtendDeadline={handleExtendDeadline}
            onRemoveAssignment={handleRemoveAssignment}
          />
        )}
      </div>
    </PortalLayout>
  );
}
