"use client";

import React, { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTranslations, useLocale } from "next-intl";
import type { Submission, Article, Locale } from "@/lib/domain/types";
import {
  GripVertical,
  ChevronUp,
  ChevronDown,
  Trash2,
  Edit2,
  Check,
} from "lucide-react";
import { Input } from "@/components/ui/input";

interface TocItemProps {
  id: string;
  item: Submission | Article;
  index: number;
  total: number;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onRemove: (id: string) => void;
  onUpdateDoi: (id: string, doi: string) => void;
  isPublished?: boolean;
}

export function TocDraggableItem({
  id,
  item,
  index,
  total,
  onMoveUp,
  onMoveDown,
  onRemove,
  onUpdateDoi,
  isPublished,
}: TocItemProps) {
  const t = useTranslations("issueBuilder");
  const locale = useLocale() as Locale;

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const [isEditingDoi, setIsEditingDoi] = useState(false);
  const [doiValue, setDoiValue] = useState(item.doi || "");

  const titleText =
    item.title[locale] ||
    item.title.en ||
    item.title.fr ||
    item.title.ar ||
    item.id;

  const authorText = item.authors[0]?.fullName || "Unknown";

  const handleSaveDoi = () => {
    onUpdateDoi(item.id, doiValue.trim());
    setIsEditingDoi(false);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`p-3 rounded border border-rule bg-paper transition-all flex items-center justify-between gap-3 text-xs ${
        isDragging ? "shadow-lg border-accent/60 opacity-80 z-10" : "shadow-xs"
      }`}
    >
      {/* Left: Drag Handle + Position */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {!isPublished && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="p-1 rounded text-muted hover:text-ink cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            aria-label={t("dragHandleAria", { title: titleText })}
          >
            <GripVertical className="h-4 w-4" strokeWidth={1.5} />
          </button>
        )}

        <span className="font-mono text-xs font-bold text-muted w-5 text-center">
          {index + 1}
        </span>
      </div>

      {/* Middle: Title, Author, DOI */}
      <div className="flex-1 min-w-0 space-y-1">
        <h4 className="font-heading font-semibold text-xs text-ink truncate">
          {titleText}
        </h4>
        <div className="text-[11px] text-muted truncate">
          {authorText}
          {item.authors.length > 1 && ` (+${item.authors.length - 1})`}
        </div>

        {/* DOI Display / Edit */}
        <div className="flex items-center gap-2 pt-0.5 text-[11px]">
          {isEditingDoi ? (
            <div className="flex items-center gap-1.5 w-full max-w-sm">
              <Input
                value={doiValue}
                onChange={(e) => setDoiValue(e.target.value)}
                placeholder="10.5555/journal.2026.02.02.001"
                className="h-6 text-[11px] font-mono py-0"
              />
              <button
                type="button"
                onClick={handleSaveDoi}
                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                aria-label={t("saveDoi")}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-muted font-mono">
              <span>{item.doi ? t("doiLabel", { doi: item.doi }) : "No DOI set"}</span>
              {!isPublished && (
                <button
                  type="button"
                  onClick={() => setIsEditingDoi(true)}
                  className="text-muted hover:text-ink"
                  aria-label={t("editDoi")}
                >
                  <Edit2 className="h-3 w-3" strokeWidth={1.5} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Keyboard Move Up / Down Buttons & Remove Button */}
      {!isPublished && (
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => onMoveUp(index)}
            disabled={index === 0}
            className="p-1 rounded text-muted hover:text-ink disabled:opacity-30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            aria-label={t("moveUp")}
          >
            <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => onMoveDown(index)}
            disabled={index === total - 1}
            className="p-1 rounded text-muted hover:text-ink disabled:opacity-30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            aria-label={t("moveDown")}
          >
            <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => onRemove(item.id)}
            className="p-1 ms-1 text-muted hover:text-danger rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-danger"
            aria-label={t("removeFromIssue")}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}
    </div>
  );
}
