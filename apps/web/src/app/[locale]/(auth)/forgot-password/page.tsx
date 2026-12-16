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
import { Mail, CheckCircle2, ArrowLeft, AlertCircle } from "lucide-react";

export default function ForgotPasswordPage() {
  const t = useTranslations("auth");
  const { liveConfigMissing } = useSession();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (liveConfigMissing) {
    return <LiveConfigError />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setError(null);
    setLoading(true);
    try {
      await api.requestPasswordReset?.(email);
      setSubmitted(true);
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
          {t("forgotPasswordTitle")}
        </h1>
        <p className="text-xs text-muted font-body leading-relaxed">
          {t("forgotPasswordSubtitle")}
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

      {submitted ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[3px] border border-success/40 bg-success/5 p-5 space-y-3 font-body"
        >
          <div className="flex items-center gap-2 text-success">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <h2 className="text-sm font-semibold text-ink">{t("resetSentTitle")}</h2>
          </div>
          <p className="text-xs text-muted leading-relaxed">
            {t("resetSentDesc", { email })}
          </p>
          <div className="pt-2">
            <Link href="/login">
              <Button variant="outline" size="sm" className="w-full text-xs">
                <ArrowLeft className="h-3.5 w-3.5 me-1.5 rtl:rotate-180" />
                <span>{t("backToSignIn")}</span>
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 font-body">
          <div className="space-y-1.5">
            <Label htmlFor="reset-email" className="text-xs font-medium">
              {t("emailLabel")}
            </Label>
            <Input
              id="reset-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="text-xs"
              placeholder="user@university.example"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full text-xs" size="sm">
            <Mail className="h-3.5 w-3.5 me-1.5" />
            <span>{loading ? t("updatingPassword") : t("sendResetButton")}</span>
          </Button>

          <div className="text-center pt-2">
            <Link
              href="/login"
              className="text-xs text-accent hover:underline inline-flex items-center gap-1 font-medium"
            >
              <ArrowLeft className="h-3 w-3 rtl:rotate-180" />
              <span>{t("backToSignIn")}</span>
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
