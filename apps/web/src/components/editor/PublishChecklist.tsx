"use client";

import React from "react";
import { keyLabel } from "@/lib/i18n/key-label";
import { useTranslations } from "next-intl";
import type { ChecklistItem } from "@/lib/domain/types";
import { Link } from "@/i18n/routing";
import { CheckCircle2, AlertTriangle, AlertCircle, ArrowUpRight } from "lucide-react";

interface PublishChecklistProps {
  checklist: ChecklistItem[];
}

export function PublishChecklist({ checklist }: PublishChecklistProps) {
  const tChecks = useTranslations("liveKeys.checklist");
  const t = useTranslations("issueBuilder");

  return (
    <div className="bg-paper rounded border border-rule p-4 space-y-3">
      <div>
        <h3 className="text-xs font-heading font-semibold uppercase tracking-wider text-ink">
          {t("checklistHeading")}
        </h3>
        <p className="text-[11px] text-muted font-body mt-0.5">
          {t("checklistDesc")}
        </p>
      </div>

      <div className="divide-y divide-rule border border-rule rounded overflow-hidden text-xs">
        {checklist.map((item) => {
          const isOk = item.status === "ok";
          const isWarning = item.status === "warning";

          return (
            <div
              key={item.id}
              className={`p-3 flex items-start justify-between gap-3 ${
                isOk
                  ? "bg-paper"
                  : isWarning
                  ? "bg-amber-50/40"
                  : "bg-danger-bg/40"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {isOk ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0 mt-0.5" strokeWidth={1.5} />
                ) : isWarning ? (
                  <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" strokeWidth={1.5} />
                ) : (
                  <AlertCircle className="h-4 w-4 text-danger flex-shrink-0 mt-0.5" strokeWidth={1.5} />
                )}

                <div className="space-y-0.5">
                  <div className="font-semibold text-ink">{keyLabel(tChecks, item.label)}</div>
                  {item.detail && (
                    <div className="text-[11px] text-muted font-mono">
                      {item.detail}
                    </div>
                  )}
                </div>
              </div>

              {item.fixHref && !isOk && (
                <Link
                  href={item.fixHref as Parameters<typeof Link>[0]["href"]}
                  className="text-[11px] text-accent hover:underline inline-flex items-center gap-1 font-medium flex-shrink-0"
                >
                  <span>Resolve</span>
                  <ArrowUpRight className="h-3 w-3" strokeWidth={1.5} />
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
