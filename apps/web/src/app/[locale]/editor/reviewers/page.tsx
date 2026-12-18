"use client";

import { LiveGate } from "@/components/portal/LiveGate";
import React, { useEffect, useState, useCallback } from "react";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import type { ReviewerCandidate } from "@/lib/domain/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, CheckCircle, Clock, RefreshCw } from "lucide-react";
import { stripHonorifics } from "@/lib/utils";

function EditorReviewersPageContent() {
  const tNav = useTranslations("portalNav");
  const tAssign = useTranslations("assignReviewerDialog");
  const tCommon = useTranslations("common");

  const [reviewers, setReviewers] = useState<ReviewerCandidate[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReviewers = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await api.listReviewerCandidates();
      setReviewers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load reviewers");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReviewers();
  }, [loadReviewers]);

  const filtered = reviewers.filter((r) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      r.fullName.toLowerCase().includes(q) ||
      (r.affiliation && r.affiliation.toLowerCase().includes(q)) ||
      r.email.toLowerCase().includes(q)
    );
  });

  return (
    <PortalLayout
      allowedRoles={["editor", "admin"]}
      breadcrumbs={[
        { label: tNav("editorDashboard"), href: "/editor" },
        { label: tNav("editorReviewers") },
      ]}
    >
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-rule">
          <div>
            <h1 className="text-2xl font-heading font-bold text-ink">
              {tNav("editorReviewers")}
            </h1>
            <p className="text-xs text-muted font-body mt-1 max-w-xl leading-relaxed">
              Reviewer pool directory with active workloads and evaluation history.
            </p>
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted pointer-events-none" strokeWidth={1.5} />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tAssign("searchPlaceholder")}
            className="ps-9 h-9 text-xs font-body bg-paper"
            aria-label={tAssign("searchPlaceholder")}
          />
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
              onClick={loadReviewers}
              className="text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{tCommon("retry")}</span>
            </Button>
          </div>
        )}

        {/* Reviewer Grid */}
        {!isLoading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((rev) => (
              <div
                key={rev.id}
                className="bg-paper p-4 rounded border border-rule space-y-3 shadow-xs"
              >
                <div>
                  <h3 className="font-heading font-semibold text-sm text-ink truncate">
                    {stripHonorifics(rev.fullName)}
                  </h3>
                  <p className="text-xs text-muted font-body truncate mt-0.5">
                    {rev.affiliation || "Independent Scholar"}
                  </p>
                  <p className="text-[11px] text-muted font-mono truncate mt-0.5">
                    {rev.email}
                  </p>
                </div>

                <div className="pt-2 border-t border-rule flex items-center justify-between text-[11px] text-muted font-mono">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3 text-muted" strokeWidth={1.5} />
                    <span>{tAssign("activeLoad", { count: rev.activeAssignments })}</span>
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <CheckCircle className="h-3 w-3 text-muted" strokeWidth={1.5} />
                    <span>{tAssign("completedCount", { count: rev.completedReviews })}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PortalLayout>
  );
}

export default function EditorReviewersPage() {
  return (
    <LiveGate operation="listReviewerCandidates" allowedRoles={["editor", "admin"]}>
      <EditorReviewersPageContent />
    </LiveGate>
  );
}
