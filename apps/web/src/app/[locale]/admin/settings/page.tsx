"use client";

import { LiveGate } from "@/components/portal/LiveGate";
import React, { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { JournalSettingsForm } from "@/components/admin/JournalSettingsForm";
import { api } from "@/lib/api";
import { JournalSettings } from "@/lib/domain/types";

const DEFAULT_SETTINGS: JournalSettings = {
  journalName: "Journal",
  publisherName: "University Scholarly Press",
  issnPrint: "2940-1042",
  issnOnline: "2940-1050",
  contactEmail: "editorial@journal.university.example",
  allowOpenSubmissions: true,
  defaultRoundDurationDays: 21,
  blindMode: "double_blind",
  requiredReviewsPerRound: 2,
};

function AdminSettingsPageContent() {
  const t = useTranslations("adminPortal");
  const [settings, setSettings] = useState<JournalSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    api
      .getSettings()
      .then((res: JournalSettings) => {
        setSettings(res);
      })
      .catch(() => {
        // Fallback to default
      });
  }, []);

  return (
    <PortalLayout
      allowedRoles={["admin"]}
      breadcrumbs={[
        { label: t("overviewTitle"), href: "/admin" },
        { label: t("settingsTitle") },
      ]}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-foreground">
            {t("settingsTitle")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("settingsSubtitle")}
          </p>
        </div>

        <JournalSettingsForm initialSettings={settings} />
      </div>
    </PortalLayout>
  );
}

export default function AdminSettingsPage() {
  return (
    <LiveGate operation="getSettings" allowedRoles={["admin"]}>
      <AdminSettingsPageContent />
    </LiveGate>
  );
}
