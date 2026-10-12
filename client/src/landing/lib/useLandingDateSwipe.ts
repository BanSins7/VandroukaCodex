"use client";
import { useRef, type Dispatch, type SetStateAction, type TouchEvent } from "react";
export function useLandingDateSwipe(setIndex: Dispatch<SetStateAction<number>>, count: number) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (event: TouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    if (touch) start.current = { x: touch.clientX, y: touch.clientY };
  };
  const onTouchEnd = (event: TouchEvent<HTMLElement>) => {
    const initial = start.current;
    start.current = null;
    const touch = event.changedTouches[0];
    if (!initial || !touch || count === 0) return;
    const dy = touch.clientY - initial.y, dx = touch.clientX - initial.x;
    if (Math.abs(dy) < 24 || Math.abs(dy) < Math.abs(dx) * 1.3) return;
    const steps = Math.min(5, Math.max(1, Math.round(Math.abs(dy) / 55)));
    setIndex(index => Math.max(0, Math.min(count - 1, index + (dy < 0 ? steps : -steps))));
  };
  const onTouchCancel = () => { start.current = null; };
  return { onTouchStart, onTouchEnd, onTouchCancel };
}
