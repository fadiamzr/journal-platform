"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { SubmissionStatus } from "@/lib/domain/types";

interface StatusBarChartProps {
  byStatus: Record<SubmissionStatus, number>;
}

export function StatusBarChart({ byStatus = {} as Record<SubmissionStatus, number> }: StatusBarChartProps) {
  const t = useTranslations("editorDashboard");
  const tStatus = useTranslations("status");

  const statuses: Array<{ key: SubmissionStatus; label: string; colorClass: string }> = [
    { key: "submitted", label: tStatus("submitted"), colorClass: "bg-blue-600" },
    { key: "in_review", label: tStatus("in_review"), colorClass: "bg-accent" },
    { key: "revisions_requested", label: tStatus("revisions_requested"), colorClass: "bg-amber-600" },
    { key: "accepted", label: tStatus("accepted"), colorClass: "bg-emerald-600" },
    { key: "rejected", label: tStatus("rejected"), colorClass: "bg-stone-500" },
    { key: "published", label: tStatus("published"), colorClass: "bg-teal-700" },
  ];

  const safeByStatus = byStatus || {};
  const maxCount = Math.max(1, ...statuses.map((s) => safeByStatus[s.key] || 0));

  const textAlt = t("chartTextAlt", {
    submitted: safeByStatus.submitted || 0,
    inReview: safeByStatus.in_review || 0,
    revisions: safeByStatus.revisions_requested || 0,
    accepted: safeByStatus.accepted || 0,
    rejected: safeByStatus.rejected || 0,
    published: safeByStatus.published || 0,
  });

  return (
    <div className="bg-paper rounded border border-rule p-4 space-y-4">
      <div>
        <h3 className="text-sm font-heading font-semibold text-ink">
          {t("chartTitle")}
        </h3>
        <p className="text-xs text-muted font-body mt-0.5">
          {t("chartSubtitle")}
        </p>
      </div>

      {/* Screen reader text alternative */}
      <p className="sr-only">{textAlt}</p>

      {/* CSS Accessible Bar Chart */}
      <div
        role="region"
        aria-label={t("chartTitle")}
        className="space-y-3 pt-2"
      >
        {statuses.map((item) => {
          const count = byStatus[item.key] || 0;
          const percentage = Math.round((count / maxCount) * 100);

          return (
            <div key={item.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs font-body">
                <span className="font-medium text-ink">{item.label}</span>
                <span className="text-muted font-mono">{count}</span>
              </div>
              <div className="h-3 w-full bg-paper-alt rounded-full overflow-hidden flex items-center">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${item.colorClass}`}
                  style={{ width: `${Math.max(percentage, count > 0 ? 4 : 0)}%` }}
                  role="progressbar"
                  aria-valuenow={count}
                  aria-valuemin={0}
                  aria-valuemax={maxCount}
                  aria-label={`${item.label}: ${count}`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
