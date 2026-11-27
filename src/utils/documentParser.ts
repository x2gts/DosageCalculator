import * as XLSX from 'xlsx';
import type { CurrencyCode, PriceItem } from '../types';

export interface ParsedPrice {
  amount: number;
  currency: CurrencyCode | null;
}

export interface ExtractedMedicalSpecs {
  totalMg?: number;
  vialVolumeMl?: number;
  concentrationMgPerMl?: number;
  packCount: number;
}

export interface SheetColumnMapping {
  nameCol: number;
  priceCol: number;
  strengthCol: number; // -1 if none
  volumeCol: number; // -1 if none
  supplierCol: number; // -1 if none
}

export interface ParsedSheet {
  sheetName: string;
  headers: string[];
  rows: string[][];
  hasHeaderRow: boolean;
  suggestedMapping: SheetColumnMapping;
}

export interface SpreadsheetParseResult {
  fileName: string;
  sheets: ParsedSheet[];
}

export interface PdfLine {
  page: number;
  text: string;
}

export interface PdfParseResult {
  fileName: string;
  pageCount: number;
  rawLines: PdfLine[];
  extractedItems: PriceItem[];
}

/**
 * Extracts a numeric price and detected currency (USD or GBP) from a cell or text snippet.
 */
export function parsePriceWithCurrency(
  raw: string | number | null | undefined
): ParsedPrice | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? { amount: raw, currency: null } : null;
  }
  if (!raw) return null;
  const text = String(raw).trim();
  if (!text) return null;

  // Explicit £ or GBP match
  const gbpPrefix = text.match(/(?:£|GBP\s*)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i);
  if (gbpPrefix) {
    const val = parseFloat(gbpPrefix[1].replace(/,/g, ''));
    return Number.isFinite(val) && val > 0 ? { amount: val, currency: 'GBP' } : null;
  }
  const gbpSuffix = text.match(/(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*GBP\b/i);
  if (gbpSuffix) {
    const val = parseFloat(gbpSuffix[1].replace(/,/g, ''));
    return Number.isFinite(val) && val > 0 ? { amount: val, currency: 'GBP' } : null;
  }

  // Explicit $, US$, or USD match
  const usdPrefix = text.match(
    /(?:US\$\s*|\$\s*|USD\s*)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i
  );
  if (usdPrefix) {
    const val = parseFloat(usdPrefix[1].replace(/,/g, ''));
    return Number.isFinite(val) && val > 0 ? { amount: val, currency: 'USD' } : null;
  }
  const usdSuffix = text.match(/(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*USD\b/i);
  if (usdSuffix) {
    const val = parseFloat(usdSuffix[1].replace(/,/g, ''));
    return Number.isFinite(val) && val > 0 ? { amount: val, currency: 'USD' } : null;
  }

  // Plain numeric value (e.g. from a dedicated spreadsheet price column without symbol)
  const cleaned = text.replace(/[,\s]/g, '');
  if (/^\d+(?:\.\d{1,4})?$/.test(cleaned)) {
    const val = parseFloat(cleaned);
    return Number.isFinite(val) && val > 0 ? { amount: val, currency: null } : null;
  }

  return null;
}

/**
 * Extracts a numeric price from a cell or text snippet (currency-agnostic helper).
 */
export function parsePriceGbp(raw: string | number | null | undefined): number | null {
  return parsePriceWithCurrency(raw)?.amount ?? null;
}

function detectCurrencyHint(text: string): CurrencyCode | null {
  if (/(?:\$|usd\b|dollar)/i.test(text)) return 'USD';
  if (/(?:£|gbp\b|pound)/i.test(text)) return 'GBP';
  return null;
}

function rowLooksLikeData(row: string[]): boolean {
  // If a row already contains a currency price ($15, £20) or dosage unit (250mg, 5mg/mL), it's data, not headers
  return row.some((cell) => {
    const trimmed = cell.trim();
    if (!trimmed) return false;
    if (/^(?:US)?[$£]\s*\d+(?:,\d{3})*(?:\.\d{1,2})?$/i.test(trimmed)) return true;
    if (/^\d+(?:\.\d+)?\s*(?:mg|mcg|ml|iu|mg\/ml)\b/i.test(trimmed)) return true;
    return false;
  });
}

/**
 * Extracts concentration (mg/mL), total mg, volume (mL), and pack count from medication text.
 */
export function extractMedicalSpecsFromText(text: string): ExtractedMedicalSpecs {
  let concentrationMgPerMl: number | undefined;
  let totalMg: number | undefined;
  let vialVolumeMl: number | undefined;
  let packCount = 1;

  // 1. Concentration: e.g. "5 mg/mL", "2.5mg/ml", "10 mg per ml"
  const concMatch = text.match(/(\d+(?:\.\d+)?)\s*mg\s*(?:\/|per)\s*(\d*(?:\.\d+)?)?\s*ml\b/i);
  if (concMatch) {
    const numMg = parseFloat(concMatch[1]);
    const denomMl = concMatch[2] ? parseFloat(concMatch[2]) : 1;
    if (Number.isFinite(numMg) && Number.isFinite(denomMl) && denomMl > 0) {
      concentrationMgPerMl = numMg / denomMl;
    }
  }

  // 2. Remove concentration substring before searching for standalone total mg
  const textWithoutConc = concMatch ? text.replace(concMatch[0], ' ') : text;

  const mgMatch = textWithoutConc.match(/(\d+(?:\.\d+)?)\s*mg\b/i);
  if (mgMatch) {
    const val = parseFloat(mgMatch[1]);
    if (Number.isFinite(val) && val > 0) totalMg = val;
  }

  // 3. Volume in mL: e.g. "2 mL", "3ml", "10 ml"
  const mlMatch = textWithoutConc.match(/(\d+(?:\.\d+)?)\s*ml\b/i);
  if (mlMatch) {
    const val = parseFloat(mlMatch[1]);
    if (Number.isFinite(val) && val > 0) vialVolumeMl = val;
  }

  // 4. Pack count: e.g. "x 4", "4 vials", "pack of 3", "3x"
  const packMatch =
    text.match(/(?:pack\s*of|box\s*of|qty[:\s]*)\s*(\d+)\b/i) ??
    text.match(/\b(\d+)\s*(?:vials?|pens?|cartridges?|packs?)\b/i) ??
    text.match(/(?:x|\*)\s*(\d+)\b/i);
  if (packMatch) {
    const val = parseInt(packMatch[1], 10);
    if (Number.isFinite(val) && val >= 1 && val <= 100) {
      packCount = val;
    }
  }

  // Cross-derive missing values when two of the three are known
  if (totalMg && vialVolumeMl && !concentrationMgPerMl) {
    concentrationMgPerMl = Number((totalMg / vialVolumeMl).toFixed(4));
  } else if (concentrationMgPerMl && vialVolumeMl && !totalMg) {
    totalMg = Number((concentrationMgPerMl * vialVolumeMl).toFixed(4));
  } else if (totalMg && concentrationMgPerMl && !vialVolumeMl) {
    vialVolumeMl = Number((totalMg / concentrationMgPerMl).toFixed(4));
  }

  return { totalMg, vialVolumeMl, concentrationMgPerMl, packCount };
}

function guessColumns(headers: string[], rows: string[][]): SheetColumnMapping {
  const lower = headers.map((h) => h.toLowerCase());

  let nameCol = lower.findIndex((h) =>
    /(name|product|med|drug|item|description|vial|title|treatment)/i.test(h)
  );
  let priceCol = lower.findIndex((h) =>
    /(price|cost|gbp|usd|£|\$|amount|rate|fee|total)/i.test(h)
  );
  let strengthCol = lower.findIndex((h) =>
    /(strength|mg|conc|dose|potency|size|spec)/i.test(h)
  );
  const volumeCol = lower.findIndex((h) => /(volume|ml|liquid)/i.test(h));
  const supplierCol = lower.findIndex((h) =>
    /(supplier|pharmacy|vendor|clinic|source|brand|shop)/i.test(h)
  );

  // Fallback heuristics from sample rows (also works cleanly for headerless tables)
  if (priceCol === -1) {
    for (let col = 0; col < headers.length; col++) {
      const sample = rows.slice(0, 15).map((r) => r[col] ?? '').filter(Boolean);
      if (sample.length === 0) continue;
      const currencyHits = sample.filter((cell) => /[£$]|gbp|usd/i.test(cell)).length;
      const priceHits = sample.filter((cell) => parsePriceWithCurrency(cell) !== null).length;
      if (
        currencyHits > 0 ||
        (priceHits >= Math.max(1, Math.floor(sample.length / 2)) && col !== nameCol)
      ) {
        priceCol = col;
        if (currencyHits > 0) break;
      }
    }
  }

  if (strengthCol === -1) {
    for (let col = 0; col < headers.length; col++) {
      if (col === nameCol || col === priceCol) continue;
      const sample = rows.slice(0, 15).map((r) => r[col] ?? '').filter(Boolean);
      if (sample.length === 0) continue;
      const mgHits = sample.filter((cell) => /^\d+(?:\.\d+)?\s*(?:mg|mcg)\b/i.test(cell)).length;
      if (mgHits >= Math.max(1, Math.floor(sample.length / 2))) {
        strengthCol = col;
        break;
      }
    }
  }

  if (nameCol === -1) {
    nameCol = headers.findIndex((_, idx) => idx !== priceCol && idx !== strengthCol);
    if (nameCol === -1) nameCol = 0;
  }
  if (priceCol === -1) {
    priceCol = headers.length > 1 ? 1 : 0;
  }

  return {
    nameCol,
    priceCol,
    strengthCol,
    volumeCol,
    supplierCol,
  };
}

/**
 * Parses an Excel (.xlsx, .xls) or CSV ArrayBuffer into structured sheet previews.
 */
export function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string
): SpreadsheetParseResult {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheets: ParsedSheet[] = [];

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;

    const rawMatrix = XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(ws, {
      header: 1,
      defval: '',
      raw: false,
    });

    const nonEmptyRows = rawMatrix
      .map((row) => row.map((cell) => String(cell ?? '').trim()))
      .filter((row) => row.some((cell) => cell.length > 0));

    if (nonEmptyRows.length === 0) continue;

    // Pick the first substantive row (one with >= 2 filled columns)
    let firstRowIdx = 0;
    for (let i = 0; i < Math.min(8, nonEmptyRows.length); i++) {
      const filled = nonEmptyRows[i].filter((c) => c.length > 0).length;
      if (filled >= 2) {
        firstRowIdx = i;
        break;
      }
    }

    const colCount = Math.max(...nonEmptyRows.map((r) => r.length));
    const candidateHeaderRow = nonEmptyRows[firstRowIdx];
    const hasHeaderRow = nonEmptyRows.length > firstRowIdx + 1 && !rowLooksLikeData(candidateHeaderRow);

    let effectiveHeaders: string[];
    let effectiveRows: string[][];

    if (hasHeaderRow) {
      effectiveHeaders = Array.from({ length: colCount }, (_, idx) =>
        candidateHeaderRow[idx] && candidateHeaderRow[idx].length > 0
          ? candidateHeaderRow[idx]
          : `Column ${idx + 1}`
      );
      effectiveRows = nonEmptyRows
        .slice(firstRowIdx + 1)
        .map((row) => Array.from({ length: colCount }, (_, idx) => row[idx] ?? ''));
    } else {
      // Headerless table: keep the first row as data so no item is lost, and show sample value in label
      effectiveRows = nonEmptyRows
        .slice(firstRowIdx)
        .map((row) => Array.from({ length: colCount }, (_, idx) => row[idx] ?? ''));
      effectiveHeaders = Array.from({ length: colCount }, (_, idx) => {
        const sample = effectiveRows.find((r) => r[idx]?.trim())?.[idx]?.trim();
        if (!sample) return `Column ${idx + 1}`;
        const shortSample = sample.length > 18 ? `${sample.slice(0, 18)}…` : sample;
        return `Column ${idx + 1} (${shortSample})`;
      });
    }

    sheets.push({
      sheetName,
      headers: effectiveHeaders,
      rows: effectiveRows,
      hasHeaderRow,
      suggestedMapping: guessColumns(effectiveHeaders, effectiveRows),
    });
  }

  return { fileName, sheets };
}

