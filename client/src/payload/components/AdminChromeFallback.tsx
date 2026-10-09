"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import AdminNavLinks from "./AdminNavLinks";

/**
 * Payload renders native admin chrome for most built-in views, but some custom
 * view routes arrive without Nav or Header. Show only the missing pieces:
 * never duplicate the native chrome (the old double-menu regression).
 */
export default function AdminChromeFallback() {
  const pathname = usePathname();
  const [missing, setMissing] = useState({ nav: false, header: false });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const visible = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).some((element) => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 120 && rect.right > 30 && rect.left < window.innerWidth && element.getAttribute("aria-hidden") !== "true";
    });
    const check = () => setMissing((current) => {
      const next = { nav: !visible(".nav"), header: !visible(".app-header") };
      return current.nav === next.nav && current.header === next.header ? current : next;
    });
    check();
    // Payload creates and swaps Nav/Header asynchronously on custom views.
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "style", "class"] });
    window.addEventListener("resize", check);
    return () => { observer.disconnect(); window.removeEventListener("resize", check); };
  }, [pathname]);

  useEffect(() => { setMobileOpen(false); }, [pathname]);
  if (!missing.nav && !missing.header) return null;

  return <div className={`vandrouka-chrome-fallback ${missing.nav ? "has-fallback-nav" : ""}`}>
    {missing.header && <header className="vandrouka-fallback-header">
      {missing.nav && <button type="button" className="vandrouka-fallback-menu-button" onClick={() => setMobileOpen((open) => !open)} aria-label="Меню администратора" aria-expanded={mobileOpen}>☰</button>}
      <strong>Панель управления</strong>
      <Link href="/admin/account">Мой аккаунт</Link>
    </header>}
    {missing.nav && <>
      {mobileOpen && <button type="button" className="vandrouka-fallback-scrim" aria-label="Закрыть меню" onClick={() => setMobileOpen(false)} />}
      <aside className={`vandrouka-fallback-sidebar ${mobileOpen ? "is-open" : ""}`} aria-label="Навигация CMS">
        <Link className="vandrouka-fallback-home" href="/admin">Панель управления</Link>
        <AdminNavLinks />
        <Link className="vandrouka-fallback-home" href="/admin/account">Мой аккаунт</Link>
      </aside>
    </>}
  </div>;
}
