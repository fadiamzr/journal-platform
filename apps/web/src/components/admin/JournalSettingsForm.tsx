"use client";

import React, { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { JournalSettings } from "@/lib/domain/types";
import { api } from "@/lib/api";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { EmailTemplateEditor } from "./EmailTemplateEditor";
import { DemoToolsPanel } from "./DemoToolsPanel";
import {
  Sliders,
  ShieldCheck,
  Mail,
  FlaskConical,
  Check,
  Lock,
} from "lucide-react";

interface JournalSettingsFormProps {
  initialSettings: JournalSettings;
}

export function JournalSettingsForm({ initialSettings }: JournalSettingsFormProps) {
  const t = useTranslations("adminPortal");
  const tCommon = useTranslations("common");

  const [settings, setSettings] = useState<JournalSettings>(initialSettings);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSettings(initialSettings);
  }, [initialSettings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setSavedSuccess(false);

    try {
      const updated = await api.updateSettings(settings);
      setSettings(updated);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update settings";
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Tabs defaultValue="general" className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="general" className="flex items-center gap-1.5 text-xs">
            <Sliders className="h-3.5 w-3.5" />
            {t("tabGeneral")}
          </TabsTrigger>
          <TabsTrigger value="review" className="flex items-center gap-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t("tabReview")}
          </TabsTrigger>
          <TabsTrigger value="email" className="flex items-center gap-1.5 text-xs">
            <Mail className="h-3.5 w-3.5" />
            {t("tabEmail")}
          </TabsTrigger>
          <TabsTrigger value="demo" className="flex items-center gap-1.5 text-xs">
            <FlaskConical className="h-3.5 w-3.5" />
            {t("tabDemo")}
          </TabsTrigger>
        </TabsList>

        {/* General Settings Tab */}
        <TabsContent value="general" className="mt-6 space-y-4">
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-border bg-card p-5 space-y-5"
          >
            {error && (
              <div className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">
                {error}
              </div>
            )}
            {savedSuccess && (
              <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-400">
                <Check className="h-4 w-4" />
                {t("settingsSaved")}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="journal-name">{t("journalNameLabel")}</Label>
                <Input
                  id="journal-name"
                  value={settings.journalName}
                  onChange={(e) =>
                    setSettings({ ...settings, journalName: e.target.value })
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="publisher-name">{t("publisherNameLabel")}</Label>
                <Input
                  id="publisher-name"
                  value={settings.publisherName}
                  onChange={(e) =>
                    setSettings({ ...settings, publisherName: e.target.value })
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issn-print">{t("issnPrintLabel")}</Label>
                <Input
                  id="issn-print"
                  value={settings.issnPrint}
                  onChange={(e) =>
                    setSettings({ ...settings, issnPrint: e.target.value })
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issn-online">{t("issnOnlineLabel")}</Label>
                <Input
                  id="issn-online"
                  value={settings.issnOnline}
                  onChange={(e) =>
                    setSettings({ ...settings, issnOnline: e.target.value })
                  }
                  required
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="contact-email">{t("contactEmailLabel")}</Label>
                <Input
                  id="contact-email"
                  type="email"
                  value={settings.contactEmail}
                  onChange={(e) =>
                    setSettings({ ...settings, contactEmail: e.target.value })
                  }
                  required
                />
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-md border border-border/80 bg-muted/30 p-3.5">
              <Checkbox
                id="open-submissions"
                checked={settings.allowOpenSubmissions}
                onCheckedChange={(checked) =>
                  setSettings({
                    ...settings,
                    allowOpenSubmissions: Boolean(checked),
                  })
                }
                className="mt-0.5"
              />
              <div className="space-y-1">
                <Label
                  htmlFor="open-submissions"
                  className="text-sm font-medium leading-none cursor-pointer"
                >
                  {t("openSubmissionsLabel")}
                </Label>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("openSubmissionsHelp")}
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? tCommon("loading") : t("saveSettings")}
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* Review Policy Tab */}
        <TabsContent value="review" className="mt-6 space-y-4">
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-border bg-card p-5 space-y-5"
          >
            {error && (
              <div className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">
                {error}
              </div>
            )}
            {savedSuccess && (
              <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-400">
                <Check className="h-4 w-4" />
                {t("settingsSaved")}
              </div>
            )}

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>{t("blindModeLabel")}</Label>
                <div className="flex items-center gap-2.5">
                  <Badge
                    variant="outline"
                    className="flex items-center gap-1.5 py-1.5 px-3 font-mono text-xs border-accent/40 bg-accent/5 text-foreground"
                  >
                    <Lock className="h-3.5 w-3.5 text-accent" />
                    {t("doubleBlindLocked")}
                  </Badge>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="round-duration">
                    {t("defaultRoundDurationLabel")}
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="round-duration"
                      type="number"
                      min={7}
                      max={90}
                      value={settings.defaultRoundDurationDays ?? 21}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          defaultRoundDurationDays: parseInt(e.target.value, 10) || 21,
                        })
                      }
                      required
                    />
                    <span className="text-xs text-muted-foreground shrink-0">
                      {t("daysUnit")}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="required-reviews">
                    {t("requiredReviewsLabel")}
                  </Label>
                  <Input
                    id="required-reviews"
                    type="number"
                    min={1}
                    max={5}
                    value={settings.requiredReviewsPerRound ?? 2}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        requiredReviewsPerRound: parseInt(e.target.value, 10) || 2,
                      })
                    }
                    required
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? tCommon("loading") : t("saveSettings")}
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* Email Templates Tab */}
        <TabsContent value="email" className="mt-6">
          <EmailTemplateEditor />
        </TabsContent>

        {/* Developer & Demo Tab */}
        <TabsContent value="demo" className="mt-6">
          <DemoToolsPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
