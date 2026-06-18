/**
 * PDF и Excel экспорт.
 * pdfmake требует браузерный window — все функции вызываются только на клиенте.
 */
import { TravelRoute } from "./groq";
import { showToast } from "./toast";
import i18n from "../i18n/config";
import { normalizeAppLocale, type SupportedDateLocale } from "./dateUtils";

type TDocumentDefinitions = Record<string, unknown>;
type PdfExportLocale = SupportedDateLocale | string;
type PdfMakeInstance = {
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  setFonts?: (fonts: Record<string, typeof ROBOTO_FONTS>) => void;
  vfs?: Record<string, string>;
  fonts?: Record<string, typeof ROBOTO_FONTS>;
  createPdf: (docDefinition: unknown) => {
    download: (filename: string) => void;
    getBlob: {
      (): Promise<Blob>;
      (callback: (blob: Blob) => void): void;
    };
    open: () => void;
  };
};

const ROBOTO_FONTS = {
  normal: "Roboto-Regular.ttf",
  bold: "Roboto-Medium.ttf",
  italics: "Roboto-Italic.ttf",
  bolditalics: "Roboto-MediumItalic.ttf",
} as const;

const REQUIRED_ROBOTO_FILES = Object.values(ROBOTO_FONTS);

let pdfMakePromise: Promise<PdfMakeInstance> | null = null;

const BROWSER_DATE_LOCALES: Record<SupportedDateLocale, string> = {
  ru: "ru-RU",
  en: "en-US",
  be: "be-BY",
  zh: "zh-CN",
};

function pdfLocale(locale?: PdfExportLocale): SupportedDateLocale {
  return normalizeAppLocale(locale ?? i18n.language);
}

function tr(key: string, locale?: PdfExportLocale, options?: Record<string, unknown>): string {
  return i18n.t(`pdf.${key}`, {
    lng: pdfLocale(locale),
    ...options,
  });
}

