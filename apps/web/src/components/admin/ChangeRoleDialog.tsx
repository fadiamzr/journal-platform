"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Role, User } from "@/lib/domain/types";
import { api } from "@/lib/api";
import { ShieldAlert, Info } from "lucide-react";

interface ChangeRoleDialogProps {
  user: User | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function ChangeRoleDialog({
  user,
  open,
  onOpenChange,
  onSuccess,
}: ChangeRoleDialogProps) {
  const t = useTranslations("adminPortal");
  const tRoles = useTranslations("portal");
  const tCommon = useTranslations("common");

  const [role, setRole] = useState<Role>(user?.role ?? "author");
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync role when user changes
  React.useEffect(() => {
    if (user) {
      setRole(user.role ?? "author");
      setReason("");
      setError(null);
    }
  }, [user]);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      await api.setUserRole(user.id, role);
      onOpenChange(false);
      onSuccess();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to change role";
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-accent" />
            {t("changeRoleDialogTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("changeRoleDialogDesc")} &mdash; <strong>{user.fullName}</strong>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {error && (
            <div className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="new-role-select">{t("newRoleLabel")}</Label>
            <Select value={role} onValueChange={(val) => setRole(val as Role)}>
              <SelectTrigger id="new-role-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="author">{tRoles("roleAuthor")}</SelectItem>
                <SelectItem value="reviewer">{tRoles("roleReviewer")}</SelectItem>
                <SelectItem value="editor">{tRoles("roleEditor")}</SelectItem>
                <SelectItem value="admin">{tRoles("roleAdmin")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="role-reason">{t("roleReasonLabel")}</Label>
            <Input
              id="role-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Appointed as Associate Editor for Humanities"
            />
          </div>

          <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            <Info className="h-4 w-4 shrink-0 text-accent mt-0.5" />
            <span>{t("roleNotice")}</span>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={isSubmitting || role === user.role}>
              {isSubmitting ? tCommon("loading") : t("changeRole")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
