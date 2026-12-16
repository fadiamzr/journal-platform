"use client";

import React from "react";
import { Link } from "@/i18n/routing";
import { PortalHeader } from "./PortalHeader";
import { useSession } from "@/lib/auth/session-context";
import { isLiveMode } from "@/lib/api";
import { LiveConfigError } from "@/components/auth/LiveConfigError";
import { AccountNotReady } from "@/components/portal/AccountNotReady";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";
import { ShieldAlert, RefreshCw, ArrowLeft, LogIn } from "lucide-react";
import type { Role } from "@/lib/domain/types";

interface PortalLayoutProps {
  children: React.ReactNode;
  allowedRoles?: Role[];
  breadcrumbs?: Array<{ label: string; href?: string }>;
}

export function PortalLayout({
  children,
  allowedRoles,
  breadcrumbs,
}: PortalLayoutProps) {
  const t = useTranslations("portal");
  const tNav = useTranslations("portalNav");
  const tCommon = useTranslations("common");
  const { user, isLoading, liveConfigMissing, switchPersona, refreshSession } = useSession();
  const live = isLiveMode();

  if (liveConfigMissing) {
    return (
      <div className="min-h-screen bg-paper-alt flex flex-col">
        <PortalHeader />
        <main className="flex-1 max-w-content mx-auto px-4 md:px-6 py-12">
          <LiveConfigError />
        </main>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-paper-alt flex flex-col">
        <PortalHeader />
        <main className="flex-1 flex items-center justify-center p-8">
          <p className="text-xs text-muted font-body animate-pulse">
            {tCommon("loading")}
          </p>
        </main>
      </div>
    );
  }

  if (!user && allowedRoles) {
    return (
      <div className="min-h-screen bg-paper-alt flex flex-col">
        <PortalHeader />
        <main className="flex-1 max-w-content mx-auto px-4 md:px-6 py-16 flex flex-col items-center justify-center text-center space-y-4">
          <h1 className="text-xl font-heading font-semibold text-ink">
            {t("sessionRequired")}
          </h1>
          <p className="text-xs text-muted font-body max-w-md leading-relaxed">
            {t("sessionRequiredDesc")}
          </p>
          <Link href="/login">
            <Button size="sm" className="text-xs gap-1.5">
              <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{t("goToSignIn")}</span>
            </Button>
          </Link>
        </main>
      </div>
    );
  }

  if (user && user.role === null) {
    return (
      <div className="min-h-screen bg-paper-alt flex flex-col">
        <PortalHeader />
        <main className="flex-1 max-w-content mx-auto px-4 md:px-6 py-10">
          <AccountNotReady onRetry={refreshSession} isRetrying={isLoading} />
        </main>
      </div>
    );
  }

  const isUnauthorized =
    allowedRoles && (!user || !user.role || !allowedRoles.includes(user.role));

  if (isUnauthorized) {
    const requiredRole = allowedRoles[0];
    return (
      <div className="min-h-screen bg-paper-alt flex flex-col">
        <PortalHeader />
        <main className="flex-1 max-w-content mx-auto px-4 md:px-6 py-16 flex flex-col items-center justify-center text-center">
          <div className="rounded-full bg-paper p-4 border border-rule mb-4 shadow-sm">
            <ShieldAlert className="h-8 w-8 text-danger" strokeWidth={1.5} />
          </div>
          <h1 className="text-xl font-heading font-semibold text-ink">
            {t("accessDenied")}
          </h1>
          <p className="text-xs text-muted font-body max-w-md mt-2 mb-6 leading-relaxed">
            {t("accessDeniedDesc", {
              requiredRole: t(`roles.${requiredRole}`),
              currentRole: user && user.role ? t(`roles.${user.role}`) : "None",
            })}
          </p>
          {!live && requiredRole ? (
            <Button
              onClick={() => switchPersona(requiredRole)}
              className="text-xs gap-2"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              {requiredRole === "author"
                ? tNav("switchToAuthor")
                : requiredRole === "reviewer"
                ? tNav("switchToReviewer")
                : requiredRole === "editor"
                ? tNav("switchToEditor")
                : requiredRole === "admin"
                ? tNav("switchToAdmin")
                : t("switchPersona")}
            </Button>
          ) : (
            <Link href="/portal">
              <Button variant="outline" size="sm" className="text-xs gap-1.5">
                <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" strokeWidth={1.5} />
                <span>{t("backToPortal")}</span>
              </Button>
            </Link>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper-alt flex flex-col">
      <PortalHeader />
      {breadcrumbs && breadcrumbs.length > 0 && (
        <div className="border-b border-rule bg-paper/60">
          <div className="max-w-content mx-auto px-4 md:px-6 py-2.5">
            <Breadcrumbs items={breadcrumbs} />
          </div>
        </div>
      )}
      <main className="flex-1 max-w-content mx-auto px-4 md:px-6 py-8 w-full">
        {children}
      </main>
    </div>
  );
}