function localizedDate(locale?: PdfExportLocale): string {
  const appLocale = pdfLocale(locale);
  return new Date().toLocaleDateString(BROWSER_DATE_LOCALES[appLocale], {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function localizedFilenamePart(value: string, fallback: string): string {
  return (value || fallback).replace(/\s+/g, "_");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getRecordProp(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function resolvePdfMakeModule(module: unknown): PdfMakeInstance {
  const candidate = getRecordProp(module, "default") ?? getRecordProp(module, "pdfMake") ?? module;
  if (!isRecord(candidate) || typeof candidate.createPdf !== "function") {
    throw new Error("pdfmake module missing createPdf");
  }

  return candidate as PdfMakeInstance;
}

function resolvePdfFontsVfs(module: unknown): Record<string, string> {
  const defaultExport = getRecordProp(module, "default");
  const defaultPdfMake = getRecordProp(defaultExport, "pdfMake");
  const pdfMake = getRecordProp(module, "pdfMake");
  const candidates = [
    getRecordProp(defaultPdfMake, "vfs"),
    getRecordProp(pdfMake, "vfs"),
    getRecordProp(defaultExport, "vfs"),
    getRecordProp(module, "vfs"),
    defaultExport,
    module,
  ];
  const vfs = candidates.find(
    (candidate): candidate is Record<string, string> =>
      isRecord(candidate) && REQUIRED_ROBOTO_FILES.every((fontFile) => typeof candidate[fontFile] === "string")
  );

  if (!vfs) {
    throw new Error(`pdfmake VFS missing required Roboto files: ${REQUIRED_ROBOTO_FILES.join(", ")}`);
  }

  return vfs;
}

// ── pdfmake helper ────────────────────────────────────────────────────────────

async function getPdfMake() {
  if (!pdfMakePromise) {
    pdfMakePromise = (async () => {
      const pdfMake = resolvePdfMakeModule(await import("pdfmake/build/pdfmake"));
      const vfs = resolvePdfFontsVfs(await import("pdfmake/build/vfs_fonts"));
      const fonts = { Roboto: ROBOTO_FONTS };

      if (typeof pdfMake.addVirtualFileSystem === "function") {
        pdfMake.addVirtualFileSystem(vfs);
      }

      pdfMake.vfs = vfs;

      if (typeof pdfMake.setFonts === "function") {
        pdfMake.setFonts(fonts);
      } else {
        pdfMake.fonts = fonts;
      }

      return pdfMake;
    })();
  }

  return pdfMakePromise;
}

// ── Route PDF definition ──────────────────────────────────────────────────────

function generateRoutePDFDefinition(
  route: TravelRoute,
  mapImageDataUrl?: string,
  locale?: PdfExportLocale
): TDocumentDefinitions {
  const currentDate = localizedDate(locale);

  const mapSection = mapImageDataUrl
    ? [
        { text: tr("routeMap", locale), style: "sectionHeader", margin: [0, 0, 0, 10] },
        { image: mapImageDataUrl, width: 480, margin: [0, 0, 0, 20] },
      ]
    : [];

  return {
    content: [
      { text: "Vandrouka", style: "header", color: "#0ea5e9", margin: [0, 0, 0, 5] },
      { text: tr("subheader", locale), style: "subheader", color: "#6b7280", margin: [0, 0, 0, 20] },
      { text: route.destination, style: "title", margin: [0, 0, 0, 10] },
      { text: route.description, style: "description", margin: [0, 0, 0, 15] },
      {
        columns: [
          { width: "*", text: [{ text: `${tr("duration", locale)}: `, bold: true }, { text: route.totalDuration }], style: "info" },
          ...(route.budget
            ? [{ width: "*", text: [{ text: `${tr("budget", locale)}: `, bold: true }, { text: `${route.budget.total} BYN` }], style: "info" }]
            : []),
        ],
        margin: [0, 0, 0, 20],
      },
      ...mapSection,
      ...(route.budget ? [{
        text: tr("budgetDetails", locale), style: "sectionHeader", margin: [0, 0, 0, 10],
      }, {
        table: {
          widths: ["*", "auto"],
          body: [
            [{ text: tr("transport", locale), style: "tableCell" }, { text: `${route.budget.transport} BYN`, style: "tableCell", alignment: "right" }],
            [{ text: tr("accommodation", locale), style: "tableCell" }, { text: `${route.budget.accommodation} BYN`, style: "tableCell", alignment: "right" }],
            [{ text: tr("food", locale), style: "tableCell" }, { text: `${route.budget.food} BYN`, style: "tableCell", alignment: "right" }],
            [{ text: tr("activities", locale), style: "tableCell" }, { text: `${route.budget.activities} BYN`, style: "tableCell", alignment: "right" }],
            [{ text: tr("total", locale), bold: true, style: "tableCell" }, { text: `${route.budget.total} BYN`, bold: true, style: "tableCell", alignment: "right" }],
          ],
        },
        layout: {
          fillColor: (i: number) => i === 4 ? "#e0f2fe" : i % 2 === 0 ? "#f9fafb" : null,
          hLineWidth: () => 0.5, vLineWidth: () => 0.5,
          hLineColor: () => "#e5e7eb", vLineColor: () => "#e5e7eb",
        },
        margin: [0, 0, 0, 20],
      }] : []),
      { text: tr("route", locale), style: "sectionHeader", margin: [0, 0, 0, 15] },
      ...route.points.flatMap((point, i) => [{
        columns: [
          {
            width: 30,
            canvas: [
              { type: "ellipse", x: 12, y: 8, r1: 12, r2: 12, color: "#0ea5e9" },
              { type: "text", x: 12, y: 8, text: `${i + 1}`, color: "white", fontSize: 12, alignment: "center" },
            ],
          },
          {
            width: "*",
            stack: [
              { text: point.name, style: "pointName", margin: [0, 0, 0, 5] },
              { text: point.description, style: "pointDescription", margin: [0, 0, 0, 5] },
              {
                columns: [
                  { width: "auto", text: [{ text: "⏱ ", fontSize: 10 }, { text: point.estimatedTime, style: "pointMeta" }] },
                  ...(point.estimatedCost ? [{ width: "auto", text: [{ text: "💰 ", fontSize: 10 }, { text: `${point.estimatedCost} BYN`, style: "pointMeta" }], margin: [15, 0, 0, 0] }] : []),
                ],
              },
            ],
          },
        ],
        margin: [0, 0, 0, 15],
      }]),
      { text: [`${tr("createdWith", locale)}\n`, currentDate], fontSize: 9, color: "#9ca3af", margin: [0, 30, 0, 0], alignment: "center" },
    ],
    styles: {
      header: { fontSize: 24, bold: true },
      subheader: { fontSize: 10 },
      title: { fontSize: 20, bold: true },
      description: { fontSize: 11, color: "#4b5563" },
      info: { fontSize: 10, color: "#6b7280" },
      sectionHeader: { fontSize: 16, bold: true, color: "#1f2937" },
      pointName: { fontSize: 13, bold: true },
      pointDescription: { fontSize: 10, color: "#4b5563" },
      pointMeta: { fontSize: 9, color: "#6b7280" },
      tableCell: { fontSize: 10, margin: [5, 5, 5, 5] },
    },
    defaultStyle: { font: "Roboto" },
    pageMargins: [40, 40, 40, 40],
  };
}

// ── Activities PDF definition ─────────────────────────────────────────────────

export interface ActivityExportItem {
  name: string;
  category: string;
  price: number;
  duration?: string;
  city?: string;
}

function generateActivitiesPDFDefinition(
  activities: ActivityExportItem[],
  tripName: string,
  totalBudget: number,
  locale?: PdfExportLocale
): TDocumentDefinitions {
  const currentDate = localizedDate(locale);

  return {
    content: [
      { text: "Vandrouka", style: "header", color: "#0ea5e9", margin: [0, 0, 0, 5] },
      { text: tr("subheader", locale), style: "subheader", color: "#6b7280", margin: [0, 0, 0, 20] },
      { text: tripName || tr("selectedActivities", locale), style: "title", margin: [0, 0, 0, 20] },
      { text: tr("activitiesList", locale), style: "sectionHeader", margin: [0, 0, 0, 15] },
      {
        table: {
          widths: ["*", "auto", "auto", "auto"],
          body: [
            [
              { text: tr("name", locale), style: "tableHeader", bold: true },
              { text: tr("category", locale), style: "tableHeader", bold: true },
              { text: tr("time", locale), style: "tableHeader", bold: true },
              { text: tr("cost", locale), style: "tableHeader", bold: true, alignment: "right" },
            ],
            ...activities.map(a => [
              { text: a.name, style: "tableCell" },
              { text: a.category, style: "tableCell" },
              { text: a.duration ?? "—", style: "tableCell" },
              { text: a.price > 0 ? `${a.price} BYN` : tr("free", locale), style: "tableCell", alignment: "right" },
            ]),
            [
              { text: tr("total", locale), bold: true, style: "tableCell", colSpan: 3 }, {}, {},
              { text: `${totalBudget} BYN`, bold: true, style: "tableCell", alignment: "right" },
            ],
          ],
        },
        layout: {
          fillColor: (i: number) => i === 0 ? "#e0f2fe" : i % 2 === 0 ? "#f9fafb" : null,
          hLineWidth: () => 0.5, vLineWidth: () => 0.5,
          hLineColor: () => "#e5e7eb", vLineColor: () => "#e5e7eb",
        },
        margin: [0, 0, 0, 20],
      },
      { text: [`${tr("createdWith", locale)}\n`, currentDate], fontSize: 9, color: "#9ca3af", margin: [0, 30, 0, 0], alignment: "center" },
    ],
    styles: {
      header: { fontSize: 24, bold: true },
      subheader: { fontSize: 10 },
      title: { fontSize: 20, bold: true },
      sectionHeader: { fontSize: 16, bold: true, color: "#1f2937" },
      tableHeader: { fontSize: 10, margin: [5, 5, 5, 5], color: "#1f2937" },
      tableCell: { fontSize: 10, margin: [5, 5, 5, 5] },
    },
    defaultStyle: { font: "Roboto" },
    pageMargins: [40, 40, 40, 40],
  };
}

// ── Export functions ──────────────────────────────────────────────────────────

export async function exportRouteToPDF(route: TravelRoute, mapEl?: HTMLElement | null, locale?: PdfExportLocale): Promise<void> {
  const toastId = showToast.loading(tr("generatingPdf", locale));
  try {
    let mapImageDataUrl: string | undefined;
    if (mapEl) {
      try {
        const { default: html2canvas } = await import("html2canvas");
        const canvas = await html2canvas(mapEl, { useCORS: true, scale: 1.5, logging: false });
        mapImageDataUrl = canvas.toDataURL("image/png");
      } catch (e) {
        console.warn("Map screenshot failed, continuing without it:", e);
      }
    }
    const pdfMake = await getPdfMake();
    const docDefinition = generateRoutePDFDefinition(route, mapImageDataUrl, locale);
    pdfMake.createPdf(docDefinition as any).download(
      `${localizedFilenamePart(route.destination, tr("route", locale))}_${tr("routeFilename", locale)}.pdf`
    );
    showToast.dismiss(toastId);
    showToast.success(tr("pdfDownloaded", locale));
  } catch (error) {
    console.error("PDF export error:", error);
    showToast.dismiss(toastId);
    showToast.error(tr("pdfCreateError", locale));
  }
}

export async function exportActivitiesToPDF(
  activities: ActivityExportItem[],
  tripName: string,
  totalBudget: number,
  locale?: PdfExportLocale
): Promise<void> {
  const toastId = showToast.loading(tr("generatingPdf", locale));
  try {
    const pdfMake = await getPdfMake();
    const docDefinition = generateActivitiesPDFDefinition(activities, tripName, totalBudget, locale);
    pdfMake.createPdf(docDefinition as any).download(
      `${localizedFilenamePart(tripName, tr("activitiesFilename", locale))}.pdf`
    );
    showToast.dismiss(toastId);
    showToast.success(tr("pdfDownloaded", locale));
  } catch (error) {
    console.error("PDF export error:", error);
    showToast.dismiss(toastId);
    showToast.error(tr("pdfCreateError", locale));
  }
}

export async function previewRoutePDF(route: TravelRoute, locale?: PdfExportLocale): Promise<string> {
  const pdfMake = await getPdfMake();
  const docDefinition = generateRoutePDFDefinition(route, undefined, locale);
  const doc = pdfMake.createPdf(docDefinition as any);

  const blobResult = doc.getBlob() as unknown;
  const blob: Blob = blobResult instanceof Promise
    ? await blobResult
    : await new Promise<Blob>((res) => (doc as any).getBlob((b: Blob) => res(b)));

  return URL.createObjectURL(blob);
}

export async function openRoutePDFInNewTab(route: TravelRoute, locale?: PdfExportLocale): Promise<void> {
  try {
    const pdfMake = await getPdfMake();
    const docDefinition = generateRoutePDFDefinition(route, undefined, locale);
    pdfMake.createPdf(docDefinition as any).open();
  } catch (error) {
    console.error("PDF open error:", error);
    showToast.error(tr("pdfOpenError", locale));
  }
}

// ── Excel export ──────────────────────────────────────────────────────────────

async function getXLSX() {
  if (!(window as any).__XLSX__) {
    const mod = await import("xlsx");
    (window as any).__XLSX__ = mod;
  }
  return (window as any).__XLSX__ as typeof import("xlsx");
}

function downloadXlsxWorkbook(wb: import("xlsx").WorkBook, filename: string) {
  const XLSX = (window as any).__XLSX__ as typeof import("xlsx");
  const buffer: ArrayBuffer = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportRouteToExcel(route: TravelRoute): Promise<void> {
  const toastId = showToast.loading("Генерация Excel...");
  try {
    const XLSX = await getXLSX();

    const infoRows: (string | number)[][] = [
      ["Маршрут", route.destination],
      ["Описание", route.description],
      ["Длительность", route.totalDuration],
      [],
    ];

    const pointHeaders = ["Nr", "Название", "Описание", "Категория", "Время", "Стоимость (BYN)"];
    const pointRows = route.points.map((p, i) => [
      i + 1, p.name, p.description, p.category, p.estimatedTime, p.estimatedCost ?? 0,
    ]);

    const budgetRows: (string | number)[][] = route.budget ? [
      [],
      ["Бюджет"],
      ["Транспорт", "", "", "", "", route.budget.transport],
      ["Проживание", "", "", "", "", route.budget.accommodation],
      ["Питание", "", "", "", "", route.budget.food],
      ["Активности", "", "", "", "", route.budget.activities],
      ["Итого", "", "", "", "", route.budget.total],
    ] : [];

    const wsData = [...infoRows, pointHeaders, ...pointRows, ...budgetRows];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws["!cols"] = [{ wch: 4 }, { wch: 25 }, { wch: 40 }, { wch: 14 }, { wch: 12 }, { wch: 14 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Marshrut");
    downloadXlsxWorkbook(wb, `${route.destination.replace(/\s+/g, "_")}_marshrut.xlsx`);

    showToast.dismiss(toastId);
    showToast.success("Excel успешно загружен!");
  } catch (error) {
    console.error("Excel export error:", error);
    showToast.dismiss(toastId);
    showToast.error("Ошибка при создании файла");
  }
}

export async function exportActivitiesToExcel(
  activities: ActivityExportItem[],
  tripName: string
): Promise<void> {
  const toastId = showToast.loading("Генерация Excel...");
  try {
    const XLSX = await getXLSX();

    const wsData: (string | number)[][] = [
      ["Поездка", tripName || "Активности"],
      [],
      ["Название", "Категория", "Город", "Время", "Стоимость (BYN)"],
      ...activities.map(a => [a.name, a.category, a.city ?? "-", a.duration ?? "-", a.price]),
      [],
      ["Итого", "", "", "", activities.reduce((s, a) => s + a.price, 0)],
    ];

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws["!cols"] = [{ wch: 30 }, { wch: 14 }, { wch: 16 }, { wch: 12 }, { wch: 14 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Aktivnosti");
    downloadXlsxWorkbook(wb, `${(tripName || "aktivnosti").replace(/\s+/g, "_")}.xlsx`);

    showToast.dismiss(toastId);
    showToast.success("Excel успешно загружен!");
  } catch (error) {
    console.error("Excel export error:", error);
    showToast.dismiss(toastId);
    showToast.error("Ошибка при создании файла");
  }
}

// ── Share link ────────────────────────────────────────────────────────────────

export function generateShareLink(tripId: string): string {
  const base = typeof window !== "undefined" ? window.location.origin : "https://vandrouka.by";
  return `${base}/join?trip=${tripId}`;
}

export async function copyShareLink(tripId: string): Promise<void> {
  const link = generateShareLink(tripId);
  try {
    await navigator.clipboard.writeText(link);
    showToast.success("Ссылка скопирована в буфер обмена");
  } catch {
    showToast.error("Не удалось скопировать ссылку");
  }
}

export async function shareRoute(route: TravelRoute, tripId?: string): Promise<void> {
  const text = `Маршрут «${route.destination}» — ${route.totalDuration}${route.budget ? `, бюджет ~${route.budget.total} BYN` : ""}. Создан в Vandrouka.`;
  const url = tripId ? generateShareLink(tripId) : (typeof window !== "undefined" ? window.location.href : "");

  if (navigator.share) {
    try {
      await navigator.share({ title: `Маршрут: ${route.destination}`, text, url });
      return;
    } catch {
      // fallback to clipboard
    }
  }

  const shareText = url ? `${text}\n${url}` : text;
  try {
    await navigator.clipboard.writeText(shareText);
    showToast.success("Ссылка скопирована в буфер обмена");
  } catch {
    showToast.error("Не удалось скопировать");
  }
}
