import type { TFunction } from "i18next";
import { ApiError } from "@/lib/apiClient";

export function authErrorMessage(error: unknown, t: TFunction, fallbackKey = "auth.errorGeneric"): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error ? error.message : String(t(fallbackKey));
  }

  switch (String(error.body?.code ?? "")) {
    case "INVALID_PASSWORD":
      return String(t("auth.invalidPassword"));
    case "ACCOUNT_NOT_FOUND":
      return String(t("auth.accountNotFound"));
    case "EMAIL_ALREADY_REGISTERED":
      return String(t("auth.emailAlreadyRegistered"));
    case "INVALID_EMAIL":
      return String(t("auth.validEmail"));
    case "PASSWORD_REQUIRED":
      return String(t("auth.passwordRequired"));
    case "PASSWORD_TOO_SHORT":
      return String(t("auth.minChars", { n: Number(error.body?.minLength) || 8 }));
    default:
      return error.message || String(t(fallbackKey));
  }
}
