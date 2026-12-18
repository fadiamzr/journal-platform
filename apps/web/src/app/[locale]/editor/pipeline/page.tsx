"use client";

import React, { useEffect, useState, useCallback } from "react";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { useTranslations } from "next-intl";
import { api, isOperationAvailable } from "@/lib/api";
import { useSession } from "@/lib/auth/session-context";
import type { EditorSubmissionView } from "@/lib/domain/types";
import { PipelineBoard } from "@/components/editor/PipelineBoard";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

export default function EditorPipelinePage() {
  const tNav = useTranslations("portalNav");
  const t = useTranslations("editorPipeline");
  const tCommon = useTranslations("common");

  const { user } = useSession();
  const userId = user?.id;
  const [submissions, setSubmissions] = useState<EditorSubmissionView[]>([]);
  const [activeFilter, setActiveFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"board" | "table">("board");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSubmissions = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await api.listEditorSubmissions({
        status: activeFilter !== "all" ? activeFilter : undefined,
        search: searchQuery.trim() || undefined,
      });
      setSubmissions(
        data.map((s) => ({
          ...s,
          isOwnSubmission: Boolean(userId && s.authorId === userId),
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load pipeline");
    } finally {
      setIsLoading(false);
    }
  }, [activeFilter, searchQuery, userId]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const handleVerify = async (id: string, round: number) => {
    try {
      await api.verifyBlindCopy(id, round);
      toast.success("Blind copy approved.");
      loadSubmissions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Verification failed");
    }
  };

  const handleStartReview = async (id: string) => {
    try {
      await api.startReview(id);
      toast.success("Submission moved to peer review.");
      loadSubmissions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to start review");
    }
  };

  const handleDeskReject = async (id: string) => {
    const reason = window.prompt("Enter reason for desk rejection:");
    if (!reason || !reason.trim()) return;

    try {
      await api.deskReject(id, reason.trim());
      toast.success("Submission declined without peer review.");
      loadSubmissions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Desk reject failed");
    }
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
        {/* Title */}
        <div className="pb-2 border-b border-rule">
          <h1 className="text-2xl font-heading font-bold text-ink">
            {t("title")}
          </h1>
          <p className="text-xs text-muted font-body mt-1 max-w-xl leading-relaxed">
            {t("subtitle")}
          </p>
        </div>

        {/* Loading / Error States */}
        {isLoading && submissions.length === 0 && (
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
              onClick={loadSubmissions}
              className="text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{tCommon("retry")}</span>
            </Button>
          </div>
        )}

        {/* Board / Table View */}
        <PipelineBoard
          submissions={submissions}
          activeFilter={activeFilter}
          onFilterChange={setActiveFilter}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onVerify={handleVerify}
          onStartReview={handleStartReview}
          onDeskReject={isOperationAvailable("deskReject") ? handleDeskReject : undefined}
        />
      </div>
    </PortalLayout>
  );
}
