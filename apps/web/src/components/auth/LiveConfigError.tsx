"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";

export function LiveConfigError() {
  const t = useTranslations("auth");

  return (
    <div
      role="alert"
      className="rounded-[3px] border border-warning/40 bg-amber-50/70 p-6 text-start space-y-3 max-w-lg mx-auto my-6"
    >
      <div className="flex items-center gap-2 text-amber-900">
        <AlertTriangle className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <h2 className="text-sm font-heading font-semibold">{t("setupErrorTitle")}</h2>
      </div>
      <p className="text-xs text-amber-950/90 font-body leading-relaxed">
        {t("setupErrorDesc")}
      </p>
      <div className="rounded border border-amber-300/60 bg-paper p-3 text-[11px] font-mono text-ink space-y-1">
        <div>NEXT_PUBLIC_API_MODE=live</div>
        <div>NEXT_PUBLIC_API_URL=http://localhost:8000</div>
        <div>NEXT_PUBLIC_SUPABASE_URL=...</div>
        <div>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...</div>
      </div>
    </div>
  );
}
