"use client";

import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { LogIn, UserPlus } from "lucide-react";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";

interface AuthRequiredModalProps {
  open: boolean;
  onClose: () => void;
  /** Optional feature-specific description override. */
  description?: string;
}

/**
 * Shown when a guest (or unauthenticated visitor) triggers a protected action
 * such as creating a group, exporting to PDF or booking tickets.
 */
export function AuthRequiredModal({ open, onClose, description }: AuthRequiredModalProps) {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={t("authGate.title", "Нужен аккаунт")}
    >
      <p style={{ margin: "0 0 16px", lineHeight: 1.5 }}>
        {description ?? t("authGate.desc", "Для этой функции нужно войти в аккаунт.")}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Button
          variant="primary"
          block
          leftIcon={<LogIn size={16} />}
          onClick={() => {
            onClose();
            router.push("/auth");
          }}
        >
          {t("authGate.login", "Войти / Зарегистрироваться")}
        </Button>
        <Button variant="outline" block leftIcon={<UserPlus size={16} />} onClick={onClose}>
          {t("authGate.continueGuest", "Продолжить без аккаунта")}
        </Button>
      </div>
    </Modal>
  );
}
