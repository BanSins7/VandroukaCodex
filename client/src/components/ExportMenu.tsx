"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useTranslation } from "react-i18next";
import {
  Download, FileText, Table, Share2, Link, ChevronDown, QrCode,
} from "lucide-react";
import { TravelRoute } from "../lib/groq";
import {
  exportRouteToPDF, exportActivitiesToPDF, exportRouteToExcel,
  exportActivitiesToExcel, shareRoute, copyShareLink,
  type ActivityExportItem,
} from "../lib/pdfExport";
import { QRModal } from "./QRModal";
import { useAuthGate } from "../hooks/useAuthGate";
import { cn } from "../lib/utils";
import styles from "./ExportMenu.module.scss";

interface ExportMenuProps {
  route?: TravelRoute | null;
  activities?: ActivityExportItem[];
  tripId?: string;
  tripName?: string;
  totalBudget?: number;
  onPreview?: () => void;
  size?: "sm" | "md";
}

export function ExportMenu({
  route,
  activities = [],
  tripId,
  tripName = "",
  totalBudget = 0,
  onPreview,
  size = "sm",
}: ExportMenuProps) {
  const { t, i18n } = useTranslation();
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descExport", "Экспорт в PDF и Excel доступен только в аккаунте. Войдите, чтобы сохранить маршрут.")
  );
  const [open, setOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const hasRoute = !!route;
  const hasActivities = activities.length > 0;
  const hasAnything = hasRoute || hasActivities;
  // aria-expanded требует строку — вынесено в переменную чтобы обойти баг eslint-plugin-jsx-a11y
  const ariaExpanded: "true" | "false" = open ? "true" : "false";

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  if (!hasAnything) return null;

  const items = [
    // PDF
    ...(hasRoute && onPreview ? [{
      icon: <FileText size={14} />,
      label: t("pdf.previewTitle"),
      onClick: () => { setOpen(false); ensureAuth(() => onPreview()); },
    }] : []),
    ...(hasRoute ? [{
      icon: <Download size={14} />,
      label: t("pdf.downloadRoutePdf"),
      onClick: () => { setOpen(false); ensureAuth(() => exportRouteToPDF(route!, undefined, i18n.language)); },
    }] : []),
    ...(hasActivities ? [{
      icon: <Download size={14} />,
      label: t("pdf.downloadActivitiesPdf"),
      onClick: () => { setOpen(false); ensureAuth(() => exportActivitiesToPDF(activities, tripName, totalBudget, i18n.language)); },
    }] : []),
    // Excel / CSV
    ...(hasRoute ? [{
      icon: <Table size={14} />,
      label: t("pdf.exportRouteExcel"),
      onClick: () => { setOpen(false); ensureAuth(() => exportRouteToExcel(route!)); },
    }] : []),
    ...(hasActivities ? [{
      icon: <Table size={14} />,
      label: t("pdf.exportActivitiesExcel"),
      onClick: () => { setOpen(false); ensureAuth(() => exportActivitiesToExcel(activities, tripName)); },
    }] : []),
    // Share
    ...(hasRoute ? [{
      icon: <Share2 size={14} />,
      label: t("pdf.shareRoute"),
      onClick: () => { shareRoute(route!, tripId); setOpen(false); },
      divider: true,
    }] : []),
    ...(tripId ? [{
      icon: <Link size={14} />,
      label: t("pdf.copyInviteLink"),
      onClick: () => { setOpen(false); ensureAuth(() => copyShareLink(tripId)); },
    }, {
      icon: <QrCode size={14} />,
      label: t("pdf.inviteQr"),
      onClick: () => { setOpen(false); ensureAuth(() => setQrOpen(true)); },
    }] : []),
  ];

  return (
    <div className={styles.wrap} ref={ref}>
      <button
        type="button"
        className={cn(styles.trigger, styles[size])}
        onClick={() => setOpen(v => !v)}
        aria-label={t("blogExtra.exportLabel")}
        aria-expanded={ariaExpanded}
      >
        <Download size={size === "sm" ? 14 : 16} />
        <span>{t("blogExtra.exportLabel")}</span>
        <ChevronDown size={12} className={cn(styles.chevron, open && styles.chevronOpen)} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ duration: 0.12 }}
            className={styles.menu}
          >
            {items.map((item, i) => (
              <div key={i}>
                {item.divider && i > 0 && <div className={styles.divider} />}
                <button
                  type="button"
                  className={styles.item}
                  onClick={item.onClick}
                >
                  <span className={styles.itemIcon}>{item.icon}</span>
                  <span className={styles.itemLabel}>{item.label}</span>
                </button>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {tripId && (
        <QRModal
          isOpen={qrOpen}
          onClose={() => setQrOpen(false)}
          tripId={tripId}
          tripName={tripName}
        />
      )}

      {gate}
    </div>
  );
}
