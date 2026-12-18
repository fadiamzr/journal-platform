"use client";

import React, { useState, useMemo } from "react";
import { keyLabel } from "@/lib/i18n/key-label";
import { useTranslations } from "next-intl";
import { AuditEntry } from "@/lib/domain/types";
import { Input } from "@/components/ui/input";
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
import { Search, Filter, History, ChevronDown, ChevronRight } from "lucide-react";

interface AuditLogTableProps {
  entries: AuditEntry[];
}

export function AuditLogTable({ entries }: AuditLogTableProps) {
  const tActions = useTranslations("liveKeys.audit");
  const t = useTranslations("adminPortal");

  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Derive unique actions for filter
  const uniqueActions = useMemo(() => {
    const set = new Set<string>();
    entries.forEach((e) => {
      if (e.action) set.add(e.action);
    });
    return Array.from(set).sort();
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (actionFilter !== "all" && e.action !== actionFilter) return false;
      if (q) {
        const matchesActor = e.actorName.toLowerCase().includes(q);
        const matchesDetails = (e.details || "").toLowerCase().includes(q);
        const matchesAction = e.action.toLowerCase().includes(q);
        const matchesTarget = (e.target || "").toLowerCase().includes(q);
        return matchesActor || matchesDetails || matchesAction || matchesTarget;
      }
      return true;
    });
  }, [entries, search, actionFilter]);

  const getActionBadgeColor = (action: string) => {
    if (action.includes("role") || action.includes("deactivated")) {
      return "border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
    }
    if (action.includes("settings") || action.includes("template")) {
      return "border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
    }
    if (action.includes("verified") || action.includes("published") || action.includes("reactivated")) {
      return "border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
    }
    return "border-border bg-muted/60 text-muted-foreground";
  };

  return (
    <div className="space-y-4">
      {/* Search and Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by actor, target, details…"
            className="ps-9"
          />
        </div>

        <div className="w-full sm:w-56">
          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger aria-label={t("filterAction")}>
              <Filter className="h-3.5 w-3.5 me-1.5 text-muted-foreground" />
              <SelectValue placeholder={t("filterAction")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filterAction")}</SelectItem>
              {uniqueActions.map((act) => (
                <SelectItem key={act} value={act}>
                  {act.replace(/_/g, " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[18%]">{t("colTimestamp")}</TableHead>
              <TableHead className="w-[18%]">{t("colActor")}</TableHead>
              <TableHead className="w-[20%]">{t("colAction")}</TableHead>
              <TableHead className="w-[16%]">{t("colTarget")}</TableHead>
              <TableHead className="w-[28%]">{t("colDetails")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredEntries.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  <History className="h-8 w-8 mx-auto mb-2 text-muted-foreground/40" />
                  {t("emptyAudit")}
                </TableCell>
              </TableRow>
            ) : (
              filteredEntries.map((entry) => {
                const isExpanded = expandedId === entry.id;
                return (
                  <React.Fragment key={entry.id}>
                    <TableRow
                      onClick={() =>
                        setExpandedId(isExpanded ? null : entry.id)
                      }
                      className="cursor-pointer hover:bg-muted/40 transition-colors"
                    >
                      <TableCell className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(entry.at).toLocaleString()}
                      </TableCell>

                      <TableCell className="text-xs font-medium text-foreground">
                        {entry.actorName}
                      </TableCell>

                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`font-mono text-[11px] border ${getActionBadgeColor(entry.action)}`}
                        >
                          {keyLabel(tActions, entry.action)}
                        </Badge>
                      </TableCell>

                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {entry.target ? `${entry.target}${entry.targetId ? `:${entry.targetId}` : ""}` : "—"}
                      </TableCell>

                      <TableCell className="text-xs text-foreground/90">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate max-w-xs">{entry.details || "—"}</span>
                          {entry.details && (
                            <button
                              type="button"
                              className="text-muted-foreground hover:text-foreground shrink-0"
                              aria-label="Toggle details"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>

                    {isExpanded && entry.details && (
                      <TableRow className="bg-muted/20">
                        <TableCell colSpan={5} className="py-2.5 px-4">
                          <div className="rounded border border-border/60 bg-muted/50 p-2.5 font-mono text-xs text-foreground/90 whitespace-pre-wrap">
                            {entry.details}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
