import { useMemo, useState } from 'react';
import {
  CalendarRange,
  FileSpreadsheet,
  PackagePlus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CurrencyCode, PriceItem, WeeklyPlanItem } from '../types';
import { formatCurrency, formatGbp, formatNumber } from '../utils/calculations';
import { loadUsdToGbpRate, saveUsdToGbpRate } from '../utils/storage';

interface WeeklyPlannerProps {
  planItems: WeeklyPlanItem[];
  spreadsheetItems: PriceItem[];
  onAddPlanItem: (item: WeeklyPlanItem) => void;
  onUpdatePlanItem: (item: WeeklyPlanItem) => void;
  onDeletePlanItem: (id: string) => void;
}

const QUICK_WEEKLY_FREQ = [
  { label: '1× / wk', value: 1 },
  { label: '2× / wk', value: 2 },
  { label: '3× / wk', value: 3 },
  { label: 'Daily (7×)', value: 7 },
  { label: '2× Daily (14×)', value: 14 },
];

interface ComputedPlanRow {
  item: WeeklyPlanItem;
  weeklyDoseLabel: string;
  unitsPerDose: number | null;
  weeklyCostNative: number;
  weeklyCostGbp: number;
  monthlyCostGbp: number;
  weeksPerPack: number | null;
}

function computePlanRow(item: WeeklyPlanItem, usdToGbpRate: number): ComputedPlanRow {
  const packCount = item.packCount > 0 ? item.packCount : 1;
  const dosesPerWeek = item.dosesPerWeek > 0 ? item.dosesPerWeek : 0;

  let costPerUseNative = 0;
  let weeksPerPack: number | null = null;
  let weeklyDoseLabel = `${formatNumber(dosesPerWeek, 1)}× / week`;
  let unitsPerDose: number | null = null;

  if (item.pricingMode === 'by-mg') {
    const totalMg = (item.totalMgPerPack ?? 0) * packCount;
    const doseMg = item.doseMgPerUse ?? 0;
    const weeklyMg = doseMg * dosesPerWeek;
    weeklyDoseLabel = `${formatNumber(weeklyMg, 2)} mg / week (${formatNumber(doseMg, 2)} mg × ${formatNumber(dosesPerWeek, 1)})`;

    if (totalMg > 0 && doseMg > 0) {
      costPerUseNative = (item.priceAmount / totalMg) * doseMg;
      const usesTotal = totalMg / doseMg;
      if (dosesPerWeek > 0) {
        weeksPerPack = usesTotal / dosesPerWeek;
      }
    }
    if (item.concentrationMgPerMl && item.concentrationMgPerMl > 0 && doseMg > 0) {
      unitsPerDose = (doseMg / item.concentrationMgPerMl) * 100;
    }
  } else {
    const totalUses = (item.usesPerPack ?? 0) * packCount;
    weeklyDoseLabel = `${formatNumber(dosesPerWeek, 1)} uses / week`;
    if (totalUses > 0) {
      costPerUseNative = item.priceAmount / totalUses;
      if (dosesPerWeek > 0) {
        weeksPerPack = totalUses / dosesPerWeek;
      }
    }
  }

  const weeklyCostNative = costPerUseNative * dosesPerWeek;
  const weeklyCostGbp =
    item.currency === 'USD' ? weeklyCostNative * usdToGbpRate : weeklyCostNative;
  const monthlyCostGbp = (weeklyCostGbp / 7) * 30;

  return {
    item,
    weeklyDoseLabel,
    unitsPerDose,
    weeklyCostNative,
    weeklyCostGbp,
    monthlyCostGbp,
    weeksPerPack,
  };
}

