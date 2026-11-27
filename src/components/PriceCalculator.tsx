import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Plus,
  PoundSterling,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CurrencyCode, DosingSchedule, PriceItem } from '../types';
import {
  calculatePricing,
  formatCurrency,
  formatGbp,
  formatNumber,
  getDaysBetweenDoses,
} from '../utils/calculations';
import {
  downloadSampleExcelFile,
  extractItemsFromSheet,
  extractMedicalSpecsFromText,
  parsePdfBuffer,
  parsePriceWithCurrency,
  parseSpreadsheetBuffer,
  type PdfParseResult,
  type SheetColumnMapping,
  type SpreadsheetParseResult,
} from '../utils/documentParser';
import {
  loadUsdToGbpRate,
  SAMPLE_PRICE_ITEMS,
  saveUsdToGbpRate,
} from '../utils/storage';
import {
  deleteDocumentRecord,
  loadSavedDocuments,
  saveDocumentRecord,
  type SavedDocumentRecord,
} from '../utils/spreadsheetStore';

interface PriceCalculatorProps {
  priceItems: PriceItem[];
  onAddPriceItems: (items: PriceItem[]) => void;
  onUpdatePriceItem: (item: PriceItem) => void;
  onBulkUpdatePriceItems: (updater: (items: PriceItem[]) => PriceItem[]) => void;
  onDeletePriceItem: (id: string) => void;
  onUseInDosageCalculator: (item: PriceItem, effectivePriceGbp: number) => void;
}

const SCHEDULE_OPTIONS: Array<{ value: DosingSchedule; label: string }> = [
  { value: 'daily', label: 'Once Daily' },
  { value: 'twice-daily', label: 'Twice Daily' },
  { value: 'every-2-days', label: 'Every 2 Days' },
  { value: 'every-3-days', label: 'Every 3 Days' },
  { value: 'weekly', label: 'Once Weekly' },
  { value: 'custom', label: 'Custom Days' },
];

