"use client";

import { LiveGate } from "@/components/portal/LiveGate";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { api } from "@/lib/api";
import { AdminStats, AuditEntry, User } from "@/lib/domain/types";
import { Badge } from "@/components/ui/badge";
import {
  Users,
  FileText,
  BookOpen,
  Library,
  ArrowRight,
  Settings,
  History,
  Kanban,
} from "lucide-react";

function AdminOverviewPageContent() {
  const t = useTranslations("adminPortal");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recentAudit, setRecentAudit] = useState<AuditEntry[]>([]);
  const [recentUsers, setRecentUsers] = useState<User[]>([]);

  useEffect(() => {
    Promise.all([
      api.getAdminStats(),
      api.getAuditLog(),
      api.listUsers(),
    ])
      .then(([statsRes, auditRes, usersRes]) => {
        setStats(statsRes);
        setRecentAudit(auditRes.slice(0, 5));
        setRecentUsers(usersRes.slice(-5).reverse());
      })
      .catch(() => {
        // Fallback
      });
  }, []);

  return (
    <PortalLayout
      allowedRoles={["admin"]}
      breadcrumbs={[{ label: t("overviewTitle") }]}
    >
      <div className="space-y-8">
        {/* Header */}
        <div>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-foreground">
            {t("overviewTitle")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("overviewSubtitle")}
          </p>
        </div>

        {/* Quick Nav Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href={`/${locale}/admin/users`}
            className="group flex items-center justify-between rounded-lg border border-border bg-card p-4 transition-all hover:border-accent/60 hover:shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-md bg-accent/10 p-2 text-accent">
                <Users className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-foreground group-hover:text-accent">
                {t("quickUsers")}
              </span>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-accent rtl:rotate-180" />
          </Link>

          <Link
            href={`/${locale}/admin/settings`}
            className="group flex items-center justify-between rounded-lg border border-border bg-card p-4 transition-all hover:border-accent/60 hover:shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-md bg-accent/10 p-2 text-accent">
                <Settings className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-foreground group-hover:text-accent">
                {t("quickSettings")}
              </span>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-accent rtl:rotate-180" />
          </Link>

          <Link
            href={`/${locale}/admin/audit`}
            className="group flex items-center justify-between rounded-lg border border-border bg-card p-4 transition-all hover:border-accent/60 hover:shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-md bg-accent/10 p-2 text-accent">
                <History className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-foreground group-hover:text-accent">
                {t("quickAudit")}
              </span>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-accent rtl:rotate-180" />
          </Link>

          <Link
            href={`/${locale}/editor/pipeline`}
            className="group flex items-center justify-between rounded-lg border border-border bg-card p-4 transition-all hover:border-accent/60 hover:shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-md bg-accent/10 p-2 text-accent">
                <Kanban className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-foreground group-hover:text-accent">
                {t("quickPipeline")}
              </span>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-accent rtl:rotate-180" />
          </Link>
        </div>

        {/* Stats Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("statUsers")}
              </span>
              <Users className="h-4 w-4 text-accent" />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-serif text-3xl font-bold text-foreground">
                {stats?.totalUsers ?? 0}
              </span>
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                +{stats?.usersThisMonth ?? 0}
              </Badge>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("statSubmissions")}
              </span>
              <FileText className="h-4 w-4 text-accent" />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-serif text-3xl font-bold text-foreground">
                {stats?.totalSubmissions ?? 0}
              </span>
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                +{stats?.submissionsThisMonth ?? 0}
              </Badge>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("statArticles")}
              </span>
              <BookOpen className="h-4 w-4 text-accent" />
            </div>
            <div className="mt-3">
              <span className="font-serif text-3xl font-bold text-foreground">
                {stats?.totalArticles ?? 0}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("statIssues")}
              </span>
              <Library className="h-4 w-4 text-accent" />
            </div>
            <div className="mt-3">
              <span className="font-serif text-3xl font-bold text-foreground">
                {stats?.totalIssues ?? 0}
              </span>
            </div>
          </div>
        </div>

        {/* Two Column Section: Recent Users & Recent Audit Events */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Recent Users */}
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-serif text-base font-semibold text-foreground">
                {t("recentUsers")}
              </h3>
              <Link
                href={`/${locale}/admin/users`}
                className="text-xs font-medium text-accent hover:underline flex items-center gap-1"
              >
                {tCommon("all")}
                <ArrowRight className="h-3 w-3 rtl:rotate-180" />
              </Link>
            </div>

            <div className="divide-y divide-border/60">
              {recentUsers.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  {tCommon("loading")}
                </div>
              ) : (
                recentUsers.map((u) => (
                  <div key={u.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium text-foreground">{u.fullName}</div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </div>
                    <Badge variant="outline" className="text-xs capitalize font-mono">
                      {u.role}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Recent Audit Activity */}
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-serif text-base font-semibold text-foreground">
                {t("recentActivity")}
              </h3>
              <Link
                href={`/${locale}/admin/audit`}
                className="text-xs font-medium text-accent hover:underline flex items-center gap-1"
              >
                {tCommon("all")}
                <ArrowRight className="h-3 w-3 rtl:rotate-180" />
              </Link>
            </div>

            <div className="divide-y divide-border/60">
              {recentAudit.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  {tCommon("loading")}
                </div>
              ) : (
                recentAudit.map((item) => (
                  <div key={item.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground">
                        {item.actorName}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {new Date(item.at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {item.action}
                      </Badge>
                      <span className="truncate text-xs text-muted-foreground">
                        {item.details || "—"}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </PortalLayout>
  );
}

export default function AdminOverviewPage() {
  return (
    <LiveGate operation="getAdminStats" allowedRoles={["admin"]}>
      <AdminOverviewPageContent />
    </LiveGate>
  );
}
