"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Download, ExternalLink, FileText } from "lucide-react";
import { TravelRoute } from "../lib/groq";
import { previewRoutePDF, exportRouteToPDF, openRoutePDFInNewTab } from "../lib/pdfExport";
import { Button } from "./ui/Button";
import { showToast } from "../lib/toast";
import { useTranslation } from "react-i18next";
import { useAuthGate } from "../hooks/useAuthGate";
import styles from "./PDFPreview.module.scss";

interface PDFPreviewProps {
  isOpen: boolean;
  onClose: () => void;
  route: TravelRoute | null;
}

export function PDFPreview({ isOpen, onClose, route }: PDFPreviewProps) {
  const { t, i18n } = useTranslation();
  const { ensureAuth, gate } = useAuthGate(
    t("authGate.descExport", "Экспорт в PDF доступен только в аккаунте. Войдите, чтобы сохранить маршрут в PDF.")
  );
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && route) {
      ensureAuth(() => {
        void loadPreview();
      });
    }
    // Освобождаем Blob URL при закрытии
    if (!isOpen && pdfBlobUrl) {
      URL.revokeObjectURL(pdfBlobUrl);
      setPdfBlobUrl(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, route]);

  // Освобождаем при размонтировании
  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPreview = async () => {
    if (!route) return;
    setLoading(true);
    try {
      const blobUrl = await previewRoutePDF(route, i18n.language);
      setPdfBlobUrl(blobUrl);
    } catch (error) {
      console.error('Preview error:', error);
      showToast.error(t("componentExtra.pdfPreviewError"));
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!ensureAuth()) return;
    if (route) {
      exportRouteToPDF(route, undefined, i18n.language);
    }
  };

  const handleOpenInNewTab = () => {
    if (!ensureAuth()) return;
    if (route) {
      openRoutePDFInNewTab(route, i18n.language);
    }
  };

  if (!route) return null;

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={styles.overlay}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.header}>
              <div className={styles.headerTitle}>
                <FileText size={20} />
                <h2>{t("pdf.previewTitle")}</h2>
              </div>
              <div className={styles.headerActions}>
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<ExternalLink size={16} />}
                  onClick={handleOpenInNewTab}
                >
                  {t("pdf.openInNewTab")}
                </Button>
                <Button
                  size="sm"
                  leftIcon={<Download size={16} />}
                  onClick={handleDownload}
                >
                  {t("pdf.downloadPdf")}
                </Button>
                <button onClick={onClose} className={styles.closeButton} aria-label={t("pdf.closePreview")} title={t("common.close")}>
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className={styles.preview}>
              {loading ? (
                <div className={styles.loading}>
                  <div className={styles.spinner} />
                  <p>{t("pdf.previewLoading")}</p>
                </div>
              ) : pdfBlobUrl ? (
                <iframe
                  src={pdfBlobUrl}
                  className={styles.iframe}
                  title={t("pdf.previewTitle")}
                />
              ) : (
                <div className={styles.error}>
                  <p>{t("pdf.previewLoadError")}</p>
                  <Button onClick={() => ensureAuth(() => { void loadPreview(); })}>{t("pdf.retry")}</Button>
                </div>
              )}
            </div>
          </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {gate}
    </>
  );
}

