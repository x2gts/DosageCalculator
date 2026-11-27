import { describe, expect, it } from 'vitest';
import {
  calculateDosage,
  calculatePricing,
  suggestNextInjectionSite,
} from '../calculations';
import type { DiaryEntry } from '../../types';

describe('U-100 Insulin Syringe Dosage Calculator (100 units = 1 mL)', () => {
  it('computes exact U-100 units from direct mg/mL concentration', () => {
    const res = calculateDosage({
      doseValue: 2.5,
      doseUnit: 'mg',
      concentrationMode: 'direct',
      directConcentrationMgPerMl: 5,
      vialTotalMg: 0,
      vialVolumeMl: 2,
      syringeCapacity: 100,
      vialPriceGbp: 80,
    });

    expect(res.valid).toBe(true);
    expect(res.concentrationMgPerMl).toBeCloseTo(5, 5);
    expect(res.volumeMl).toBeCloseTo(0.5, 5);
    expect(res.unitsU100).toBeCloseTo(50, 5);
    expect(res.dosesPerVial).toBeCloseTo(4, 5); // 5 mg/mL * 2 mL = 10 mg / 2.5 mg = 4 doses
    expect(res.costPerDoseGbp).toBeCloseTo(20, 5); // £80 / 4 doses = £20
    expect(res.exceedsSyringe).toBe(false);
  });

  it('computes concentration from vial total mg and liquid volume mL', () => {
    const res = calculateDosage({
      doseValue: 0.5,
      doseUnit: 'mg',
      concentrationMode: 'vial',
      directConcentrationMgPerMl: 0,
      vialTotalMg: 10,
      vialVolumeMl: 2,
      syringeCapacity: 50,
    });

    expect(res.valid).toBe(true);
    expect(res.concentrationMgPerMl).toBeCloseTo(5, 5);
    expect(res.volumeMl).toBeCloseTo(0.1, 5);
    expect(res.unitsU100).toBeCloseTo(10, 5);
    expect(res.dosesPerVial).toBeCloseTo(20, 5);
  });

  it('converts mcg doses accurately into mg and U-100 units', () => {
    const res = calculateDosage({
      doseValue: 250,
      doseUnit: 'mcg',
      concentrationMode: 'direct',
      directConcentrationMgPerMl: 1,
      vialTotalMg: 0,
      vialVolumeMl: 0,
      syringeCapacity: 30,
    });

    expect(res.valid).toBe(true);
    expect(res.doseMg).toBeCloseTo(0.25, 5);
    expect(res.volumeMl).toBeCloseTo(0.25, 5);
    expect(res.unitsU100).toBeCloseTo(25, 5);
  });

  it('warns when calculated units exceed selected syringe capacity and 1 mL', () => {
    const res = calculateDosage({
      doseValue: 6,
      doseUnit: 'mg',
      concentrationMode: 'direct',
      directConcentrationMgPerMl: 5,
      vialTotalMg: 0,
      vialVolumeMl: 0,
      syringeCapacity: 100,
    });

    expect(res.valid).toBe(true);
    expect(res.unitsU100).toBeCloseTo(120, 5);
    expect(res.exceedsSyringe).toBe(true);
    expect(res.exceedsOneMl).toBe(true);
    expect(res.warnings.some((w) => w.level === 'danger')).toBe(true);
  });
});

describe('GBP Pricing Calculator', () => {
  it('computes GBP cost per mg, per dose, weekly, and monthly accurately', () => {
    const res = calculatePricing({
      priceGbp: 100,
      totalMgPerUnit: 10,
      packCount: 1,
      doseMg: 2.5,
      daysBetweenDoses: 7,
    });

    expect(res.valid).toBe(true);
    expect(res.costPerMgGbp).toBeCloseTo(10, 5);
    expect(res.costPerDoseGbp).toBeCloseTo(25, 5);
    expect(res.dosesPerPackage).toBeCloseTo(4, 5);
    expect(res.daysPerPackage).toBeCloseTo(28, 5);
    expect(res.weeklyCostGbp).toBeCloseTo(25, 5);
    expect(res.monthlyCostGbp).toBeCloseTo((25 / 7) * 30, 4);
  });
});

describe('Injection Site Rotation', () => {
  it('suggests the next site in rotation after the latest logged site', () => {
    const entries: DiaryEntry[] = [
      {
        id: '1',
        timestamp: '2026-11-27T08:00:00.000Z',
        medicationName: 'Test',
        doseMg: 2.5,
        doseDisplayValue: 2.5,
        doseDisplayUnit: 'mg',
        concentrationMgPerMl: 5,
        volumeMl: 0.5,
        syringeUnits: 50,
        syringeCapacity: 100,
        injectionSite: 'Abdomen - Left',
      },
    ];
    expect(suggestNextInjectionSite(entries)).toBe('Abdomen - Right');
  });
});
