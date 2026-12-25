/** Route, budget, bookings and the shared checklist. */
import { api } from "../../lib/apiClient";
import type { TripTask } from "../../types/trip";
import { getIsGuest } from "./session";
import type { TripsSlice } from "./state";

export const createPlanSlice: TripsSlice<
  | "setRoute"
  | "setRoutePoints"
  | "updateBudget"
  | "addBooking"
  | "updateBooking"
  | "removeBooking"
  | "fetchTasks"
  | "addTask"
  | "updateTask"
  | "removeTask"
> = (set) => ({
  setRoute: (tripId, route) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId ? { ...t, route, updatedAt: new Date().toISOString() } : t
      ),
    }));
    // Sync route to backend только для авторизованных
    const isGuest = getIsGuest();
    if (!isGuest && route) {
      api.patch(`/trips/${tripId}`, { route }).catch(console.error);
    }
  },

  setRoutePoints: (tripId, points) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId ? { ...t, routePoints: points } : t
      ),
    }));
  },

  updateBudget: (tripId, budget) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId ? { ...t, totalBudget: budget } : t
      ),
    }));
  },

  addBooking: (tripId, booking) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId ? { ...t, bookings: [...t.bookings, booking] } : t
      ),
    }));
  },

  updateBooking: (tripId, bookingId, updates) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? { ...t, bookings: t.bookings.map((b) => (b.id === bookingId ? { ...b, ...updates, updatedAt: new Date().toISOString() } : b)) }
          : t
      ),
    }));
  },

  removeBooking: (tripId, bookingId) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? { ...t, bookings: t.bookings.filter((b) => b.id !== bookingId) }
          : t
      ),
    }));
  },

  fetchTasks: async (tripId) => {
    const isGuest = getIsGuest();
    if (isGuest) return;
    try {
      const rows = await api.get<any[]>(`/trips/${tripId}/tasks`);
      const tasks: TripTask[] = rows.map((r) => ({
        id: r.id,
        tripId: r.trip_id,
        title: r.title,
        description: r.description ?? "",
        assigneeId: r.assignee_id ?? null,
        assigneeName: r.assignee_name ?? null,
        createdBy: r.created_by,
        completed: r.completed,
        completedAt: r.completed_at ?? null,
        completedBy: r.completed_by ?? null,
        position: r.position ?? 0,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
      set((state) => ({
        trips: state.trips.map((t) => (t.id === tripId ? { ...t, tasks } : t)),
      }));
    } catch (err) {
      console.error("[trips] fetchTasks error:", err);
    }
  },

  addTask: (tripId, task) => {
    set((state) => ({
      trips: state.trips.map((t) => {
        if (t.id !== tripId) return t;
        const tasks = t.tasks ?? [];
        if (tasks.some((existing) => existing.id === task.id)) {
          return {
            ...t,
            tasks: tasks.map((existing) => existing.id === task.id ? { ...existing, ...task } : existing),
          };
        }
        return { ...t, tasks: [...tasks, task] };
      }),
    }));
  },

  updateTask: (tripId, taskId, updates) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? {
              ...t,
              tasks: (t.tasks ?? []).map((task) =>
                task.id === taskId ? { ...task, ...updates } : task
              ),
            }
          : t
      ),
    }));
  },

  removeTask: (tripId, taskId) => {
    set((state) => ({
      trips: state.trips.map((t) =>
        t.id === tripId
          ? { ...t, tasks: (t.tasks ?? []).filter((task) => task.id !== taskId) }
          : t
      ),
    }));
  },
});
