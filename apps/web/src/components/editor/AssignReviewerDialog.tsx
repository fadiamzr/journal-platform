"use client";

import React, { useState, useEffect, useCallback } from "react";
import { keyLabel } from "@/lib/i18n/key-label";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import type { ReviewerCandidate } from "@/lib/domain/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, UserCheck, ShieldAlert, CheckCircle, Clock } from "lucide-react";
import { toast } from "sonner";
import { stripHonorifics } from "@/lib/utils";

interface AssignReviewerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  submissionId: string;
  round: number;
  onAssigned: () => void;
}

export function AssignReviewerDialog({
  isOpen,
  onClose,
  submissionId,
  round,
  onAssigned,
}: AssignReviewerDialogProps) {
  const tConflicts = useTranslations("liveKeys.conflicts");
  const t = useTranslations("assignReviewerDialog");
  const tCommon = useTranslations("common");

  const [candidates, setCandidates] = useState<ReviewerCandidate[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isAssigning, setIsAssigning] = useState<string | null>(null);

  const loadCandidates = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await api.listReviewerCandidates(submissionId);
      setCandidates(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load reviewers");
    } finally {
      setIsLoading(false);
    }
  }, [submissionId]);

  useEffect(() => {
    if (isOpen) {
      loadCandidates();
    }
  }, [isOpen, loadCandidates]);

  const filteredCandidates = candidates.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.fullName.toLowerCase().includes(q) ||
      (c.affiliation && c.affiliation.toLowerCase().includes(q)) ||
      c.email.toLowerCase().includes(q)
    );
  });

  const handleAssign = async (reviewerId: string) => {
    try {
      setIsAssigning(reviewerId);
      await api.assignReviewer(submissionId, round, reviewerId);
      toast.success(t("assignSuccess"));
      onAssigned();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Assignment failed");
    } finally {
      setIsAssigning(null);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-heading font-semibold text-ink">
            {t("title")}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted font-body leading-relaxed">
            {t("desc")}
          </DialogDescription>
        </DialogHeader>

        {/* Search Input */}
        <div className="relative my-2">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted pointer-events-none" strokeWidth={1.5} />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="ps-9 h-9 text-xs font-body bg-paper"
            aria-label={t("searchPlaceholder")}
          />
        </div>

        {/* Candidate List */}
        <div className="flex-1 overflow-y-auto divide-y divide-rule border border-rule rounded my-2">
          {isLoading ? (
            <div className="p-8 text-center text-xs text-muted animate-pulse">
              {tCommon("loading")}
            </div>
          ) : filteredCandidates.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">
              {t("noCandidates")}
            </div>
          ) : (
            filteredCandidates.map((cand) => (
              <div
                key={cand.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-paper-alt/50 transition-colors"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-heading font-semibold text-xs text-ink truncate">
                      {stripHonorifics(cand.fullName)}
                    </span>
                    {cand.hasConflict && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-danger bg-danger-bg px-2 py-0.5 rounded border border-danger/30">
                        <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />
                        <span>{t("conflictBadge")}</span>
                      </span>
                    )}
                  </div>

                  {cand.affiliation && (
                    <p className="text-[11px] text-muted truncate">
                      {cand.affiliation}
                    </p>
                  )}

                  <div className="flex items-center gap-3 text-[11px] text-muted pt-0.5 font-mono">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" strokeWidth={1.5} />
                      <span>{t("activeLoad", { count: cand.activeAssignments })}</span>
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <CheckCircle className="h-3 w-3" strokeWidth={1.5} />
                      <span>{t("completedCount", { count: cand.completedReviews })}</span>
                    </span>
                  </div>

                  {cand.hasConflict && cand.conflictReason && (
                    <p className="text-[11px] text-danger/90 leading-tight pt-1">
                      {keyLabel(tConflicts, cand.conflictReason)}
                    </p>
                  )}
                </div>

                <div className="flex-shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleAssign(cand.id)}
                    disabled={cand.hasConflict || isAssigning === cand.id}
                    className="text-xs gap-1.5"
                  >
                    <UserCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>{t("assignButton")}</span>
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
