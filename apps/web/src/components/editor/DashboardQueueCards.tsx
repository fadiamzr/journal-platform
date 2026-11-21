"use client";

import React from "react";
import { Link } from "@/i18n/routing";
import { useTranslations } from "next-intl";
import type { EditorDashboardStats } from "@/lib/domain/types";
import {
  FileCheck2,
  Users,
  Search,
  Scale,
  RotateCcw,
  CheckCircle2,
  Clock,
  ArrowRight,
} from "lucide-react";

interface DashboardQueueCardsProps {
  stats: EditorDashboardStats;
}

export function DashboardQueueCards({ stats }: DashboardQueueCardsProps) {
  const t = useTranslations("editorDashboard");

  const cards = [
    {
      id: "unverified",
      title: t("queueNeedsVerification"),
      description: t("queueNeedsVerificationDesc"),
      count: stats.awaitingBlindCopy,
      href: "/editor/pipeline?filter=unverified",
      icon: FileCheck2,
      accentClass: stats.awaitingBlindCopy > 0 ? "border-amber-300 bg-amber-50/40 text-amber-900" : "border-rule bg-paper text-ink",
      badgeClass: stats.awaitingBlindCopy > 0 ? "bg-amber-100 text-amber-900 font-bold" : "bg-paper-alt text-muted",
    },
    {
      id: "ready_for_review",
      title: t("queueReadyForReview"),
      description: t("queueReadyForReviewDesc"),
      count: stats.readyToStartReview,
      href: "/editor/pipeline?filter=ready_for_review",
      icon: Users,
      accentClass: stats.readyToStartReview > 0 ? "border-accent/40 bg-accent/5 text-ink" : "border-rule bg-paper text-ink",
      badgeClass: stats.readyToStartReview > 0 ? "bg-accent/15 text-accent font-bold" : "bg-paper-alt text-muted",
    },
    {
      id: "in_review",
      title: t("queueInReview"),
      description: t("queueInReviewDesc"),
      count: stats.inReview,
      href: "/editor/pipeline?status=in_review",
      icon: Search,
      accentClass: "border-rule bg-paper text-ink",
      badgeClass: "bg-paper-alt text-ink font-semibold",
    },
    {
      id: "decision_pending",
      title: t("queueDecisionPending"),
      description: t("queueDecisionPendingDesc"),
      count: stats.awaitingDecision,
      href: "/editor/pipeline?filter=decision_pending",
      icon: Scale,
      accentClass: stats.awaitingDecision > 0 ? "border-blue-300 bg-blue-50/30 text-blue-950" : "border-rule bg-paper text-ink",
      badgeClass: stats.awaitingDecision > 0 ? "bg-blue-100 text-blue-950 font-bold" : "bg-paper-alt text-muted",
    },
    {
      id: "revisions",
      title: t("queueRevisions"),
      description: t("queueRevisionsDesc"),
      count: stats.revisionsRequested,
      href: "/editor/pipeline?status=revisions_requested",
      icon: RotateCcw,
      accentClass: "border-rule bg-paper text-ink",
      badgeClass: "bg-paper-alt text-muted",
    },
    {
      id: "accepted",
      title: t("queueAccepted"),
      description: t("queueAcceptedDesc"),
      count: stats.accepted,
      href: "/editor/pipeline?status=accepted",
      icon: CheckCircle2,
      accentClass: "border-rule bg-paper text-ink",
      badgeClass: "bg-paper-alt text-ink",
    },
  ];

  return (
    <section aria-labelledby="editor-queues-heading" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <h2 id="editor-queues-heading" className="text-sm font-heading font-semibold uppercase tracking-wider text-muted">
          {t("title")}
        </h2>
        <div className="inline-flex items-center gap-1.5 text-xs text-muted font-body bg-paper px-2.5 py-1 rounded border border-rule self-start">
          <Clock className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
          <span>{t("medianDaysToDecision", { days: stats.medianDaysToDecision })}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.id}
              href={card.href as Parameters<typeof Link>[0]["href"]}
              className={`group block p-4 rounded border transition-all duration-150 hover:shadow-sm hover:border-ink/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${card.accentClass}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="p-2 rounded bg-paper/80 border border-rule group-hover:bg-paper transition-colors">
                  <Icon className="h-4 w-4 text-accent" strokeWidth={1.5} />
                </div>
                <span className={`text-sm px-2.5 py-0.5 rounded-full ${card.badgeClass}`}>
                  {card.count}
                </span>
              </div>
              <div className="mt-3">
                <h3 className="font-heading font-semibold text-sm text-ink group-hover:text-accent transition-colors flex items-center justify-between">
                  <span>{card.title}</span>
                  <ArrowRight className="h-3.5 w-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-accent" strokeWidth={1.5} />
                </h3>
                <p className="text-xs text-muted font-body mt-1 line-clamp-2 leading-relaxed">
                  {card.description}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
