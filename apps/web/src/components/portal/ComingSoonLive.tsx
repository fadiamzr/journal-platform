"use client";

import React from "react";
import { Link } from "@/i18n/routing";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Layers } from "lucide-react";

interface ComingSoonLiveProps {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}

export function ComingSoonLive({
  title,
  description,
  backHref = "/portal",
  backLabel,
}: ComingSoonLiveProps) {
  const t = useTranslations("portal");

  return (
    <div className="rounded-[3px] border border-rule bg-paper p-6 md:p-8 max-w-2xl mx-auto my-6 space-y-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <Badge
          variant="outline"
          className="text-[11px] font-mono border-accent/40 text-accent bg-accent/5"
        >
          {t("liveModeBadge")}
        </Badge>
        <Layers className="h-4 w-4 text-muted" strokeWidth={1.5} />
      </div>

      <div className="space-y-1.5">
        <h2 className="text-base md:text-lg font-heading font-semibold text-ink">
          {title || t("comingSoonLiveTitle")}
        </h2>
        <p className="text-xs text-muted font-body leading-relaxed">
          {description || t("comingSoonLiveDesc")}
        </p>
      </div>

      <div className="pt-2">
        <Link href={backHref as Parameters<typeof Link>[0]["href"]}>
          <Button variant="outline" size="sm" className="text-xs gap-1.5 border-rule">
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" strokeWidth={1.5} />
            <span>{backLabel || t("backToPortal")}</span>
          </Button>
        </Link>
      </div>
    </div>
  );
}
