"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Clock, RefreshCw } from "lucide-react";

interface AccountNotReadyProps {
  onRetry: () => void;
  isRetrying?: boolean;
}

export function AccountNotReady({ onRetry, isRetrying }: AccountNotReadyProps) {
  const t = useTranslations("portal");

  return (
    <div className="max-w-md mx-auto my-12 rounded-[3px] border border-rule bg-paper p-8 text-center space-y-4 shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-paper-alt border border-rule text-accent">
        <Clock className="h-6 w-6" strokeWidth={1.5} />
      </div>
      <div className="space-y-2">
        <h1 className="text-lg font-heading font-semibold text-ink">
          {t("accountNotReadyTitle")}
        </h1>
        <p className="text-xs text-muted font-body leading-relaxed">
          {t("accountNotReadyDesc")}
        </p>
      </div>
      <div className="pt-2">
        <Button
          type="button"
          size="sm"
          onClick={onRetry}
          disabled={isRetrying}
          className="text-xs gap-1.5"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`}
            strokeWidth={1.5}
          />
          <span>{t("retryAccountSetup")}</span>
        </Button>
      </div>
    </div>
  );
}
