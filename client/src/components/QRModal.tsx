"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Download, Copy, Check } from "lucide-react";
import { requestInviteShareLink, requestReadonlyShareLink } from "../lib/pdfExport";
import { showToast } from "../lib/toast";
import { useTranslation } from "react-i18next";
import styles from "./QRModal.module.scss";

interface QRModalProps {
  isOpen: boolean;
  onClose: () => void;
  tripId: string;
  tripName?: string;
  mode?: "invite" | "view";
}

export function QRModal({ isOpen, onClose, tripId, tripName, mode = "invite" }: QRModalProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setShareUrl("");
      setGenerated(false);
      setLoadError(false);
      return;
    }
    if (shareUrl) return;
    setLoadError(false);
    const requestLink = mode === "view" ? requestReadonlyShareLink : requestInviteShareLink;
    void requestLink(tripId)
      .then(setShareUrl)
      .catch(() => {
        setLoadError(true);
        showToast.error(t("groupsExtra.linkCopyError"));
      });
  }, [isOpen, mode, shareUrl, t, tripId]);

  useEffect(() => {
    if (!isOpen || !canvasRef.current || !shareUrl) return;

    setGenerated(false);

    // Динамический импорт qrcode — только в браузере
    import("qrcode").then((QRCode) => {
      if (!canvasRef.current) return;

      // Увеличенный размер для мобильных устройств
      const isMobile = window.innerWidth < 640;
      const qrSize = isMobile ? Math.min(280, window.innerWidth - 80) : 240;

      QRCode.toCanvas(canvasRef.current, shareUrl, {
        width: qrSize,
        margin: 2,
        color: {
          dark: getComputedStyle(document.documentElement).getPropertyValue("--c-text").trim() || "#111418",
          light: getComputedStyle(document.documentElement).getPropertyValue("--c-inverse").trim() || "#ffffff",
        },
        errorCorrectionLevel: "M",
      }, (err) => {
        if (err) {
          console.error("[QR] Error:", err);
          showToast.error(t("componentExtra.qrCodeError"));
        } else {
          setGenerated(true);
        }
      });
    });
  }, [isOpen, shareUrl, t]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast.error(t("groupsExtra.linkCopyError"));
    }
  };

  const handleDownload = () => {
    if (!canvasRef.current || !generated) return;
    const link = document.createElement("a");
    link.download = `beltrip-${mode === "view" ? "route" : "invite"}-qr-${tripId}.png`;
    link.href = canvasRef.current.toDataURL("image/png");
    link.click();
    showToast.success(t("componentExtra.qrCodeSaved"));
  };

  return (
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
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className={styles.header}>
              <div className={styles.headerInfo}>
                <h2>{t(mode === "view" ? "qr.viewTitle" : "qr.inviteTitle")}</h2>
                {tripName && <p>{tripName}</p>}
              </div>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={onClose}
                aria-label={t("common.close")}
              >
                <X size={18} />
              </button>
            </div>

            {/* QR canvas */}
            <div className={styles.qrWrap}>
              <canvas
                ref={canvasRef}
                className={styles.canvas}
                style={{ opacity: generated ? 1 : 0 }}
              />
              {!generated && !loadError && (
                <div className={styles.qrPlaceholder}>
                  <div className={styles.spinner} />
                </div>
              )}
            </div>

            {/* URL */}
            <div className={styles.urlRow}>
              <span className={styles.url}>{shareUrl}</span>
              <button
                type="button"
                className={styles.copyBtn}
                onClick={handleCopy}
                aria-label={t("qr.copyLink")}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? t("common.copied") : t("common.copy")}
              </button>
            </div>

            {/* Hint */}
            <p className={styles.hint}>
              {t(mode === "view" ? "qr.viewHint" : "qr.hint")}
            </p>

            {/* Actions */}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.downloadBtn}
                onClick={handleDownload}
                disabled={!generated}
              >
                <Download size={14} />
                {t("qr.downloadPng")}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