/**
 * Extracts PriceItems from a parsed sheet using the selected column mapping.
 */
export function extractItemsFromSheet(
  sheet: ParsedSheet,
  mapping: SheetColumnMapping,
  fileName: string
): PriceItem[] {
  const items: PriceItem[] = [];

  // Check column header + column values for a fallback currency hint (e.g. if some cells lack $ or £)
  const headerCurrencyHint = detectCurrencyHint(sheet.headers[mapping.priceCol] ?? '');
  let columnFallbackCurrency: CurrencyCode = headerCurrencyHint ?? 'GBP';
  if (!headerCurrencyHint) {
    let usdCount = 0;
    let gbpCount = 0;
    for (const row of sheet.rows.slice(0, 30)) {
      const parsed = parsePriceWithCurrency(row[mapping.priceCol]);
      if (parsed?.currency === 'USD') usdCount++;
      else if (parsed?.currency === 'GBP') gbpCount++;
    }
    if (usdCount > gbpCount) columnFallbackCurrency = 'USD';
  }

  sheet.rows.forEach((row, index) => {
    const rawName = (row[mapping.nameCol] ?? '').trim();
    const rawPrice = (row[mapping.priceCol] ?? '').trim();
    const parsedPrice = parsePriceWithCurrency(rawPrice);

    if (!rawName || parsedPrice === null) return;

    const currency: CurrencyCode = parsedPrice.currency ?? columnFallbackCurrency;
    const strengthText =
      mapping.strengthCol >= 0 ? (row[mapping.strengthCol] ?? '').trim() : '';
    const volumeText =
      mapping.volumeCol >= 0 ? (row[mapping.volumeCol] ?? '').trim() : '';
    const supplierText =
      mapping.supplierCol >= 0 ? (row[mapping.supplierCol] ?? '').trim() : '';

    const combinedForSpecs = [rawName, strengthText, volumeText].filter(Boolean).join(' ');
    const specs = extractMedicalSpecsFromText(combinedForSpecs);

    // If strength column is just a bare number, interpret as total mg
    if (!specs.totalMg && strengthText && /^\d+(?:\.\d+)?$/.test(strengthText)) {
      specs.totalMg = parseFloat(strengthText);
    }
    // If volume column is just a bare number, interpret as mL
    if (!specs.vialVolumeMl && volumeText && /^\d+(?:\.\d+)?$/.test(volumeText)) {
      specs.vialVolumeMl = parseFloat(volumeText);
    }
    if (specs.totalMg && specs.vialVolumeMl && !specs.concentrationMgPerMl) {
      specs.concentrationMgPerMl = Number((specs.totalMg / specs.vialVolumeMl).toFixed(4));
    }

    items.push({
      id: `excel-${sheet.sheetName.replace(/\W+/g, '') || 's'}-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      name: strengthText && !rawName.toLowerCase().includes(strengthText.toLowerCase())
        ? `${rawName} (${strengthText})`
        : rawName,
      priceGbp: parsedPrice.amount,
      currency,
      totalMg: specs.totalMg,
      vialVolumeMl: specs.vialVolumeMl,
      concentrationMgPerMl: specs.concentrationMgPerMl,
      packCount: specs.packCount,
      supplier: supplierText || undefined,
      sourceFile: sheet.sheetName ? `${fileName} · ${sheet.sheetName}` : fileName,
    });
  });

  return items;
}

/**
 * Extracts price items from reconstructed PDF text lines (supports both GBP £ and USD $).
 * Exported separately so it can be thoroughly unit-tested without a browser canvas.
 */
export function extractItemsFromPdfLines(lines: PdfLine[], fileName: string): PriceItem[] {
  const items: PriceItem[] = [];
  const ignorePattern = /^(sub\s*total|total|vat|delivery|shipping|postage|discount|page\s+\d+|date|invoice|order\s*#)/i;

  lines.forEach((line, idx) => {
    const text = line.text.replace(/\s+/g, ' ').trim();
    if (text.length < 4) return;
    if (ignorePattern.test(text)) return;

    // 1. Match explicit £ / GBP or $ / US$ / USD currency price
    const gbpMatch = text.match(
      /(?:£|GBP\s*)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i
    );
    const usdMatch = !gbpMatch
      ? text.match(/(?:US\$\s*|\$\s*|USD\s*)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i)
      : null;

    // 2. Or trailing decimal amount in a table row (e.g. "Vial 10mg 2mL | 89.50")
    const trailingDecimalMatch =
      !gbpMatch && !usdMatch
        ? text.match(/(?:\|\s*|\s{2,})(\d{1,4}\.\d{2})\s*$/)
        : null;

    const match = gbpMatch ?? usdMatch ?? trailingDecimalMatch;
    if (!match) return;

    const currency: CurrencyCode = usdMatch ? 'USD' : 'GBP';
    const amount = parseFloat(match[1].replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return;

    // Derive item name by removing the matched price token and trailing separators
    const beforePrice = text
      .slice(0, match.index ?? text.length)
      .replace(/[|\-–—:]+\s*$/, '')
      .replace(/\|/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const afterPrice = text
      .slice((match.index ?? 0) + match[0].length)
      .replace(/^[|\-–—:\s]+/, '')
      .replace(/\|/g, ' ')
      .trim();

    const itemName = beforePrice.length >= 2 ? beforePrice : afterPrice;
    if (!itemName || itemName.length < 2 || /^\d+$/.test(itemName)) return;
    if (ignorePattern.test(itemName)) return;

    const specs = extractMedicalSpecsFromText(text);

    items.push({
      id: `pdf-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name: itemName,
      priceGbp: amount,
      currency,
      totalMg: specs.totalMg,
      vialVolumeMl: specs.vialVolumeMl,
      concentrationMgPerMl: specs.concentrationMgPerMl,
      packCount: specs.packCount,
      sourceFile: `${fileName} (p.${line.page})`,
    });
  });

  return items;
}

