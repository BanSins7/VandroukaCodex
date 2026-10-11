/**
 * PDF и Excel экспорт.
 * pdfmake требует браузерный window — все функции вызываются только на клиенте.
 */
import { TravelRoute } from "./ai";
import { showToast } from "./toast";
import i18n from "../i18n/config";
import { normalizeAppLocale, type SupportedDateLocale } from "./dateUtils";
import { buildTripJoinLink } from "./tripInviteLink";
import { DEFAULT_LOCALE, getLocaleFromPath, readStoredLocale, withLocale } from "@/i18n/locales";
import { api } from "./apiClient";
import { copyTextToClipboard } from "./clipboard";

/** Workspace route plan — matches TripRouteView timeline. */
export interface TripRoutePlanExport {
  tripName: string;
  dateRange?: string;
  stops: {
    day: number;
    time: string;
    name: string;
    description: string;
    tags?: string[];
  }[];
  legs: {
    mode: "drive" | "bus" | "train" | "flight" | "walk" | "transit";
    duration: string;
    distance: string;
    via?: string;
  }[];
  currency?: string;
  totalSpent?: number;
  participantTotals?: {
    userId: string;
    name: string;
    amount: number;
    categories?: { categoryId: string; amount: number }[];
  }[];
}

type TDocumentDefinitions = Record<string, unknown>;
type PdfExportLocale = SupportedDateLocale | string;
type PdfDocument = {
  download: (filename: string) => void;
  getBlob: {
    (): Promise<Blob>;
    (callback: (blob: Blob) => void): void;
  };
  open: () => void;
};
type PdfMakeInstance = {
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  setFonts?: (fonts: Record<string, PdfFontFamily>) => void;
  vfs?: Record<string, string>;
  fonts?: Record<string, PdfFontFamily>;
  createPdf: (docDefinition: unknown) => PdfDocument;
};

type PdfFontFamily = { normal: string; bold: string; italics: string; bolditalics: string };

const ROBOTO_FONTS = {
  normal: "Roboto-Regular.ttf",
  bold: "Roboto-Medium.ttf",
  italics: "Roboto-Italic.ttf",
  bolditalics: "Roboto-MediumItalic.ttf",
} as const;

const REQUIRED_ROBOTO_FILES = Object.values(ROBOTO_FONTS);

// The project owner may install a licensed TrueType font with Simplified Chinese glyphs
// at client/public/fonts/beltrip-cjk-regular.ttf. Do not ship third-party font binaries
// inside a source patch; a missing font must fail instead of producing unreadable squares.
const CJK_FONT_FILE = "BELTRIP-CJK-Regular.ttf";
const CJK_FONT_URL = "/fonts/beltrip-cjk-regular.ttf";
const CJK_FONT_FAMILY = "BeltripCJK";
const CJK_FONT_ERROR = "BELTRIP_CJK_FONT_REQUIRED";
let pdfMakePromise: Promise<PdfMakeInstance> | null = null;
let cjkFontPromise: Promise<void> | null = null;

function toBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x4000) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 0x4000)));
  }
  return btoa(chunks.join(""));
}

async function prepareChinesePdfFont(pdfMake: PdfMakeInstance): Promise<void> {
  if (!cjkFontPromise) {
    cjkFontPromise = (async () => {
      const response = await fetch(CJK_FONT_URL, { cache: "force-cache" }).catch(() => null);
      if (!response?.ok) throw new Error(CJK_FONT_ERROR);
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength < 1024 || buffer.byteLength > 40 * 1024 * 1024) {
        throw new Error(CJK_FONT_ERROR);
      }
      const bytes = new Uint8Array(buffer);
      // This path is intentionally TrueType-only. HTML error pages, WOFF2 and
      // broken fonts must never be accepted as PDF font data.
      if (!(bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0)) {
        throw new Error(CJK_FONT_ERROR);
      }
      const encoded = toBase64(bytes);
      const nextVfs = { ...pdfMake.vfs, [CJK_FONT_FILE]: encoded };
      const fonts: Record<string, PdfFontFamily> = {
        ...pdfMake.fonts,
        Roboto: ROBOTO_FONTS,
        [CJK_FONT_FAMILY]: {
          normal: CJK_FONT_FILE, bold: CJK_FONT_FILE,
          italics: CJK_FONT_FILE, bolditalics: CJK_FONT_FILE,
        },
      };
      if (pdfMake.addVirtualFileSystem) pdfMake.addVirtualFileSystem({ [CJK_FONT_FILE]: encoded });
      pdfMake.vfs = nextVfs;
      if (pdfMake.setFonts) pdfMake.setFonts(fonts);
      else pdfMake.fonts = fonts;
    })().catch((error) => {
      cjkFontPromise = null; // permit retry after a font asset is installed
      throw error;
    });
  }
  await cjkFontPromise;
}

