"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import type { Submission, EditorReviewView } from "@/lib/domain/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CheckCircle2,
  RotateCcw,
  Ban,
  FileText,
  Eye,
  Scale,
} from "lucide-react";
import { toast } from "sonner";

interface DecisionPanelProps {
  submission: Submission;
  reviews: EditorReviewView[];
  onDecisionMade: () => void;
  disabled?: boolean;
}

export function DecisionPanel({
  submission,
  onDecisionMade,
  disabled,
}: DecisionPanelProps) {
  const t = useTranslations("editorSubmission");
  const tCommon = useTranslations("common");

  const [selectedDecision, setSelectedDecision] = useState<
    "accepted" | "revisions_requested" | "rejected" | null
  >(null);
  const [decisionLetter, setDecisionLetter] = useState(
    submission.decisionNote || ""
  );
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isTerminal =
    submission.status === "rejected" || submission.status === "published";

  const handleRecordDecision = async () => {
    if (!selectedDecision || !decisionLetter.trim()) return;
    try {
      setIsSubmitting(true);
      await api.decide(submission.id, selectedDecision, decisionLetter.trim());
      toast.success(t("decisionRecorded"));
      setIsConfirmOpen(false);
      onDecisionMade();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to record decision");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-paper rounded border border-rule p-5 space-y-6">
      <div>
        <h3 className="text-sm font-heading font-semibold text-ink flex items-center gap-2">
          <Scale className="h-4 w-4 text-accent" strokeWidth={1.5} />
          <span>{t("decisionHeading")}</span>
        </h3>
        <p className="text-xs text-muted font-body mt-1 max-w-xl leading-relaxed">
          {t("decisionDesc")}
        </p>
      </div>

      {isTerminal ? (
        <div className="p-4 rounded bg-paper-alt border border-rule text-xs space-y-1">
          <span className="font-semibold text-ink">
            Status: {submission.status.toUpperCase()}
          </span>
          {submission.decisionNote && (
            <p className="text-muted leading-relaxed whitespace-pre-wrap">
              {submission.decisionNote}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Decision Selector Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setSelectedDecision("accepted")}
              className={`p-3.5 rounded border text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                selectedDecision === "accepted"
                  ? "border-emerald-600 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-600"
                  : "border-rule bg-paper hover:bg-paper-alt text-ink"
              }`}
            >
              <div className="flex items-center gap-2 font-heading font-semibold text-xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={1.5} />
                <span>{t("decisionAccept")}</span>
              </div>
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={() => setSelectedDecision("revisions_requested")}
              className={`p-3.5 rounded border text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                selectedDecision === "revisions_requested"
                  ? "border-amber-600 bg-amber-50/70 text-amber-950 ring-1 ring-amber-600"
                  : "border-rule bg-paper hover:bg-paper-alt text-ink"
              }`}
            >
              <div className="flex items-center gap-2 font-heading font-semibold text-xs">
                <RotateCcw className="h-4 w-4 text-amber-700" strokeWidth={1.5} />
                <span>{t("decisionRevisions")}</span>
              </div>
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={() => setSelectedDecision("rejected")}
              className={`p-3.5 rounded border text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                selectedDecision === "rejected"
                  ? "border-danger bg-danger-bg text-danger ring-1 ring-danger"
                  : "border-rule bg-paper hover:bg-paper-alt text-ink"
              }`}
            >
              <div className="flex items-center gap-2 font-heading font-semibold text-xs">
                <Ban className="h-4 w-4 text-danger" strokeWidth={1.5} />
                <span>{t("decisionReject")}</span>
              </div>
            </button>
          </div>

          {/* Decision Letter Text Area */}
          <div className="space-y-2">
            <label
              htmlFor="decision-letter"
              className="text-xs font-semibold text-ink flex items-center justify-between"
            >
              <span>{t("decisionLetterLabel")}</span>
              <span className="text-[11px] text-muted font-normal">
                Transmitted directly to author
              </span>
            </label>
            <Textarea
              id="decision-letter"
              value={decisionLetter}
              onChange={(e) => setDecisionLetter(e.target.value)}
              disabled={disabled}
              placeholder={t("decisionLetterPlaceholder")}
              className="min-h-[160px] text-xs font-body leading-relaxed"
            />
          </div>

          {/* Action Row: Preview + Submit */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsPreviewOpen(true)}
              disabled={!decisionLetter.trim()}
              className="text-xs gap-1.5"
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{t("previewLetter")}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => setIsConfirmOpen(true)}
              disabled={disabled || !selectedDecision || !decisionLetter.trim() || isSubmitting}
              className="text-xs gap-1.5"
            >
              <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{t("confirmDecisionTitle")}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Preview Dialog */}
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-heading font-semibold text-ink">
              {t("previewLetter")}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted">
              Official editorial correspondence to author
            </DialogDescription>
          </DialogHeader>

          <div className="bg-paper-alt p-4 rounded border border-rule text-xs font-body space-y-3 max-h-72 overflow-y-auto">
            <div className="border-b border-rule pb-2 text-[11px] text-muted">
              <div><strong>Decision:</strong> {selectedDecision?.toUpperCase()}</div>
              <div><strong>Manuscript ID:</strong> {submission.id}</div>
            </div>
            <div className="whitespace-pre-wrap leading-relaxed text-ink">
              {decisionLetter}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsPreviewOpen(false)}
              className="text-xs"
            >
              {tCommon("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={isConfirmOpen}
        onOpenChange={setIsConfirmOpen}
        title={t("confirmDecisionTitle")}
        description={t("confirmDecisionDesc")}
        confirmLabel={t("confirmDecisionTitle")}
        onConfirm={handleRecordDecision}
        isLoading={isSubmitting}
      />
    </div>
  );
}
