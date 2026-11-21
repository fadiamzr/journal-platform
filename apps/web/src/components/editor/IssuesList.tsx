"use client";

import React, { useState } from "react";
import { Link } from "@/i18n/routing";
import { useTranslations, useLocale } from "next-intl";
import type { Issue, Locale } from "@/lib/domain/types";
import { Button } from "@/components/ui/button";
import { BookOpen, ExternalLink, ArrowRight, Plus } from "lucide-react";
import { NewIssueDialog } from "./NewIssueDialog";

interface IssuesListProps {
  issues: Issue[];
  onIssueCreated: (issue: Issue) => void;
}

export function IssuesList({ issues, onIssueCreated }: IssuesListProps) {
  const t = useTranslations("editorIssues");
  const locale = useLocale() as Locale;

  const [activeTab, setActiveTab] = useState<"drafts" | "published">("drafts");
  const [isNewDialogOpen, setIsNewDialogOpen] = useState(false);

  const draftIssues = issues.filter((i) => i.status === "draft");
  const publishedIssues = issues.filter((i) => i.status === "published");

  const currentList = activeTab === "drafts" ? draftIssues : publishedIssues;

  return (
    <div className="space-y-6">
      {/* Top Header / Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-rule">
        {/* Tabs */}
        <div className="flex items-center gap-1 bg-paper-alt p-1 rounded border border-rule self-start">
          <button
            type="button"
            onClick={() => setActiveTab("drafts")}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
              activeTab === "drafts"
                ? "bg-paper text-ink shadow-xs"
                : "text-muted hover:text-ink"
            }`}
          >
            <span>{t("tabDrafts")}</span>
            <span className="ms-1.5 text-[10px] font-mono px-1.5 py-0.2 rounded bg-paper-alt">
              {draftIssues.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("published")}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
              activeTab === "published"
                ? "bg-paper text-ink shadow-xs"
                : "text-muted hover:text-ink"
            }`}
          >
            <span>{t("tabPublished")}</span>
            <span className="ms-1.5 text-[10px] font-mono px-1.5 py-0.2 rounded bg-paper-alt">
              {publishedIssues.length}
            </span>
          </button>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={() => setIsNewDialogOpen(true)}
          className="text-xs gap-1.5 self-start sm:self-auto"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>{t("newIssueButton")}</span>
        </Button>
      </div>

      {/* Grid of Issues */}
      {currentList.length === 0 ? (
        <div className="p-12 text-center bg-paper rounded border border-rule text-xs text-muted">
          {activeTab === "drafts" ? t("emptyDrafts") : t("emptyPublished")}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {currentList.map((issue) => {
            const titleText = issue.title
              ? issue.title[locale] ||
                issue.title.en ||
                issue.title.fr ||
                issue.title.ar
              : undefined;

            return (
              <div
                key={issue.id}
                className="bg-paper rounded border border-rule p-5 flex flex-col justify-between space-y-4 hover:border-ink/40 transition-all shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-muted font-mono">
                    <span className="font-semibold text-ink">
                      Vol. {issue.volume}, No. {issue.number}
                    </span>
                    <span>{issue.year}</span>
                  </div>

                  {titleText && (
                    <h3 className="font-heading font-semibold text-sm text-ink leading-snug line-clamp-2">
                      {titleText}
                    </h3>
                  )}

                  <div className="flex items-center gap-2 text-[11px] text-muted">
                    <BookOpen className="h-3.5 w-3.5 text-muted" strokeWidth={1.5} />
                    <span>
                      {t("articlesCount", { count: issue.articles?.length || 0 })}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-rule flex items-center justify-between text-xs">
                  {issue.status === "draft" ? (
                    <Link
                      href={`/editor/issues/${issue.id}` as Parameters<typeof Link>[0]["href"]}
                      className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                    >
                      <span>{t("manageIssue")}</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Link>
                  ) : (
                    <div className="flex items-center justify-between w-full">
                      <Link
                        href={`/editor/issues/${issue.id}` as Parameters<typeof Link>[0]["href"]}
                        className="text-muted hover:text-ink font-medium"
                      >
                        {t("manageIssue")}
                      </Link>
                      <Link
                        href={`/issues/${issue.id}` as Parameters<typeof Link>[0]["href"]}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
                      >
                        <span>{t("viewPublished")}</span>
                        <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <NewIssueDialog
        isOpen={isNewDialogOpen}
        onClose={() => setIsNewDialogOpen(false)}
        onCreated={onIssueCreated}
      />
    </div>
  );
}