function pdfDefaultFont(locale?: PdfExportLocale): string {
  return pdfLocale(locale) === "zh" ? CJK_FONT_FAMILY : "Roboto";
}

function pdfExportErrorMessage(error: unknown, locale?: PdfExportLocale): string {
  return error instanceof Error && error.message === CJK_FONT_ERROR
    ? tr("cjkFontRequired", locale)
    : tr("pdfCreateError", locale);
}

const BROWSER_DATE_LOCALES: Record<SupportedDateLocale, string> = {
  ru: "ru-BY",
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

function tripLegModeLabel(mode: TripRoutePlanExport["legs"][number]["mode"], locale?: PdfExportLocale): string {
  switch (mode) {
    case "bus": return tr("legBus", locale);
    case "train": return tr("legTrain", locale);
    case "flight": return tr("legFlight", locale);
    case "walk": return tr("legWalk", locale);
    case "transit": return tr("legTransit", locale);
    default: return tr("legDrive", locale);
  }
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

async function getPdfMake(locale?: PdfExportLocale) {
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

  const pdfMake = await pdfMakePromise;
  if (pdfLocale(locale) === "zh") await prepareChinesePdfFont(pdfMake);
  return pdfMake;
}

async function pdfDocumentToBlob(doc: PdfDocument): Promise<Blob> {
  try {
    const result = doc.getBlob() as unknown;
    if (result && typeof (result as Promise<Blob>).then === "function") {
      return await (result as Promise<Blob>);
    }
  } catch {
    // Some pdfmake builds only support callback-style getBlob.
  }

  return await new Promise<Blob>((resolve, reject) => {
    try {
      doc.getBlob((blob) => resolve(blob));
    } catch (error) {
      reject(error);
    }
  });
}

async function downloadPdfDocument(doc: PdfDocument, filename: string): Promise<void> {
  const blob = await pdfDocumentToBlob(doc);
  if (!(blob instanceof Blob) || blob.size === 0) {
    throw new Error("Generated PDF is empty");
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function buildStopRow(
  index: number,
  bodyStack: Record<string, unknown>[],
  marginBottom = 12
): Record<string, unknown> {
  return {
    table: {
      widths: [26, "*"],
      body: [
        [
          {
            text: String(index + 1),
            fillColor: "#6366f1",
            color: "#ffffff",
            bold: true,
            alignment: "center",
            margin: [0, 6, 0, 6],
            fontSize: 11,
          },
          { stack: bodyStack, margin: [8, 0, 0, 0] },
        ],
      ],
    },
    layout: "noBorders",
    margin: [0, 0, 0, marginBottom],
  };
}

async function captureMapImage(mapEl?: HTMLElement | null): Promise<string | undefined> {
  if (!mapEl) return undefined;
  const target =
    (mapEl.querySelector(".leaflet-container") as HTMLElement | null) ??
    (mapEl.querySelector(".leaflet-map-pane") as HTMLElement | null) ??
    mapEl;

  try {
    const { default: html2canvas } = await import("html2canvas");
    const canvas = await html2canvas(target, {
      useCORS: true,
      allowTaint: true,
      scale: 1.5,
      logging: false,
      backgroundColor: "#e8eef4",
      ignoreElements: (el) =>
        el.hasAttribute("data-export-ignore") ||
        el.classList?.contains("leaflet-control-container") ||
        Boolean(el.closest?.("[data-export-ignore]")),
    });
    return canvas.toDataURL("image/png");
  } catch (e) {
    console.warn("Map screenshot failed, continuing without it:", e);
    return undefined;
  }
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
      { text: "BELTRIP", style: "header", color: "#0ea5e9", margin: [0, 0, 0, 5] },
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
      ...route.points.flatMap((point, i) => [
        buildStopRow(i, [
          { text: point.name, style: "pointName", margin: [0, 0, 0, 4] },
          { text: point.description, style: "pointDescription", margin: [0, 0, 0, 4] },
          ...(point.estimatedCost
            ? [
                {
                  text: [
                    { text: `${tr("cost", locale)}: `, bold: true },
                    { text: `${point.estimatedCost} BYN` },
                  ],
                  style: "pointMeta",
                  margin: [0, 2, 0, 0],
                },
              ]
            : []),
        ]),
      ]),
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
    defaultStyle: { font: pdfDefaultFont(locale) },
    pageMargins: [40, 40, 40, 40],
  };
}

function generateTripRoutePlanPDFDefinition(
  plan: TripRoutePlanExport,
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

  const stopBlocks: Record<string, unknown>[] = [];

  plan.stops.forEach((stop, i) => {
    const dayTime = tr("dayTime", locale, { day: stop.day, time: stop.time });
    const stack: Record<string, unknown>[] = [
      { text: dayTime, style: "pointMeta", margin: [0, 0, 0, 4] },
      { text: stop.name, style: "pointName", margin: [0, 0, 0, 4] },
      { text: stop.description, style: "pointDescription", margin: [0, 0, 0, 4] },
    ];
    if (stop.tags?.length) {
      stack.push({
        text: stop.tags.join(" · "),
        style: "pointTags",
        margin: [0, 0, 0, 0],
      });
    }
    stopBlocks.push(buildStopRow(i, stack));

    const leg = plan.legs[i];
    if (leg) {
      const modeLabel = tripLegModeLabel(leg.mode, locale);
      const viaPart = leg.via ? ` ${tr("via", locale)} ${leg.via}` : "";
      stopBlocks.push({
        text: `${modeLabel} · ${leg.duration} · ${leg.distance}${viaPart}`,
        style: "legMeta",
        margin: [34, 0, 0, 10],
      });
    }
  });

  const participantBudgetSection = plan.participantTotals?.length
    ? [
        { text: tr("participantBudget", locale), style: "sectionHeader", margin: [0, 18, 0, 10] },
        {
          table: {
            widths: ["*", "auto"],
            body: [
              [
                { text: tr("participant", locale), bold: true, style: "tableCell" },
                { text: tr("cost", locale), bold: true, style: "tableCell", alignment: "right" },
              ],
              ...plan.participantTotals.map((participant) => [
                { text: participant.name, style: "tableCell" },
                { text: `${participant.amount.toFixed(2)} ${plan.currency ?? "BYN"}`, style: "tableCell", alignment: "right" },
              ]),
              ...(typeof plan.totalSpent === "number"
                ? [[
                    { text: tr("total", locale), bold: true, style: "tableCell" },
                    { text: `${plan.totalSpent.toFixed(2)} ${plan.currency ?? "BYN"}`, bold: true, style: "tableCell", alignment: "right" },
                  ]]
                : []),
            ],
          },
          layout: "lightHorizontalLines",
          margin: [0, 0, 0, 6],
        },
      ]
    : [];

  return {
    content: [
      { text: "BELTRIP", style: "header", color: "#6366f1", margin: [0, 0, 0, 5] },
      { text: tr("subheader", locale), style: "subheader", color: "#6b7280", margin: [0, 0, 0, 16] },
      { text: plan.tripName, style: "title", margin: [0, 0, 0, 6] },
      ...(plan.dateRange
        ? [{ text: plan.dateRange, style: "info", margin: [0, 0, 0, 6] }]
        : []),
      {
        text: tr("stopsCount", locale, { count: plan.stops.length }),
        style: "info",
        margin: [0, 0, 0, 16],
      },
      ...mapSection,
      { text: tr("route", locale), style: "sectionHeader", margin: [0, 0, 0, 12] },
      ...stopBlocks,
      ...participantBudgetSection,
      {
        text: [`${tr("createdWith", locale)}\n`, currentDate],
        fontSize: 9,
        color: "#9ca3af",
        margin: [0, 24, 0, 0],
        alignment: "center",
      },
    ],
    styles: {
      header: { fontSize: 22, bold: true },
      subheader: { fontSize: 10 },
      title: { fontSize: 18, bold: true },
      description: { fontSize: 11, color: "#4b5563" },
      info: { fontSize: 10, color: "#6b7280" },
      sectionHeader: { fontSize: 15, bold: true, color: "#1f2937" },
      pointName: { fontSize: 13, bold: true },
      pointDescription: { fontSize: 10, color: "#4b5563" },
      pointMeta: { fontSize: 9, color: "#6b7280" },
      pointTags: { fontSize: 9, color: "#6366f1" },
      legMeta: { fontSize: 9, color: "#6b7280", italics: true },
      tableCell: { fontSize: 10, margin: [5, 5, 5, 5] },
    },
    defaultStyle: { font: pdfDefaultFont(locale) },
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
      { text: "BELTRIP", style: "header", color: "#0ea5e9", margin: [0, 0, 0, 5] },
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
    defaultStyle: { font: pdfDefaultFont(locale) },
    pageMargins: [40, 40, 40, 40],
  };
}

// ── Export functions ──────────────────────────────────────────────────────────

export async function exportRouteToPDF(route: TravelRoute, mapEl?: HTMLElement | null, locale?: PdfExportLocale): Promise<void> {
  const toastId = showToast.loading(tr("generatingPdf", locale));
  try {
    const mapImageDataUrl = await captureMapImage(mapEl);
    const pdfMake = await getPdfMake(locale);
    const docDefinition = generateRoutePDFDefinition(route, mapImageDataUrl, locale);
    await downloadPdfDocument(
      pdfMake.createPdf(docDefinition as any),
      `${localizedFilenamePart(route.destination, tr("route", locale))}_${tr("routeFilename", locale)}.pdf`
    );
    showToast.dismiss(toastId);
    showToast.success(tr("pdfDownloaded", locale));
  } catch (error) {
    console.error("PDF export error:", error);
    showToast.dismiss(toastId);
    showToast.error(pdfExportErrorMessage(error, locale));
  }
}

export async function exportTripRoutePlanToPDF(
  plan: TripRoutePlanExport,
  mapEl?: HTMLElement | null,
  locale?: PdfExportLocale
): Promise<void> {
  const toastId = showToast.loading(tr("generatingPdf", locale));
  try {
    const mapImageDataUrl = await captureMapImage(mapEl);
    const pdfMake = await getPdfMake(locale);
    const docDefinition = generateTripRoutePlanPDFDefinition(plan, mapImageDataUrl, locale);
    await downloadPdfDocument(
      pdfMake.createPdf(docDefinition as any),
      `${localizedFilenamePart(plan.tripName, tr("route", locale))}_${tr("routeFilename", locale)}.pdf`
    );
    showToast.dismiss(toastId);
    showToast.success(tr("pdfDownloaded", locale));
  } catch (error) {
    console.error("PDF export error:", error);
    showToast.dismiss(toastId);
    showToast.error(pdfExportErrorMessage(error, locale));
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
    const pdfMake = await getPdfMake(locale);
    const docDefinition = generateActivitiesPDFDefinition(activities, tripName, totalBudget, locale);
    await downloadPdfDocument(
      pdfMake.createPdf(docDefinition as any),
      `${localizedFilenamePart(tripName, tr("activitiesFilename", locale))}.pdf`
    );
    showToast.dismiss(toastId);
    showToast.success(tr("pdfDownloaded", locale));
  } catch (error) {
    console.error("PDF export error:", error);
    showToast.dismiss(toastId);
    showToast.error(pdfExportErrorMessage(error, locale));
  }
}

export async function previewRoutePDF(route: TravelRoute, locale?: PdfExportLocale): Promise<string> {
  const pdfMake = await getPdfMake(locale);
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
    const pdfMake = await getPdfMake(locale);
    const docDefinition = generateRoutePDFDefinition(route, undefined, locale);
    pdfMake.createPdf(docDefinition as any).open();
  } catch (error) {
    console.error("PDF open error:", error);
    showToast.error(error instanceof Error && error.message === CJK_FONT_ERROR
      ? tr("cjkFontRequired", locale) : tr("pdfOpenError", locale));
  }
}

// ── Excel export ──────────────────────────────────────────────────────────────

async function getExcelJs() {
  return import("exceljs");
}

async function downloadXlsxWorkbook(wb: import("exceljs").Workbook, filename: string) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportRouteToExcel(route: TravelRoute): Promise<void> {
  const locale = pdfLocale();
  const toastId = showToast.loading(tr("generatingExcel", locale));
  try {
    const { Workbook } = await getExcelJs();

    const infoRows: (string | number)[][] = [
      ["Маршрут", route.destination],
      ["Описание", route.description],
      ["Длительность", route.totalDuration],
      [],
    ];

    const pointHeaders = ["Nr", "Название", "Описание", "Категория", "Стоимость (BYN)"];
    const pointRows = route.points.map((p, i) => [
      i + 1, p.name, p.description, p.category, p.estimatedCost ?? 0,
    ]);

    const budgetRows: (string | number)[][] = route.budget ? [
      [],
      ["Бюджет"],
      ["Транспорт", "", "", "", route.budget.transport],
      ["Проживание", "", "", "", route.budget.accommodation],
      ["Питание", "", "", "", route.budget.food],
      ["Активности", "", "", "", route.budget.activities],
      ["Итого", "", "", "", route.budget.total],
    ] : [];

    const wsData = [...infoRows, pointHeaders, ...pointRows, ...budgetRows];
    const wb = new Workbook();
    const ws = wb.addWorksheet("Marshrut");
    ws.addRows(wsData);
    [4, 25, 40, 14, 14].forEach((width, index) => { ws.getColumn(index + 1).width = width; });
    await downloadXlsxWorkbook(wb, `${route.destination.replace(/\s+/g, "_")}_marshrut.xlsx`);

    showToast.dismiss(toastId);
    showToast.success(tr("excelDownloaded", locale));
  } catch (error) {
    console.error("Excel export error:", error);
    showToast.dismiss(toastId);
    showToast.error(tr("fileCreateError", locale));
  }
}

export async function exportTripRoutePlanToExcel(
  plan: TripRoutePlanExport,
  locale?: PdfExportLocale,
  mapEl?: HTMLElement | null
): Promise<void> {
  const appLocale = pdfLocale(locale);
  const toastId = showToast.loading(tr("generatingExcel", appLocale));
  try {
    const { Workbook } = await getExcelJs();
    const wb = new Workbook();
    const routeSheet = wb.addWorksheet(tr("route", appLocale).slice(0, 31) || "Route");
    routeSheet.addRows([
      [tr("trip", appLocale), plan.tripName],
      ...(plan.dateRange ? [[tr("dates", appLocale), plan.dateRange]] : []),
      [],
      [tr("day", appLocale), tr("time", appLocale), tr("name", appLocale), tr("description", appLocale), tr("transport", appLocale), tr("duration", appLocale), tr("distance", appLocale)],
      ...plan.stops.map((stop, index) => {
        const leg = plan.legs[index];
        return [
          stop.day,
          stop.time,
          stop.name,
          stop.description,
          leg ? tripLegModeLabel(leg.mode, appLocale) : "",
          leg?.duration ?? "",
          leg?.distance ?? "",
        ];
      }),
    ]);
    [8, 12, 30, 48, 16, 16, 16].forEach((width, index) => { routeSheet.getColumn(index + 1).width = width; });

    const mapImageDataUrl = await captureMapImage(mapEl);
    if (mapImageDataUrl) {
      const mapSheet = wb.addWorksheet(tr("routeMap", appLocale).slice(0, 31) || "Map");
      const imageId = wb.addImage({ base64: mapImageDataUrl, extension: "png" });
      mapSheet.addImage(imageId, {
        tl: { col: 0, row: 0 },
        ext: { width: 960, height: 540 },
      });
      mapSheet.getColumn(1).width = 130;
      for (let row = 1; row <= 28; row += 1) mapSheet.getRow(row).height = 15;
    }

    if (plan.participantTotals?.length) {
      const budgetSheet = wb.addWorksheet(tr("budget", appLocale).slice(0, 31) || "Budget");
      budgetSheet.addRows([
        [tr("participant", appLocale), tr("cost", appLocale), tr("currency", appLocale)],
        ...plan.participantTotals.map((participant) => [participant.name, participant.amount, plan.currency ?? "BYN"]),
        [],
        [tr("total", appLocale), plan.totalSpent ?? plan.participantTotals.reduce((sum, participant) => sum + participant.amount, 0), plan.currency ?? "BYN"],
      ]);
      [32, 18, 12].forEach((width, index) => { budgetSheet.getColumn(index + 1).width = width; });
    }

    await downloadXlsxWorkbook(wb, `${localizedFilenamePart(plan.tripName, tr("route", appLocale))}_${tr("routeFilename", appLocale)}.xlsx`);
    showToast.dismiss(toastId);
    showToast.success(tr("excelDownloaded", appLocale));
  } catch (error) {
    console.error("Trip Excel export error:", error);
    showToast.dismiss(toastId);
    showToast.error(tr("fileCreateError", appLocale));
  }
}

export async function exportActivitiesToExcel(
  activities: ActivityExportItem[],
  tripName: string
): Promise<void> {
  const locale = pdfLocale();
  const toastId = showToast.loading(tr("generatingExcel", locale));
  try {
    const { Workbook } = await getExcelJs();

    const wsData: (string | number)[][] = [
      ["Поездка", tripName || "Активности"],
      [],
      ["Название", "Категория", "Город", "Время", "Стоимость (BYN)"],
      ...activities.map(a => [a.name, a.category, a.city ?? "-", a.duration ?? "-", a.price]),
      [],
      ["Итого", "", "", "", activities.reduce((s, a) => s + a.price, 0)],
    ];

    const wb = new Workbook();
    const ws = wb.addWorksheet("Aktivnosti");
    ws.addRows(wsData);
    [30, 14, 16, 12, 14].forEach((width, index) => { ws.getColumn(index + 1).width = width; });
    await downloadXlsxWorkbook(wb, `${(tripName || "aktivnosti").replace(/\s+/g, "_")}.xlsx`);

    showToast.dismiss(toastId);
    showToast.success(tr("excelDownloaded", locale));
  } catch (error) {
    console.error("Excel export error:", error);
    showToast.dismiss(toastId);
    showToast.error(tr("fileCreateError", locale));
  }
}

// ── Share link ────────────────────────────────────────────────────────────────

export function generateShareLink(token: string): string {
  return buildTripJoinLink(token);
}

/** Preserve the server-issued token/host and add only the viewer's language prefix. */
function localizeGeneratedShareUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return value;
    const path = url.pathname;
    if (!/^\/(?:(?:ru|be|en|zh)\/)?(?:join|shared-trip)(?:\/|$)/.test(path)) return value;
    const selectedLocale = typeof window !== "undefined"
      ? getLocaleFromPath(window.location.pathname) ?? readStoredLocale() ?? DEFAULT_LOCALE
      : DEFAULT_LOCALE;
    url.pathname = withLocale(path, selectedLocale);
    return url.toString();
  } catch {
    return value;
  }
}

