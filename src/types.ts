export type DoseUnit = 'mg' | 'mcg';

export type CurrencyCode = 'GBP' | 'USD';

export type SyringeCapacity = 30 | 50 | 100;

export type ConcentrationMode = 'direct' | 'vial';

export type BloodSugarUnit = 'mmol/L' | 'mg/dL';

export type BloodSugarContext =
  | 'Fasting'
  | 'Before Meal'
  | 'After Meal'
  | 'Bedtime'
  | 'Other';

export type InjectionSite =
  | 'Abdomen - Left'
  | 'Abdomen - Right'
  | 'Thigh - Left'
  | 'Thigh - Right'
  | 'Upper Arm - Left'
  | 'Upper Arm - Right'
  | 'Other';

export type DosingSchedule =
  | 'daily'
  | 'twice-daily'
  | 'every-2-days'
  | 'every-3-days'
  | 'weekly'
  | 'custom';

export type TextSizeMode = 'normal' | 'large' | 'xlarge';

export type ThemeMode = 'cream' | 'dark';

export interface MedicationPreset {
  id: string;
  name: string;
  concentrationMgPerMl: number;
  vialTotalMg?: number;
  vialVolumeMl?: number;
  defaultDose: number;
  defaultDoseUnit: DoseUnit;
  defaultSyringeCapacity: SyringeCapacity;
  priceGbp?: number;
  notes?: string;
}

export interface DiaryEntry {
  id: string;
  timestamp: string; // ISO string
  medicationName: string;
  doseMg: number;
  doseDisplayValue: number;
  doseDisplayUnit: DoseUnit;
  concentrationMgPerMl: number;
  volumeMl: number;
  syringeUnits: number;
  syringeCapacity: SyringeCapacity;
  injectionSite: InjectionSite;
  bloodSugar?: number;
  bloodSugarUnit?: BloodSugarUnit;
  bloodSugarContext?: BloodSugarContext;
  estimatedCostGbp?: number;
  notes?: string;
}

export interface PriceItem {
  id: string;
  name: string;
  /** Stored amount in `currency` (GBP by default for backward compatibility) */
  priceGbp: number;
  currency?: CurrencyCode;
  /** Original USD price preserved if/when converted to GBP */
  originalUsdPrice?: number;
  totalMg?: number;
  vialVolumeMl?: number;
  concentrationMgPerMl?: number;
  packCount: number;
  supplier?: string;
  sourceFile?: string;
  notes?: string;
}

export interface WeeklyPlanItem {
  id: string;
  name: string;
  source: 'spreadsheet' | 'custom';
  priceAmount: number;
  currency: CurrencyCode;
  pricingMode: 'by-mg' | 'per-pack';
  totalMgPerPack?: number;
  packCount: number;
  doseMgPerUse?: number;
  usesPerPack?: number;
  dosesPerWeek: number;
  concentrationMgPerMl?: number;
  notes?: string;
}

export interface DosageCalculationInput {
  doseValue: number;
  doseUnit: DoseUnit;
  concentrationMode: ConcentrationMode;
  directConcentrationMgPerMl: number;
  vialTotalMg: number;
  vialVolumeMl: number;
  syringeCapacity: SyringeCapacity;
  vialPriceGbp?: number;
}

export interface DosageWarning {
  level: 'info' | 'warning' | 'danger';
  message: string;
}

export interface DosageCalculationResult {
  valid: boolean;
  doseMg: number;
  concentrationMgPerMl: number;
  volumeMl: number;
  unitsU100: number;
  roundedUnitsHalf: number;
  roundedUnitsWhole: number;
  dosesPerVial: number | null;
  costPerDoseGbp: number | null;
  costPerMgGbp: number | null;
  exceedsSyringe: boolean;
  exceedsOneMl: boolean;
  warnings: DosageWarning[];
}

export interface PricingCalculationInput {
  priceGbp: number;
  totalMgPerUnit: number;
  packCount: number;
  doseMg: number;
  daysBetweenDoses: number;
}

export interface PricingCalculationResult {
  valid: boolean;
  totalPackageMg: number;
  costPerMgGbp: number;
  costPerDoseGbp: number;
  dosesPerPackage: number;
  daysPerPackage: number;
  dailyCostGbp: number;
  weeklyCostGbp: number;
  monthlyCostGbp: number;
  annualCostGbp: number;
}
