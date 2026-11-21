"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import type { Submission } from "@/lib/domain/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FileCheck2,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";

interface BlindCopyCheckPanelProps {
  submission: Submission;
  onUpdated: () => void;
  onVerify: (round: number) => Promise<void>;
  onReject: (round: number, note: string) => Promise<void>;
  disabled?: boolean;
}

export function BlindCopyCheckPanel({
  submission,
  onVerify,
  onReject,
  disabled,
}: BlindCopyCheckPanelProps) {
  const t = useTranslations("editorSubmission");
  const tCommon = useTranslations("common");

  const [isReturnDialogOpen, setIsReturnDialogOpen] = useState(false);
  const [returnNote, setReturnNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentVersion = submission.versions?.find(
    (v) => v.round === submission.currentRound
  );
  const isVerified = currentVersion?.blindCopyVerified ?? false;

  const handleVerify = async () => {
    try {
      setIsSubmitting(true);
      await onVerify(submission.currentRound);
      toast.success(t("verifySuccess"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReturnToAuthor = async () => {
    if (!returnNote.trim()) return;
    try {
      setIsSubmitting(true);
      await onReject(submission.currentRound, returnNote.trim());
      setIsReturnDialogOpen(false);
      setReturnNote("");
      toast.success(t("returnSuccess"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rejection failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-paper rounded border border-rule p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-heading font-semibold text-ink flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-accent" strokeWidth={1.5} />
            <span>{t("blindCheckTitle")}</span>
          </h3>
          <p className="text-xs text-muted font-body mt-1 max-w-xl leading-relaxed">
            {t("blindCheckDesc")}
          </p>
        </div>

        <div>
          {isVerified ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{t("blindVerifiedBadge")}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200">
              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{t("blindUnverifiedBadge")}</span>
            </span>
          )}
        </div>
      </div>

      {currentVersion?.blindCopyReviewNote && (
        <div className="p-3.5 rounded bg-danger-bg border border-danger/30 text-xs text-ink space-y-1">
          <span className="font-semibold text-danger flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Editorial Note on Rejected Blind Copy:</span>
          </span>
          <p className="text-muted leading-relaxed">
            {currentVersion.blindCopyReviewNote}
          </p>
        </div>
      )}

      {/* Action Buttons */}
      <div className="pt-2 flex flex-wrap items-center gap-3">
        {!isVerified ? (
          <Button
            type="button"
            size="sm"
            onClick={handleVerify}
            disabled={disabled || isSubmitting}
            className="text-xs bg-emerald-700 hover:bg-emerald-800 text-white gap-1.5"
          >
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{t("verifyButton")}</span>
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsReturnDialogOpen(true)}
            disabled={disabled || isSubmitting}
            className="text-xs text-amber-900 border-amber-300 hover:bg-amber-50 gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{t("returnButton")}</span>
          </Button>
        )}

        {!isVerified && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsReturnDialogOpen(true)}
            disabled={disabled || isSubmitting}
            className="text-xs text-danger border-danger/30 hover:bg-danger-bg gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{t("returnButton")}</span>
          </Button>
        )}
      </div>

      {/* Return to Author Dialog */}
      <Dialog open={isReturnDialogOpen} onOpenChange={setIsReturnDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-heading font-semibold text-ink">
              {t("returnDialogTitle")}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted font-body leading-relaxed">
              {t("returnDialogDesc")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <label
              htmlFor="return-reason"
              className="text-xs font-semibold text-ink block"
            >
              {t("returnReasonLabel")}
            </label>
            <Textarea
              id="return-reason"
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              placeholder="e.g. Author name found in footnote 3 and document PDF metadata contains personal name..."
              className="min-h-[100px] text-xs font-body"
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsReturnDialogOpen(false)}
              className="text-xs"
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleReturnToAuthor}
              disabled={!returnNote.trim() || isSubmitting}
              className="text-xs bg-danger hover:bg-danger/90 text-white"
            >
              {t("returnButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