/** Invitation credential: grants access only through the group invite lifecycle. */
export async function requestInviteShareLink(tripId: string): Promise<string> {
  const result = await api.post<{ url: string }>(`/trips/${tripId}/invite-link`, {});
  return localizeGeneratedShareUrl(result.url);
}

/** Public read-only route snapshot. It never grants membership or edit rights. */
export async function requestReadonlyShareLink(tripId: string): Promise<string> {
  const result = await api.post<{ url: string }>(`/trips/${tripId}/share-link`, {});
  return localizeGeneratedShareUrl(result.url);
}

export async function copyShareLink(tripId: string): Promise<void> {
  try {
    const link = await requestReadonlyShareLink(tripId);
    await copyTextToClipboard(link);
    showToast.success(tr("routeLinkCopied"));
  } catch {
    showToast.error(tr("linkCopyError"));
  }
}

export async function shareRoute(route: TravelRoute, tripId?: string): Promise<void> {
  const budgetText = route.budget ? tr("shareRouteBudget", undefined, { budget: route.budget.total }) : "";
  const text = tr("shareRouteText", undefined, {
    destination: route.destination,
    duration: route.totalDuration,
    budget: budgetText,
  });
  const url = tripId ? await requestReadonlyShareLink(tripId) : (typeof window !== "undefined" ? window.location.href : "");

  if (navigator.share) {
    try {
      await navigator.share({ title: tr("shareRouteTitle", undefined, { destination: route.destination }), text, url });
      return;
    } catch {
      // User cancellation or unsupported payload: fall back to clipboard.
    }
  }

  const shareText = url ? `${text}\n${url}` : text;
  try {
    await copyTextToClipboard(shareText);
    showToast.success(tr("routeLinkCopied"));
  } catch {
    showToast.error(tr("copyError"));
  }
}

