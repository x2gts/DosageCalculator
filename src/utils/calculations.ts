import type {
  CurrencyCode,
  DiaryEntry,
  DosageCalculationInput,
  DosageCalculationResult,
  DosageWarning,
  DosingSchedule,
  InjectionSite,
  PricingCalculationInput,
  PricingCalculationResult,
} from '../types';

export const INJECTION_SITES: InjectionSite[] = [
  'Abdomen - Left',
  'Abdomen - Right',
  'Thigh - Left',
  'Thigh - Right',
  'Upper Arm - Left',
  'Upper Arm - Right',
  'Other',
];

export const ROTATION_SITES: InjectionSite[] = [
  'Abdomen - Left',
  'Abdomen - Right',
  'Thigh - Left',
  'Thigh - Right',
  'Upper Arm - Left',
  'Upper Arm - Right',
];

/**
 * Computes U-100 insulin syringe units (100 units = 1 mL) from desired dose and vial concentration.
 *
 * Core medical math:
 * - doseMg = doseUnit === 'mcg' ? doseValue / 1000 : doseValue
 * - concentration (mg/mL) = direct OR (vialTotalMg / vialVolumeMl)
 * - volume (mL) = doseMg / concentration (mg/mL)
 * - U-100 syringe units = volume (mL) * 100
 */
export function calculateDosage(input: DosageCalculationInput): DosageCalculationResult {
  const {
    doseValue,
    doseUnit,
    concentrationMode,
    directConcentrationMgPerMl,
    vialTotalMg,
    vialVolumeMl,
    syringeCapacity,
    vialPriceGbp,
  } = input;

  const doseMg =
    Number.isFinite(doseValue) && doseValue > 0
      ? doseUnit === 'mcg'
        ? doseValue / 1000
        : doseValue
      : 0;

  let concentrationMgPerMl = 0;
  let effectiveTotalVialMg: number | null = null;

  if (concentrationMode === 'direct') {
    if (Number.isFinite(directConcentrationMgPerMl) && directConcentrationMgPerMl > 0) {
      concentrationMgPerMl = directConcentrationMgPerMl;
    }
    if (Number.isFinite(vialVolumeMl) && vialVolumeMl > 0 && concentrationMgPerMl > 0) {
      effectiveTotalVialMg = concentrationMgPerMl * vialVolumeMl;
    } else if (Number.isFinite(vialTotalMg) && vialTotalMg > 0) {
      effectiveTotalVialMg = vialTotalMg;
    }
  } else {
    if (
      Number.isFinite(vialTotalMg) &&
      vialTotalMg > 0 &&
      Number.isFinite(vialVolumeMl) &&
      vialVolumeMl > 0
    ) {
      concentrationMgPerMl = vialTotalMg / vialVolumeMl;
      effectiveTotalVialMg = vialTotalMg;
    }
  }

  if (doseMg <= 0 || concentrationMgPerMl <= 0) {
    return {
      valid: false,
      doseMg,
      concentrationMgPerMl,
      volumeMl: 0,
      unitsU100: 0,
      roundedUnitsHalf: 0,
      roundedUnitsWhole: 0,
      dosesPerVial: null,
      costPerDoseGbp: null,
      costPerMgGbp: null,
      exceedsSyringe: false,
      exceedsOneMl: false,
      warnings: [],
    };
  }

  const volumeMl = doseMg / concentrationMgPerMl;
  const unitsU100 = volumeMl * 100;
  const roundedUnitsHalf = Math.round(unitsU100 * 2) / 2;
  const roundedUnitsWhole = Math.round(unitsU100);

  const dosesPerVial =
    effectiveTotalVialMg !== null && effectiveTotalVialMg > 0
      ? effectiveTotalVialMg / doseMg
      : null;

  const costPerMgGbp =
    vialPriceGbp !== undefined &&
    Number.isFinite(vialPriceGbp) &&
    vialPriceGbp > 0 &&
    effectiveTotalVialMg !== null &&
    effectiveTotalVialMg > 0
      ? vialPriceGbp / effectiveTotalVialMg
      : null;

  const costPerDoseGbp =
    costPerMgGbp !== null ? costPerMgGbp * doseMg : null;

  const exceedsSyringe = unitsU100 > syringeCapacity;
  const exceedsOneMl = unitsU100 > 100;

  const warnings: DosageWarning[] = [];

  if (exceedsOneMl) {
    warnings.push({
      level: 'danger',
      message: `This dose requires ${formatNumber(unitsU100, 1)} units (${formatNumber(volumeMl, 2)} mL), which is more than a full 1 mL (100-unit) insulin syringe. Double-check the dose and vial concentration before drawing.`,
    });
  } else if (exceedsSyringe) {
    warnings.push({
      level: 'warning',
      message: `This dose (${formatNumber(unitsU100, 1)} units) exceeds your selected ${syringeCapacity}-unit syringe. Switch to a larger U-100 syringe (e.g. 100-unit / 1.0 mL) or verify your concentration.`,
    });
  }

  if (unitsU100 < 1) {
    warnings.push({
      level: 'warning',
      message: `Calculated volume is less than 1 unit (${formatNumber(unitsU100, 2)} units). Very small volumes are difficult to measure accurately on a U-100 syringe — check your concentration or consult your pharmacist.`,
    });
  } else if (unitsU100 < 5) {
    warnings.push({
      level: 'info',
      message: `Small draw (${formatNumber(unitsU100, 1)} units). A 0.3 mL (30-unit) U-100 syringe with half-unit markings makes small doses easier to read accurately.`,
    });
  }

  const fractionalPart = Math.abs(unitsU100 - Math.round(unitsU100));
  if (fractionalPart > 0.05 && unitsU100 >= 1) {
    warnings.push({
      level: 'info',
      message: `Exact draw is ${formatNumber(unitsU100, 2)} units (nearest half-unit: ${formatNumber(roundedUnitsHalf, 1)} units, nearest whole unit: ${roundedUnitsWhole} units).`,
    });
  }

  return {
    valid: true,
    doseMg,
    concentrationMgPerMl,
    volumeMl,
    unitsU100,
    roundedUnitsHalf,
    roundedUnitsWhole,
    dosesPerVial,
    costPerDoseGbp,
    costPerMgGbp,
    exceedsSyringe,
    exceedsOneMl,
    warnings,
  };
}

