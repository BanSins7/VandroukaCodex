"use client";

import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type ItemEntry = {
  key: string;
  element: ReactElement;
};

type AnimatedPresenceGridProps = {
  children: ReactNode;
  durationMs?: number;
};

const DEFAULT_DURATION_MS = 280;

function normalizeChildren(children: ReactNode): ItemEntry[] {
  return Children.toArray(children)
    .filter(isValidElement)
    .map((element, index) => {
      const reactElement = element as ReactElement;
      const key =
        reactElement.key != null
          ? String(reactElement.key)
          : `event-card-${index}`;

      return {
        key,
        element: reactElement,
      };
    });
}

function reducedMotionPreferred(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

export function AnimatedPresenceGrid({
  children,
  durationMs = DEFAULT_DURATION_MS,
}: AnimatedPresenceGridProps) {
  const incoming = useMemo(() => normalizeChildren(children), [children]);
  const incomingByKey = useMemo(
    () => new Map(incoming.map((entry) => [entry.key, entry.element])),
    [incoming],
  );
  const incomingKeys = useMemo(
    () => incoming.map((entry) => entry.key),
    [incoming],
  );
  const signature = incomingKeys.join("\u001f");

  const [renderKeys, setRenderKeys] = useState<string[]>(incomingKeys);
  const previousActiveKeysRef = useRef<string[]>(incomingKeys);
  const exitCacheRef = useRef(new Map<string, ReactElement>());
  const nodeRefs = useRef(new Map<string, HTMLDivElement>());
  const previousRectsRef = useRef(new Map<string, DOMRect>());
  const enteringKeysRef = useRef(new Set<string>(incomingKeys));
  const exitingKeysRef = useRef(new Set<string>());
  const removalTimerRef = useRef<number | null>(null);
  const lastSignatureRef = useRef(signature);

  const captureRects = () => {
    const rects = new Map<string, DOMRect>();
    nodeRefs.current.forEach((node, key) => {
      rects.set(key, node.getBoundingClientRect());
    });
    previousRectsRef.current = rects;
  };

  useEffect(() => {
    return () => {
      if (removalTimerRef.current != null) {
        window.clearTimeout(removalTimerRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (lastSignatureRef.current === signature) {
      return;
    }

    lastSignatureRef.current = signature;

    if (removalTimerRef.current != null) {
      window.clearTimeout(removalTimerRef.current);
      removalTimerRef.current = null;
    }

    const previousActiveKeys = previousActiveKeysRef.current;
    const nextKeySet = new Set(incomingKeys);
    const previousKeySet = new Set(previousActiveKeys);

    const removedKeys = previousActiveKeys.filter((key) => !nextKeySet.has(key));
    const addedKeys = incomingKeys.filter((key) => !previousKeySet.has(key));

    captureRects();

    for (const key of removedKeys) {
      const fresh = incomingByKey.get(key);
      if (fresh) {
        exitCacheRef.current.set(key, fresh);
      }
    }

    // Removed cards stay in their old slots while fading out. New cards are
    // inserted in the target order immediately; FLIP below smooths the shift.
    const mergedKeys = [...previousActiveKeys];
    for (const key of incomingKeys) {
      if (!mergedKeys.includes(key)) {
        const targetIndex = incomingKeys.indexOf(key);
        const nextSibling = incomingKeys
          .slice(targetIndex + 1)
          .find((candidate) => mergedKeys.includes(candidate));

        if (nextSibling) {
          mergedKeys.splice(mergedKeys.indexOf(nextSibling), 0, key);
        } else {
          mergedKeys.push(key);
        }
      }
    }

    enteringKeysRef.current = new Set(addedKeys);
    exitingKeysRef.current = new Set(removedKeys);
    previousActiveKeysRef.current = incomingKeys;

    setRenderKeys(mergedKeys);

    if (removedKeys.length === 0) {
      return;
    }

    removalTimerRef.current = window.setTimeout(() => {
      captureRects();

      for (const key of removedKeys) {
        exitCacheRef.current.delete(key);
      }

      exitingKeysRef.current.clear();
      setRenderKeys(incomingKeys);
      removalTimerRef.current = null;
    }, reducedMotionPreferred() ? 0 : durationMs);
  }, [durationMs, incomingByKey, incomingKeys, signature]);

  useLayoutEffect(() => {
    const reduceMotion = reducedMotionPreferred();
    const previousRects = previousRectsRef.current;

    nodeRefs.current.forEach((node, key) => {
      const previousRect = previousRects.get(key);
      const currentRect = node.getBoundingClientRect();

      if (!reduceMotion && previousRect) {
        const deltaX = previousRect.left - currentRect.left;
        const deltaY = previousRect.top - currentRect.top;

        if (Math.abs(deltaX) > 0.5 || Math.abs(deltaY) > 0.5) {
          node.animate(
            [
              { transform: `translate(${deltaX}px, ${deltaY}px)` },
              { transform: "translate(0, 0)" },
            ],
            {
              duration: durationMs,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            },
          );
        }
      }

      if (!reduceMotion && enteringKeysRef.current.has(key)) {
        node.animate(
          [
            {
              opacity: 0,
              transform: "translateY(14px) scale(0.965)",
              filter: "blur(3px)",
            },
            {
              opacity: 1,
              transform: "translateY(0) scale(1)",
              filter: "blur(0)",
            },
          ],
          {
            duration: durationMs + 60,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            fill: "both",
          },
        );
      }

      if (!reduceMotion && exitingKeysRef.current.has(key)) {
        node.animate(
          [
            {
              opacity: 1,
              transform: "translateY(0) scale(1)",
              filter: "blur(0)",
            },
            {
              opacity: 0,
              transform: "translateY(-8px) scale(0.97)",
              filter: "blur(2px)",
            },
          ],
          {
            duration: durationMs,
            easing: "cubic-bezier(0.4, 0, 1, 1)",
            fill: "forwards",
          },
        );
      }
    });

    enteringKeysRef.current.clear();
    previousRectsRef.current = new Map();
  }, [durationMs, renderKeys]);

  return (
    <>
      {renderKeys.map((key) => {
        const element = incomingByKey.get(key) ?? exitCacheRef.current.get(key);
        if (!element) {
          return null;
        }

        return (
          <div
            key={key}
            ref={(node) => {
              if (node) {
                nodeRefs.current.set(key, node);
              } else {
                nodeRefs.current.delete(key);
              }
            }}
            data-animated-event-card=""
            style={{
              minWidth: 0,
              height: "100%",
              willChange: "transform, opacity, filter",
            }}
          >
            {element}
          </div>
        );
      })}
    </>
  );
}
