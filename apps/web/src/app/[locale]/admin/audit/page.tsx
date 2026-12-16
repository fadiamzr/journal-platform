"use client";

import { LiveGate } from "@/components/portal/LiveGate";
import React, { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { api } from "@/lib/api";
import { AuditEntry } from "@/lib/domain/types";

function AdminAuditPageContent() {
  const t = useTranslations("adminPortal");
  const [entries, setEntries] = useState<AuditEntry[]>([]);

  useEffect(() => {
    api
      .getAuditLog()
      .then((res: AuditEntry[]) => {
        setEntries(res);
      })
      .catch(() => {
        // Fallback
      });
  }, []);

  return (
    <PortalLayout
      allowedRoles={["admin"]}
      breadcrumbs={[
        { label: t("overviewTitle"), href: "/admin" },
        { label: t("auditTitle") },
      ]}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-foreground">
            {t("auditTitle")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("auditSubtitle")}
          </p>
        </div>

        <AuditLogTable entries={entries} />
      </div>
    </PortalLayout>
  );
}

export default function AdminAuditPage() {
  return (
    <LiveGate operation="getAuditLog" allowedRoles={["admin"]}>
      <AdminAuditPageContent />
    </LiveGate>
  );
}
