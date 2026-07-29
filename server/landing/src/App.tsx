/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from "react-router-dom";
import Header from "./components/Header";
import Home from "./pages/Home";
import Journal from "./pages/Journal";
import ArticleDetail from "./pages/ArticleDetail";
import Events from "./pages/Events";
import EventDetail from "./pages/EventDetail";
import { platformAuthUrl } from "./lib/platformUrl";
import { localeFromPath, normalizeLocale, withLocale } from "./lib/locale";

function LocaleSync() {
  const { i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const locale = localeFromPath(location.pathname);
    if (locale && i18n.language !== locale) void i18n.changeLanguage(locale);
    const activeLocale = locale ?? normalizeLocale(i18n.language);
    document.documentElement.lang = activeLocale;
    if (!locale) {
      navigate(
        withLocale(`${location.pathname}${location.search}${location.hash}`, activeLocale),
        { replace: true },
      );
    }
  }, [i18n, location.hash, location.pathname, location.search, navigate]);
  return null;
}

function PlatformAuthRedirect() {
  const { i18n } = useTranslation();
  useEffect(() => {
    window.location.replace(platformAuthUrl(i18n.language));
  }, [i18n.language]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <LocaleSync />
      <div className="relative min-h-screen bg-white">
        <Header />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/article/:id" element={<ArticleDetail />} />
          <Route path="/events" element={<Events />} />
          <Route path="/event/:id" element={<EventDetail />} />
          <Route path="/:locale" element={<Home />} />
          <Route path="/:locale/journal" element={<Journal />} />
          <Route path="/:locale/article/:id" element={<ArticleDetail />} />
          <Route path="/:locale/events" element={<Events />} />
          <Route path="/:locale/event/:id" element={<EventDetail />} />
          <Route path="/auth" element={<PlatformAuthRedirect />} />
          <Route path="/:locale/auth" element={<PlatformAuthRedirect />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
