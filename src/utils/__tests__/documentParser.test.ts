import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  extractItemsFromPdfLines,
  extractItemsFromSheet,
  extractMedicalSpecsFromText,
  parsePriceGbp,
  parsePriceWithCurrency,
  parseSpreadsheetBuffer,
} from '../documentParser';

describe('Document & Price Parser (Excel, CSV, PDF)', () => {
  it('parses GBP currency values cleanly', () => {
    expect(parsePriceGbp('£89.50')).toBeCloseTo(89.5, 5);
    expect(parsePriceGbp('GBP 124.00')).toBeCloseTo(124, 5);
    expect(parsePriceGbp('£1,250.25')).toBeCloseTo(1250.25, 5);
    expect(parsePriceGbp('45.00')).toBeCloseTo(45, 5);
    expect(parsePriceGbp('Not a price')).toBeNull();
  });

  it('extracts concentration, total mg, volume mL, and pack count from text', () => {
    const specs = extractMedicalSpecsFromText('Medication Vial 10 mg (2 mL) pack of 2');
    expect(specs.totalMg).toBe(10);
    expect(specs.vialVolumeMl).toBe(2);
    expect(specs.concentrationMgPerMl).toBeCloseTo(5, 5);
    expect(specs.packCount).toBe(2);

    const concOnly = extractMedicalSpecsFromText('Solution 5 mg/mL in 3 mL vial');
    expect(concOnly.concentrationMgPerMl).toBe(5);
    expect(concOnly.vialVolumeMl).toBe(3);
    expect(concOnly.totalMg).toBe(15);
  });

  it('parses a real Excel (.xlsx) workbook buffer and auto-maps columns', () => {
    const ws = XLSX.utils.json_to_sheet([
      { Medication: 'Vial A 5mg', Volume: '2 mL', 'Price (£)': '£55.00', Pharmacy: 'UK Meds' },
      { Medication: 'Vial B 10mg', Volume: '2 mL', 'Price (£)': '£90.00', Pharmacy: 'UK Meds' },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Prices');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const parsed = parseSpreadsheetBuffer(out, 'test-prices.xlsx');
    expect(parsed.sheets).toHaveLength(1);

    const sheet = parsed.sheets[0];
    const items = extractItemsFromSheet(sheet, sheet.suggestedMapping, parsed.fileName);
    expect(items).toHaveLength(2);
    expect(items[0].priceGbp).toBe(55);
    expect(items[0].totalMg).toBe(5);
    expect(items[0].vialVolumeMl).toBe(2);
    expect(items[0].concentrationMgPerMl).toBeCloseTo(2.5, 5);
    expect(items[1].priceGbp).toBe(90);
    expect(items[1].concentrationMgPerMl).toBeCloseTo(5, 5);
  });

  it('extracts GBP prices and specs from reconstructed PDF text lines', () => {
    const lines = [
      { page: 1, text: 'Pharmacy Price List — November 2026' },
      { page: 1, text: 'Diabetes Vial 5 mg (2 mL) | £58.00' },
      { page: 1, text: 'Diabetes Vial 10 mg (5 mg/mL, 2 mL) | £89.50' },
      { page: 1, text: 'Subtotal | £147.50' },
      { page: 1, text: 'Delivery | £4.99' },
    ];

    const items = extractItemsFromPdfLines(lines, 'pharmacy-quote.pdf');
    expect(items).toHaveLength(2);
    expect(items[0].name).toContain('Diabetes Vial 5 mg');
    expect(items[0].priceGbp).toBe(58);
    expect(items[0].totalMg).toBe(5);
    expect(items[1].priceGbp).toBe(89.5);
    expect(items[1].concentrationMgPerMl).toBe(5);
    expect(items[1].currency).toBe('GBP');
  });

  it('detects USD ($) prices in headerless spreadsheet tables without losing row 1', () => {
    expect(parsePriceWithCurrency('$15')).toEqual({ amount: 15, currency: 'USD' });
    expect(parsePriceWithCurrency('$130')).toEqual({ amount: 130, currency: 'USD' });
    expect(parsePriceWithCurrency('£15.00')).toEqual({ amount: 15, currency: 'GBP' });

    const ws = XLSX.utils.aoa_to_sheet([
      ['Product Alpha', '250mg', '$15', '$130'],
      ['Product Beta', '10mg', '$25', '$210'],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Table 2');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const parsed = parseSpreadsheetBuffer(out, 'usd-tables.xlsx');
    const sheet = parsed.sheets[0];
    expect(sheet.hasHeaderRow).toBe(false);
    expect(sheet.rows).toHaveLength(2);

    const items = extractItemsFromSheet(sheet, sheet.suggestedMapping, parsed.fileName);
    expect(items).toHaveLength(2);
    expect(items[0].priceGbp).toBe(15);
    expect(items[0].currency).toBe('USD');
    expect(items[0].totalMg).toBe(250);
    expect(items[1].priceGbp).toBe(25);
    expect(items[1].currency).toBe('USD');
  });

  it('extracts USD prices cleanly from PDF lines', () => {
    const lines = [
      { page: 1, text: 'Medication Vial 10mg | $45.00' },
      { page: 1, text: 'Medication Vial 20mg | USD 80.00' },
    ];
    const items = extractItemsFromPdfLines(lines, 'usd-quote.pdf');
    expect(items).toHaveLength(2);
    expect(items[0].priceGbp).toBe(45);
    expect(items[0].currency).toBe('USD');
    expect(items[1].priceGbp).toBe(80);
    expect(items[1].currency).toBe('USD');
  });
});
