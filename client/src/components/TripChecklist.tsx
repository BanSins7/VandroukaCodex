"use client";

import { useState, useCallback } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Plus, Trash2, User, X } from "lucide-react";
import { useTripsStore, type TripTask, type TripMember } from "../store/tripsStore";
import { useAuthStore } from "../store/authStore";
import { api } from "../lib/apiClient";
import { showToast } from "../lib/toast";
import { cn } from "../lib/utils";
import { useTranslation } from "react-i18next";
import styles from "./TripChecklist.module.scss";

interface Props {
  tripId: string;
  members: TripMember[];
}

function mapTaskRow(row: any): TripTask {
  return {
    id: row.id,
    tripId: row.trip_id,
    title: row.title,
    description: row.description ?? "",
    assigneeId: row.assignee_id ?? null,
    assigneeName: row.assignee_name ?? null,
    createdBy: row.created_by,
    completed: row.completed,
    completedAt: row.completed_at ?? null,
    completedBy: row.completed_by ?? null,
    position: row.position ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function TripChecklist({ tripId, members }: Props) {
  const { t } = useTranslation();
  const { trips, addTask, updateTask, removeTask } = useTripsStore();
  const { user, isGuest } = useAuthStore();
  const trip = trips.find((t) => t.id === tripId);
  const tasks = trip?.tasks ?? [];

  const [newTitle, setNewTitle] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [addLoading, setAddLoading] = useState(false);
  const [pendingTaskIds, setPendingTaskIds] = useState<Set<string>>(() => new Set());
  const [assigneeFilter, setAssigneeFilter] = useState<string | null>(null);

  const pending = tasks.filter((t) => !t.completed);
  const done = tasks.filter((t) => t.completed);

  const filtered = assigneeFilter
    ? tasks.filter((t) => t.assigneeId === assigneeFilter || (assigneeFilter === "me" && t.assigneeId === user?.id))
    : tasks;
  const filteredPending = filtered.filter((t) => !t.completed);
  const filteredDone = filtered.filter((t) => t.completed);

  const handleAdd = useCallback(async () => {
    const title = newTitle.trim();
    if (!title || addLoading) return;
    setAddLoading(true);
    try {
      if (isGuest) {
        const now = new Date().toISOString();
        addTask(tripId, {
          id: `local-task-${crypto.randomUUID()}`,
          tripId,
          title,
          description: "",
          assigneeId: user?.id ?? null,
          assigneeName: user?.name ?? null,
          createdBy: user?.id ?? "guest",
          completed: false,
          completedAt: null,
          completedBy: null,
          position: tasks.length,
          createdAt: now,
          updatedAt: now,
        });
      } else {
        const row = await api.post<any>(`/trips/${tripId}/tasks`, { title });
        addTask(tripId, mapTaskRow(row));
      }
      setNewTitle("");
      setIsAdding(false);
    } catch (err) {
      console.error("[checklist] add error:", err);
      showToast.error("Не удалось добавить задачу");
    } finally {
      setAddLoading(false);
    }
  }, [newTitle, addLoading, isGuest, user?.id, user?.name, tasks.length, tripId, addTask]);

  const handleToggle = useCallback(async (task: TripTask) => {
    if (pendingTaskIds.has(task.id)) return;
    const completed = !task.completed;
    setPendingTaskIds((prev) => new Set(prev).add(task.id));
    updateTask(tripId, task.id, { completed });
    try {
      if (!isGuest) {
        const row = await api.patch<any>(`/trips/${tripId}/tasks/${task.id}`, { completed });
        updateTask(tripId, task.id, mapTaskRow(row));
      }
    } catch (err) {
      updateTask(tripId, task.id, { completed: task.completed });
      console.error("[checklist] toggle error:", err);
      showToast.error("Не удалось обновить задачу");
    } finally {
      setPendingTaskIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }
  }, [pendingTaskIds, isGuest, tripId, updateTask]);

  const handleDelete = useCallback(async (task: TripTask) => {
    if (pendingTaskIds.has(task.id)) return;
    setPendingTaskIds((prev) => new Set(prev).add(task.id));
    removeTask(tripId, task.id);
    try {
      if (!isGuest) {
        await api.delete(`/trips/${tripId}/tasks/${task.id}`);
      }
    } catch (err) {
      addTask(tripId, task);
      console.error("[checklist] delete error:", err);
      showToast.error("Не удалось удалить задачу");
    } finally {
      setPendingTaskIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }
  }, [pendingTaskIds, isGuest, tripId, addTask, removeTask]);

  const completionPercent = tasks.length > 0 ? Math.round((done.length / tasks.length) * 100) : 0;

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <h3>Чек-лист поездки</h3>
          <span className={styles.counter}>{pending.length} осталось</span>
        </div>
        <button type="button" className={styles.addBtn} onClick={() => setIsAdding(true)}>
          <Plus size={15} />
          Добавить
        </button>
      </div>

      {tasks.length > 0 && (
        <div className={styles.progressBar}>
          <div className={styles.progressFill} style={{ width: `${completionPercent}%` }} />
        </div>
      )}

      {members.length > 1 && (
        <div className={styles.filters}>
          <button type="button" className={cn(styles.filterChip, !assigneeFilter && styles.active)} onClick={() => setAssigneeFilter(null)}>
            Все
          </button>
          <button type="button" className={cn(styles.filterChip, assigneeFilter === "me" && styles.active)} onClick={() => setAssigneeFilter((p) => (p === "me" ? null : "me"))}>
            <User size={11} />
            Мои
          </button>
          {members.slice(0, 4).map((m) => (
            <button key={m.id} type="button" className={cn(styles.filterChip, assigneeFilter === m.id && styles.active)} onClick={() => setAssigneeFilter((p) => (p === m.id ? null : m.id))}>
              {m.name.split(" ")[0]}
            </button>
          ))}
        </div>
      )}

      <AnimatePresence>
        {isAdding && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className={styles.addRow}
          >
            <input
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); handleAdd(); }
                if (e.key === "Escape") { setIsAdding(false); setNewTitle(""); }
              }}
              placeholder="Что нужно сделать?"
              className={styles.addInput}
              maxLength={500}
            />
            <button type="button" className={styles.addConfirm} onClick={handleAdd} disabled={addLoading || !newTitle.trim()}>
              <Check size={15} />
            </button>
            <button type="button" className={styles.addCancel} onClick={() => { setIsAdding(false); setNewTitle(""); }}>
              <X size={15} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className={styles.list}>
        <AnimatePresence initial={false}>
          {filteredPending.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              currentUserId={user?.id ?? ""}
              onToggle={handleToggle}
              onDelete={handleDelete}
              isPending={pendingTaskIds.has(task.id)}
              t={t}
            />
          ))}
        </AnimatePresence>

        {filteredDone.length > 0 && (
          <>
            <div className={styles.divider}>Выполнено ({filteredDone.length})</div>
            <AnimatePresence initial={false}>
              {filteredDone.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  currentUserId={user?.id ?? ""}
                  onToggle={handleToggle}
                  onDelete={handleDelete}
                  isPending={pendingTaskIds.has(task.id)}
                  t={t}
                />
              ))}
            </AnimatePresence>
          </>
        )}

        {tasks.length === 0 && !isAdding && (
          <div className={styles.empty}>
            <p>{t("tripChecklist.emptyTitle")}</p>
            <p>{t("tripChecklist.emptyText")}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function TaskRow({
  task,
  currentUserId,
  onToggle,
  onDelete,
  isPending,
  t,
}: {
  task: TripTask;
  currentUserId: string;
  onToggle: (t: TripTask) => void;
  onDelete: (t: TripTask) => void;
  isPending: boolean;
  t: (key: string) => string;
}) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 20 }}
      transition={{ duration: 0.18 }}
      className={cn(styles.taskRow, task.completed && styles.done, isPending && styles.taskPending)}
    >
      <button
        type="button"
        className={cn(styles.checkbox, task.completed && styles.checked)}
        onClick={() => onToggle(task)}
        disabled={isPending}
        aria-label={task.completed ? t("taskRow.unmark") : t("taskRow.markDone")}
      >
        {task.completed && <Check size={11} />}
      </button>
      <span className={styles.taskTitle}>{task.title}</span>
      {task.assigneeName && (
        <span className={styles.assignee}>
          <User size={11} />
          {task.assigneeName.split(" ")[0]}
        </span>
      )}
      {(task.createdBy === currentUserId || task.assigneeId === currentUserId) && (
        <button
          type="button"
          className={styles.deleteBtn}
          onClick={() => onDelete(task)}
          disabled={isPending}
          aria-label={t("taskRow.delete")}
        >
          <Trash2 size={15} />
        </button>
      )}
    </motion.div>
  );
}
