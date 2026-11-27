import type {
  DiaryEntry,
  MedicationPreset,
  PriceItem,
  TextSizeMode,
  ThemeMode,
  WeeklyPlanItem,
} from '../types';

const STORAGE_KEYS = {
  presets: 'caredose_presets_v1',
  diary: 'caredose_diary_v1',
  prices: 'caredose_prices_v1',
  weeklyPlan: 'dosagecalculator_weekly_plan_v1',
  textSize: 'caredose_text_size_v1',
  themeMode: 'dosagecalculator_theme_v1',
  usdToGbpRate: 'caredose_usd_to_gbp_rate_v1',
} as const;

export const DEFAULT_PRESETS: MedicationPreset[] = [
  {
    id: 'preset-sample-1',
    name: 'Example Vial (5 mg/mL)',
    concentrationMgPerMl: 5,
    vialTotalMg: 10,
    vialVolumeMl: 2,
    defaultDose: 2.5,
    defaultDoseUnit: 'mg',
    defaultSyringeCapacity: 100,
    priceGbp: 85,
    notes: 'Sample preset — edit or add the exact vial concentration from the label.',
  },
  {
    id: 'preset-sample-2',
    name: 'Example Vial (2 mg/mL)',
    concentrationMgPerMl: 2,
    vialTotalMg: 4,
    vialVolumeMl: 2,
    defaultDose: 0.5,
    defaultDoseUnit: 'mg',
    defaultSyringeCapacity: 50,
    priceGbp: 64,
    notes: 'Sample preset — 0.5 mg at 2 mg/mL = 25 units (0.25 mL) on a U-100 syringe.',
  },
];

export const SAMPLE_PRICE_ITEMS: PriceItem[] = [
  {
    id: 'sample-price-1',
    name: 'Diabetes Medication Vial 5 mg (2 mL)',
    priceGbp: 58.0,
    totalMg: 5,
    vialVolumeMl: 2,
    concentrationMgPerMl: 2.5,
    packCount: 1,
    supplier: 'Sample UK Pharmacy',
    sourceFile: 'Sample Price List',
  },
  {
    id: 'sample-price-2',
    name: 'Diabetes Medication Vial 10 mg (2 mL)',
    priceGbp: 89.5,
    totalMg: 10,
    vialVolumeMl: 2,
    concentrationMgPerMl: 5,
    packCount: 1,
    supplier: 'Sample UK Pharmacy',
    sourceFile: 'Sample Price List',
  },
  {
    id: 'sample-price-3',
    name: 'Diabetes Medication Vial 15 mg (3 mL)',
    priceGbp: 124.0,
    totalMg: 15,
    vialVolumeMl: 3,
    concentrationMgPerMl: 5,
    packCount: 1,
    supplier: 'Online Clinic UK',
    sourceFile: 'Sample Price List',
  },
];

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadPresets(): MedicationPreset[] {
  return safeRead<MedicationPreset[]>(STORAGE_KEYS.presets, DEFAULT_PRESETS);
}

export function savePresets(presets: MedicationPreset[]): void {
  safeWrite(STORAGE_KEYS.presets, presets);
}

export function loadDiaryEntries(): DiaryEntry[] {
  return safeRead<DiaryEntry[]>(STORAGE_KEYS.diary, []);
}

export function saveDiaryEntries(entries: DiaryEntry[]): void {
  safeWrite(STORAGE_KEYS.diary, entries);
}

export function loadPriceItems(): PriceItem[] {
  return safeRead<PriceItem[]>(STORAGE_KEYS.prices, []);
}

export function savePriceItems(items: PriceItem[]): void {
  safeWrite(STORAGE_KEYS.prices, items);
}

export function loadTextSize(): TextSizeMode {
  return safeRead<TextSizeMode>(STORAGE_KEYS.textSize, 'large');
}

export function saveTextSize(mode: TextSizeMode): void {
  safeWrite(STORAGE_KEYS.textSize, mode);
}

export function loadThemeMode(): ThemeMode {
  return safeRead<ThemeMode>(STORAGE_KEYS.themeMode, 'cream');
}

export function saveThemeMode(mode: ThemeMode): void {
  safeWrite(STORAGE_KEYS.themeMode, mode);
  if (typeof document !== 'undefined') {
    try {
      document.cookie = `dc_theme=${encodeURIComponent(mode)}; max-age=31536000; path=/; SameSite=Lax`;
    } catch {
      // Ignore cookie errors
    }
  }
}

export function loadUsdToGbpRate(): number {
  const rate = safeRead<number>(STORAGE_KEYS.usdToGbpRate, 0.79);
  return Number.isFinite(rate) && rate > 0 ? rate : 0.79;
}

export function saveUsdToGbpRate(rate: number): void {
  if (Number.isFinite(rate) && rate > 0) {
    safeWrite(STORAGE_KEYS.usdToGbpRate, rate);
    if (typeof document !== 'undefined') {
      try {
        document.cookie = `dc_usd_gbp_rate=${encodeURIComponent(String(rate))}; max-age=31536000; path=/; SameSite=Lax`;
      } catch {
        // Ignore cookie errors
      }
    }
  }
}

export function loadWeeklyPlan(): WeeklyPlanItem[] {
  return safeRead<WeeklyPlanItem[]>(STORAGE_KEYS.weeklyPlan, []);
}

export function saveWeeklyPlan(items: WeeklyPlanItem[]): void {
  safeWrite(STORAGE_KEYS.weeklyPlan, items);
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  presets: MedicationPreset[];
  diary: DiaryEntry[];
  prices: PriceItem[];
  weeklyPlan?: WeeklyPlanItem[];
}

export function buildBackupPayload(
  presets: MedicationPreset[],
  diary: DiaryEntry[],
  prices: PriceItem[],
  weeklyPlan: WeeklyPlanItem[] = []
): BackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    presets,
    diary,
    prices,
    weeklyPlan,
  };
}

export function diaryEntriesToCsv(entries: DiaryEntry[]): string {
  const headers = [
    'Date & Time',
    'Medication',
    'Dose (mg)',
    'Vial Concentration (mg/mL)',
    'Syringe Units (U-100)',
    'Volume (mL)',
    'Injection Site',
    'Blood Sugar',
    'Blood Sugar Unit',
    'Reading Context',
    'Est. Cost (GBP)',
    'Notes',
  ];

  const escapeCsv = (val: string | number | undefined) => {
    if (val === undefined || val === null) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = entries.map((e) => [
    new Date(e.timestamp).toLocaleString('en-GB'),
    e.medicationName,
    e.doseMg,
    e.concentrationMgPerMl,
    e.syringeUnits,
    e.volumeMl,
    e.injectionSite,
    e.bloodSugar ?? '',
    e.bloodSugar !== undefined ? (e.bloodSugarUnit ?? 'mmol/L') : '',
    e.bloodSugar !== undefined ? (e.bloodSugarContext ?? '') : '',
    e.estimatedCostGbp !== undefined ? e.estimatedCostGbp.toFixed(2) : '',
    e.notes ?? '',
  ]);

  return [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}
