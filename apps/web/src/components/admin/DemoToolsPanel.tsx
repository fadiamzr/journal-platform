"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { RotateCcw, AlertTriangle, Check } from "lucide-react";

export function DemoToolsPanel() {
  const t = useTranslations("adminPortal");
  const tCommon = useTranslations("common");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  const handleReset = async () => {
    setIsResetting(true);
    try {
      await api.resetDemoData();
      setConfirmOpen(false);
      setResetDone(true);
      setTimeout(() => {
        window.location.reload();
      }, 1200);
    } catch {
      // Handled
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="rounded-full bg-destructive/10 p-2 text-destructive">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h3 className="font-serif text-lg font-semibold text-foreground">
            {t("demoTitle")}
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t("demoDesc")}
          </p>
        </div>
      </div>

      {resetDone && (
        <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-400">
          <Check className="h-4 w-4" />
          {t("resetSuccess")}
        </div>
      )}

      <div className="pt-2">
        <Button
          type="button"
          variant="destructive"
          onClick={() => setConfirmOpen(true)}
          className="flex items-center gap-2"
        >
          <RotateCcw className="h-4 w-4" />
          {t("resetDataButton")}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("confirmResetTitle")}
        description={t("confirmResetDesc")}
        confirmLabel={t("resetDataButton")}
        cancelLabel={tCommon("cancel")}
        variant="destructive"
        isLoading={isResetting}
        onConfirm={handleReset}
      />
    </div>
  );
}
