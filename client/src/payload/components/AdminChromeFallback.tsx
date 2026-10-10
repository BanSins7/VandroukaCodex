"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNav } from "@payloadcms/ui";
import AdminNavLinks from "./AdminNavLinks";

/**
 * Native Payload chrome remains the authority whenever present. Some custom
 * views omit it: reproduce its single top bar and collapsible navigation,
 * never the separate legacy "Панель управления" header.
 */
export default function AdminChromeFallback() {
  const pathname = usePathname();
  const { navOpen, setNavOpen } = useNav();
  const [missing, setMissing] = useState({ nav: false, header: false });
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    setSidebarOpen(window.matchMedia("(min-width: 1024px)").matches);
  }, []);

  useEffect(() => {
    // Check presence, not visibility: an intentionally collapsed native Nav
    // must never trigger a second, fallback sidebar.
    const check = () => setMissing((previous) => {
      const next = { nav: !document.querySelector(".nav"), header: !document.querySelector(".app-header") };
      return previous.nav === next.nav && previous.header === next.header ? previous : next;
    });
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "style", "class"] });
    window.addEventListener("resize", check);
    return () => { observer.disconnect(); window.removeEventListener("resize", check); };
  }, [pathname]);

  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) setSidebarOpen(false);
  }, [pathname]);

  if (!missing.nav && !missing.header) return null;
  const sidebarVisible = missing.nav ? sidebarOpen : navOpen;
  const toggle = () => missing.nav ? setSidebarOpen((previous) => !previous) : setNavOpen(!navOpen);

  return <div className={`vandrouka-chrome-fallback ${missing.nav ? "has-fallback-nav" : ""} ${sidebarVisible ? "is-expanded" : "is-collapsed"}`}>
    {missing.header && <header className="vandrouka-fallback-header" aria-label="Панель CMS">
      <button type="button" className="vandrouka-fallback-menu-button" onClick={toggle} aria-label={sidebarVisible ? "Свернуть боковое меню" : "Открыть боковое меню"} aria-expanded={sidebarVisible} aria-controls="vandrouka-fallback-sidebar">{sidebarVisible ? "‹" : "☰"}</button>
      <Link className="vandrouka-fallback-account" href="/admin/account"><span className="vandrouka-fallback-avatar" aria-hidden="true">◯</span>Мой аккаунт</Link>
    </header>}
    {missing.nav && <>
      {sidebarVisible && <button type="button" className="vandrouka-fallback-scrim" aria-label="Закрыть меню" onClick={() => setSidebarOpen(false)} />}
      <aside id="vandrouka-fallback-sidebar" className={`vandrouka-fallback-sidebar ${sidebarOpen ? "is-open" : ""}`} aria-label="Навигация CMS">
        <div className="vandrouka-fallback-nav-top"><button type="button" className="vandrouka-fallback-collapse" aria-label="Свернуть боковое меню" onClick={() => setSidebarOpen(false)}>‹</button></div>
        <Link className="vandrouka-fallback-home" href="/admin">Панель управления</Link>
        <AdminNavLinks />
      </aside>
      {!missing.header && !sidebarVisible && <button type="button" className="vandrouka-fallback-reopen" onClick={() => setSidebarOpen(true)} aria-label="Открыть боковое меню">☰</button>}
    </>}
  </div>;
}
