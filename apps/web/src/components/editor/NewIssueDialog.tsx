"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import type { Issue } from "@/lib/domain/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface NewIssueDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (issue: Issue) => void;
}

export function NewIssueDialog({
  isOpen,
  onClose,
  onCreated,
}: NewIssueDialogProps) {
  const t = useTranslations("editorIssues");
  const tCommon = useTranslations("common");

  const [volume, setVolume] = useState<number>(new Date().getFullYear() - 2024);
  const [number, setNumber] = useState<number>(1);
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [titleEn, setTitleEn] = useState("");
  const [titleFr, setTitleFr] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!volume || !number || !year) return;

    try {
      setIsSubmitting(true);
      const newIssue = await api.createIssue({
        volume: Number(volume),
        number: Number(number),
        year: Number(year),
        title: {
          en: titleEn.trim() || undefined,
          fr: titleFr.trim() || undefined,
          ar: titleAr.trim() || undefined,
        },
      });
      toast.success(t("issueCreatedSuccess"));
      onCreated(newIssue);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create issue");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-heading font-semibold text-ink">
              {t("newIssueDialogTitle")}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted font-body leading-relaxed">
              {t("newIssueDialogDesc")}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="issue-vol" className="text-xs font-semibold text-ink block">
                {t("volumeLabel")}
              </label>
              <Input
                id="issue-vol"
                type="number"
                min={1}
                required
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="h-8 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="issue-num" className="text-xs font-semibold text-ink block">
                {t("numberLabel")}
              </label>
              <Input
                id="issue-num"
                type="number"
                min={1}
                required
                value={number}
                onChange={(e) => setNumber(Number(e.target.value))}
                className="h-8 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="issue-yr" className="text-xs font-semibold text-ink block">
                {t("yearLabel")}
              </label>
              <Input
                id="issue-yr"
                type="number"
                min={2000}
                max={2100}
                required
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 border-t border-rule">
            <div className="space-y-1">
              <label htmlFor="title-en" className="text-xs font-semibold text-ink block">
                {t("titleEnLabel")}
              </label>
              <Input
                id="title-en"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="Thematic title in English…"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="title-fr" className="text-xs font-semibold text-ink block">
                {t("titleFrLabel")}
              </label>
              <Input
                id="title-fr"
                value={titleFr}
                onChange={(e) => setTitleFr(e.target.value)}
                placeholder="Titre thématique en français…"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="title-ar" className="text-xs font-semibold text-ink block">
                {t("titleArLabel")}
              </label>
              <Input
                id="title-ar"
                dir="rtl"
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                placeholder="عنوان العدد بالعربية…"
                className="h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs"
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="text-xs"
            >
              {t("createButton")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
