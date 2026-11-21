"use client";

import React, { useState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { EmailTemplate } from "@/lib/domain/types";
import { api } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Mail, Check, Sparkles } from "lucide-react";

interface EmailTemplateEditorProps {
  initialTemplates?: EmailTemplate[];
}

export function EmailTemplateEditor({ initialTemplates = [] }: EmailTemplateEditorProps) {
  const t = useTranslations("adminPortal");
  const tCommon = useTranslations("common");

  const [templates, setTemplates] = useState<EmailTemplate[]>(initialTemplates);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Track focused field for merge-token insertion
  const [lastFocusedField, setLastFocusedField] = useState<"subject" | "body">("body");
  const subjectInputRef = useRef<HTMLInputElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (initialTemplates.length > 0) {
      setTemplates(initialTemplates);
      if (!selectedTemplateId) {
        setSelectedTemplateId(initialTemplates[0].id);
        setSubject(initialTemplates[0].subject);
        setBody(initialTemplates[0].body);
      }
    } else {
      api.getEmailTemplates().then((res: EmailTemplate[]) => {
        setTemplates(res);
        if (res.length > 0) {
          setSelectedTemplateId(res[0].id);
          setSubject(res[0].subject);
          setBody(res[0].body);
        }
      });
    }
  }, [initialTemplates, selectedTemplateId]);

  const activeTemplate = templates.find((t) => t.id === selectedTemplateId);

  const handleSelectTemplate = (id: string) => {
    setSelectedTemplateId(id);
    const tmpl = templates.find((t) => t.id === id);
    if (tmpl) {
      setSubject(tmpl.subject);
      setBody(tmpl.body);
      setSavedSuccess(false);
      setError(null);
    }
  };

  const handleInsertMergeField = (fieldToken: string) => {
    const token = `{${fieldToken}}`;
    if (lastFocusedField === "subject") {
      const el = subjectInputRef.current;
      if (el) {
        const start = el.selectionStart ?? subject.length;
        const end = el.selectionEnd ?? subject.length;
        const updated = subject.slice(0, start) + token + subject.slice(end);
        setSubject(updated);
        setTimeout(() => {
          el.focus();
          el.setSelectionRange(start + token.length, start + token.length);
        }, 0);
      } else {
        setSubject((prev) => prev + token);
      }
    } else {
      const el = bodyTextareaRef.current;
      if (el) {
        const start = el.selectionStart ?? body.length;
        const end = el.selectionEnd ?? body.length;
        const updated = body.slice(0, start) + token + body.slice(end);
        setBody(updated);
        setTimeout(() => {
          el.focus();
          el.setSelectionRange(start + token.length, start + token.length);
        }, 0);
      } else {
        setBody((prev) => prev + token);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTemplate) return;

    setIsSaving(true);
    setError(null);
    setSavedSuccess(false);

    try {
      const updated = await api.updateEmailTemplate(activeTemplate.id, {
        subject,
        body,
      });
      setTemplates((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save template";
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  if (templates.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-muted-foreground">
        {tCommon("loading")}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-serif text-lg font-semibold text-foreground flex items-center gap-2">
              <Mail className="h-5 w-5 text-accent" />
              {t("templatesTitle")}
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              {t("templatesDesc")}
            </p>
          </div>

          <div className="w-full sm:w-64">
            <Select value={selectedTemplateId} onValueChange={handleSelectTemplate}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {templates.map((tmpl) => (
                  <SelectItem key={tmpl.id} value={tmpl.id}>
                    {tmpl.key.replace(/_/g, " ").toUpperCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {activeTemplate && (
          <form onSubmit={handleSave} className="mt-6 space-y-4">
            {error && (
              <div className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">
                {error}
              </div>
            )}

            {savedSuccess && (
              <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-400">
                <Check className="h-4 w-4" />
                {t("templateSaved")}
              </div>
            )}

            {/* Merge Field Chips */}
            <div className="rounded-md border border-border/70 bg-muted/30 p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-foreground mb-2">
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                {t("mergeFieldsAvailable")}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeTemplate.mergeFields.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => handleInsertMergeField(f)}
                    className="group"
                    title={`Click to insert {${f}}`}
                  >
                    <Badge
                      variant="outline"
                      className="cursor-pointer font-mono text-[11px] transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      {`{${f}}`}
                    </Badge>
                  </button>
                ))}
              </div>
            </div>

            {/* Subject */}
            <div className="space-y-1.5">
              <Label htmlFor="template-subject">{t("templateSubject")}</Label>
              <Input
                id="template-subject"
                ref={subjectInputRef}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                onFocus={() => setLastFocusedField("subject")}
                required
              />
            </div>

            {/* Body */}
            <div className="space-y-1.5">
              <Label htmlFor="template-body">{t("templateBody")}</Label>
              <Textarea
                id="template-body"
                ref={bodyTextareaRef}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onFocus={() => setLastFocusedField("body")}
                rows={9}
                className="font-mono text-xs leading-relaxed"
                required
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? tCommon("loading") : t("saveTemplate")}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
