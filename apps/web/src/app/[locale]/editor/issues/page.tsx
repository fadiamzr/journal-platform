"use client";

import { LiveGate } from "@/components/portal/LiveGate";
import React, { useEffect, useState, useCallback } from "react";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import type { Issue } from "@/lib/domain/types";
import { IssuesList } from "@/components/editor/IssuesList";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

function EditorIssuesPageContent() {
  const tNav = useTranslations("portalNav");
  const t = useTranslations("editorIssues");
  const tCommon = useTranslations("common");

  const [issues, setIssues] = useState<Issue[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadIssues = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await api.listIssuesAdmin();
      setIssues(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load issues");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIssues();
  }, [loadIssues]);

  const handleIssueCreated = (newIssue: Issue) => {
    setIssues((prev) => [newIssue, ...prev]);
  };

  return (
    <PortalLayout
      allowedRoles={["editor", "admin"]}
      breadcrumbs={[
        { label: tNav("editorDashboard"), href: "/editor" },
        { label: t("title") },
      ]}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-heading font-bold text-ink">
            {t("title")}
          </h1>
          <p className="text-xs text-muted font-body mt-1 max-w-xl leading-relaxed">
            {t("subtitle")}
          </p>
        </div>

        {/* Loading / Error */}
        {isLoading && issues.length === 0 && (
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
              onClick={loadIssues}
              className="text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{tCommon("retry")}</span>
            </Button>
          </div>
        )}

        {!isLoading && (
          <IssuesList issues={issues} onIssueCreated={handleIssueCreated} />
        )}
      </div>
    </PortalLayout>
  );
}

export default function EditorIssuesPage() {
  return (
    <LiveGate operation="listIssuesAdmin" allowedRoles={["editor", "admin"]}>
      <EditorIssuesPageContent />
    </LiveGate>
  );
}