export function PriceCalculator({
  priceItems,
  onAddPriceItems,
  onUpdatePriceItem,
  onBulkUpdatePriceItems,
  onDeletePriceItem,
  onUseInDosageCalculator,
}: PriceCalculatorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Upload & parsing states
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);

  // Spreadsheet import review state (supports selecting multiple sheets & uploading multiple files)
  const [spreadsheetPreview, setSpreadsheetPreview] =
    useState<SpreadsheetParseResult | null>(null);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [savedDocs, setSavedDocs] = useState<SavedDocumentRecord[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [includedSheetIndices, setIncludedSheetIndices] = useState<Set<number>>(new Set());
  const [sheetMappings, setSheetMappings] = useState<Record<number, SheetColumnMapping>>({});
  const [excludedRowKeys, setExcludedRowKeys] = useState<Set<string>>(new Set());
  const [sheetPreviewMode, setSheetPreviewMode] = useState<'active' | 'all-selected'>('active');

  // Load remembered spreadsheets & PDFs from browser storage on mount
  useEffect(() => {
    void loadSavedDocuments().then(setSavedDocs);
  }, []);

  // PDF import review state
  const [pdfPreview, setPdfPreview] = useState<PdfParseResult | null>(null);
  const [pdfSelectedIds, setPdfSelectedIds] = useState<Set<string>>(new Set());
  const [showRawPdfLines, setShowRawPdfLines] = useState(false);

  // USD -> GBP conversion rate (user editable, saved locally)
  const [usdToGbpRateInput, setUsdToGbpRateInput] = useState<string>(() =>
    String(loadUsdToGbpRate())
  );
  const usdToGbpRate = useMemo(() => {
    const parsed = parseFloat(usdToGbpRateInput);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0.79;
  }, [usdToGbpRateInput]);

  const handleUsdRateChange = (val: string) => {
    setUsdToGbpRateInput(val);
    const parsed = parseFloat(val);
    if (Number.isFinite(parsed) && parsed > 0) {
      saveUsdToGbpRate(parsed);
    }
  };

  // Active Calculator inputs (supports GBP or USD with 1-click conversion)
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [calcName, setCalcName] = useState<string>('Custom Vial');
  const [showProductSuggestions, setShowProductSuggestions] = useState(false);
  const [calcPrice, setCalcPrice] = useState<string>('89.50');
  const [calcCurrency, setCalcCurrency] = useState<CurrencyCode>('GBP');
  const [calcTotalMg, setCalcTotalMg] = useState<string>('10');
  const [calcPackCount, setCalcPackCount] = useState<string>('1');
  const [calcDoseMg, setCalcDoseMg] = useState<string>('2.5');
  const [schedule, setSchedule] = useState<DosingSchedule>('weekly');
  const [customDays, setCustomDays] = useState<string>('7');

  // Manual quick-add form toggle
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualCurrency, setManualCurrency] = useState<CurrencyCode>('GBP');
  const [manualMg, setManualMg] = useState('');
  const [manualMl, setManualMl] = useState('');
  const [manualSupplier, setManualSupplier] = useState('');

  // Collapsible + searchable + paginated Saved Price List controls (great for 300+ items)
  const [isPriceListOpen, setIsPriceListOpen] = useState<boolean>(
    () => priceItems.length <= 20
  );
  const [priceListSearch, setPriceListSearch] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const [visibleRowLimit, setVisibleRowLimit] = useState(25);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const daysBetween = getDaysBetweenDoses(schedule, parseFloat(customDays));

  const calcResult = useMemo(
    () =>
      calculatePricing({
        priceGbp: parseFloat(calcPrice),
        totalMgPerUnit: parseFloat(calcTotalMg),
        packCount: parseFloat(calcPackCount) || 1,
        doseMg: parseFloat(calcDoseMg),
        daysBetweenDoses: daysBetween,
      }),
    [calcPrice, calcTotalMg, calcPackCount, calcDoseMg, daysBetween]
  );

  // Compute comparison metrics for every saved price item (normalized to GBP for fair Best-Value ranking)
  const comparedItems = useMemo(() => {
    const parsedDose = parseFloat(calcDoseMg);
    return priceItems.map((item) => {
      const currency: CurrencyCode = item.currency ?? 'GBP';
      const effectiveMg =
        item.totalMg ??
        (item.concentrationMgPerMl && item.vialVolumeMl
          ? item.concentrationMgPerMl * item.vialVolumeMl
          : 0);
      const effectivePriceGbp =
        currency === 'USD' ? item.priceGbp * usdToGbpRate : item.priceGbp;

      const nativePricing = calculatePricing({
        priceGbp: item.priceGbp,
        totalMgPerUnit: effectiveMg,
        packCount: item.packCount || 1,
        doseMg: parsedDose,
        daysBetweenDoses: daysBetween,
      });

      const gbpPricing =
        currency === 'GBP'
          ? nativePricing
          : calculatePricing({
              priceGbp: effectivePriceGbp,
              totalMgPerUnit: effectiveMg,
              packCount: item.packCount || 1,
              doseMg: parsedDose,
              daysBetweenDoses: daysBetween,
            });

      return { item, currency, effectiveMg, effectivePriceGbp, nativePricing, gbpPricing };
    });
  }, [priceItems, calcDoseMg, daysBetween, usdToGbpRate]);

  const usdItemCount = useMemo(
    () => priceItems.filter((i) => i.currency === 'USD').length,
    [priceItems]
  );

  const bestValueEntry = useMemo(() => {
    const valid = comparedItems.filter((c) => c.gbpPricing.valid);
    if (valid.length < 2) return null;
    valid.sort((a, b) => a.gbpPricing.costPerMgGbp - b.gbpPricing.costPerMgGbp);
    return valid[0];
  }, [comparedItems]);

  const bestValueId = bestValueEntry?.item.id ?? null;

  const filteredComparedItems = useMemo(() => {
    const q = priceListSearch.trim().toLowerCase();
    return comparedItems.filter(({ item, currency }) => {
      if (currencyFilter !== 'ALL' && currency !== currencyFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.supplier && item.supplier.toLowerCase().includes(q)) ||
        (item.sourceFile && item.sourceFile.toLowerCase().includes(q))
      );
    });
  }, [comparedItems, priceListSearch, currencyFilter]);

  const visibleComparedItems = useMemo(
    () => filteredComparedItems.slice(0, visibleRowLimit),
    [filteredComparedItems, visibleRowLimit]
  );

  const activeSheet = spreadsheetPreview?.sheets[activeSheetIdx] ?? null;
  const activeMapping =
    activeSheet !== null
      ? (sheetMappings[activeSheetIdx] ?? activeSheet.suggestedMapping)
      : null;

  // Extracted rows per sheet using each sheet's own column mapping
  const extractedBySheet = useMemo(() => {
    if (!spreadsheetPreview) return [] as Array<{ sheetIdx: number; sheetName: string; items: PriceItem[] }>;
    return spreadsheetPreview.sheets.map((sheet, sheetIdx) => {
      const mapping = sheetMappings[sheetIdx] ?? sheet.suggestedMapping;
      return {
        sheetIdx,
        sheetName: sheet.sheetName,
        items: extractItemsFromSheet(sheet, mapping, spreadsheetPreview.fileName),
      };
    });
  }, [spreadsheetPreview, sheetMappings]);

  // All selected (checked) rows across every included sheet
  const allSelectedSpreadsheetRows = useMemo(() => {
    const combined: Array<{ rowKey: string; sheetName: string; item: PriceItem }> = [];
    for (const group of extractedBySheet) {
      if (!includedSheetIndices.has(group.sheetIdx)) continue;
      group.items.forEach((item, rowIdx) => {
        const rowKey = `${group.sheetIdx}:${rowIdx}`;
        combined.push({ rowKey, sheetName: group.sheetName, item });
      });
    }
    return combined;
  }, [extractedBySheet, includedSheetIndices]);

  const activeSheetExtractedRows = useMemo(() => {
    const group = extractedBySheet[activeSheetIdx];
    if (!group) return [] as Array<{ rowKey: string; sheetName: string; item: PriceItem }>;
    return group.items.map((item, rowIdx) => ({
      rowKey: `${activeSheetIdx}:${rowIdx}`,
      sheetName: group.sheetName,
      item,
    }));
  }, [extractedBySheet, activeSheetIdx]);

  const displayedPreviewRows =
    sheetPreviewMode === 'all-selected' ? allSelectedSpreadsheetRows : activeSheetExtractedRows;

  const totalImportableSpreadsheetItems = useMemo(
    () =>
      allSelectedSpreadsheetRows.filter((entry) => !excludedRowKeys.has(entry.rowKey)),
    [allSelectedSpreadsheetRows, excludedRowKeys]
  );

  const handleFilesSelected = async (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    setParseError(null);
    setImportSuccessMsg(null);
    setSpreadsheetPreview(null);
    setPdfPreview(null);
    setIsParsing(true);

    try {
      const combinedSheets: SpreadsheetParseResult['sheets'] = [];
      const spreadsheetNames: string[] = [];
      const combinedPdfLines: PdfParseResult['rawLines'] = [];
      const combinedPdfItems: PriceItem[] = [];
      let combinedPdfPages = 0;
      const pdfNames: string[] = [];
      const unsupported: string[] = [];

      for (const file of fileArray) {
        const lowerName = file.name.toLowerCase();
        const buffer = await file.arrayBuffer();

        if (lowerName.endsWith('.pdf')) {
          const result = await parsePdfBuffer(buffer, file.name);
          pdfNames.push(file.name);
          combinedPdfPages += result.pageCount;
          combinedPdfLines.push(...result.rawLines);
          combinedPdfItems.push(...result.extractedItems);
        } else if (
          lowerName.endsWith('.xlsx') ||
          lowerName.endsWith('.xls') ||
          lowerName.endsWith('.csv') ||
          lowerName.endsWith('.tsv')
        ) {
          const result = parseSpreadsheetBuffer(buffer, file.name);
          spreadsheetNames.push(file.name);
          for (const sheet of result.sheets) {
            combinedSheets.push({
              ...sheet,
              sheetName:
                fileArray.length > 1 ? `${file.name} · ${sheet.sheetName}` : sheet.sheetName,
            });
          }
        } else {
          unsupported.push(file.name);
        }
      }

      if (unsupported.length > 0) {
        setParseError(
          `Unsupported file(s): ${unsupported.join(', ')}. Please upload Excel (.xlsx, .xls), CSV (.csv), or PDF (.pdf) files.`
        );
      }

      if (combinedSheets.length > 0) {
        const mergedLabel =
          spreadsheetNames.length === 1
            ? spreadsheetNames[0]
            : `${spreadsheetNames.length} spreadsheets`;
        const initialMappings: Record<number, SheetColumnMapping> = {};
        const autoIncluded = new Set<number>();

        combinedSheets.forEach((s, idx) => {
          initialMappings[idx] = s.suggestedMapping;
          const previewItems = extractItemsFromSheet(s, s.suggestedMapping, mergedLabel);
          if (previewItems.length > 0) {
            autoIncluded.add(idx);
          }
        });

        // If none auto-matched yet, still select all sheets so user can adjust columns immediately
        if (autoIncluded.size === 0) {
          combinedSheets.forEach((_, idx) => autoIncluded.add(idx));
        }

        const previewObj: SpreadsheetParseResult = {
          fileName: mergedLabel,
          sheets: combinedSheets,
        };
        const existingDoc = savedDocs.find(
          (d) => d.kind === 'spreadsheet' && d.fileName === mergedLabel
        );
        const docId = existingDoc?.id ?? `sheet-doc-${Date.now()}`;

        setSpreadsheetPreview(previewObj);
        setActiveDocId(docId);
        setActiveSheetIdx(0);
        setSheetMappings(initialMappings);
        setIncludedSheetIndices(autoIncluded);
        setExcludedRowKeys(new Set());
        setSheetPreviewMode(combinedSheets.length > 1 ? 'all-selected' : 'active');

        // Persist workbook in browser storage so it is remembered across visits
        const record: SavedDocumentRecord = {
          id: docId,
          kind: 'spreadsheet',
          fileName: mergedLabel,
          savedAt: new Date().toISOString(),
          preview: previewObj,
          includedSheetIndices: Array.from(autoIncluded),
          sheetMappings: initialMappings,
        };
        await saveDocumentRecord(record);
        setSavedDocs(await loadSavedDocuments());
      } else if (spreadsheetNames.length > 0) {
        setParseError('No readable rows were found in the uploaded spreadsheet(s).');
      }

      if (pdfNames.length > 0) {
        const pdfObj: PdfParseResult = {
          fileName: pdfNames.length === 1 ? pdfNames[0] : `${pdfNames.length} PDF files`,
          pageCount: combinedPdfPages,
          rawLines: combinedPdfLines,
          extractedItems: combinedPdfItems,
        };
        setPdfPreview(pdfObj);
        setPdfSelectedIds(new Set(combinedPdfItems.map((i) => i.id)));
        setShowRawPdfLines(combinedPdfItems.length === 0);

        const existingPdf = savedDocs.find(
          (d) => d.kind === 'pdf' && d.fileName === pdfObj.fileName
        );
        await saveDocumentRecord({
          id: existingPdf?.id ?? `pdf-doc-${Date.now()}`,
          kind: 'pdf',
          fileName: pdfObj.fileName,
          savedAt: new Date().toISOString(),
          preview: pdfObj,
        });
        setSavedDocs(await loadSavedDocuments());
      }
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Could not read file: ${err.message}`
          : 'Could not read that file. Please check that it is not password-protected.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  // Keep remembered spreadsheet's selected sheets & mappings persisted as user tweaks them
  useEffect(() => {
    if (!spreadsheetPreview || !activeDocId) return;
    const record: SavedDocumentRecord = {
      id: activeDocId,
      kind: 'spreadsheet',
      fileName: spreadsheetPreview.fileName,
      savedAt: new Date().toISOString(),
      preview: spreadsheetPreview,
      includedSheetIndices: Array.from(includedSheetIndices),
      sheetMappings,
    };
    void saveDocumentRecord(record).then(() => loadSavedDocuments().then(setSavedDocs));
  }, [spreadsheetPreview, activeDocId, includedSheetIndices, sheetMappings]);

  const handleReopenSavedDocument = (doc: SavedDocumentRecord) => {
    setParseError(null);
    setImportSuccessMsg(null);
    if (doc.kind === 'spreadsheet') {
      setPdfPreview(null);
      setSpreadsheetPreview(doc.preview);
      setActiveDocId(doc.id);
      setActiveSheetIdx(0);
      setIncludedSheetIndices(new Set(doc.includedSheetIndices));
      setSheetMappings(doc.sheetMappings);
      setExcludedRowKeys(new Set());
      setSheetPreviewMode(doc.preview.sheets.length > 1 ? 'all-selected' : 'active');
    } else {
      setSpreadsheetPreview(null);
      setActiveDocId(null);
      setPdfPreview(doc.preview);
      setPdfSelectedIds(new Set(doc.preview.extractedItems.map((i) => i.id)));
      setShowRawPdfLines(doc.preview.extractedItems.length === 0);
    }
  };

  const handleDeleteSavedDocument = async (id: string) => {
    await deleteDocumentRecord(id);
    if (activeDocId === id) {
      setActiveDocId(null);
    }
    setSavedDocs(await loadSavedDocuments());
  };

  // Autofill suggestions for "Selected Product" from saved price list & open spreadsheets
  const productAutofillSuggestions = useMemo(() => {
    const q = calcName.trim().toLowerCase();
    const pool: PriceItem[] = [...priceItems];
    // Also include currently open spreadsheet preview rows if not yet imported
    if (allSelectedSpreadsheetRows.length > 0 && pool.length === 0) {
      pool.push(...allSelectedSpreadsheetRows.map((r) => r.item));
    }
    if (!q) return pool.slice(0, 8);
    return pool
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.supplier && item.supplier.toLowerCase().includes(q)) ||
          (item.sourceFile && item.sourceFile.toLowerCase().includes(q))
      )
      .slice(0, 10);
  }, [calcName, priceItems, allSelectedSpreadsheetRows]);

  const handleToggleSheetIncluded = (idx: number) => {
    setIncludedSheetIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  const handleSelectAllSheets = () => {
    if (!spreadsheetPreview) return;
    setIncludedSheetIndices(new Set(spreadsheetPreview.sheets.map((_, idx) => idx)));
  };

  const handleClearSheetSelection = () => {
    setIncludedSheetIndices(new Set());
  };

  const handleUpdateActiveMapping = (updated: SheetColumnMapping) => {
    setSheetMappings((prev) => ({
      ...prev,
      [activeSheetIdx]: updated,
    }));
  };

  const handleApplyMappingToAllSelected = () => {
    if (!spreadsheetPreview || !activeMapping) return;
    setSheetMappings((prev) => {
      const next = { ...prev };
      includedSheetIndices.forEach((idx) => {
        const sheet = spreadsheetPreview.sheets[idx];
        if (!sheet) return;
        const maxCol = Math.max(0, sheet.headers.length - 1);
        next[idx] = {
          nameCol: Math.min(activeMapping.nameCol, maxCol),
          priceCol: Math.min(activeMapping.priceCol, maxCol),
          strengthCol:
            activeMapping.strengthCol >= 0
              ? Math.min(activeMapping.strengthCol, maxCol)
              : -1,
          volumeCol:
            activeMapping.volumeCol >= 0
              ? Math.min(activeMapping.volumeCol, maxCol)
              : -1,
          supplierCol:
            activeMapping.supplierCol >= 0
              ? Math.min(activeMapping.supplierCol, maxCol)
              : -1,
        };
      });
      return next;
    });
  };

  const handleConfirmSpreadsheetImport = () => {
    const selected = totalImportableSpreadsheetItems.map((entry) => entry.item);
    if (selected.length === 0) return;
    const sheetCount = includedSheetIndices.size;
    onAddPriceItems(selected);
    setSpreadsheetPreview(null);
    setImportSuccessMsg(
      `Imported ${selected.length} price item(s) from ${sheetCount} ${sheetCount === 1 ? 'sheet' : 'sheets'}!`
    );
    if (selected[0]) {
      handleSelectItemIntoCalculator(selected[0]);
    }
  };

  const handleConfirmPdfImport = () => {
    if (!pdfPreview) return;
    const selected = pdfPreview.extractedItems.filter((i) => pdfSelectedIds.has(i.id));
    if (selected.length === 0) return;
    onAddPriceItems(selected);
    setPdfPreview(null);
    setImportSuccessMsg(`Imported ${selected.length} price item(s) from PDF!`);
    if (selected[0]) {
      handleSelectItemIntoCalculator(selected[0]);
    }
  };

  const handleAddRawPdfLine = (lineText: string, page: number) => {
    const parsed = parsePriceWithCurrency(lineText);
    const specs = extractMedicalSpecsFromText(lineText);
    const detectedCurrency: CurrencyCode = parsed?.currency ?? 'GBP';
    const newItem: PriceItem = {
      id: `pdf-manual-${Date.now()}`,
      name: lineText.replace(/(?:US\$|\$|£)\s*\d+(?:,\d{3})*(?:\.\d{1,2})?/gi, '').trim() || lineText,
      priceGbp: parsed && parsed.amount > 0 ? parsed.amount : 50,
      currency: detectedCurrency,
      totalMg: specs.totalMg,
      vialVolumeMl: specs.vialVolumeMl,
      concentrationMgPerMl: specs.concentrationMgPerMl,
      packCount: specs.packCount,
      sourceFile: `${pdfPreview?.fileName ?? 'PDF'} (p.${page})`,
    };
    onAddPriceItems([newItem]);
    setImportSuccessMsg(
      `Added "${newItem.name}" (${detectedCurrency}) to your price list (you can adjust or convert below).`
    );
  };

  const handleSelectItemIntoCalculator = (item: PriceItem) => {
    setSelectedItemId(item.id);
    setCalcName(item.name);
    setCalcPrice(String(item.priceGbp));
    setCalcCurrency(item.currency ?? 'GBP');
    const effectiveMg =
      item.totalMg ??
      (item.concentrationMgPerMl && item.vialVolumeMl
        ? item.concentrationMgPerMl * item.vialVolumeMl
        : undefined);
    if (effectiveMg) setCalcTotalMg(String(effectiveMg));
    setCalcPackCount(String(item.packCount || 1));
  };

  const handleConvertItemToGbp = (item: PriceItem) => {
    if ((item.currency ?? 'GBP') !== 'USD') return;
    const convertedGbp = Number((item.priceGbp * usdToGbpRate).toFixed(2));
    const updated: PriceItem = {
      ...item,
      priceGbp: convertedGbp,
      currency: 'GBP',
      originalUsdPrice: item.originalUsdPrice ?? item.priceGbp,
    };
    onUpdatePriceItem(updated);
    if (selectedItemId === item.id) {
      setCalcPrice(String(convertedGbp));
      setCalcCurrency('GBP');
    }
  };

  const handleConvertAllUsdToGbp = () => {
    if (usdItemCount === 0) return;
    const count = usdItemCount;
    onBulkUpdatePriceItems((items) =>
      items.map((item) => {
        if ((item.currency ?? 'GBP') !== 'USD') return item;
        const convertedGbp = Number((item.priceGbp * usdToGbpRate).toFixed(2));
        return {
          ...item,
          priceGbp: convertedGbp,
          currency: 'GBP',
          originalUsdPrice: item.originalUsdPrice ?? item.priceGbp,
        };
      })
    );
    if (calcCurrency === 'USD') {
      const currentVal = parseFloat(calcPrice);
      if (Number.isFinite(currentVal) && currentVal > 0) {
        setCalcPrice((currentVal * usdToGbpRate).toFixed(2));
      }
      setCalcCurrency('GBP');
    }
    setImportSuccessMsg(
      `Converted ${count} USD item(s) to GBP (£) at 1 USD = £${usdToGbpRate}.`
    );
  };

  const handleConvertCalculatorToGbp = () => {
    if (calcCurrency !== 'USD') return;
    const currentVal = parseFloat(calcPrice);
    if (Number.isFinite(currentVal) && currentVal > 0) {
      setCalcPrice((currentVal * usdToGbpRate).toFixed(2));
    }
    setCalcCurrency('GBP');
  };

  const handleLoadSamplePrices = () => {
    const fresh = SAMPLE_PRICE_ITEMS.map((item, idx) => ({
      ...item,
      id: `sample-${Date.now()}-${idx}`,
    }));
    onAddPriceItems(fresh);
    handleSelectItemIntoCalculator(fresh[1]);
    setImportSuccessMsg('Loaded 3 sample UK pharmacy prices for you to try!');
  };

  const handleAddManualItem = () => {
    const price = parseFloat(manualPrice);
    if (!manualName.trim() || !Number.isFinite(price) || price <= 0) return;
    const mg = parseFloat(manualMg);
    const ml = parseFloat(manualMl);
    const newItem: PriceItem = {
      id: `manual-${Date.now()}`,
      name: manualName.trim(),
      priceGbp: price,
      currency: manualCurrency,
      totalMg: Number.isFinite(mg) && mg > 0 ? mg : undefined,
      vialVolumeMl: Number.isFinite(ml) && ml > 0 ? ml : undefined,
      concentrationMgPerMl:
        Number.isFinite(mg) && mg > 0 && Number.isFinite(ml) && ml > 0
          ? Number((mg / ml).toFixed(4))
          : undefined,
      packCount: 1,
      supplier: manualSupplier.trim() || undefined,
      sourceFile: 'Manual Entry',
    };
    onAddPriceItems([newItem]);
    handleSelectItemIntoCalculator(newItem);
    setManualName('');
    setManualPrice('');
    setManualMg('');
    setManualMl('');
    setManualSupplier('');
    setShowManualAdd(false);
  };

  return (
    <div className="space-y-6">
      {/* 1. Document Price Extractor (Excel, CSV, PDF) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Extract Prices from Excel, CSV, or PDF
              </h2>
              <p className="text-sm text-slate-600">
                Drop a pharmacy price sheet, spreadsheet, or PDF quote. Everything is read privately
                on this device.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleLoadSamplePrices}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-900 hover:bg-teal-100 transition cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              Load Sample Prices
            </button>
            <button
              type="button"
              onClick={downloadSampleExcelFile}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 transition cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Sample Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              void handleFilesSelected(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition cursor-pointer ${
            isDragging
              ? 'border-teal-600 bg-teal-50'
              : 'border-slate-300 bg-slate-50/70 hover:border-teal-500 hover:bg-teal-50/30'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".xlsx,.xls,.csv,.tsv,.pdf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleFilesSelected(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <Upload className="mb-2.5 h-8 w-8 text-teal-700" />
          <p className="text-base font-bold text-slate-900">
            {isParsing
              ? 'Reading document(s) and extracting GBP prices...'
              : 'Click to choose file(s) or drag & drop here'}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Supports <strong>Excel (.xlsx, .xls)</strong> (multiple sheets), <strong>CSV</strong>,
            and <strong>PDF (.pdf)</strong> · Automatically remembered in this browser
          </p>
        </div>

        {/* Remembered Spreadsheets & PDFs (saved in browser storage) */}
        {savedDocs.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <FolderOpen className="h-4 w-4 text-teal-700" />
                Remembered Spreadsheets &amp; PDFs ({savedDocs.length})
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                Saved automatically on this device
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {savedDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="inline-flex items-center rounded-xl border border-slate-200 bg-white shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => handleReopenSavedDocument(doc)}
                    className="flex items-center gap-2 px-3 py-2 text-left hover:bg-teal-50/70 rounded-l-xl transition cursor-pointer"
                  >
                    {doc.kind === 'spreadsheet' ? (
                      <FileSpreadsheet className="h-4 w-4 shrink-0 text-amber-700" />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-teal-700" />
                    )}
                    <div>
                      <div className="text-xs font-bold text-slate-900">{doc.fileName}</div>
                      <div className="text-[11px] text-slate-500">
                        {doc.kind === 'spreadsheet'
                          ? `${doc.preview.sheets.length} ${doc.preview.sheets.length === 1 ? 'sheet' : 'sheets'}`
                          : `${doc.preview.pageCount} ${doc.preview.pageCount === 1 ? 'page' : 'pages'}`}{' '}
                        · Tap to re-open
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSavedDocument(doc.id)}
                    title={`Forget ${doc.fileName}`}
                    aria-label={`Remove remembered file ${doc.fileName}`}
                    className="mr-1 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {parseError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-900">
            {parseError}
          </div>
        )}

        {importSuccessMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
            <Check className="h-4 w-4 text-emerald-700" />
            {importSuccessMsg}
          </div>
        )}

        {/* Excel / CSV Extraction Review Panel */}
        {spreadsheetPreview && activeSheet && activeMapping && (
          <div className="rounded-2xl border-2 border-teal-600 bg-teal-50/30 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Review Spreadsheet: {spreadsheetPreview.fileName}
                </h3>
                <p className="text-xs text-slate-600">
                  Check all sheets you want to import at once, or click any sheet name to inspect
                  or adjust its columns.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSpreadsheetPreview(null)}
                className="text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>

            {/* Multi-Sheet Selector */}
            {spreadsheetPreview.sheets.length > 1 && (
              <div className="space-y-2.5 rounded-xl border border-teal-200 bg-white/80 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Sheets to Import ({includedSheetIndices.size} of{' '}
                    {spreadsheetPreview.sheets.length} selected)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllSheets}
                      className="rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
                    >
                      Select All ({spreadsheetPreview.sheets.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSheetSelection}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {spreadsheetPreview.sheets.map((s, idx) => {
                    const isIncluded = includedSheetIndices.has(idx);
                    const isActive = idx === activeSheetIdx;
                    const count = extractedBySheet[idx]?.items.length ?? 0;

                    return (
                      <div
                        key={`${s.sheetName}-${idx}`}
                        className={`inline-flex items-center rounded-xl border-2 transition ${
                          isActive
                            ? 'border-teal-700 bg-teal-700 text-white shadow-xs'
                            : isIncluded
                              ? 'border-teal-400 bg-teal-50 text-teal-950'
                              : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <label className="flex items-center pl-2.5 pr-1.5 py-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isIncluded}
                            onChange={() => handleToggleSheetIncluded(idx)}
                            aria-label={`Include sheet ${s.sheetName}`}
                            className="h-4 w-4 accent-teal-600 cursor-pointer"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSheetIdx(idx);
                            setSheetPreviewMode('active');
                          }}
                          className="flex items-center gap-1.5 pr-3 py-1.5 text-xs font-bold cursor-pointer"
                        >
                          <span>{s.sheetName}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[11px] font-extrabold ${
                              isActive
                                ? 'bg-white/20 text-white'
                                : isIncluded
                                  ? 'bg-teal-200/70 text-teal-900'
                                  : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Column Mapping Dropdowns for Active Sheet */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Column Mapping for <span className="text-teal-800">{activeSheet.sheetName}</span>
                </span>
                {spreadsheetPreview.sheets.length > 1 && includedSheetIndices.size > 1 && (
                  <button
                    type="button"
                    onClick={handleApplyMappingToAllSelected}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:border-teal-500 hover:text-teal-900 cursor-pointer"
                  >
                    Apply these columns to all {includedSheetIndices.size} selected sheets
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Medication Name Column
                  </label>
                  <select
                    value={activeMapping.nameCol}
                    onChange={(e) =>
                      handleUpdateActiveMapping({
                        ...activeMapping,
                        nameCol: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                  >
                    {activeSheet.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Price (£ / $) Column
                  </label>
                  <select
                    value={activeMapping.priceCol}
                    onChange={(e) =>
                      handleUpdateActiveMapping({
                        ...activeMapping,
                        priceCol: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                  >
                    {activeSheet.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Strength / mg (Optional)
                  </label>
                  <select
                    value={activeMapping.strengthCol}
                    onChange={(e) =>
                      handleUpdateActiveMapping({
                        ...activeMapping,
                        strengthCol: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                  >
                    <option value={-1}>Auto-detect from name</option>
                    {activeSheet.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Volume / mL (Optional)
                  </label>
                  <select
                    value={activeMapping.volumeCol}
                    onChange={(e) =>
                      handleUpdateActiveMapping({
                        ...activeMapping,
                        volumeCol: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                  >
                    <option value={-1}>Auto-detect from text</option>
                    {activeSheet.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Supplier (Optional)
                  </label>
                  <select
                    value={activeMapping.supplierCol}
                    onChange={(e) =>
                      handleUpdateActiveMapping({
                        ...activeMapping,
                        supplierCol: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                  >
                    <option value={-1}>None</option>
                    {activeSheet.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Preview Mode Toggle (when multiple sheets exist) */}
            {spreadsheetPreview.sheets.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-slate-200/80 p-1">
                  <button
                    type="button"
                    onClick={() => setSheetPreviewMode('all-selected')}
                    className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                      sheetPreviewMode === 'all-selected'
                        ? 'bg-white text-teal-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All Selected Sheets ({allSelectedSpreadsheetRows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetPreviewMode('active')}
                    className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                      sheetPreviewMode === 'active'
                        ? 'bg-white text-teal-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Only {activeSheet.sheetName} ({activeSheetExtractedRows.length})
                  </button>
                </div>
              </div>
            )}

            {/* Preview Extracted Items */}
            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white">
              {displayedPreviewRows.length === 0 ? (
                <div className="p-4 text-center text-sm text-slate-600">
                  {includedSheetIndices.size === 0 && sheetPreviewMode === 'all-selected'
                    ? 'No sheets are checked. Tick one or more sheets above to preview and import.'
                    : 'No price rows matched with the current column mapping. Try picking a different Price column above.'}
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-100 text-xs font-bold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2 w-10">Use</th>
                      {spreadsheetPreview.sheets.length > 1 && (
                        <th className="px-3 py-2">Sheet</th>
                      )}
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2">Price</th>
                      <th className="px-3 py-2">Detected mg / mL</th>
                      <th className="px-3 py-2">Supplier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedPreviewRows.map(({ rowKey, sheetName, item }) => {
                      const included = !excludedRowKeys.has(rowKey);
                      const curr: CurrencyCode = item.currency ?? 'GBP';
                      return (
                        <tr key={rowKey} className={included ? '' : 'opacity-45'}>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={included}
                              onChange={() => {
                                const next = new Set(excludedRowKeys);
                                if (included) next.add(rowKey);
                                else next.delete(rowKey);
                                setExcludedRowKeys(next);
                              }}
                              className="h-4 w-4 accent-teal-700"
                            />
                          </td>
                          {spreadsheetPreview.sheets.length > 1 && (
                            <td className="px-3 py-2 text-xs font-bold text-slate-500">
                              {sheetName}
                            </td>
                          )}
                          <td className="px-3 py-2 font-semibold text-slate-900">{item.name}</td>
                          <td className="px-3 py-2">
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                className={`font-bold ${
                                  curr === 'USD' ? 'text-indigo-800' : 'text-teal-800'
                                }`}
                              >
                                {formatCurrency(item.priceGbp, curr)}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                                  curr === 'USD'
                                    ? 'bg-indigo-100 text-indigo-800'
                                    : 'bg-teal-100 text-teal-800'
                                }`}
                              >
                                {curr}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {[
                              item.totalMg ? `${item.totalMg} mg` : null,
                              item.vialVolumeMl ? `${item.vialVolumeMl} mL` : null,
                              item.concentrationMgPerMl
                                ? `${formatNumber(item.concentrationMgPerMl, 2)} mg/mL`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{item.supplier ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-600">
                Ready to import{' '}
                <strong className="text-slate-900">
                  {totalImportableSpreadsheetItems.length}
                </strong>{' '}
                item(s) from{' '}
                <strong className="text-slate-900">{includedSheetIndices.size}</strong> selected{' '}
                {includedSheetIndices.size === 1 ? 'sheet' : 'sheets'}.
              </span>
              <button
                type="button"
                onClick={handleConfirmSpreadsheetImport}
                disabled={totalImportableSpreadsheetItems.length === 0}
                className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
              >
                Import {totalImportableSpreadsheetItems.length} Item(s) from{' '}
                {includedSheetIndices.size}{' '}
                {includedSheetIndices.size === 1 ? 'Sheet' : 'Sheets'}
              </button>
            </div>
          </div>
        )}

        {/* PDF Extraction Review Panel */}
        {pdfPreview && (
          <div className="rounded-2xl border-2 border-teal-600 bg-teal-50/30 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FileText className="h-5 w-5 text-teal-700" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    PDF Extracted: {pdfPreview.fileName} ({pdfPreview.pageCount}{' '}
                    {pdfPreview.pageCount === 1 ? 'page' : 'pages'})
                  </h3>
                  <p className="text-xs text-slate-600">
                    Found {pdfPreview.extractedItems.length} price item(s) automatically across{' '}
                    {pdfPreview.rawLines.length} lines.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowRawPdfLines((v) => !v)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {showRawPdfLines ? 'Hide Raw PDF Lines' : 'Inspect All PDF Lines'}
                </button>
                <button
                  type="button"
                  onClick={() => setPdfPreview(null)}
                  className="text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            {pdfPreview.extractedItems.length > 0 && (
              <>
                <div className="max-h-64 overflow-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-slate-100 text-xs font-bold uppercase text-slate-600">
                      <tr>
                        <th className="px-3 py-2 w-10">Use</th>
                        <th className="px-3 py-2">Extracted Description</th>
                        <th className="px-3 py-2">Price</th>
                        <th className="px-3 py-2">Detected Specs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pdfPreview.extractedItems.map((item) => {
                        const checked = pdfSelectedIds.has(item.id);
                        const curr: CurrencyCode = item.currency ?? 'GBP';
                        return (
                          <tr key={item.id} className={checked ? '' : 'opacity-45'}>
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = new Set(pdfSelectedIds);
                                  if (checked) next.delete(item.id);
                                  else next.add(item.id);
                                  setPdfSelectedIds(next);
                                }}
                                className="h-4 w-4 accent-teal-700"
                              />
                            </td>
                            <td className="px-3 py-2 font-semibold text-slate-900">{item.name}</td>
                            <td className="px-3 py-2">
                              <div className="inline-flex items-center gap-1.5">
                                <span
                                  className={`font-bold ${
                                    curr === 'USD' ? 'text-indigo-800' : 'text-teal-800'
                                  }`}
                                >
                                  {formatCurrency(item.priceGbp, curr)}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                                    curr === 'USD'
                                      ? 'bg-indigo-100 text-indigo-800'
                                      : 'bg-teal-100 text-teal-800'
                                  }`}
                                >
                                  {curr}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {[
                                item.totalMg ? `${item.totalMg} mg` : null,
                                item.vialVolumeMl ? `${item.vialVolumeMl} mL` : null,
                                item.concentrationMgPerMl
                                  ? `${formatNumber(item.concentrationMgPerMl, 2)} mg/mL`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'Enter mg after import'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleConfirmPdfImport}
                    disabled={pdfSelectedIds.size === 0}
                    className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
                  >
                    Import {pdfSelectedIds.size} Selected PDF Price(s)
                  </button>
                </div>
              </>
            )}

            {showRawPdfLines && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700">
                  Raw Extracted PDF Text Lines (click &ldquo;+ Add&rdquo; on any line if missed):
                </p>
                <div className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                  {pdfPreview.rawLines.length === 0 ? (
                    <div className="p-4 text-sm text-slate-600">
                      No selectable text was found in this PDF (it may be a scanned image). Try
                      entering the prices manually below.
                    </div>
                  ) : (
                    pdfPreview.rawLines.map((line, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <span className="font-mono text-slate-700">
                          <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                            p.{line.page}
                          </span>
                          {line.text}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddRawPdfLine(line.text, line.page)}
                          className="shrink-0 rounded-lg bg-teal-50 px-2.5 py-1 font-bold text-teal-800 hover:bg-teal-100 cursor-pointer"
                        >
                          + Add
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Interactive Cost Breakdown Calculator (GBP & USD) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <PoundSterling className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">Cost Calculator</h2>
                <p className="text-xs text-slate-600">
                  Cost per mg, per injection, and per month
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              {(['GBP', 'USD'] as CurrencyCode[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCalcCurrency(c)}
                  className={`rounded-md px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    calcCurrency === c
                      ? c === 'USD'
                        ? 'bg-indigo-700 text-white'
                        : 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {c === 'GBP' ? '£ GBP' : '$ USD'}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-700">
                Selected Product
              </label>
              {priceItems.length > 0 && (
                <span className="text-[11px] font-semibold text-teal-700">
                  Type to autofill from {priceItems.length} spreadsheet items
                </span>
              )}
            </div>
            <input
              type="text"
              value={calcName}
              onFocus={() => setShowProductSuggestions(true)}
              onBlur={() => setTimeout(() => setShowProductSuggestions(false), 180)}
              onChange={(e) => {
                setCalcName(e.target.value);
                setShowProductSuggestions(true);
              }}
              placeholder="Start typing a product from your spreadsheet..."
              className="w-full rounded-xl border-2 border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            {showProductSuggestions && productAutofillSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-xl border-2 border-teal-600 bg-white shadow-lg divide-y divide-slate-100">
                {productAutofillSuggestions.map((item) => {
                  const curr: CurrencyCode = item.currency ?? 'GBP';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectItemIntoCalculator(item);
                        setShowProductSuggestions(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-teal-50 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-slate-900">
                          {item.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {[
                            item.totalMg ? `${item.totalMg} mg` : null,
                            item.sourceFile,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Saved price item'}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-extrabold ${
                          curr === 'USD'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {formatCurrency(item.priceGbp, curr)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Price ({calcCurrency === 'USD' ? '$ USD' : '£ GBP'})
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-500">
                  {calcCurrency === 'USD' ? '$' : '£'}
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={calcPrice}
                  onChange={(e) => setCalcPrice(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-300 py-2.5 pl-7 pr-3 text-base font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
              {calcCurrency === 'USD' && parseFloat(calcPrice) > 0 && (
                <button
                  type="button"
                  onClick={handleConvertCalculatorToGbp}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-900 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  Convert to {formatGbp(parseFloat(calcPrice) * usdToGbpRate)}
                </button>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Total mg per Vial
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={calcTotalMg}
                  onChange={(e) => setCalcTotalMg(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-300 py-2.5 pl-3 pr-10 text-base font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                  mg
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Dose per Injection (mg)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={calcDoseMg}
                  onChange={(e) => setCalcDoseMg(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-300 py-2.5 pl-3 pr-10 text-base font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                  mg
                </span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Vials in Pack
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={calcPackCount}
                onChange={(e) => setCalcPackCount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 py-2.5 px-3 text-base font-bold text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Dosing Frequency
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SCHEDULE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSchedule(opt.value)}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                    schedule === opt.value
                      ? 'border-teal-600 bg-teal-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {schedule === 'custom' && (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">Every</span>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-bold"
                />
                <span className="text-xs font-semibold text-slate-700">days</span>
              </div>
            )}
          </div>
        </section>

        {/* Right: Cost Breakdown Cards */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col justify-between space-y-5">
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Estimated Cost Breakdown ({calcName || 'Medication'})
              </h3>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold border ${
                  calcCurrency === 'USD'
                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {calcCurrency === 'USD' ? 'USD ($)' : 'GBP (£)'}
              </span>
            </div>

            {calcResult.valid ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div
                    className={`rounded-2xl p-4 text-white ${
                      calcCurrency === 'USD'
                        ? 'bg-gradient-to-br from-indigo-700 to-slate-800'
                        : 'bg-gradient-to-br from-teal-700 to-emerald-800'
                    }`}
                  >
                    <div className="text-xs font-semibold opacity-85">
                      Estimated Monthly Cost (30 days)
                    </div>
                    <div className="mt-1 text-4xl font-extrabold">
                      {formatCurrency(calcResult.monthlyCostGbp, calcCurrency)}
                    </div>
                    <div className="mt-1 text-xs opacity-90">
                      {formatCurrency(calcResult.weeklyCostGbp, calcCurrency)} / week ·{' '}
                      {formatCurrency(calcResult.annualCostGbp, calcCurrency)} / year
                      {calcCurrency === 'USD' && (
                        <span className="block mt-0.5 font-semibold text-indigo-100">
                          ≈ {formatGbp(calcResult.monthlyCostGbp * usdToGbpRate)} / month in GBP
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border-2 border-teal-200 bg-teal-50/50 p-4 text-slate-900">
                    <div className="text-xs font-bold text-teal-900">Cost Per Injection</div>
                    <div className="mt-1 text-4xl font-extrabold text-teal-950">
                      {formatCurrency(calcResult.costPerDoseGbp, calcCurrency)}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-600">
                      {formatCurrency(calcResult.costPerMgGbp, calcCurrency)} per mg ·{' '}
                      {formatNumber(calcResult.dosesPerPackage, 1)} doses per pack
                      {calcCurrency === 'USD' && (
                        <span className="block mt-0.5 text-indigo-800">
                          ≈ {formatGbp(calcResult.costPerDoseGbp * usdToGbpRate)} / dose in GBP
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-xs font-semibold text-slate-500">One Pack Lasts</div>
                    <div className="mt-0.5 text-lg font-extrabold text-slate-900">
                      {formatNumber(calcResult.daysPerPackage, 1)} days
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-xs font-semibold text-slate-500">Total mg in Pack</div>
                    <div className="mt-0.5 text-lg font-extrabold text-slate-900">
                      {formatNumber(calcResult.totalPackageMg, 2)} mg
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-xs font-semibold text-slate-500">Daily Average</div>
                    <div className="mt-0.5 text-lg font-extrabold text-slate-900">
                      {formatCurrency(calcResult.dailyCostGbp, calcCurrency)} / day
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
                Enter a valid price, total mg per vial, and dose (mg) to calculate costs.
              </div>
            )}
          </div>

          <p className="text-xs text-slate-500 border-t border-slate-100 pt-3">
            Tip: Click any extracted item in the comparison table below to load its price into this
            calculator, or click <strong>Dosage Calc</strong> to calculate syringe units.
          </p>
        </section>
      </div>

      {/* 3. Extracted & Saved Price List Comparison (Collapsible & Searchable) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setIsPriceListOpen((open) => !open)}
            aria-expanded={isPriceListOpen}
            className="flex items-center gap-3 text-left group cursor-pointer"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 group-hover:bg-teal-100 group-hover:text-teal-800 transition">
              {isPriceListOpen ? (
                <ChevronUp className="h-5 w-5" />
              ) : (
                <ChevronDown className="h-5 w-5" />
              )}
            </span>
            <div>
              <h2 className="text-lg font-bold text-slate-900 group-hover:text-teal-800 transition">
                Saved &amp; Extracted Price Comparison ({priceItems.length})
              </h2>
              <p className="text-sm text-slate-600">
                {isPriceListOpen
                  ? `Automatically compares every extracted row at the current dose (${calcDoseMg || '—'} mg).`
                  : bestValueEntry
                    ? `Collapsed · Best Value: ${bestValueEntry.item.name} (${formatGbp(bestValueEntry.gbpPricing.costPerMgGbp)}/mg)`
                    : 'Collapsed · Click to expand, search, or convert prices.'}
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPriceListOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              {isPriceListOpen ? (
                <>
                  <ChevronUp className="h-4 w-4" />
                  Collapse List
                </>
              ) : (
                <>
                  <ChevronDown className="h-4 w-4" />
                  Show List ({priceItems.length})
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPriceListOpen(true);
                setShowManualAdd((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Price Manually
            </button>
          </div>
        </div>

        {/* USD -> GBP Conversion Bar (always visible when USD items exist or list is open) */}
        {(isPriceListOpen || usdItemCount > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5 text-sm">
              <ArrowLeftRight className="h-4 w-4 text-indigo-700 shrink-0" />
              <span className="font-bold text-indigo-950">USD → GBP Converter:</span>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <span>1 USD = £</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={usdToGbpRateInput}
                  onChange={(e) => handleUsdRateChange(e.target.value)}
                  aria-label="USD to GBP exchange rate"
                  className="w-20 rounded-lg border border-indigo-300 bg-white px-2 py-1 text-sm font-extrabold text-indigo-950"
                />
                <span>GBP</span>
              </label>
              {usdItemCount > 0 && (
                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-900">
                  {usdItemCount} USD {usdItemCount === 1 ? 'item' : 'items'}
                </span>
              )}
            </div>

            {usdItemCount > 0 && (
              <button
                type="button"
                onClick={handleConvertAllUsdToGbp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-800 transition cursor-pointer"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Convert All {usdItemCount} USD → £ GBP
              </button>
            )}
          </div>
        )}

        {isPriceListOpen && (
          <div className="space-y-4">
            {showManualAdd && (
              <div className="grid grid-cols-1 sm:grid-cols-7 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <input
                  type="text"
                  placeholder="Medication name"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                />
                <div className="flex gap-1">
                  <select
                    value={manualCurrency}
                    onChange={(e) => setManualCurrency(e.target.value as CurrencyCode)}
                    aria-label="Manual price currency"
                    className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-bold"
                  >
                    <option value="GBP">£</option>
                    <option value="USD">$</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Price"
                    value={manualPrice}
                    onChange={(e) => setManualPrice(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <input
                  type="number"
                  step="any"
                  placeholder="Total mg"
                  value={manualMg}
                  onChange={(e) => setManualMg(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                />
                <input
                  type="number"
                  step="any"
                  placeholder="Volume mL"
                  value={manualMl}
                  onChange={(e) => setManualMl(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                />
                <input
                  type="text"
                  placeholder="Supplier"
                  value={manualSupplier}
                  onChange={(e) => setManualSupplier(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleAddManualItem}
                  className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-bold text-white hover:bg-teal-800 cursor-pointer"
                >
                  Save
                </button>
              </div>
            )}

            {/* Search, Currency Filter & Clear All Bar */}
            {priceItems.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={priceListSearch}
                      onChange={(e) => {
                        setPriceListSearch(e.target.value);
                        setVisibleRowLimit(25);
                      }}
                      placeholder="Filter by name, table, or supplier..."
                      className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
                    />
                  </div>

                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                    {(['ALL', 'GBP', 'USD'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => {
                          setCurrencyFilter(f);
                          setVisibleRowLimit(25);
                        }}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                          currencyFilter === f
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f === 'ALL' ? 'All' : f === 'GBP' ? '£ GBP' : '$ USD'}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!confirmClearAll) {
                      setConfirmClearAll(true);
                      setTimeout(() => setConfirmClearAll(false), 4000);
                      return;
                    }
                    onBulkUpdatePriceItems(() => []);
                    setConfirmClearAll(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border transition cursor-pointer ${
                    confirmClearAll
                      ? 'border-red-500 bg-red-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:text-red-700'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {confirmClearAll
                    ? `Click again to clear all ${priceItems.length}`
                    : 'Clear All'}
                </button>
              </div>
            )}

            {filteredComparedItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
                <p className="font-semibold text-slate-800">
                  {priceItems.length === 0
                    ? 'No prices extracted yet'
                    : 'No items match your search filter'}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {priceItems.length === 0
                    ? 'Upload an Excel spreadsheet, CSV, or PDF above — or click Load Sample Prices to try it right away.'
                    : 'Try clearing the search box or switching the currency filter.'}
                </p>
              </div>
            ) : (
              <>
                <div className="max-h-[480px] overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-100 text-xs font-bold uppercase text-slate-600 shadow-2xs">
                      <tr>
                        <th className="px-4 py-3">Medication / Source</th>
                        <th className="px-4 py-3">Price</th>
                        <th className="px-4 py-3">Total mg</th>
                        <th className="px-4 py-3">Cost / mg</th>
                        <th className="px-4 py-3">Cost / Dose</th>
                        <th className="px-4 py-3">Cost / Month</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {visibleComparedItems.map(
                        ({ item, currency, effectiveMg, effectivePriceGbp, nativePricing }) => {
                          const isBest = item.id === bestValueId;
                          const isSelected = item.id === selectedItemId;
                          const isUsd = currency === 'USD';
                          return (
                            <tr
                              key={item.id}
                              onClick={() => handleSelectItemIntoCalculator(item)}
                              className={`transition cursor-pointer ${
                                isSelected
                                  ? 'bg-teal-50/70'
                                  : isBest
                                    ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                                    : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-slate-900">{item.name}</span>
                                  {isBest && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                                      <Award className="h-3.5 w-3.5" />
                                      Best Value
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {[
                                    item.supplier,
                                    item.sourceFile,
                                    item.concentrationMgPerMl
                                      ? `${formatNumber(item.concentrationMgPerMl, 2)} mg/mL`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`font-extrabold ${
                                      isUsd ? 'text-indigo-900' : 'text-slate-900'
                                    }`}
                                  >
                                    {formatCurrency(item.priceGbp, currency)}
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                                      isUsd
                                        ? 'bg-indigo-100 text-indigo-800'
                                        : 'bg-teal-100 text-teal-800'
                                    }`}
                                  >
                                    {currency}
                                  </span>
                                </div>
                                {isUsd && (
                                  <div className="text-[11px] font-semibold text-slate-500">
                                    ≈ {formatGbp(effectivePriceGbp)}
                                  </div>
                                )}
                                {!isUsd && item.originalUsdPrice !== undefined && (
                                  <div className="text-[11px] text-slate-500">
                                    from {formatCurrency(item.originalUsdPrice, 'USD')}
                                  </div>
                                )}
                              </td>
                              <td
                                className="px-4 py-3"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  aria-label={`Total mg for ${item.name}`}
                                  value={effectiveMg > 0 ? effectiveMg : ''}
                                  placeholder="mg?"
                                  onChange={(e) => {
                                    const nextMg = parseFloat(e.target.value);
                                    onUpdatePriceItem({
                                      ...item,
                                      totalMg:
                                        Number.isFinite(nextMg) && nextMg > 0
                                          ? nextMg
                                          : undefined,
                                      concentrationMgPerMl:
                                        Number.isFinite(nextMg) &&
                                        nextMg > 0 &&
                                        item.vialVolumeMl &&
                                        item.vialVolumeMl > 0
                                          ? Number((nextMg / item.vialVolumeMl).toFixed(4))
                                          : item.concentrationMgPerMl,
                                    });
                                  }}
                                  className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm font-bold text-slate-900"
                                />
                              </td>
                              <td className="px-4 py-3 font-semibold text-slate-800">
                                {nativePricing.valid
                                  ? formatCurrency(nativePricing.costPerMgGbp, currency)
                                  : '—'}
                              </td>
                              <td className="px-4 py-3 font-bold text-teal-800">
                                {nativePricing.valid
                                  ? formatCurrency(nativePricing.costPerDoseGbp, currency)
                                  : '—'}
                              </td>
                              <td className="px-4 py-3 font-bold text-slate-900">
                                {nativePricing.valid
                                  ? formatCurrency(nativePricing.monthlyCostGbp, currency)
                                  : '—'}
                              </td>
                              <td
                                className="px-4 py-3 text-right"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1.5">
                                  {isUsd && (
                                    <button
                                      type="button"
                                      onClick={() => handleConvertItemToGbp(item)}
                                      title={`Convert ${formatCurrency(item.priceGbp, 'USD')} to ${formatGbp(effectivePriceGbp)}`}
                                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-900 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                                    >
                                      <ArrowLeftRight className="h-3 w-3" />
                                      To £
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUseInDosageCalculator(item, effectivePriceGbp)
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-900 border border-teal-200 hover:bg-teal-100 cursor-pointer"
                                  >
                                    Dosage Calc
                                    <ArrowRight className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeletePriceItem(item.id)}
                                    aria-label={`Delete ${item.name}`}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                {filteredComparedItems.length > visibleComparedItems.length && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-semibold text-slate-600">
                    <span>
                      Showing <strong>{visibleComparedItems.length}</strong> of{' '}
                      <strong>{filteredComparedItems.length}</strong> items
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibleRowLimit((n) => n + 50)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        Show 50 More
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibleRowLimit(filteredComparedItems.length)}
                        className="rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
                      >
                        Show All ({filteredComparedItems.length})
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
