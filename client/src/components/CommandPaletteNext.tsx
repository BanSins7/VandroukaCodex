"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Search, CornerDownLeft } from "lucide-react";
import { NAV_ITEMS, ROUTE_TO_PATH } from "@/lib/navigation";
import { Kbd } from "./ui/Kbd";
import { cn } from "@/lib/utils";
import styles from "@/app/(app)/CommandPalette.module.scss";

interface Command {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export function CommandPaletteNext({ isOpen, onClose }: Props) {
  const router = useRouter();
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands: Command[] = useMemo(() => {
    return NAV_ITEMS.map((n) => {
      const Icon = n.icon;
      return {
        id: `nav:${n.id}`,
        label: `${t("command.navPrefix", "Перейти: ")}${t(n.label)}`,
        group: t("command.navGroup", "Навигация"),
        hint: n.hint ? t(n.hint) : undefined,
        icon: <Icon />,
        run: () => router.push(ROUTE_TO_PATH[n.id]),
      };
    });
  }, [router, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        (c.hint && c.hint.toLowerCase().includes(q))
    );
  }, [commands, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, Command[]>();
    filtered.forEach((c) => {
      const list = map.get(c.group) ?? [];
      list.push(c);
      map.set(c.group, list);
    });
    return Array.from(map.entries());
  }, [filtered]);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  useEffect(() => {
    if (active >= filtered.length) setActive(0);
  }, [filtered.length, active]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(filtered.length - 1, i + 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
      else if (e.key === "Enter") {
        e.preventDefault();
        const cmd = filtered[active];
        if (cmd) { cmd.run(); onClose(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, filtered, active, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  let runningIndex = -1;

  return createPortal(
    <div className={styles.overlay} onClick={onClose} role="dialog" aria-modal>
      <div className={styles.palette} onClick={(e) => e.stopPropagation()}>
        <div className={styles.searchRow}>
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("command.searchPlaceholder", "Поиск по командам…")}
            className={styles.input}
            spellCheck={false}
            autoComplete="off"
          />
          <span className={styles.escape}>ESC</span>
        </div>

        <div className={styles.list}>
          {grouped.length === 0 ? (
            <div className={styles.empty}>{t("command.empty", "Ничего не найдено")}</div>
          ) : (
            grouped.map(([group, items]) => (
              <div key={group}>
                <div className={styles.groupTitle}>{group}</div>
                {items.map((cmd) => {
                  runningIndex += 1;
                  const itemIndex = runningIndex;
                  const isActive = itemIndex === active;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      className={cn(styles.item, isActive && styles.active)}
                      onMouseEnter={() => setActive(itemIndex)}
                      onClick={() => { cmd.run(); onClose(); }}
                    >
                      <span className={styles.icon}>{cmd.icon}</span>
                      <span className={styles.label}>{cmd.label}</span>
                      {cmd.hint && <span className={styles.hint}>{cmd.hint}</span>}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className={styles.footer}>
          <span>{t("command.footerHint", "Быстрая навигация")}</span>
          <span className={styles.keys}>
            <Kbd>↑</Kbd><Kbd>↓</Kbd>
            <span>{t("command.select", "выбор")}</span>
            <Kbd><CornerDownLeft size={10} /></Kbd>
            <span>{t("command.open", "открыть")}</span>
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}
