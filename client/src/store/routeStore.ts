import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Places picked in an early planner version. Nothing adds to the list any more;
 * the estimate screen still shows what a browser has saved.
 */
interface RouteState {
  selectedActivities: string[];
}

export const useRouteStore = create<RouteState>()(
  persist((): RouteState => ({ selectedActivities: [] }), { name: 'vandrouka-route' })
);
