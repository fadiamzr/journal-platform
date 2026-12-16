"use client";

import React, { useEffect, useState, useCallback } from "react";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { useTranslations } from "next-intl";
import { api, isOperationAvailable } from "@/lib/api";
import type {
  EditorDashboardStats,
  NeedsAttentionItem,
  ActivityEvent,
} from "@/lib/domain/types";
import { DashboardQueueCards } from "@/components/editor/DashboardQueueCards";
import { AttentionList } from "@/components/editor/AttentionList";
import { StatusBarChart } from "@/components/editor/StatusBarChart";
import { ActivityTimeline } from "@/components/editor/ActivityTimeline";
import { Link } from "@/i18n/routing";
import { Layers, BookOpen, Users, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComingSoon } from "@/components/portal/ComingSoon";

export default function EditorDashboardPage() {
  const t = useTranslations("editorDashboard");
  const tCommon = useTranslations("common");

  const [stats, setStats] = useState<EditorDashboardStats | null>(null);
  const [attentionItems, setAttentionItems] = useState<NeedsAttentionItem[]>([]);
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboardData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const [statsData, attentionData, activityData] = await Promise.all([
        isOperationAvailable("getEditorDashboardStats")
          ? api.getEditorDashboardStats().catch(() => null)
          : (null as EditorDashboardStats | null),
        isOperationAvailable("getAttentionList")
          ? api.getAttentionList().catch(() => [])
          : ([] as NeedsAttentionItem[]),
        isOperationAvailable("getEditorActivity")
          ? api.getEditorActivity().catch(() => [])
          : ([] as ActivityEvent[]),
      ]);
      setStats(statsData);
      setAttentionItems(attentionData);
      setActivityEvents(activityData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard data.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  return (
    <PortalLayout
      allowedRoles={["editor", "admin"]}
      breadcrumbs={[{ label: t("title") }]}
    >
      <div className="space-y-8">
        {/* Header with Quick Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-rule">
          <div>
            <h1 className="text-2xl font-heading font-bold text-ink">
              {t("title")}
            </h1>
            <p className="text-xs text-muted font-body mt-1 max-w-xl leading-relaxed">
              {t("subtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/editor/pipeline"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-accent text-accent-contrast hover:bg-accent/90 transition-colors shadow-sm"
            >
              <Layers className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Pipeline</span>
            </Link>
            <Link
              href="/editor/issues"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-paper border border-rule text-ink hover:bg-paper-alt transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5 text-muted" strokeWidth={1.5} />
              <span>Issues</span>
            </Link>
            <Link
              href="/editor/reviewers"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-paper border border-rule text-ink hover:bg-paper-alt transition-colors"
            >
              <Users className="h-3.5 w-3.5 text-muted" strokeWidth={1.5} />
              <span>Reviewers</span>
            </Link>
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
              onClick={loadDashboardData}
              className="text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{tCommon("retry")}</span>
            </Button>
          </div>
        )}

        {!stats && !isLoading && (
          <ComingSoon role="editor" />
        )}

        {stats && !isLoading && (
          <>
            {/* 6 Queue Status Cards */}
            <DashboardQueueCards stats={stats} />

            {/* Split Grid: Needs Attention + Status Chart & Activity */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Left Column (2 cols wide): Attention Items */}
              <div className="lg:col-span-2 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-heading font-semibold uppercase tracking-wider text-muted">
                    {t("attentionTitle")}
                  </h2>
                  <span className="text-xs text-muted font-body">
                    {attentionItems.length} items
                  </span>
                </div>
                <AttentionList items={attentionItems} />
              </div>

              {/* Right Column (1 col wide): Status Distribution + Activity Timeline */}
              <div className="space-y-6">
                <StatusBarChart byStatus={stats.byStatus} />
                <ActivityTimeline events={activityEvents} />
              </div>
            </div>
          </>
        )}
      </div>
    </PortalLayout>
  );
}
