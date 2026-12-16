"use client";

import React, { useState } from "react";
import { Link } from "@/i18n/routing";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import { useSession } from "@/lib/auth/session-context";
import { LiveConfigError } from "@/components/auth/LiveConfigError";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { KeyRound, CheckCircle2, AlertCircle, ArrowRight } from "lucide-react";

export default function ResetPasswordPage() {
  const t = useTranslations("auth");
  const { liveConfigMissing } = useSession();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (liveConfigMissing) {
    return <LiveConfigError />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError(t("passwordHint"));
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(t("passwordsMismatch"));
      return;
    }

    setLoading(true);
    try {
      await api.resetPassword?.(newPassword);
      setUpdated(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("callbackErrorDesc"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 className="text-xl font-heading font-semibold text-ink">
          {t("resetPasswordTitle")}
        </h1>
        <p className="text-xs text-muted font-body leading-relaxed">
          {t("resetPasswordSubtitle")}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-[3px] border border-danger/30 bg-danger/5 p-3 flex items-start gap-2.5 text-xs text-danger font-body"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {updated ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[3px] border border-success/40 bg-success/5 p-5 space-y-3 font-body"
        >
          <div className="flex items-center gap-2 text-success">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <h2 className="text-sm font-semibold text-ink">{t("passwordUpdatedTitle")}</h2>
          </div>
          <p className="text-xs text-muted leading-relaxed">
            {t("passwordUpdatedDesc")}
          </p>
          <Link href="/portal" className="block pt-2">
            <Button size="sm" className="w-full text-xs">
              <span>{t("backToSignIn")}</span>
              <ArrowRight className="h-3.5 w-3.5 ms-1.5 rtl:rotate-180" />
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 font-body">
          <div className="space-y-1.5">
            <Label htmlFor="new-pw" className="text-xs font-medium">
              {t("newPasswordLabel")}
            </Label>
            <Input
              id="new-pw"
              type="password"
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="text-xs"
            />
            <p className="text-[11px] text-muted">{t("passwordHint")}</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm-pw" className="text-xs font-medium">
              {t("confirmPasswordLabel")}
            </Label>
            <Input
              id="confirm-pw"
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="text-xs"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full text-xs" size="sm">
            <KeyRound className="h-3.5 w-3.5 me-1.5" />
            <span>{loading ? t("updatingPassword") : t("updatePasswordButton")}</span>
          </Button>
        </form>
      )}
    </div>
  );
}
