"use client";

import { use, type ComponentType, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { prefetchNamespace, requireNamespace } from "./config";
import { normalizeAppLocale, type AppLocale } from "./locales";
import type { I18nNamespace } from "./messages";

type GateProps = { locale: AppLocale; namespace: I18nNamespace; children: ReactNode };

// The gate has no other hook on purpose: React fails with "Update hook called
// on initial render" when a component with hooks suspends during hydration.
export function MessagesGate({ locale, namespace, children }: GateProps) {
  const pending = requireNamespace(locale, namespace);
  if (pending) use(pending);
  return children;
}

/** Renders the component when the editorial texts of the page's language are loaded. */
export function withMessages<Props extends object>(namespace: I18nNamespace, Component: ComponentType<Props>) {
  prefetchNamespace(namespace);
  return function WithMessages(props: Props) {
    const { i18n } = useTranslation();
    return (
      <MessagesGate locale={normalizeAppLocale(i18n.language)} namespace={namespace}>
        <Component {...props} />
      </MessagesGate>
    );
  };
}
