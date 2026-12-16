"use client";

import React from "react";
import { Link, useRouter } from "@/i18n/routing";
import { useTranslations, useLocale } from "next-intl";
import type { EditorSubmissionView, Locale } from "@/lib/domain/types";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Eye, MoreHorizontal, FileCheck2, Play, Ban } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface PipelineTableViewProps {
  submissions: EditorSubmissionView[];
  onVerify?: (id: string, round: number) => void;
  onStartReview?: (id: string) => void;
  onDeskReject?: (id: string) => void;
}

export function PipelineTableView({
  submissions,
  onVerify,
  onStartReview,
  onDeskReject,
}: PipelineTableViewProps) {
  const t = useTranslations("editorPipeline");
  const locale = useLocale() as Locale;
  const router = useRouter();

  if (submissions.length === 0) {
    return (
      <div className="p-8 text-center bg-paper rounded border border-rule text-xs text-muted">
        {t("filterAll")}
      </div>
    );
  }

  return (
    <div className="bg-paper rounded border border-rule overflow-x-auto shadow-xs">
      <table className="w-full text-xs text-start font-body divide-y divide-rule">
        <thead className="bg-paper-alt/60 text-muted font-heading font-semibold text-[11px] uppercase tracking-wider">
          <tr>
            <th scope="col" className="px-4 py-3 text-start">
              ID
            </th>
            <th scope="col" className="px-4 py-3 text-start min-w-[240px]">
              Title & Authors
            </th>
            <th scope="col" className="px-4 py-3 text-start">
              Status
            </th>
            <th scope="col" className="px-4 py-3 text-start">
              Round
            </th>
            <th scope="col" className="px-4 py-3 text-start">
              Reviews
            </th>
            <th scope="col" className="px-4 py-3 text-start">
              Stage Duration
            </th>
            <th scope="col" className="px-4 py-3 text-end">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {submissions.map((sub) => {
            const titleText =
              sub.title[locale] ||
              sub.title.en ||
              sub.title.fr ||
              sub.title.ar ||
              sub.id;

            const currentVersion = sub.versions?.find(
              (v) => v.round === sub.currentRound
            );
            const isBlindVerified = currentVersion?.blindCopyVerified ?? false;
            // Editors/admins cannot act on submissions they authored.
            const canAct = !sub.isOwnSubmission;
            const primaryAuthor = sub.authors[0]?.fullName || "Unknown";

            return (
              <tr
                key={sub.id}
                className="hover:bg-paper-alt/40 transition-colors"
              >
                <td className="px-4 py-3 font-mono text-[11px] text-muted whitespace-nowrap">
                  {sub.id}
                </td>
                <td className="px-4 py-3 space-y-0.5">
                  <Link
                    href={`/editor/${sub.id}` as Parameters<typeof Link>[0]["href"]}
                    className="font-heading font-semibold text-xs text-ink hover:text-accent transition-colors block line-clamp-1"
                  >
                    {titleText}
                  </Link>
                  <div className="text-[11px] text-muted truncate">
                    {primaryAuthor}
                    {sub.authors.length > 1 && ` (+${sub.authors.length - 1})`}
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="flex items-center gap-1.5">
                    <StatusBadge status={sub.status} className="text-[10px]" />
                    {sub.isOwnSubmission && (
                      <span className="text-[10px] font-semibold text-danger bg-danger-bg px-1.5 py-0.5 rounded">
                        {t("ownSubmissionBadge")}
                      </span>
                    )}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                  {t("roundBadge", { round: sub.currentRound })}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-[11px]">
                  {sub.status === "in_review" ? (
                    <span className="flex items-center gap-1.5">
                      <span>
                        {sub.assignmentCount > 0
                          ? `${sub.completedReviewCount}/${sub.assignmentCount}`
                          : "0"}
                      </span>
                      {sub.isOverdue && (
                        <span className="text-[10px] font-bold text-danger bg-danger-bg px-1.5 py-0.5 rounded">
                          {t("overdueBadge")}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-muted whitespace-nowrap">
                  {t("daysInStatus", { days: sub.daysInCurrentStatus })}
                </td>
                <td className="px-4 py-3 text-end whitespace-nowrap">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label="Actions"
                        className="p-1 rounded text-muted hover:text-ink hover:bg-paper-alt transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                      >
                        <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48 text-xs shadow-md">
                      <DropdownMenuItem
                        onClick={() => router.push(`/editor/${sub.id}` as Parameters<typeof router.push>[0])}
                        className="cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 me-2 text-muted" strokeWidth={1.5} />
                        <span>{t("quickView")}</span>
                      </DropdownMenuItem>

                      {canAct && sub.status === "submitted" && !isBlindVerified && onVerify && (
                        <DropdownMenuItem
                          onClick={() => onVerify(sub.id, sub.currentRound)}
                          className="cursor-pointer text-accent font-medium"
                        >
                          <FileCheck2 className="h-3.5 w-3.5 me-2 text-accent" strokeWidth={1.5} />
                          <span>{t("verifyBlind")}</span>
                        </DropdownMenuItem>
                      )}

                      {canAct && sub.status === "submitted" && isBlindVerified && onStartReview && (
                        <DropdownMenuItem
                          onClick={() => onStartReview(sub.id)}
                          className="cursor-pointer text-accent font-medium"
                        >
                          <Play className="h-3.5 w-3.5 me-2 text-accent" strokeWidth={1.5} />
                          <span>{t("startReview")}</span>
                        </DropdownMenuItem>
                      )}

                      {canAct && sub.status === "submitted" && onDeskReject && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => onDeskReject(sub.id)}
                            className="cursor-pointer text-danger focus:text-danger focus:bg-danger-bg"
                          >
                            <Ban className="h-3.5 w-3.5 me-2 text-danger" strokeWidth={1.5} />
                            <span>{t("deskReject")}</span>
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
