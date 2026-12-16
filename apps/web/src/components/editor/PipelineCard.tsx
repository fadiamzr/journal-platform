"use client";

import React from "react";
import { Link, useRouter } from "@/i18n/routing";
import { useTranslations, useLocale } from "next-intl";
import type { EditorSubmissionView, Locale } from "@/lib/domain/types";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  MoreVertical,
  Clock,
  Users,
  CheckCircle2,
  AlertTriangle,
  Eye,
  FileCheck2,
  Play,
  Scale,
  Ban,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface PipelineCardProps {
  submission: EditorSubmissionView;
  onVerify?: (id: string, round: number) => void;
  onStartReview?: (id: string) => void;
  onDeskReject?: (id: string) => void;
}

export function PipelineCard({
  submission,
  onVerify,
  onStartReview,
  onDeskReject,
}: PipelineCardProps) {
  const t = useTranslations("editorPipeline");
  const tSub = useTranslations("editorSubmission");
  const locale = useLocale() as Locale;
  const router = useRouter();

  const titleText =
    submission.title[locale] ||
    submission.title.en ||
    submission.title.fr ||
    submission.title.ar ||
    submission.id;

  const currentVersion = submission.versions?.find(
    (v) => v.round === submission.currentRound
  );
  const isBlindVerified = currentVersion?.blindCopyVerified ?? false;
  // Editors/admins cannot act on submissions they authored.
  const canAct = !submission.isOwnSubmission;
  const primaryAuthor = submission.authors[0]?.fullName || "Unknown Author";

  return (
    <div className="group relative bg-paper rounded border border-rule hover:border-ink/40 transition-all p-3.5 space-y-3 shadow-xs">
      {/* Top Header: ID, Round, Actions */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
          <span>{submission.id}</span>
          <span>•</span>
          <span className="font-sans font-semibold text-ink">
            {t("roundBadge", { round: submission.currentRound })}
          </span>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Actions"
              className="p-1 rounded text-muted hover:text-ink hover:bg-paper-alt transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              <MoreVertical className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48 text-xs shadow-md">
            <DropdownMenuItem
              onClick={() => router.push(`/editor/${submission.id}` as Parameters<typeof router.push>[0])}
              className="cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 me-2 text-muted" strokeWidth={1.5} />
              <span>{t("quickView")}</span>
            </DropdownMenuItem>

            {canAct && submission.status === "submitted" && !isBlindVerified && onVerify && (
              <DropdownMenuItem
                onClick={() => onVerify(submission.id, submission.currentRound)}
                className="cursor-pointer text-accent font-medium"
              >
                <FileCheck2 className="h-3.5 w-3.5 me-2 text-accent" strokeWidth={1.5} />
                <span>{t("verifyBlind")}</span>
              </DropdownMenuItem>
            )}

            {canAct && submission.status === "submitted" && isBlindVerified && onStartReview && (
              <DropdownMenuItem
                onClick={() => onStartReview(submission.id)}
                className="cursor-pointer text-accent font-medium"
              >
                <Play className="h-3.5 w-3.5 me-2 text-accent" strokeWidth={1.5} />
                <span>{t("startReview")}</span>
              </DropdownMenuItem>
            )}

            {canAct && submission.status === "submitted" && onDeskReject && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => onDeskReject(submission.id)}
                  className="cursor-pointer text-danger focus:text-danger focus:bg-danger-bg"
                >
                  <Ban className="h-3.5 w-3.5 me-2 text-danger" strokeWidth={1.5} />
                  <span>{t("deskReject")}</span>
                </DropdownMenuItem>
              </>
            )}

            {submission.status === "in_review" && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => router.push(`/editor/${submission.id}?tab=reviewers` as Parameters<typeof router.push>[0])}
                  className="cursor-pointer"
                >
                  <Users className="h-3.5 w-3.5 me-2 text-muted" strokeWidth={1.5} />
                  <span>{t("assignReviewer")}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => router.push(`/editor/${submission.id}?tab=decision` as Parameters<typeof router.push>[0])}
                  className="cursor-pointer"
                >
                  <Scale className="h-3.5 w-3.5 me-2 text-muted" strokeWidth={1.5} />
                  <span>{t("makeDecision")}</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Title & Author */}
      <div>
        <Link
          href={`/editor/${submission.id}` as Parameters<typeof Link>[0]["href"]}
          className="font-heading font-semibold text-xs leading-snug text-ink hover:text-accent transition-colors line-clamp-2"
        >
          {titleText}
        </Link>
        <p className="text-[11px] text-muted font-body truncate mt-1">
          {primaryAuthor}
          {submission.authors.length > 1 && ` (+${submission.authors.length - 1})`}
        </p>
      </div>

      {/* Status Specific Indicators */}
      {submission.status === "submitted" && (
        <div className="pt-1">
          {isBlindVerified ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
              <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />
              <span>{tSub("blindVerifiedBadge")}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
              <AlertTriangle className="h-3 w-3" strokeWidth={1.5} />
              <span>{tSub("blindUnverifiedBadge")}</span>
            </span>
          )}
        </div>
      )}

      {submission.status === "in_review" && (
        <div className="pt-1 flex items-center justify-between text-[11px]">
          <span className="text-muted flex items-center gap-1">
            <Users className="h-3 w-3 text-muted" strokeWidth={1.5} />
            <span>
              {submission.assignmentCount > 0
                ? t("reviewsProgress", {
                    completed: submission.completedReviewCount,
                    total: submission.assignmentCount,
                  })
                : t("noReviewers")}
            </span>
          </span>

          {submission.isOverdue && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-danger bg-danger-bg px-1.5 py-0.5 rounded">
              {t("overdueBadge")}
            </span>
          )}
        </div>
      )}

      {/* Footer: Days in Status + Badge */}
      <div className="pt-2 border-t border-rule flex items-center justify-between text-[11px] text-muted">
        <span className="flex items-center gap-1">
          <Clock className="h-3 w-3" strokeWidth={1.5} />
          <span>{t("daysInStatus", { days: submission.daysInCurrentStatus })}</span>
        </span>
        <span className="flex items-center gap-1.5">
          {submission.isOwnSubmission && (
            <span className="text-[10px] font-semibold text-danger bg-danger-bg px-1.5 py-0.5 rounded">
              {t("ownSubmissionBadge")}
            </span>
          )}
          <StatusBadge status={submission.status} className="text-[10px]" />
        </span>
      </div>
    </div>
  );
}
