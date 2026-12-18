"use client";

import { LiveGate } from "@/components/portal/LiveGate";
import React, { useEffect, useState, useCallback, use } from "react";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import type { Issue, Submission, Article } from "@/lib/domain/types";
import { IssueBuilder } from "@/components/editor/IssueBuilder";
import { Button } from "@/components/ui/button";
import { RefreshCw, ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/routing";

interface EditorIssueDetailPageProps {
  params: Promise<{ id: string; locale: string }>;
}

function EditorIssueDetailPageContent({
  params,
}: EditorIssueDetailPageProps) {
  const resolvedParams = use(params);
  const issueId = resolvedParams.id;
  const tPages = useTranslations("liveKeys.pages");
  const tNav = useTranslations("portalNav");
  const tCommon = useTranslations("common");

  const [issue, setIssue] = useState<Issue | null>(null);
  const [availableSubmissions, setAvailableSubmissions] = useState<Submission[]>([]);
  const [tocItems, setTocItems] = useState<(Submission | Article)[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      const [allIssues, allPipeline] = await Promise.all([
        api.listIssuesAdmin(),
        api.listPipeline(),
      ]);

      const found = allIssues.find((i) => i.id === issueId);
      if (!found) {
        setError(tPages("issueNotFound"));
        return;
      }
      setIssue(found);

      if (found.status === "published") {
        const fullIssue = await api.getIssue(issueId);
        setTocItems(fullIssue?.articles || []);
        setAvailableSubmissions([]);
      } else {
        // Draft issue
        const unassignedAccepted = allPipeline.filter(
          (s) => s.status === "accepted" && (!s.issueId || s.issueId !== issueId)
        );
        const assignedSubs = allPipeline
          .filter((s) => s.issueId === issueId && s.status === "accepted")
          .sort(
            (a, b) =>
              (a.articleOrder ?? Number.MAX_SAFE_INTEGER) -
              (b.articleOrder ?? Number.MAX_SAFE_INTEGER)
          );
        setAvailableSubmissions(unassignedAccepted);
        setTocItems(assignedSubs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tPages("loadFailed"));
    } finally {
      setIsLoading(false);
    }
  }, [issueId, tPages]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <PortalLayout
      allowedRoles={["editor", "admin"]}
      breadcrumbs={[
        { label: tNav("editorDashboard"), href: "/editor" },
        { label: tNav("editorIssues"), href: "/editor/issues" },
        {
          label: issue
            ? tPages("issueCrumb", { volume: issue.volume, number: issue.number })
            : tPages("issue"),
        },
      ]}
    >
      <div className="space-y-6">
        <div>
          <Link
            href="/editor/issues"
            className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink transition-colors mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{tPages("backToIssues")}</span>
          </Link>
          <h1 className="text-2xl font-heading font-bold text-ink">
            {issue
              ? tPages("issueBuilderFor", {
                  volume: issue.volume,
                  number: issue.number,
                  year: issue.year,
                })
              : tPages("issueBuilder")}
          </h1>
        </div>

        {/* Loading / Error */}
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

        {issue && !isLoading && (
          <IssueBuilder
            issue={issue}
            availableSubmissions={availableSubmissions}
            tocItems={tocItems}
            onRefresh={loadData}
          />
        )}
      </div>
    </PortalLayout>
  );
}

export default function EditorIssueDetailPage(props: EditorIssueDetailPageProps) {
  return (
    <LiveGate operation="listIssuesAdmin" allowedRoles={["editor", "admin"]}>
      <EditorIssueDetailPageContent {...props} />
    </LiveGate>
  );
}
