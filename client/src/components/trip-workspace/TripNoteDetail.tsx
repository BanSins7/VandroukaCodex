"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Coffee,
  MapPin,
  MoreHorizontal,
  Plus,
  Share2,
  Sparkles,
  Ticket,
  UtensilsCrossed,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Avatar, AvatarGroup, Button } from "@/components/ui";
import {
  filterNoteCommands,
  runNoteCommand,
  type NoteCommand,
  type NoteCommandId,
} from "@/lib/tripNoteCommands";
import type { TripNote } from "@/types/tripNotes";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import styles from "./TripNotesView.module.scss";

interface TripNoteDetailProps {
  tripId: string;
  note: TripNote;
  onBack: () => void;
  onUpdate: (note: TripNote) => void;
  onDelete: (noteId: string) => void;
}

export function TripNoteDetail({ tripId, note, onBack, onUpdate, onDelete }: TripNoteDetailProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const { user } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  const [slashDraft, setSlashDraft] = useState("");
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandIndex, setCommandIndex] = useState(0);
  const [addingTodo, setAddingTodo] = useState(false);
  const [newTodoLabel, setNewTodoLabel] = useState("");
  const [alesyaDismissed, setAlesyaDismissed] = useState(!note.showAlesyaBubble);
  const [moreOpen, setMoreOpen] = useState(false);

  const slashRef = useRef<HTMLInputElement>(null);
  const todoInputRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const commandMenuRef = useRef<HTMLUListElement>(null);

  const participants = useMemo(
    () => [
      { id: user?.id ?? "me", name: user?.name ?? t("common.you", "Вы"), avatar: user?.avatar },
      ...(trip?.members ?? []).slice(0, 2),
    ],
    [trip?.members, user?.avatar, user?.id, user?.name, t]
  );

  const pageTitle = trip?.name
    ? t("tripWorkspace.notes.tripTitle", "{{name}} — {{note}}", { name: trip.name, note: note.title })
    : note.title;

  const commandQuery = slashDraft.startsWith("/") ? slashDraft.slice(1) : "";
  const filteredCommands = useMemo(
    () => (commandOpen ? filterNoteCommands(commandQuery) : []),
    [commandOpen, commandQuery]
  );

  const patchNote = useCallback(
    (patch: Partial<TripNote>) => {
      onUpdate({ ...note, ...patch, editedMinutesAgo: 0 });
    },
    [note, onUpdate]
  );

  const navigateSection = useCallback(
    (section: string) => {
      router.push(withLocale(`/dashboard/trip/${tripId}/${section}`, locale));
    },
    [locale, router, tripId]
  );

  const executeCommand = useCallback(
    (commandId: NoteCommandId) => {
      const result = runNoteCommand(commandId, note);

      if (result.note) onUpdate(result.note);
      if (result.focusTodo) {
        setAddingTodo(true);
        requestAnimationFrame(() => todoInputRef.current?.focus());
      }
      if (result.navigateSection) navigateSection(result.navigateSection);
      if (result.toastKey) {
        showToast.success(t(result.toastKey, result.toastFallback ?? ""));
      }

      setSlashDraft("");
      setCommandOpen(false);
      setCommandIndex(0);
    },
    [navigateSection, note, onUpdate, t]
  );

  const toggleTodo = (id: string) => {
    patchNote({
      todos: note.todos.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    });
  };

  const commitNewTodo = () => {
    const label = newTodoLabel.trim();
    if (!label) {
      setAddingTodo(false);
      return;
    }
    patchNote({
      todos: [...note.todos, { id: `todo-${Date.now()}`, label, checked: false }],
    });
    setNewTodoLabel("");
    setAddingTodo(false);
  };

  const handleShare = async () => {
    const text = [note.title, "", note.intro, "", ...note.todos.map((item) => `- [${item.checked ? "x" : " "}] ${item.label}`)]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast.success(t("tripWorkspace.notes.copied", "Заметка скопирована"));
    } catch {
      showToast.error(t("tripWorkspace.notes.copyError", "Не удалось скопировать"));
    }
  };

  const handleSlashChange = (value: string) => {
    setSlashDraft(value);
    if (value.startsWith("/")) {
      setCommandOpen(true);
      setCommandIndex(0);
    } else {
      setCommandOpen(false);
    }
  };

  const handleSlashKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!commandOpen || filteredCommands.length === 0) {
      if (e.key === "Enter" && slashDraft.trim()) {
        e.preventDefault();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCommandIndex((i) => (i + 1) % filteredCommands.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCommandIndex((i) => (i - 1 + filteredCommands.length) % filteredCommands.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      executeCommand(filteredCommands[commandIndex]?.id ?? filteredCommands[0].id);
    } else if (e.key === "Escape") {
      setCommandOpen(false);
      setSlashDraft("");
    }
  };

  const showOperaBubble =
    !alesyaDismissed &&
    note.showAlesyaBubble &&
    note.todos.some((item) => /опер|театр|opera/i.test(item.label) && !item.checked) &&
    !note.alesyaBlocks.some((b) => b.type === "tickets");

  useEffect(() => {
    if (!commandOpen || !commandMenuRef.current) return;
    const activeEl = commandMenuRef.current.querySelector<HTMLElement>('[data-active="true"]');
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [commandIndex, commandOpen, filteredCommands.length]);

  useEffect(() => {
    if (!moreOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [moreOpen]);

  return (
    <div className={styles.detailRoot}>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderMain}>
          <button type="button" className={styles.backBtn} onClick={onBack}>
            <ArrowLeft size={16} />
            {t("tripWorkspace.notes.backToList", "Все заметки")}
          </button>
          <h1 className={styles.pageTitle}>{pageTitle}</h1>
          <div className={styles.pageMeta}>
            <span>
              {note.editedMinutesAgo === 0
                ? t("tripWorkspace.notes.editedNow", "Изменено только что")
                : t("tripWorkspace.notes.editedAgo", "Изменено {{count}} мин. назад", {
                    count: note.editedMinutesAgo,
                  })}
            </span>
            <AvatarGroup max={3}>
              {participants.map((p) => (
                <Avatar key={p.id} src={p.avatar} name={p.name} size="xs" />
              ))}
            </AvatarGroup>
          </div>
        </div>

        <div className={styles.pageActions}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => void handleShare()}
            aria-label={t("common.share", "Поделиться")}
          >
            <Share2 size={18} />
          </button>
          <div className={styles.moreWrap} ref={moreRef}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => setMoreOpen((v) => !v)}
              aria-label={t("common.more", "Ещё")}
              aria-expanded={moreOpen}
            >
              <MoreHorizontal size={18} />
            </button>
            {moreOpen && (
              <div className={styles.moreMenu}>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onDelete(note.id);
                    onBack();
                  }}
                >
                  {t("tripWorkspace.notes.delete", "Удалить заметку")}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className={styles.detailScroll}>
        <article className={styles.document}>
          <textarea
            className={styles.introEditor}
            value={note.intro}
            onChange={(e) => patchNote({ intro: e.target.value })}
            rows={3}
            placeholder={t("tripWorkspace.notes.introPlaceholder", "Начните писать…")}
          />

          <section className={styles.section}>
            <h2>{note.todoSection || t("tripWorkspace.notes.sectionTodo", "To Do")}</h2>
            <ul className={styles.todoList}>
              {note.todos.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={cn(styles.todoRow, item.checked && styles.todoRowDone)}
                    onClick={() => toggleTodo(item.id)}
                  >
                    <span className={cn(styles.checkbox, item.checked && styles.checkboxChecked)}>
                      {item.checked && <Check size={12} strokeWidth={3} aria-hidden />}
                    </span>
                    <span className={styles.todoLabel}>{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
            {addingTodo ? (
              <input
                ref={todoInputRef}
                type="text"
                className={styles.todoInput}
                value={newTodoLabel}
                onChange={(e) => setNewTodoLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitNewTodo();
                  } else if (e.key === "Escape") {
                    setAddingTodo(false);
                    setNewTodoLabel("");
                  }
                }}
                onBlur={commitNewTodo}
                placeholder={t("tripWorkspace.notes.newTodoPlaceholder", "Новый пункт…")}
              />
            ) : (
              <button
                type="button"
                className={styles.addItemBtn}
                onClick={() => {
                  setAddingTodo(true);
                  requestAnimationFrame(() => todoInputRef.current?.focus());
                }}
              >
                <Plus size={14} />
                {t("tripWorkspace.notes.addItem", "Добавить пункт...")}
              </button>
            )}
          </section>

          {note.places.length > 0 && (
            <section className={styles.section}>
              <h2>{note.placesSection || t("tripWorkspace.notes.sectionPlaces", "Places")}</h2>
              <div className={styles.placeGrid}>
                {note.places.map((place) => {
                  const Icon = place.icon;
                  return (
                    <button
                      key={place.id}
                      type="button"
                      className={styles.placeCard}
                      onClick={() => navigateSection("locations")}
                    >
                      <div className={styles.placeIcon}>
                        <Icon size={18} aria-hidden />
                      </div>
                      <div className={styles.placeBody}>
                        <h3>{place.name}</h3>
                        <p>{place.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {note.alesyaBlocks.map((block) => (
            <section key={block.id} className={styles.alesyaBlock}>
              <div className={styles.alesyaBlockHead}>
                <Sparkles size={14} aria-hidden />
                <h3>{block.titleKey ? t(block.titleKey, block.title ?? "") : block.title}</h3>
              </div>
              <p>{block.bodyKey ? t(block.bodyKey, block.body ?? "") : block.body}</p>
              {block.actionSection && (
                <Button
                  size="sm"
                  variant="outline"
                  rightIcon={<ArrowRight size={14} />}
                  onClick={() => navigateSection(block.actionSection!)}
                >
                  {block.actionLabelKey
                    ? t(block.actionLabelKey, block.actionLabel ?? "")
                    : block.actionLabel}
                </Button>
              )}
            </section>
          ))}

        </article>
      </div>

      <div className={styles.slashBar}>
        <div className={styles.slashHint}>
          <input
            ref={slashRef}
            type="text"
            value={slashDraft}
            onChange={(e) => handleSlashChange(e.target.value)}
            onKeyDown={handleSlashKeyDown}
            onFocus={() => slashDraft.startsWith("/") && setCommandOpen(true)}
            placeholder={t("tripWorkspace.notes.slashHint", "Введите «/» для команд...")}
            className={styles.slashInput}
            aria-label={t("tripWorkspace.notes.slashHint", "Введите «/» для команд...")}
            aria-expanded={commandOpen}
            aria-controls="note-command-menu"
            role="combobox"
          />
          {commandOpen && filteredCommands.length > 0 && (
            <ul ref={commandMenuRef} id="note-command-menu" className={styles.commandMenu} role="listbox">
              {filteredCommands.map((cmd, index) => (
                <CommandRow
                  key={cmd.id}
                  command={cmd}
                  active={index === commandIndex}
                  onSelect={() => executeCommand(cmd.id)}
                />
              ))}
            </ul>
          )}
          {commandOpen && filteredCommands.length === 0 && commandQuery.length > 0 && (
            <p className={styles.commandEmpty}>{t("tripWorkspace.notes.noCommands", "Команда не найдена")}</p>
          )}
        </div>
      </div>

      {showOperaBubble && (
        <aside className={styles.alesyaBubble}>
          <div className={styles.alesyaAvatar}>
            <Sparkles size={14} />
          </div>
          <div className={styles.alesyaContent}>
            <p>
              {t(
                "tripWorkspace.notes.alesyaHint",
                "Заметила, что вы добавили «Оперный театр» в список. Найти билеты на «Лебединое озеро» на эту неделю?"
              )}
            </p>
            <div className={styles.alesyaActions}>
              <Button size="sm" variant="outline" onClick={() => executeCommand("tickets")}>
                {t("tripWorkspace.notes.alesyaYes", "Да, пожалуйста")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setAlesyaDismissed(true)}>
                {t("tripWorkspace.notes.alesyaDismiss", "Не сейчас")}
              </Button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

function CommandRow({
  command,
  active,
  onSelect,
}: {
  command: NoteCommand;
  active: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const Icon =
    command.id === "tickets"
      ? Ticket
      : command.id === "restaurant"
        ? UtensilsCrossed
        : command.id === "locations"
          ? MapPin
          : command.id === "todo"
            ? Plus
            : command.id === "calendar"
              ? Coffee
              : Sparkles;

  return (
    <li>
      <button
        type="button"
        role="option"
        aria-selected={active}
        data-active={active ? "true" : undefined}
        className={cn(styles.commandItem, active && styles.commandItemActive)}
        onMouseDown={(e) => {
          e.preventDefault();
          onSelect();
        }}
      >
        <Icon size={14} aria-hidden />
        <span>{t(command.labelKey, command.fallback)}</span>
      </button>
    </li>
  );
}
