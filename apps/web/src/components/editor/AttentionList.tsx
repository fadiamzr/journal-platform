"use client";

import React from "react";
import { Link } from "@/i18n/routing";
import { keyLabel } from "@/lib/i18n/key-label";
import { useTranslations, useLocale } from "next-intl";
import type { NeedsAttentionItem, Locale } from "@/lib/domain/types";
import { AlertCircle, ArrowUpRight, Clock } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";

interface AttentionListProps {
  items: NeedsAttentionItem[];
}

export function AttentionList({ items }: AttentionListProps) {
  const tReasons = useTranslations("liveKeys.attention");
  const t = useTranslations("editorDashboard");
  const locale = useLocale() as Locale;

  if (items.length === 0) {
    return (
      <div className="p-8 text-center bg-paper rounded border border-rule">
        <p className="text-xs text-muted font-body">{t("attentionEmpty")}</p>
      </div>
    );
  }

  return (
    <div className="bg-paper rounded border border-rule divide-y divide-rule overflow-hidden">
      {items.map((item) => {
        const titleText =
          item.title[locale] ||
          item.title.en ||
          item.title.fr ||
          item.title.ar ||
          item.submissionId;

        const urgencyColor =
          item.urgency === "high"
            ? "bg-danger-bg text-danger border-danger/30"
            : item.urgency === "medium"
            ? "bg-amber-100 text-amber-900 border-amber-300"
            : "bg-paper-alt text-muted border-rule";

        return (
          <div
            key={item.submissionId}
            className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-paper-alt/40 transition-colors"
          >
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded border ${urgencyColor}`}
                >
                  {t(
                    item.urgency === "high"
                      ? "urgencyHigh"
                      : item.urgency === "medium"
                      ? "urgencyMedium"
                      : "urgencyLow"
                  )}
                </span>
                <StatusBadge status={item.status} className="text-[10px]" />
                <span className="text-[11px] text-muted flex items-center gap-1">
                  <Clock className="h-3 w-3" strokeWidth={1.5} />
                  <span>{t("daysWaiting", { days: item.daysWaiting })}</span>
                </span>
              </div>

              <h4 className="text-sm font-heading font-semibold text-ink truncate">
                {titleText}
              </h4>
              <p className="text-xs text-muted font-body flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 text-accent flex-shrink-0" strokeWidth={1.5} />
                <span>{keyLabel(tReasons, item.reason)}</span>
              </p>
            </div>

            <div className="flex-shrink-0">
              <Link
                href={`/editor/${item.submissionId}` as Parameters<typeof Link>[0]["href"]}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-ink text-paper hover:bg-ink/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span>{t("actionReview")}</span>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
