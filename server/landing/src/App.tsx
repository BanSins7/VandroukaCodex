/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Header from "./components/Header";
import Home from "./pages/Home";
import Journal from "./pages/Journal";
import ArticleDetail from "./pages/ArticleDetail";
import Events from "./pages/Events";
import EventDetail from "./pages/EventDetail";
import { platformAuthUrl } from "./lib/platformUrl";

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
      <div className="relative min-h-screen bg-white">
        <Header />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/article/:id" element={<ArticleDetail />} />
          <Route path="/events" element={<Events />} />
          <Route path="/event/:id" element={<EventDetail />} />
          <Route path="/auth" element={<PlatformAuthRedirect />} />
          <Route path="/:locale/auth" element={<PlatformAuthRedirect />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}