/**
 * Parses a PDF file buffer in the browser using PDF.js, preserving visual table rows via Y-coordinates.
 */
export async function parsePdfBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<PdfParseResult> {
  const pdfjsLib = await import('pdfjs-dist');
  // Load worker in-bundle via globalThis.pdfjsWorker so PDFs work offline even from file:// CareDose.html
  if (typeof globalThis !== 'undefined' && !(globalThis as Record<string, unknown>).pdfjsWorker) {
    const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs');
    (globalThis as Record<string, unknown>).pdfjsWorker = workerModule;
  }
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const rawLines: PdfLine[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    interface PositionedSpan {
      str: string;
      x: number;
      y: number;
      width: number;
    }

    const spans: PositionedSpan[] = [];
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const text = item.str.trim();
      if (!text) continue;
      const transform = item.transform as number[];
      spans.push({
        str: text,
        x: transform[4] ?? 0,
        y: transform[5] ?? 0,
        width: item.width ?? 0,
      });
    }

    // Group spans into horizontal lines using Y tolerance (PDF origin is bottom-left, so sort Y desc)
    spans.sort((a, b) => b.y - a.y || a.x - b.x);
    const rowBuckets: PositionedSpan[][] = [];

    for (const span of spans) {
      const existingRow = rowBuckets.find(
        (bucket) => Math.abs(bucket[0].y - span.y) <= 4
      );
      if (existingRow) {
        existingRow.push(span);
      } else {
        rowBuckets.push([span]);
      }
    }

    for (const bucket of rowBuckets) {
      bucket.sort((a, b) => a.x - b.x);
      let lineText = '';
      for (let i = 0; i < bucket.length; i++) {
        const curr = bucket[i];
        if (i > 0) {
          const prev = bucket[i - 1];
          const gap = curr.x - (prev.x + prev.width);
          lineText += gap > 18 ? ' | ' : ' ';
        }
        lineText += curr.str;
      }
      const cleaned = lineText.trim();
      if (cleaned) {
        rawLines.push({ page: pageNum, text: cleaned });
      }
    }
  }

  const extractedItems = extractItemsFromPdfLines(rawLines, fileName);

  return {
    fileName,
    pageCount: pdf.numPages,
    rawLines,
    extractedItems,
  };
}

