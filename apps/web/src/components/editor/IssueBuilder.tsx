"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useTranslations, useLocale } from "next-intl";
import { api } from "@/lib/api";
import type { Issue, Submission, Article, ChecklistItem, Locale } from "@/lib/domain/types";
import { TocDraggableItem } from "./TocDraggableItem";
import { PublishChecklist } from "./PublishChecklist";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Plus, Send, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

interface IssueBuilderProps {
  issue: Issue;
  availableSubmissions: Submission[];
  tocItems: (Submission | Article)[];
  onRefresh: () => void;
}

export function IssueBuilder({
  issue,
  availableSubmissions,
  tocItems: initialTocItems,
  onRefresh,
}: IssueBuilderProps) {
  const t = useTranslations("issueBuilder");
  const locale = useLocale() as Locale;

  const [items, setItems] = useState<(Submission | Article)[]>(initialTocItems);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [isConfirmPublishOpen, setIsConfirmPublishOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  useEffect(() => {
    setItems(initialTocItems);
  }, [initialTocItems]);

  const loadChecklist = useCallback(async () => {
    try {
      const data = await api.getPublishChecklist(issue.id);
      setChecklist(data);
    } catch {
      // Ignore background error
    }
  }, [issue.id]);

  useEffect(() => {
    loadChecklist();
  }, [loadChecklist]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = items.findIndex((i) => i.id === active.id);
    const newIndex = items.findIndex((i) => i.id === over.id);

    const reordered = arrayMove(items, oldIndex, newIndex);
    setItems(reordered);
    setLiveAnnouncement(
      t("positionAnnounce", { position: newIndex + 1, total: reordered.length })
    );

    try {
      await api.reorderIssue(
        issue.id,
        reordered.map((i) => i.id)
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reorder");
      onRefresh();
    }
  };

  const handleMoveUp = async (index: number) => {
    if (index === 0) return;
    const reordered = arrayMove(items, index, index - 1);
    setItems(reordered);
    setLiveAnnouncement(
      t("positionAnnounce", { position: index, total: reordered.length })
    );

    try {
      await api.reorderIssue(
        issue.id,
        reordered.map((i) => i.id)
      );
    } catch {
      onRefresh();
    }
  };

  const handleMoveDown = async (index: number) => {
    if (index === items.length - 1) return;
    const reordered = arrayMove(items, index, index + 1);
    setItems(reordered);
    setLiveAnnouncement(
      t("positionAnnounce", { position: index + 2, total: reordered.length })
    );

    try {
      await api.reorderIssue(
        issue.id,
        reordered.map((i) => i.id)
      );
    } catch {
      onRefresh();
    }
  };

  const handleAddToIssue = async (submissionId: string) => {
    try {
      await api.addToIssue(issue.id, submissionId);
      toast.success("Manuscript added to issue table of contents.");
      onRefresh();
      loadChecklist();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add");
    }
  };

  const handleRemoveFromIssue = async (submissionId: string) => {
    try {
      await api.removeFromIssue(issue.id, submissionId);
      toast.success("Manuscript removed from issue.");
      onRefresh();
      loadChecklist();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove");
    }
  };

  const handleUpdateDoi = async (id: string, doi: string) => {
    try {
      await api.updateArticleMetadata(issue.id, id, { doi });
      toast.success("DOI updated.");
      onRefresh();
      loadChecklist();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update DOI");
    }
  };

  const handlePublish = async () => {
    try {
      setIsPublishing(true);
      await api.publishIssue(issue.id);
      toast.success(t("publishSuccess"));
      setIsConfirmPublishOpen(false);
      onRefresh();
      loadChecklist();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to publish issue");
    } finally {
      setIsPublishing(false);
    }
  };

  const isPublished = issue.status === "published";
  const hasErrors = checklist.some((c) => c.status === "error");

  return (
    <div className="space-y-8">
      {/* Accessible live region for keyboard announcements */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* Top Banner: Status & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded bg-paper border border-rule">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                isPublished
                  ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                  : "bg-amber-100 text-amber-900 border border-amber-300"
              }`}
            >
              {isPublished ? "PUBLISHED" : "DRAFT IN PREPARATION"}
            </span>
            <span className="font-mono text-xs text-muted">
              {items.length} articles assigned
            </span>
          </div>

          <h2 className="text-base font-heading font-bold text-ink">
            {t("title", {
              volume: issue.volume,
              number: issue.number,
              year: issue.year,
            })}
          </h2>
        </div>

        <div>
          {!isPublished && (
            <Button
              type="button"
              size="sm"
              onClick={() => setIsConfirmPublishOpen(true)}
              disabled={hasErrors || isPublishing || items.length === 0}
              className="text-xs bg-emerald-700 hover:bg-emerald-800 text-white gap-1.5 shadow-sm"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{t("publishButton")}</span>
            </Button>
          )}

          {isPublished && issue.publishedAt && (
            <div className="text-xs text-muted font-mono flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={1.5} />
              <span>
                {t("publishedStatus", {
                  date: new Date(issue.publishedAt).toLocaleDateString(),
                })}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Pre-publication Checklist */}
      {!isPublished && <PublishChecklist checklist={checklist} />}

      {/* Two-Pane Builder Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Pane: Available Accepted Manuscripts */}
        {!isPublished && (
          <div className="lg:col-span-5 space-y-3">
            <div>
              <h3 className="text-xs font-heading font-semibold uppercase tracking-wider text-muted">
                {t("availableHeading", { count: availableSubmissions.length })}
              </h3>
              <p className="text-[11px] text-muted font-body mt-0.5">
                {t("availableDesc")}
              </p>
            </div>

            <div className="space-y-3">
              {availableSubmissions.length === 0 ? (
                <div className="p-8 text-center bg-paper rounded border border-rule text-xs text-muted">
                  {t("noAvailable")}
                </div>
              ) : (
                availableSubmissions.map((sub) => {
                  const title =
                    sub.title[locale] ||
                    sub.title.en ||
                    sub.title.fr ||
                    sub.title.ar ||
                    sub.id;
                  const author = sub.authors[0]?.fullName || "Unknown";

                  return (
                    <div
                      key={sub.id}
                      className="p-3.5 rounded border border-rule bg-paper space-y-2 hover:border-ink/40 transition-colors shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <h4 className="text-xs font-heading font-semibold text-ink line-clamp-2">
                            {title}
                          </h4>
                          <p className="text-[11px] text-muted truncate">
                            {author}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleAddToIssue(sub.id)}
                          className="text-xs gap-1 h-7 px-2 flex-shrink-0"
                        >
                          <Plus className="h-3 w-3" strokeWidth={1.5} />
                          <span>{t("addToIssue")}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Right Pane: Table of Contents Sortable List */}
        <div className={isPublished ? "lg:col-span-12 space-y-3" : "lg:col-span-7 space-y-3"}>
          <div>
            <h3 className="text-xs font-heading font-semibold uppercase tracking-wider text-muted">
              {t("tocHeading", { count: items.length })}
            </h3>
            <p className="text-[11px] text-muted font-body mt-0.5">
              {t("tocDesc")}
            </p>
          </div>

          {items.length === 0 ? (
            <div className="p-12 text-center bg-paper rounded border border-dashed border-rule text-xs text-muted">
              {t("noInToc")}
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={items.map((i) => i.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2.5">
                  {items.map((item, index) => (
                    <TocDraggableItem
                      key={item.id}
                      id={item.id}
                      item={item}
                      index={index}
                      total={items.length}
                      onMoveUp={handleMoveUp}
                      onMoveDown={handleMoveDown}
                      onRemove={handleRemoveFromIssue}
                      onUpdateDoi={handleUpdateDoi}
                      isPublished={isPublished}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={isConfirmPublishOpen}
        onOpenChange={setIsConfirmPublishOpen}
        title={t("confirmPublishTitle", {
          volume: issue.volume,
          number: issue.number,
        })}
        description={t("confirmPublishDesc")}
        confirmLabel={t("publishButton")}
        onConfirm={handlePublish}
        isLoading={isPublishing}
      />
    </div>
  );
}