export function WeeklyPlanner({
  planItems,
  spreadsheetItems,
  onAddPlanItem,
  onUpdatePlanItem,
  onDeletePlanItem,
}: WeeklyPlannerProps) {
  const [usdRateInput, setUsdRateInput] = useState<string>(() => String(loadUsdToGbpRate()));
  const usdToGbpRate = useMemo(() => {
    const n = parseFloat(usdRateInput);
    return Number.isFinite(n) && n > 0 ? n : 0.79;
  }, [usdRateInput]);

  // Add-item form state (supports both spreadsheet autofill & custom products)
  const [addMode, setAddMode] = useState<'spreadsheet' | 'custom'>(
    spreadsheetItems.length > 0 ? 'spreadsheet' : 'custom'
  );
  const [nameInput, setNameInput] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [pricingMode, setPricingMode] = useState<'by-mg' | 'per-pack'>('by-mg');
  const [priceInput, setPriceInput] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('GBP');
  const [totalMgInput, setTotalMgInput] = useState('');
  const [packCountInput, setPackCountInput] = useState('1');
  const [doseMgInput, setDoseMgInput] = useState('2.5');
  const [usesPerPackInput, setUsesPerPackInput] = useState('100');
  const [dosesPerWeekInput, setDosesPerWeekInput] = useState('1');
  const [concInput, setConcInput] = useState('');
  const [notesInput, setNotesInput] = useState('');

  const handleUsdRateChange = (val: string) => {
    setUsdRateInput(val);
    const n = parseFloat(val);
    if (Number.isFinite(n) && n > 0) saveUsdToGbpRate(n);
  };

  const suggestions = useMemo(() => {
    if (addMode !== 'spreadsheet') return [];
    const q = nameInput.trim().toLowerCase();
    if (!q) return spreadsheetItems.slice(0, 8);
    return spreadsheetItems
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.supplier && item.supplier.toLowerCase().includes(q)) ||
          (item.sourceFile && item.sourceFile.toLowerCase().includes(q))
      )
      .slice(0, 10);
  }, [addMode, nameInput, spreadsheetItems]);

  const handlePickSpreadsheetItem = (item: PriceItem) => {
    setNameInput(item.name);
    setPriceInput(String(item.priceGbp));
    setCurrency(item.currency ?? 'GBP');
    const effectiveMg =
      item.totalMg ??
      (item.concentrationMgPerMl && item.vialVolumeMl
        ? item.concentrationMgPerMl * item.vialVolumeMl
        : undefined);
    setTotalMgInput(effectiveMg ? String(effectiveMg) : '');
    setPackCountInput(String(item.packCount || 1));
    setConcInput(item.concentrationMgPerMl ? String(item.concentrationMgPerMl) : '');
    setPricingMode('by-mg');
    setShowSuggestions(false);
  };

  const handleAddToPlan = (e: React.FormEvent) => {
    e.preventDefault();
    const price = parseFloat(priceInput);
    const dosesPerWeek = parseFloat(dosesPerWeekInput);
    if (!nameInput.trim() || !Number.isFinite(price) || price <= 0 || !Number.isFinite(dosesPerWeek) || dosesPerWeek <= 0) {
      return;
    }

    const totalMg = parseFloat(totalMgInput);
    const doseMg = parseFloat(doseMgInput);
    const usesPerPack = parseFloat(usesPerPackInput);
    const packCount = Math.max(1, parseInt(packCountInput, 10) || 1);
    const conc = parseFloat(concInput);

    const newItem: WeeklyPlanItem = {
      id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: nameInput.trim(),
      source: addMode,
      priceAmount: price,
      currency,
      pricingMode,
      totalMgPerPack:
        pricingMode === 'by-mg' && Number.isFinite(totalMg) && totalMg > 0
          ? totalMg
          : undefined,
      packCount,
      doseMgPerUse:
        pricingMode === 'by-mg' && Number.isFinite(doseMg) && doseMg > 0 ? doseMg : undefined,
      usesPerPack:
        pricingMode === 'per-pack' && Number.isFinite(usesPerPack) && usesPerPack > 0
          ? usesPerPack
          : undefined,
      dosesPerWeek,
      concentrationMgPerMl:
        pricingMode === 'by-mg' && Number.isFinite(conc) && conc > 0 ? conc : undefined,
      notes: notesInput.trim() || undefined,
    };

    onAddPlanItem(newItem);
    setNameInput('');
    setPriceInput('');
    setTotalMgInput('');
    setConcInput('');
    setNotesInput('');
  };

  const formLivePreview = useMemo(() => {
    const doseMg = parseFloat(doseMgInput);
    const conc = parseFloat(concInput);
    const dosesPerWeek = parseFloat(dosesPerWeekInput);
    const unitsPerDose =
      pricingMode === 'by-mg' &&
      Number.isFinite(doseMg) &&
      doseMg > 0 &&
      Number.isFinite(conc) &&
      conc > 0
        ? (doseMg / conc) * 100
        : null;
    const volumeMlPerDose = unitsPerDose !== null ? unitsPerDose / 100 : null;
    const weeklyUnits =
      unitsPerDose !== null && Number.isFinite(dosesPerWeek) && dosesPerWeek > 0
        ? unitsPerDose * dosesPerWeek
        : null;
    return { unitsPerDose, volumeMlPerDose, weeklyUnits };
  }, [pricingMode, doseMgInput, concInput, dosesPerWeekInput]);

  const computedRows = useMemo(
    () => planItems.map((item) => computePlanRow(item, usdToGbpRate)),
    [planItems, usdToGbpRate]
  );

  const totals = useMemo(() => {
    const weeklyGbp = computedRows.reduce((sum, r) => sum + r.weeklyCostGbp, 0);
    const monthlyGbp = (weeklyGbp / 7) * 30;
    const annualGbp = (weeklyGbp / 7) * 365;
    const totalDosesPerWeek = planItems.reduce((sum, i) => sum + (i.dosesPerWeek || 0), 0);
    return { weeklyGbp, monthlyGbp, annualGbp, totalDosesPerWeek };
  }, [computedRows, planItems]);

  return (
    <div className="space-y-6">
      {/* Combined Weekly Totals Hero */}
      <section className="rounded-2xl border-2 border-teal-600 bg-gradient-to-br from-teal-700 to-emerald-800 p-5 sm:p-6 text-white shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-teal-100 uppercase">
              <CalendarRange className="h-4 w-4" />
              Combined Weekly Plan Summary
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="text-4xl sm:text-5xl font-extrabold">
                {formatGbp(totals.weeklyGbp)}
              </span>
              <span className="text-lg font-bold text-teal-100">/ week</span>
            </div>
            <p className="mt-1 text-sm text-teal-100">
              {formatGbp(totals.monthlyGbp)} / month (30 days) · {formatGbp(totals.annualGbp)} /
              year
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <div className="rounded-xl bg-white/15 px-4 py-2.5 backdrop-blur-xs">
              <div className="text-xs text-teal-100">Products in Plan</div>
              <div className="text-2xl font-extrabold">{planItems.length}</div>
            </div>
            <div className="rounded-xl bg-white/15 px-4 py-2.5 backdrop-blur-xs">
              <div className="text-xs text-teal-100">Weekly Doses / Uses</div>
              <div className="text-2xl font-extrabold">
                {formatNumber(totals.totalDosesPerWeek, 1)}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/15 pt-3 text-xs text-teal-100">
          <span>USD items auto-converted into totals at:</span>
          <label className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 font-bold text-white">
            <span>1 USD = £</span>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={usdRateInput}
              onChange={(e) => handleUsdRateChange(e.target.value)}
              aria-label="Weekly plan USD to GBP rate"
              className="w-14 rounded bg-white px-1.5 py-0.5 text-slate-900 font-extrabold"
            />
            <span>GBP</span>
          </label>
        </div>
      </section>

      {/* Add Product to Weekly Plan (From Spreadsheet OR Custom) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Add Product to Weekly Plan</h2>
              <p className="text-xs text-slate-600">
                Autofill from your imported spreadsheets or add any custom product (needles, strips,
                meds).
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setAddMode('spreadsheet')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                addMode === 'spreadsheet'
                  ? 'bg-teal-700 text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              From Spreadsheet ({spreadsheetItems.length})
            </button>
            <button
              type="button"
              onClick={() => setAddMode('custom')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                addMode === 'custom'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Custom Product
            </button>
          </div>
        </div>

        <form onSubmit={handleAddToPlan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Product Name (with spreadsheet autofill when in spreadsheet mode) */}
            <div className="sm:col-span-2 relative">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {addMode === 'spreadsheet'
                  ? 'Search & Select Product from Spreadsheet'
                  : 'Custom Product Name'}
              </label>
              <input
                type="text"
                required
                value={nameInput}
                onFocus={() => addMode === 'spreadsheet' && setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (addMode === 'spreadsheet') setShowSuggestions(true);
                }}
                placeholder={
                  addMode === 'spreadsheet'
                    ? spreadsheetItems.length > 0
                      ? 'Start typing a product name...'
                      : 'Upload a spreadsheet in Prices (£) tab first, or switch to Custom Product'
                    : 'e.g. U-100 Insulin Syringes (100 pack), Test Strips, Supplement'
                }
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
              />

              {addMode === 'spreadsheet' && showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-auto rounded-xl border-2 border-teal-600 bg-white shadow-lg divide-y divide-slate-100">
                  {suggestions.map((item) => {
                    const curr: CurrencyCode = item.currency ?? 'GBP';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handlePickSpreadsheetItem(item);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-teal-50 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-slate-900">
                            {item.name}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {[item.totalMg ? `${item.totalMg} mg` : null, item.sourceFile]
                              .filter(Boolean)
                              .join(' · ')}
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

            {/* Price + Currency */}
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Price per Vial / Pack
              </label>
              <div className="flex gap-1.5">
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  aria-label="Product currency"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-sm font-bold"
                >
                  <option value="GBP">£ GBP</option>
                  <option value="USD">$ USD</option>
                </select>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder="e.g. 25.00"
                  className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-sm font-bold text-slate-900"
                />
              </div>
            </div>

            {/* Pricing Mode */}
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Calculate Cost By
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setPricingMode('by-mg')}
                  className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
                    pricingMode === 'by-mg'
                      ? 'bg-white text-teal-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  mg (Vials)
                </button>
                <button
                  type="button"
                  onClick={() => setPricingMode('per-pack')}
                  className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
                    pricingMode === 'per-pack'
                      ? 'bg-white text-teal-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Uses / Pack
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {pricingMode === 'by-mg' ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Total mg per Vial / Pack
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={totalMgInput}
                    onChange={(e) => setTotalMgInput(e.target.value)}
                    placeholder="e.g. 10"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Dose per Injection (mg)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={doseMgInput}
                    onChange={(e) => setDoseMgInput(e.target.value)}
                    placeholder="e.g. 2.5"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Optional: Conc. (mg/mL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={concInput}
                    onChange={(e) => setConcInput(e.target.value)}
                    placeholder="e.g. 5"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                  {formLivePreview.unitsPerDose !== null && (
                    <div className="mt-1.5 rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-1 text-xs font-bold text-teal-900">
                      Draw: {formatNumber(formLivePreview.unitsPerDose, 1)} U-100 units (
                      {formatNumber(formLivePreview.volumeMlPerDose ?? 0, 2)} mL)
                      {formLivePreview.weeklyUnits !== null && (
                        <span className="block text-[11px] font-semibold text-teal-700">
                          {formatNumber(formLivePreview.weeklyUnits, 1)} units / week total
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Uses / Items per Pack
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="any"
                    inputMode="decimal"
                    value={usesPerPackInput}
                    onChange={(e) => setUsesPerPackInput(e.target.value)}
                    placeholder="e.g. 100 syringes"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Packs Bought Together
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={packCountInput}
                    onChange={(e) => setPackCountInput(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="e.g. Boots, Amazon UK"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}

            {/* Doses per week */}
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Doses / Uses per Week
              </label>
              <input
                type="number"
                required
                min="0.1"
                step="any"
                inputMode="decimal"
                value={dosesPerWeekInput}
                onChange={(e) => setDosesPerWeekInput(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-sm font-bold"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {QUICK_WEEKLY_FREQ.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setDosesPerWeekInput(String(f.value))}
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold border cursor-pointer ${
                      parseFloat(dosesPerWeekInput) === f.value
                        ? 'border-teal-600 bg-teal-700 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-800 transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add to Weekly Plan
            </button>
          </div>
        </form>
      </section>

      {/* Weekly Plan Breakdown List */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Weekly Products &amp; Cost Breakdown ({planItems.length})
        </h2>

        {computedRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
            <p className="font-semibold text-slate-800">Your weekly plan is empty</p>
            <p className="mt-1 text-sm text-slate-600">
              Add products from your spreadsheet or enter custom items above to see combined weekly
              doses and costs in £ GBP.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {computedRows.map(
              ({
                item,
                weeklyDoseLabel,
                unitsPerDose,
                weeklyCostNative,
                weeklyCostGbp,
                monthlyCostGbp,
                weeksPerPack,
              }) => (
                <article
                  key={item.id}
                  className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-extrabold text-slate-900">{item.name}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          item.source === 'spreadsheet'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-200 text-slate-800'
                        }`}
                      >
                        {item.source === 'spreadsheet' ? 'Spreadsheet' : 'Custom'}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        Pack: {formatCurrency(item.priceAmount, item.currency)}
                        {item.pricingMode === 'by-mg' && item.totalMgPerPack
                          ? ` (${item.totalMgPerPack} mg)`
                          : item.usesPerPack
                            ? ` (${item.usesPerPack} uses)`
                            : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700">
                      <span className="font-semibold text-teal-900">{weeklyDoseLabel}</span>
                      {unitsPerDose !== null && (
                        <span className="rounded-lg bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800 border border-teal-200">
                          {formatNumber(unitsPerDose, 1)} U-100 units / dose (
                          {formatNumber(unitsPerDose / 100, 2)} mL) ·{' '}
                          {formatNumber(unitsPerDose * item.dosesPerWeek, 1)} U / wk
                        </span>
                      )}
                      {weeksPerPack !== null && (
                        <span className="text-xs font-semibold text-slate-600">
                          1 pack lasts <strong>{formatNumber(weeksPerPack, 1)} weeks</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick inline adjusters + Cost readout */}
                  <div className="flex flex-wrap items-center gap-3">
                    {item.pricingMode === 'by-mg' && (
                      <>
                        <label className="text-xs font-bold text-slate-600">
                          Dose (mg)
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.doseMgPerUse ?? ''}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              onUpdatePlanItem({
                                ...item,
                                doseMgPerUse: Number.isFinite(val) && val > 0 ? val : 0,
                              });
                            }}
                            className="ml-1.5 w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm font-bold text-slate-900"
                          />
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          Conc (mg/mL)
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="—"
                            value={item.concentrationMgPerMl ?? ''}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              onUpdatePlanItem({
                                ...item,
                                concentrationMgPerMl:
                                  Number.isFinite(val) && val > 0 ? val : undefined,
                              });
                            }}
                            className="ml-1.5 w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm font-bold text-slate-900"
                          />
                        </label>
                      </>
                    )}

                    <label className="text-xs font-bold text-slate-600">
                      ×/wk
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={item.dosesPerWeek}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdatePlanItem({
                            ...item,
                            dosesPerWeek: Number.isFinite(val) && val >= 0 ? val : 0,
                          });
                        }}
                        className="ml-1.5 w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm font-bold text-slate-900"
                      />
                    </label>

                    <div className="min-w-[125px] text-right">
                      <div className="text-base font-extrabold text-teal-900">
                        {formatGbp(weeklyCostGbp)} / wk
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        {formatGbp(monthlyCostGbp)} / mo
                        {item.currency === 'USD'
                          ? ` (${formatCurrency(weeklyCostNative, 'USD')}/wk)`
                          : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeletePlanItem(item.id)}
                      aria-label={`Remove ${item.name} from weekly plan`}
                      className="rounded-xl p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              )
            )}
          </div>
        )}
      </section>
    </div>
  );
}