export function getDaysBetweenDoses(schedule: DosingSchedule, customDays: number): number {
  switch (schedule) {
    case 'twice-daily':
      return 0.5;
    case 'daily':
      return 1;
    case 'every-2-days':
      return 2;
    case 'every-3-days':
      return 3;
    case 'weekly':
      return 7;
    case 'custom':
      return Number.isFinite(customDays) && customDays > 0 ? customDays : 7;
  }
}

export function calculatePricing(input: PricingCalculationInput): PricingCalculationResult {
  const { priceGbp, totalMgPerUnit, packCount, doseMg, daysBetweenDoses } = input;
  const effectivePackCount = Number.isFinite(packCount) && packCount > 0 ? packCount : 1;
  const totalPackageMg =
    Number.isFinite(totalMgPerUnit) && totalMgPerUnit > 0
      ? totalMgPerUnit * effectivePackCount
      : 0;

  if (
    !Number.isFinite(priceGbp) ||
    priceGbp <= 0 ||
    totalPackageMg <= 0 ||
    !Number.isFinite(doseMg) ||
    doseMg <= 0 ||
    !Number.isFinite(daysBetweenDoses) ||
    daysBetweenDoses <= 0
  ) {
    return {
      valid: false,
      totalPackageMg,
      costPerMgGbp: 0,
      costPerDoseGbp: 0,
      dosesPerPackage: 0,
      daysPerPackage: 0,
      dailyCostGbp: 0,
      weeklyCostGbp: 0,
      monthlyCostGbp: 0,
      annualCostGbp: 0,
    };
  }

  const costPerMgGbp = priceGbp / totalPackageMg;
  const costPerDoseGbp = costPerMgGbp * doseMg;
  const dosesPerPackage = totalPackageMg / doseMg;
  const daysPerPackage = dosesPerPackage * daysBetweenDoses;
  const dailyCostGbp = costPerDoseGbp / daysBetweenDoses;
  const weeklyCostGbp = dailyCostGbp * 7;
  const monthlyCostGbp = dailyCostGbp * 30;
  const annualCostGbp = dailyCostGbp * 365;

  return {
    valid: true,
    totalPackageMg,
    costPerMgGbp,
    costPerDoseGbp,
    dosesPerPackage,
    daysPerPackage,
    dailyCostGbp,
    weeklyCostGbp,
    monthlyCostGbp,
    annualCostGbp,
  };
}

export function suggestNextInjectionSite(entries: DiaryEntry[]): InjectionSite {
  if (entries.length === 0) return ROTATION_SITES[0];
  const sorted = [...entries].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
  const lastSite = sorted[0].injectionSite;
  const idx = ROTATION_SITES.indexOf(lastSite);
  if (idx === -1) return ROTATION_SITES[0];
  return ROTATION_SITES[(idx + 1) % ROTATION_SITES.length];
}

export function formatGbp(amount: number): string {
  return formatCurrency(amount, 'GBP');
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'GBP'): string {
  const symbolFallback = currency === 'USD' ? '$0.00' : '£0.00';
  if (!Number.isFinite(amount)) return symbolFallback;
  return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-GB', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatNumber(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  const fixed = Number(value.toFixed(maxDecimals));
  return fixed.toString();
}
