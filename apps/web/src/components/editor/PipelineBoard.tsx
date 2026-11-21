"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EditorSubmissionView } from "@/lib/domain/types";
import { PipelineCard } from "./PipelineCard";
import { PipelineTableView } from "./PipelineTableView";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LayoutGrid, Table, Search, SlidersHorizontal } from "lucide-react";

interface PipelineBoardProps {
  submissions: EditorSubmissionView[];
  activeFilter: string;
  onFilterChange: (filter: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  viewMode: "board" | "table";
  onViewModeChange: (mode: "board" | "table") => void;
  onVerify?: (id: string, round: number) => void;
  onStartReview?: (id: string) => void;
  onDeskReject?: (id: string) => void;
}

export function PipelineBoard({
  submissions,
  activeFilter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  onVerify,
  onStartReview,
  onDeskReject,
}: PipelineBoardProps) {
  const t = useTranslations("editorPipeline");

  const filterOptions = [
    { id: "all", label: t("filterAll") },
    { id: "submitted", label: t("filterSubmitted") },
    { id: "in_review", label: t("filterInReview") },
    { id: "revisions_requested", label: t("filterRevisions") },
    { id: "accepted", label: t("filterAccepted") },
    { id: "rejected", label: t("filterRejected") },
  ];

  // Group submissions for board view columns
  const submittedSubs = submissions.filter((s) => s.status === "submitted");
  const inReviewSubs = submissions.filter((s) => s.status === "in_review");
  const revisionsSubs = submissions.filter((s) => s.status === "revisions_requested");
  const acceptedSubs = submissions.filter((s) => s.status === "accepted");

  const columns = [
    {
      id: "col-submitted",
      title: t("colSubmitted"),
      items: submittedSubs,
      accentBorder: "border-t-blue-500",
    },
    {
      id: "col-in-review",
      title: t("colInReview"),
      items: inReviewSubs,
      accentBorder: "border-t-accent",
    },
    {
      id: "col-revisions",
      title: t("colRevisions"),
      items: revisionsSubs,
      accentBorder: "border-t-amber-500",
    },
    {
      id: "col-accepted",
      title: t("colAccepted"),
      items: acceptedSubs,
      accentBorder: "border-t-emerald-600",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Controls Bar: Search, Filters, View Mode Toggle */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 bg-paper p-3.5 rounded border border-rule">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted pointer-events-none" strokeWidth={1.5} />
          <Input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="ps-9 h-9 text-xs font-body bg-paper"
            aria-label={t("searchPlaceholder")}
          />
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center gap-1.5 self-end lg:self-auto border border-rule rounded p-0.5 bg-paper-alt">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onViewModeChange("board")}
            className={`h-7 px-2.5 text-xs font-medium rounded ${
              viewMode === "board"
                ? "bg-paper text-ink shadow-xs"
                : "text-muted hover:text-ink"
            }`}
            aria-pressed={viewMode === "board"}
          >
            <LayoutGrid className="h-3.5 w-3.5 me-1.5" strokeWidth={1.5} />
            <span>{t("viewBoard")}</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onViewModeChange("table")}
            className={`h-7 px-2.5 text-xs font-medium rounded ${
              viewMode === "table"
                ? "bg-paper text-ink shadow-xs"
                : "text-muted hover:text-ink"
            }`}
            aria-pressed={viewMode === "table"}
          >
            <Table className="h-3.5 w-3.5 me-1.5" strokeWidth={1.5} />
            <span>{t("viewTable")}</span>
          </Button>
        </div>
      </div>

      {/* Filter Chips Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <span className="text-xs text-muted flex items-center gap-1 flex-shrink-0 me-1">
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
        </span>
        {filterOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onFilterChange(opt.id)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${
              activeFilter === opt.id
                ? "bg-ink text-paper font-semibold"
                : "bg-paper border border-rule text-muted hover:text-ink hover:border-ink/30"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Content: Board or Table */}
      {viewMode === "table" ? (
        <PipelineTableView
          submissions={submissions}
          onVerify={onVerify}
          onStartReview={onStartReview}
          onDeskReject={onDeskReject}
        />
      ) : (
        /* Kanban Columns Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {columns.map((col) => (
            <div
              key={col.id}
              className={`bg-paper-alt/50 rounded border border-rule border-t-3 ${col.accentBorder} p-3 space-y-3 min-h-[420px] flex flex-col`}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between pb-2 border-b border-rule/60">
                <h3 className="text-xs font-heading font-semibold uppercase tracking-wider text-ink">
                  {col.title}
                </h3>
                <span className="text-xs font-mono font-medium text-muted bg-paper px-2 py-0.5 rounded border border-rule">
                  {col.items.length}
                </span>
              </div>

              {/* Column Cards */}
              <div className="space-y-3 flex-1">
                {col.items.length === 0 ? (
                  <div className="h-32 flex items-center justify-center text-center p-4 border border-dashed border-rule rounded">
                    <p className="text-[11px] text-muted">{t("emptyColumn")}</p>
                  </div>
                ) : (
                  col.items.map((sub) => (
                    <PipelineCard
                      key={sub.id}
                      submission={sub}
                      onVerify={onVerify}
                      onStartReview={onStartReview}
                      onDeskReject={onDeskReject}
                    />
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
