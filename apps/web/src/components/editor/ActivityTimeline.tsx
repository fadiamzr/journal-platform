"use client";

import React from "react";
import { keyLabel } from "@/lib/i18n/key-label";
import { useTranslations, useLocale } from "next-intl";
import type { ActivityEvent, Locale } from "@/lib/domain/types";
import { Link } from "@/i18n/routing";
import { Activity, ArrowUpRight } from "lucide-react";

interface ActivityTimelineProps {
  events: ActivityEvent[];
}

export function ActivityTimeline({ events }: ActivityTimelineProps) {
  const tEvents = useTranslations("liveKeys.activity");
  const t = useTranslations("editorDashboard");
  const locale = useLocale() as Locale;

  if (events.length === 0) {
    return (
      <div className="bg-paper rounded border border-rule p-8 text-center">
        <p className="text-xs text-muted font-body">{t("activityEmpty")}</p>
      </div>
    );
  }

  return (
    <div className="bg-paper rounded border border-rule p-4 space-y-4">
      <div>
        <h3 className="text-sm font-heading font-semibold text-ink flex items-center gap-2">
          <Activity className="h-4 w-4 text-accent" strokeWidth={1.5} />
          <span>{t("activityTitle")}</span>
        </h3>
        <p className="text-xs text-muted font-body mt-0.5">
          {t("activitySubtitle")}
        </p>
      </div>

      <div className="relative ps-4 border-s-2 border-rule/70 space-y-4">
        {events.map((ev) => {
          const subTitle = ev.submissionTitle
            ? ev.submissionTitle[locale] ||
              ev.submissionTitle.en ||
              ev.submissionTitle.fr ||
              ev.submissionTitle.ar
            : undefined;

          return (
            <div key={ev.id} className="relative group">
              <span
                className="absolute -start-[21px] top-1.5 h-2 w-2 rounded-full bg-accent ring-4 ring-paper"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span className="font-medium text-ink">
                    {ev.actor || "Editorial Office"}
                  </span>
                  <time dateTime={ev.at}>
                    {new Date(ev.at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>

                <p className="text-xs font-semibold text-ink leading-snug">
                  {tEvents.has(ev.event) ? keyLabel(tEvents, ev.event) : ev.event.replace(/_/g, " ").toUpperCase()}
                </p>

                {subTitle && (
                  <p className="text-xs text-muted font-body truncate">
                    {ev.submissionId ? (
                      <Link
                        href={`/editor/${ev.submissionId}` as Parameters<typeof Link>[0]["href"]}
                        className="hover:text-accent inline-flex items-center gap-1 transition-colors"
                      >
                        <span className="truncate">{subTitle}</span>
                        <ArrowUpRight className="h-3 w-3 flex-shrink-0" strokeWidth={1.5} />
                      </Link>
                    ) : (
                      subTitle
                    )}
                  </p>
                )}

                {ev.meta && (
                  <p className="text-[11px] text-muted/90 font-mono bg-paper-alt px-2 py-0.5 rounded inline-block">
                    {ev.meta}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