/**
 * Generates and triggers download of a sample UK pharmacy Excel (.xlsx) price list
 * so the user can test uploading immediately or use it as a template.
 */
export function downloadSampleExcelFile(): void {
  const sampleRows = [
    {
      Medication: 'Diabetes Vial 5 mg (2.5 mg/mL)',
      'Strength (mg)': '5 mg',
      'Volume (mL)': '2 mL',
      'Price (GBP)': '£58.00',
      Supplier: 'High Street Pharmacy UK',
    },
    {
      Medication: 'Diabetes Vial 10 mg (5 mg/mL)',
      'Strength (mg)': '10 mg',
      'Volume (mL)': '2 mL',
      'Price (GBP)': '£89.50',
      Supplier: 'High Street Pharmacy UK',
    },
    {
      Medication: 'Diabetes Vial 15 mg (5 mg/mL)',
      'Strength (mg)': '15 mg',
      'Volume (mL)': '3 mL',
      'Price (GBP)': '£124.00',
      Supplier: 'Direct Clinic UK',
    },
    {
      Medication: 'Diabetes Vial 20 mg (10 mg/mL)',
      'Strength (mg)': '20 mg',
      'Volume (mL)': '2 mL',
      'Price (GBP)': '£155.00',
      Supplier: 'Direct Clinic UK',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pharmacy Prices');
  XLSX.writeFile(wb, 'sample-diabetes-price-list.xlsx');
}
