"use client";

import { useMemo, useRef, useState } from "react";
import { useField } from "@payloadcms/ui";
import { AdminToast, useAdminToast } from "./AdminToast";

type Props = {
  path?: string;
  field?: {
    name?: string;
    label?: string;
    admin?: { description?: string; readOnly?: boolean };
    custom?: { uploadKind?: "image" | "video" | "media" };
  };
  readOnly?: boolean;
};

export default function UploadableUrlField({ path, field, readOnly }: Props) {
  const resolvedPath = path || field?.name || "url";
  const { value, setValue } = useField<string>({ path: resolvedPath });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast, showToast, dismissToast } = useAdminToast();
  function setError(message: string) { if (message) showToast(message); }
  const inputRef = useRef<HTMLInputElement>(null);
  const mode = field?.custom?.uploadKind ?? "media";
  const accept = mode === "image"
    ? "image/jpeg,image/png,image/webp"
    : mode === "video"
      ? "video/mp4,video/webm"
      : "image/jpeg,image/png,image/webp,video/mp4,video/webm";
  const preview = useMemo(() => {
    const current = String(value ?? "").trim();
    if (!current) return { url: "", kind: "none" as const };
    const video = mode === "video" || /\.(?:mp4|webm)(?:$|[?#])/i.test(current);
    return { url: current, kind: video ? "video" as const : "image" as const };
  }, [mode, value]);
  const disabled = Boolean(readOnly || field?.admin?.readOnly || busy);

  async function upload() {
    if (!file || disabled) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/admin/content/media-upload", { method: "POST", body });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Не удалось загрузить файл");
      setValue(String(payload.url || ""));
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось загрузить файл");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="field-type text vandrouka-uploadable-url-field">
      <label className="field-label" htmlFor={`field-${resolvedPath}`}>{String(field?.label ?? "Файл")}</label>
      {field?.admin?.description && <div className="field-description">{field.admin.description}</div>}
      <input
        id={`field-${resolvedPath}`}
        type="text"
        value={String(value ?? "")}
        disabled={disabled}
        onChange={(event) => setValue(event.target.value)}
        placeholder="/uploads/cms/... или https://..."
      />
      {!readOnly && !field?.admin?.readOnly && (
        <div className="vandrouka-uploadable-url-actions">
          <input ref={inputRef} type="file" accept={accept} aria-label={`Выбрать файл: ${String(field?.label ?? "Файл")}`} disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <button type="button" className="btn btn--style-secondary btn--size-small" disabled={!file || busy} onClick={() => void upload()}>
            {busy ? "Загрузка…" : "Загрузить файл"}
          </button>
          {file && <small aria-live="polite">{file.name} · {Math.max(1, Math.round(file.size / 1024))} КБ</small>}
        </div>
      )}
      {preview.url && <div className="vandrouka-uploadable-url-preview">
        {preview.kind === "video"
          ? <video src={preview.url} controls preload="metadata" />
          : <img src={preview.url} alt="Предпросмотр" />}
      </div>}
      <AdminToast toast={toast} onClose={dismissToast} />
    </div>
  );
}
