"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useTranslations } from "next-intl";
import { User, Role, UserActivity } from "@/lib/domain/types";
import { api } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChangeRoleDialog } from "./ChangeRoleDialog";
import { InviteUserDialog } from "./InviteUserDialog";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import {
  Search,
  UserPlus,
  MoreHorizontal,
  Shield,
  UserCheck,
  UserX,
  Filter,
} from "lucide-react";

interface UsersTableProps {
  initialUsers: User[];
  onRefresh?: () => void;
}

export function UsersTable({ initialUsers, onRefresh }: UsersTableProps) {
  const t = useTranslations("adminPortal");
  const tRoles = useTranslations("portal");
  const tCommon = useTranslations("common");

  const [users, setUsers] = useState<User[]>(initialUsers);
  const [activities, setActivities] = useState<Record<string, UserActivity>>({});
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Dialogs
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [selectedUserForRole, setSelectedUserForRole] = useState<User | null>(null);

  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);

  const [deactivateDialogOpen, setDeactivateDialogOpen] = useState(false);
  const [reactivateDialogOpen, setReactivateDialogOpen] = useState(false);
  const [userToToggleStatus, setUserToToggleStatus] = useState<User | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Sync users if prop updates
  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  // Load activities for users
  useEffect(() => {
    let mounted = true;
    Promise.all(
      users.map(async (u) => {
        try {
          const act = await api.getUserActivity(u.id);
          return { userId: u.id, act };
        } catch {
          return { userId: u.id, act: { userId: u.id, submissions: 0, reviews: 0 } };
        }
      })
    ).then((results) => {
      if (!mounted) return;
      const map: Record<string, UserActivity> = {};
      results.forEach((r) => {
        map[r.userId] = r.act;
      });
      setActivities(map);
    });
    return () => {
      mounted = false;
    };
  }, [users]);

  const reloadUsers = async () => {
    try {
      const updated = await api.listUsers();
      setUsers(updated);
      onRefresh?.();
    } catch {
      // Fallback
    }
  };

  const handleDeactivate = async () => {
    if (!userToToggleStatus) return;
    setActionLoading(true);
    try {
      await api.deactivateUser(userToToggleStatus.id);
      setDeactivateDialogOpen(false);
      setUserToToggleStatus(null);
      await reloadUsers();
    } catch {
      // Handled by UI
    } finally {
      setActionLoading(false);
    }
  };

  const handleReactivate = async () => {
    if (!userToToggleStatus) return;
    setActionLoading(true);
    try {
      await api.reactivateUser(userToToggleStatus.id);
      setReactivateDialogOpen(false);
      setUserToToggleStatus(null);
      await reloadUsers();
    } catch {
      // Handled by UI
    } finally {
      setActionLoading(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      const status = u.status ?? "active";
      if (statusFilter !== "all" && status !== statusFilter) return false;

      if (q) {
        const matchesName = u.fullName.toLowerCase().includes(q);
        const matchesEmail = u.email.toLowerCase().includes(q);
        const matchesAffil = (u.affiliation || "").toLowerCase().includes(q);
        return matchesName || matchesEmail || matchesAffil;
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const getRoleBadgeVariant = (role: Role | null) => {
    switch (role) {
      case "admin":
        return "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300 dark:border-rose-800";
      case "editor":
        return "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300 dark:border-amber-800";
      case "reviewer":
        return "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-300 dark:border-blue-800";
      case "author":
      default:
        return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800";
    }
  };

  const getRoleLabel = (role: Role | null) => {
    switch (role) {
      case "admin":
        return tRoles("roleAdmin");
      case "editor":
        return tRoles("roleEditor");
      case "reviewer":
        return tRoles("roleReviewer");
      case "author":
      default:
        return tRoles("roleAuthor");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Filter and Action Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchUsers")}
              className="ps-9"
            />
          </div>

          <div className="w-36">
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger aria-label={t("roleFilter")}>
                <Filter className="h-3.5 w-3.5 me-1.5 text-muted-foreground" />
                <SelectValue placeholder={t("roleFilter")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("roleFilter")}</SelectItem>
                <SelectItem value="author">{tRoles("roleAuthor")}</SelectItem>
                <SelectItem value="reviewer">{tRoles("roleReviewer")}</SelectItem>
                <SelectItem value="editor">{tRoles("roleEditor")}</SelectItem>
                <SelectItem value="admin">{tRoles("roleAdmin")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="w-36">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label={t("statusFilter")}>
                <SelectValue placeholder={t("statusFilter")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("statusFilter")}</SelectItem>
                <SelectItem value="active">{t("statusActive")}</SelectItem>
                <SelectItem value="deactivated">{t("statusDeactivated")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <Button
          onClick={() => setInviteDialogOpen(true)}
          className="flex items-center gap-1.5 shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          {t("inviteUserButton")}
        </Button>
      </div>

      {/* Users Table */}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[30%]">{t("colName")}</TableHead>
              <TableHead className="w-[15%]">{t("colRole")}</TableHead>
              <TableHead className="w-[12%]">{t("colStatus")}</TableHead>
              <TableHead className="w-[20%]">{t("colActivity")}</TableHead>
              <TableHead className="w-[13%]">{t("colLastActive")}</TableHead>
              <TableHead className="w-[10%] text-end">{t("colActions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredUsers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  {tCommon("notFoundMessage")}
                </TableCell>
              </TableRow>
            ) : (
              filteredUsers.map((user) => {
                const status = user.status ?? "active";
                const act = activities[user.id];
                const submissionsCount = act?.submissions ?? 0;
                const reviewsCount = act?.reviews ?? 0;

                return (
                  <TableRow key={user.id} className="hover:bg-muted/30">
                    <TableCell>
                      <div className="font-medium text-foreground">{user.fullName}</div>
                      <div className="text-xs text-muted-foreground">{user.email}</div>
                      {user.affiliation && (
                        <div className="truncate text-[11px] text-muted-foreground/80 max-w-xs">
                          {user.affiliation}
                        </div>
                      )}
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`font-mono text-xs border ${getRoleBadgeVariant(user.role)}`}
                      >
                        {getRoleLabel(user.role)}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      {status === "active" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                          {t("statusActive")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                          {t("statusDeactivated")}
                        </span>
                      )}
                    </TableCell>

                    <TableCell className="text-xs text-muted-foreground">
                      {t("papersCount", {
                        submissions: submissionsCount,
                        reviews: reviewsCount,
                      })}
                    </TableCell>

                    <TableCell className="text-xs text-muted-foreground">
                      {user.lastActiveAt ? (
                        new Date(user.lastActiveAt).toLocaleDateString()
                      ) : (
                        <span>&mdash;</span>
                      )}
                    </TableCell>

                    <TableCell className="text-end">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            aria-label={t("colActions")}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              setSelectedUserForRole(user);
                              setRoleDialogOpen(true);
                            }}
                            className="flex items-center gap-2"
                          >
                            <Shield className="h-4 w-4 text-accent" />
                            {t("changeRole")}
                          </DropdownMenuItem>

                          {status === "active" ? (
                            <DropdownMenuItem
                              onClick={() => {
                                setUserToToggleStatus(user);
                                setDeactivateDialogOpen(true);
                              }}
                              className="flex items-center gap-2 text-destructive focus:text-destructive"
                            >
                              <UserX className="h-4 w-4" />
                              {t("deactivate")}
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              onClick={() => {
                                setUserToToggleStatus(user);
                                setReactivateDialogOpen(true);
                              }}
                              className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400"
                            >
                              <UserCheck className="h-4 w-4" />
                              {t("reactivate")}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Role Change Modal */}
      <ChangeRoleDialog
        user={selectedUserForRole}
        open={roleDialogOpen}
        onOpenChange={setRoleDialogOpen}
        onSuccess={reloadUsers}
      />

      {/* Invite User Modal */}
      <InviteUserDialog
        open={inviteDialogOpen}
        onOpenChange={setInviteDialogOpen}
        onSuccess={reloadUsers}
      />

      {/* Deactivate User Confirmation */}
      <ConfirmDialog
        open={deactivateDialogOpen}
        onOpenChange={setDeactivateDialogOpen}
        title={t("deactivateConfirmTitle")}
        description={t("deactivateConfirmDesc")}
        confirmLabel={t("deactivate")}
        cancelLabel={tCommon("cancel")}
        variant="destructive"
        isLoading={actionLoading}
        onConfirm={handleDeactivate}
      />

      {/* Reactivate User Confirmation */}
      <ConfirmDialog
        open={reactivateDialogOpen}
        onOpenChange={setReactivateDialogOpen}
        title={t("reactivateConfirmTitle")}
        description={t("reactivateConfirmDesc")}
        confirmLabel={t("reactivate")}
        cancelLabel={tCommon("cancel")}
        isLoading={actionLoading}
        onConfirm={handleReactivate}
      />
    </div>
  );
}
