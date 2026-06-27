"use client";

import { FileText, Plus, Sparkles } from "lucide-react";
import { useMemo, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";
import { createEmptyNote, createInitialTripNotes, type TripNote } from "@/mocks/tripNotesMock";
import { useTripNotes, createTripNote, deleteTripNote, saveTripNote } from "@/hooks/useTripWorkspaceSections";
import { showToast } from "@/lib/toast";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { TripNotesSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import { TripNoteDetail } from "./TripNoteDetail";
import styles from "./TripNotesView.module.scss";

interface TripNotesViewProps {
  tripId: string;
}

export function TripNotesView({ tripId }: TripNotesViewProps) {
  const { t } = useTranslation();
  const { isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const { data: apiNotes, isLoading, hasLoaded, refetch } = useTripNotes(tripId);

  const [notes, setNotes] = useState<TripNote[]>(() => (isGuest ? createInitialTripNotes() : []));
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isGuest && apiNotes && Array.isArray(apiNotes)) {
      setNotes(apiNotes as TripNote[]);
    }
  }, [apiNotes, isGuest]);

  const selectedNote = useMemo(
    () => (selectedId ? notes.find((n) => n.id === selectedId) ?? null : null),
    [notes, selectedId]
  );

  const handleUpdate = (updated: TripNote) => {
    const withPreview = {
      ...updated,
      preview: updated.intro.trim().slice(0, 120) || updated.preview,
    };
    setNotes((items) => items.map((n) => (n.id === withPreview.id ? withPreview : n)));
    void saveTripNote(tripId, withPreview.id, {
      title: withPreview.title,
      preview: withPreview.preview,
      intro: withPreview.intro,
      todo_section: withPreview.todoSection,
      places_section: withPreview.placesSection,
      todos: withPreview.todos,
      places: withPreview.places,
      alesya_blocks: withPreview.alesyaBlocks,
    }).catch(() => undefined);
  };

  const handleDelete = (noteId: string) => {
    setNotes((items) => items.filter((n) => n.id !== noteId));
    if (!isGuest) {
      void deleteTripNote(tripId, noteId).then(() => refetch()).catch(() => {
        showToast.error(t("tripWorkspace.notes.deleteError", "Не удалось удалить заметку"));
      });
    }
    showToast.success(t("tripWorkspace.notes.deleted", "Заметка удалена"));
  };

  const handleCreate = () => {
    const title = trip?.name
      ? t("tripWorkspace.notes.newTripNote", "{{name}} — новая заметка", { name: trip.name })
      : t("tripWorkspace.notes.newNote", "Новая заметка");
    void createTripNote(tripId, title)
      .then((created: TripNote) => {
        setNotes((items) => [created, ...items]);
        setSelectedId(created.id);
      })
      .catch(() => {
        if (!isGuest) {
          showToast.error(t("tripWorkspace.notes.createError", "Не удалось создать заметку"));
          return;
        }
        const note = createEmptyNote(title);
        setNotes((items) => [note, ...items]);
        setSelectedId(note.id);
      });
  };

  const formatEditedLabel = (note: TripNote) => {
    if (note.editedMinutesAgo === 0) {
      return t("tripWorkspace.notes.editedNow", "Только что");
    }
    if (note.editedMinutesAgo < 60) {
      return t("tripWorkspace.notes.editedAgo", "Изменено {{count}} мин. назад", {
        count: note.editedMinutesAgo,
      });
    }
    const hours = Math.round(note.editedMinutesAgo / 60);
    return t("tripWorkspace.notes.editedHours", "Изменено {{count}} ч. назад", { count: hours });
  };

  if (selectedNote) {
    return (
      <TripNoteDetail
        tripId={tripId}
        note={selectedNote}
        onBack={() => setSelectedId(null)}
        onUpdate={handleUpdate}
        onDelete={handleDelete}
      />
    );
  }

  if (!isGuest && isLoading && !hasLoaded) {
    return <TripNotesSkeleton />;
  }

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <header className={styles.listHeader}>
        <div>
          <h1 className={styles.listTitle}>{t("tripWorkspace.notes.listTitle", "Заметки")}</h1>
          <p className={styles.listSubtitle}>
            {t("tripWorkspace.notes.listSubtitle", "Общие списки, идеи и чек-листы группы")}
          </p>
        </div>
        <Button
          size="sm"
          variant="primary"
          leftIcon={<Plus size={16} />}
          data-alesya-target="notes-create"
          onClick={handleCreate}
        >
          {t("tripWorkspace.notes.create", "Новая заметка")}
        </Button>
      </header>

      <div className={styles.listScroll}>
        <ul className={styles.noteList} data-alesya-target="notes-list">
          {notes.map((note) => (
            <li key={note.id}>
              <button type="button" className={styles.noteCard} onClick={() => setSelectedId(note.id)}>
                <div className={styles.noteCardTop}>
                  <div className={styles.noteCardIcon}>
                    <FileText size={16} aria-hidden />
                  </div>
                  <h2 className={styles.noteCardTitle}>{note.title}</h2>
                </div>
                <p className={styles.noteCardPreview}>
                  {note.preview || note.intro || t("tripWorkspace.notes.emptyPreview", "Пустая заметка")}
                </p>
                <div className={styles.noteCardFooter}>
                  <div className={styles.noteCardMeta}>
                    <span>
                      {t("tripWorkspace.notes.todoCount", "{{count}} пунктов", {
                        count: note.todos.length,
                      })}
                    </span>
                    {note.alesyaBlocks.length > 0 && (
                      <span className={styles.noteCardAlesya}>
                        <Sparkles size={12} aria-hidden />
                        {t("tripWorkspace.notes.alesyaResults", "Ответы Алеи")}
                      </span>
                    )}
                  </div>
                  <span className={styles.noteCardTime}>{formatEditedLabel(note)}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>

        {notes.length === 0 && (
          <div className={styles.listEmpty}>
            <p>{t("tripWorkspace.notes.listEmpty", "Заметок пока нет")}</p>
            <Button variant="outline" leftIcon={<Plus size={14} />} onClick={handleCreate}>
              {t("tripWorkspace.notes.createFirst", "Создать первую")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
