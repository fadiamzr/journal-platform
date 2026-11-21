"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import type { EditorNote } from "@/lib/domain/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Lock, Trash2, Send, Clock } from "lucide-react";
import { toast } from "sonner";
import { stripHonorifics } from "@/lib/utils";

interface EditorNotesThreadProps {
  submissionId: string;
}

export function EditorNotesThread({ submissionId }: EditorNotesThreadProps) {
  const t = useTranslations("editorSubmission");
  const tCommon = useTranslations("common");

  const [notes, setNotes] = useState<EditorNote[]>([]);
  const [newNote, setNewNote] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadNotes = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await api.getEditorNotes(submissionId);
      setNotes(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load notes");
    } finally {
      setIsLoading(false);
    }
  }, [submissionId]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim()) return;

    try {
      setIsSubmitting(true);
      const added = await api.addEditorNote(submissionId, newNote.trim());
      setNotes((prev) => [added, ...prev]);
      setNewNote("");
      toast.success(t("noteAdded"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save note");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await api.deleteEditorNote(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      toast.success(t("noteDeleted"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete note");
    }
  };

  return (
    <div className="bg-paper rounded border border-rule p-5 space-y-4">
      <div>
        <h3 className="text-sm font-heading font-semibold text-ink flex items-center gap-2">
          <Lock className="h-4 w-4 text-accent" strokeWidth={1.5} />
          <span>{t("notesHeading")}</span>
        </h3>
        <p className="text-xs text-muted font-body mt-1 max-w-xl leading-relaxed">
          {t("notesDesc")}
        </p>
      </div>

      {/* Add Note Form */}
      <form onSubmit={handleAddNote} className="space-y-2 pt-2">
        <Textarea
          value={newNote}
          onChange={(e) => setNewNote(e.target.value)}
          placeholder={t("addNotePlaceholder")}
          className="min-h-[80px] text-xs font-body"
        />
        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={!newNote.trim() || isSubmitting}
            className="text-xs gap-1.5"
          >
            <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{t("addNoteButton")}</span>
          </Button>
        </div>
      </form>

      {/* Existing Notes Feed */}
      <div className="divide-y divide-rule border-t border-rule pt-2 space-y-3">
        {isLoading ? (
          <div className="p-4 text-center text-xs text-muted animate-pulse">
            {tCommon("loading")}
          </div>
        ) : notes.length === 0 ? (
          <div className="p-4 text-center text-xs text-muted">
            No internal notes recorded yet.
          </div>
        ) : (
          notes.map((note) => (
            <div key={note.id} className="pt-3 flex items-start justify-between gap-3 group">
              <div className="space-y-1 flex-1">
                <div className="flex items-center gap-2 text-[11px] text-muted">
                  <span className="font-semibold text-ink">
                    {stripHonorifics(note.authorName)}
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1 font-mono">
                    <Clock className="h-3 w-3" strokeWidth={1.5} />
                    <span>
                      {new Date(note.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </span>
                </div>
                <p className="text-xs text-ink font-body whitespace-pre-wrap leading-relaxed">
                  {note.content}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleDeleteNote(note.id)}
                className="opacity-0 group-hover:opacity-100 p-1 text-muted hover:text-danger rounded transition-all focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-danger"
                aria-label="Delete note"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
