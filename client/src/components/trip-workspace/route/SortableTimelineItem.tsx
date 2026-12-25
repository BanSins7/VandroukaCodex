import type { ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RouteStop } from "@/types/tripRoute";
import styles from "../TripRouteView.module.scss";

export function SortableTimelineItem({
  stop,
  disabled,
  label,
  children,
}: {
  stop: RouteStop;
  disabled: boolean;
  label: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: stop.id,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(styles.timelineItem, isDragging && styles.timelineItemDragging)}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      {!disabled && (
        <button
          type="button"
          className={styles.routeDragHandle}
          {...attributes}
          {...listeners}
          aria-label={label}
          title={label}
          onClick={(event) => event.stopPropagation()}
        >
          <GripVertical size={16} />
        </button>
      )}
      {children}
    </div>
  );
}
