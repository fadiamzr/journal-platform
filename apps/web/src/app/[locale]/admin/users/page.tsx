"use client";

import { LiveGate } from "@/components/portal/LiveGate";
import React, { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { UsersTable } from "@/components/admin/UsersTable";
import { api } from "@/lib/api";
import { User } from "@/lib/domain/types";

function AdminUsersPageContent() {
  const t = useTranslations("adminPortal");
  const [users, setUsers] = useState<User[]>([]);

  const fetchUsers = async () => {
    try {
      const list = await api.listUsers();
      setUsers(list);
    } catch {
      // Fallback
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  return (
    <PortalLayout
      allowedRoles={["admin"]}
      breadcrumbs={[
        { label: t("overviewTitle"), href: "/admin" },
        { label: t("usersTitle") },
      ]}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-foreground">
            {t("usersTitle")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("usersSubtitle")}
          </p>
        </div>

        <UsersTable initialUsers={users} onRefresh={fetchUsers} />
      </div>
    </PortalLayout>
  );
}

export default function AdminUsersPage() {
  return (
    <LiveGate operation="listUsers" allowedRoles={["admin"]}>
      <AdminUsersPageContent />
    </LiveGate>
  );
}
