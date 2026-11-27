import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Calculator,
  CheckCircle2,
  FlaskConical,
  Info,
  NotebookPen,
  Syringe,
  Trash2,
} from 'lucide-react';
import type {
  BloodSugarContext,
  BloodSugarUnit,
  ConcentrationMode,
  DiaryEntry,
  DoseUnit,
  InjectionSite,
  MedicationPreset,
  SyringeCapacity,
} from '../types';
import {
  calculateDosage,
  formatGbp,
  formatNumber,
  INJECTION_SITES,
  suggestNextInjectionSite,
} from '../utils/calculations';
import { SyringeVisual } from './SyringeVisual';

export interface CalculatorPrefill {
  medicationName?: string;
  concentrationMgPerMl?: number;
  vialTotalMg?: number;
  vialVolumeMl?: number;
  priceGbp?: number;
  doseValue?: number;
  doseUnit?: DoseUnit;
  nonce: number;
}

interface DosageCalculatorProps {
  presets: MedicationPreset[];
  diaryEntries: DiaryEntry[];
  prefill: CalculatorPrefill | null;
  onSavePreset: (preset: MedicationPreset) => void;
  onDeletePreset: (id: string) => void;
  onLogDose: (entry: DiaryEntry) => void;
  onNavigateToDiary: () => void;
}

const QUICK_DOSES_MG = [0.25, 0.5, 1, 1.5, 2.5, 5, 7.5, 10];
const SYRINGE_OPTIONS: Array<{ value: SyringeCapacity; label: string; sub: string }> = [
  { value: 30, label: '30 units', sub: '0.3 mL U-100' },
  { value: 50, label: '50 units', sub: '0.5 mL U-100' },
  { value: 100, label: '100 units', sub: '1.0 mL U-100' },
];

export function DosageCalculator({
  presets,
  diaryEntries,
  prefill,
  onSavePreset,
  onDeletePreset,
  onLogDose,
  onNavigateToDiary,
}: DosageCalculatorProps) {
  const [medicationName, setMedicationName] = useState<string>(
    presets[0]?.name ?? 'My Diabetes Medication'
  );
  const [concentrationMode, setConcentrationMode] = useState<ConcentrationMode>('direct');
  const [directConcentration, setDirectConcentration] = useState<string>(
    String(presets[0]?.concentrationMgPerMl ?? 5)
  );
  const [vialTotalMg, setVialTotalMg] = useState<string>(
    presets[0]?.vialTotalMg ? String(presets[0].vialTotalMg) : '10'
  );
  const [vialVolumeMl, setVialVolumeMl] = useState<string>(
    presets[0]?.vialVolumeMl ? String(presets[0].vialVolumeMl) : '2'
  );
  const [doseValue, setDoseValue] = useState<string>(
    String(presets[0]?.defaultDose ?? 2.5)
  );
  const [doseUnit, setDoseUnit] = useState<DoseUnit>(presets[0]?.defaultDoseUnit ?? 'mg');
  const [syringeCapacity, setSyringeCapacity] = useState<SyringeCapacity>(
    presets[0]?.defaultSyringeCapacity ?? 100
  );
  const [vialPriceGbp, setVialPriceGbp] = useState<string>(
    presets[0]?.priceGbp ? String(presets[0].priceGbp) : ''
  );

  // Quick-log modal/panel state
  const [showLogPanel, setShowLogPanel] = useState(false);
  const [logSite, setLogSite] = useState<InjectionSite>(() =>
    suggestNextInjectionSite(diaryEntries)
  );
  const [logBloodSugar, setLogBloodSugar] = useState<string>('');
  const [logBloodSugarUnit, setLogBloodSugarUnit] = useState<BloodSugarUnit>('mmol/L');
  const [logBloodSugarContext, setLogBloodSugarContext] =
    useState<BloodSugarContext>('Fasting');
  const [logNotes, setLogNotes] = useState<string>('');
  const [justLoggedBanner, setJustLoggedBanner] = useState(false);
  const [presetSavedBanner, setPresetSavedBanner] = useState(false);

  // Apply external prefill (e.g. from Price Calculator)
  useEffect(() => {
    if (!prefill) return;
    if (prefill.medicationName) setMedicationName(prefill.medicationName);
    if (prefill.concentrationMgPerMl && prefill.concentrationMgPerMl > 0) {
      setConcentrationMode('direct');
      setDirectConcentration(String(Number(prefill.concentrationMgPerMl.toFixed(4))));
    } else if (prefill.vialTotalMg && prefill.vialVolumeMl) {
      setConcentrationMode('vial');
    }
    if (prefill.vialTotalMg) setVialTotalMg(String(prefill.vialTotalMg));
    if (prefill.vialVolumeMl) setVialVolumeMl(String(prefill.vialVolumeMl));
    if (prefill.priceGbp !== undefined) setVialPriceGbp(String(prefill.priceGbp));
    if (prefill.doseValue !== undefined) setDoseValue(String(prefill.doseValue));
    if (prefill.doseUnit) setDoseUnit(prefill.doseUnit);
  }, [prefill]);

  const result = useMemo(
    () =>
      calculateDosage({
        doseValue: parseFloat(doseValue),
        doseUnit,
        concentrationMode,
        directConcentrationMgPerMl: parseFloat(directConcentration),
        vialTotalMg: parseFloat(vialTotalMg),
        vialVolumeMl: parseFloat(vialVolumeMl),
        syringeCapacity,
        vialPriceGbp: vialPriceGbp.trim() ? parseFloat(vialPriceGbp) : undefined,
      }),
    [
      doseValue,
      doseUnit,
      concentrationMode,
      directConcentration,
      vialTotalMg,
      vialVolumeMl,
      syringeCapacity,
      vialPriceGbp,
    ]
  );

  const recommendedSite = useMemo(
    () => suggestNextInjectionSite(diaryEntries),
    [diaryEntries]
  );

  const handleLoadPreset = (preset: MedicationPreset) => {
    setMedicationName(preset.name);
    setConcentrationMode('direct');
    setDirectConcentration(String(preset.concentrationMgPerMl));
    setVialTotalMg(preset.vialTotalMg ? String(preset.vialTotalMg) : '');
    setVialVolumeMl(preset.vialVolumeMl ? String(preset.vialVolumeMl) : '');
    setDoseValue(String(preset.defaultDose));
    setDoseUnit(preset.defaultDoseUnit);
    setSyringeCapacity(preset.defaultSyringeCapacity);
    setVialPriceGbp(preset.priceGbp ? String(preset.priceGbp) : '');
  };

  const handleSaveCurrentPreset = () => {
    if (!result.valid) return;
    const trimmedName = medicationName.trim() || `Vial (${formatNumber(result.concentrationMgPerMl, 2)} mg/mL)`;
    const existing = presets.find(
      (p) => p.name.toLowerCase() === trimmedName.toLowerCase()
    );
    const newPreset: MedicationPreset = {
      id: existing?.id ?? `preset-${Date.now()}`,
      name: trimmedName,
      concentrationMgPerMl: Number(result.concentrationMgPerMl.toFixed(4)),
      vialTotalMg: parseFloat(vialTotalMg) > 0 ? parseFloat(vialTotalMg) : undefined,
      vialVolumeMl: parseFloat(vialVolumeMl) > 0 ? parseFloat(vialVolumeMl) : undefined,
      defaultDose: parseFloat(doseValue) || 1,
      defaultDoseUnit: doseUnit,
      defaultSyringeCapacity: syringeCapacity,
      priceGbp: parseFloat(vialPriceGbp) > 0 ? parseFloat(vialPriceGbp) : undefined,
    };
    onSavePreset(newPreset);
    setPresetSavedBanner(true);
    setTimeout(() => setPresetSavedBanner(false), 3000);
  };

  const handleOpenLogPanel = () => {
    setLogSite(recommendedSite);
    setShowLogPanel(true);
  };

  const handleConfirmLogDose = () => {
    if (!result.valid) return;
    const parsedBs = logBloodSugar.trim() ? parseFloat(logBloodSugar) : undefined;
    const entry: DiaryEntry = {
      id: `dose-${Date.now()}`,
      timestamp: new Date().toISOString(),
      medicationName: medicationName.trim() || 'Diabetes Medication',
      doseMg: Number(result.doseMg.toFixed(4)),
      doseDisplayValue: parseFloat(doseValue),
      doseDisplayUnit: doseUnit,
      concentrationMgPerMl: Number(result.concentrationMgPerMl.toFixed(4)),
      volumeMl: Number(result.volumeMl.toFixed(4)),
      syringeUnits: Number(result.unitsU100.toFixed(2)),
      syringeCapacity,
      injectionSite: logSite,
      bloodSugar: parsedBs && Number.isFinite(parsedBs) ? parsedBs : undefined,
      bloodSugarUnit: parsedBs && Number.isFinite(parsedBs) ? logBloodSugarUnit : undefined,
      bloodSugarContext:
        parsedBs && Number.isFinite(parsedBs) ? logBloodSugarContext : undefined,
      estimatedCostGbp:
        result.costPerDoseGbp !== null ? Number(result.costPerDoseGbp.toFixed(2)) : undefined,
      notes: logNotes.trim() || undefined,
    };
    onLogDose(entry);
    setShowLogPanel(false);
    setLogBloodSugar('');
    setLogNotes('');
    setJustLoggedBanner(true);
    setTimeout(() => setJustLoggedBanner(false), 5000);
  };

  return (
    <div className="space-y-6">
      {/* Saved Vial Presets Strip */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Saved Vials &amp; Presets</h2>
            <p className="text-sm text-slate-600">
              Tap a saved vial to load its concentration and typical dose immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveCurrentPreset}
            disabled={!result.valid}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-50 px-3.5 py-2 text-sm font-semibold text-teal-900 border border-teal-200 hover:bg-teal-100 disabled:opacity-40 transition cursor-pointer"
          >
            <BookmarkPlus className="h-4 w-4" />
            Save Current Vial
          </button>
        </div>

        {presetSavedBanner && (
          <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-sm font-medium text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            Saved &ldquo;{medicationName || 'Vial'}&rdquo; to presets!
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          {presets.map((preset) => (
            <div
              key={preset.id}
              className="group inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 hover:border-teal-400 hover:bg-teal-50/60 transition"
            >
              <button
                type="button"
                onClick={() => handleLoadPreset(preset)}
                className="px-3.5 py-2 text-left cursor-pointer"
              >
                <div className="text-sm font-bold text-slate-900">{preset.name}</div>
                <div className="text-xs text-slate-600">
                  {formatNumber(preset.concentrationMgPerMl, 2)} mg/mL · Default{' '}
                  {preset.defaultDose} {preset.defaultDoseUnit}
                  {preset.priceGbp ? ` · ${formatGbp(preset.priceGbp)}` : ''}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onDeletePreset(preset.id)}
                title={`Remove ${preset.name}`}
                aria-label={`Remove preset ${preset.name}`}
                className="mr-1.5 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Main Two-Column Calculator */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Inputs */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">1. Enter Vial &amp; Dose</h2>
              <p className="text-xs text-slate-600">U-100 insulin syringe (100 units = 1 mL)</p>
            </div>
          </div>

          {/* Medication Name */}
          <div>
            <label
              htmlFor="calc-med-name"
              className="mb-1.5 block text-sm font-bold text-slate-800"
            >
              Medication Name
            </label>
            <input
              id="calc-med-name"
              type="text"
              value={medicationName}
              onChange={(e) => setMedicationName(e.target.value)}
              placeholder="e.g. Morning Medication Vial"
              className="w-full rounded-xl border-2 border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-base font-medium text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Vial Concentration Mode Toggle */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">Vial Concentration</span>
              <div className="inline-flex rounded-lg bg-slate-200/80 p-1">
                <button
                  type="button"
                  onClick={() => setConcentrationMode('direct')}
                  className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    concentrationMode === 'direct'
                      ? 'bg-white text-teal-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Direct (mg/mL)
                </button>
                <button
                  type="button"
                  onClick={() => setConcentrationMode('vial')}
                  className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    concentrationMode === 'vial'
                      ? 'bg-white text-teal-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Total mg ÷ mL
                </button>
              </div>
            </div>

            {concentrationMode === 'direct' ? (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="direct-conc"
                    className="mb-1 block text-sm font-semibold text-slate-700"
                  >
                    Concentration on vial label (mg/mL)
                  </label>
                  <div className="relative">
                    <input
                      id="direct-conc"
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={directConcentration}
                      onChange={(e) => setDirectConcentration(e.target.value)}
                      placeholder="e.g. 5"
                      className="w-full rounded-xl border-2 border-slate-300 bg-white py-2.5 pl-3.5 pr-20 text-lg font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500">
                      mg/mL
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="optional-vial-vol"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Optional: Vial total volume (mL) — for doses per vial &amp; cost
                  </label>
                  <div className="relative">
                    <input
                      id="optional-vial-vol"
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={vialVolumeMl}
                      onChange={(e) => setVialVolumeMl(e.target.value)}
                      placeholder="e.g. 2"
                      className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-3.5 pr-14 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                      mL
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="vial-total-mg"
                      className="mb-1 block text-xs font-bold text-slate-700"
                    >
                      Total mg in vial
                    </label>
                    <div className="relative">
                      <input
                        id="vial-total-mg"
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={vialTotalMg}
                        onChange={(e) => setVialTotalMg(e.target.value)}
                        placeholder="10"
                        className="w-full rounded-xl border-2 border-slate-300 bg-white py-2.5 pl-3 pr-11 text-base font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                        mg
                      </span>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="vial-vol-ml"
                      className="mb-1 block text-xs font-bold text-slate-700"
                    >
                      Liquid volume (mL)
                    </label>
                    <div className="relative">
                      <input
                        id="vial-vol-ml"
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={vialVolumeMl}
                        onChange={(e) => setVialVolumeMl(e.target.value)}
                        placeholder="2"
                        className="w-full rounded-xl border-2 border-slate-300 bg-white py-2.5 pl-3 pr-11 text-base font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                        mL
                      </span>
                    </div>
                  </div>
                </div>
                {result.concentrationMgPerMl > 0 && (
                  <div className="rounded-lg bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-900 border border-teal-200">
                    Calculated concentration:{' '}
                    <span className="font-bold">
                      {formatNumber(result.concentrationMgPerMl, 3)} mg/mL
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Desired Dose Input */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="desired-dose" className="text-sm font-bold text-slate-800">
                Prescribed Dose to Inject
              </label>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                {(['mg', 'mcg'] as DoseUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setDoseUnit(u)}
                    className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                      doseUnit === u
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <input
                id="desired-dose"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={doseValue}
                onChange={(e) => setDoseValue(e.target.value)}
                placeholder="e.g. 2.5"
                className="w-full rounded-xl border-2 border-slate-300 bg-white py-3 pl-4 pr-16 text-xl font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-base font-bold text-slate-500">
                {doseUnit}
              </span>
            </div>

            {doseUnit === 'mg' && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_DOSES_MG.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setDoseValue(String(q))}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition cursor-pointer ${
                      parseFloat(doseValue) === q
                        ? 'border-teal-600 bg-teal-700 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400'
                    }`}
                  >
                    {q} mg
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Syringe Capacity */}
          <div>
            <span className="mb-1.5 block text-sm font-bold text-slate-800">
              U-100 Insulin Syringe Size
            </span>
            <div className="grid grid-cols-3 gap-2">
              {SYRINGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSyringeCapacity(opt.value)}
                  className={`rounded-xl border-2 p-2.5 text-center transition cursor-pointer ${
                    syringeCapacity === opt.value
                      ? 'border-teal-600 bg-teal-50 text-teal-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-bold">{opt.label}</div>
                  <div className="text-xs text-slate-500">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Optional Vial Price in GBP */}
          <div>
            <label
              htmlFor="vial-price-gbp"
              className="mb-1 block text-sm font-bold text-slate-800"
            >
              Optional: Vial Cost (£ GBP)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-slate-500">
                £
              </span>
              <input
                id="vial-price-gbp"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={vialPriceGbp}
                onChange={(e) => setVialPriceGbp(e.target.value)}
                placeholder="e.g. 85.00"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-8 pr-4 text-base font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* Right: Results & Syringe Visual */}
        <section className="lg:col-span-7 space-y-5">
          {/* Primary Result Banner */}
          <div
            className={`rounded-2xl border-2 p-5 sm:p-6 shadow-xs ${
              !result.valid
                ? 'border-slate-200 bg-white'
                : result.exceedsOneMl
                  ? 'border-red-300 bg-red-50/70'
                  : result.exceedsSyringe
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-teal-600 bg-gradient-to-br from-teal-700 to-emerald-800 text-white'
            }`}
          >
            {result.valid ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div
                      className={`flex items-center gap-2 text-xs font-bold tracking-wider uppercase ${
                        result.exceedsSyringe ? 'text-slate-700' : 'text-teal-100'
                      }`}
                    >
                      <Syringe className="h-4 w-4" />
                      U-100 Insulin Syringe Draw Amount
                    </div>
                    <div className="mt-1 flex items-baseline gap-3">
                      <span
                        className={`text-5xl sm:text-6xl font-extrabold tracking-tight ${
                          result.exceedsOneMl
                            ? 'text-red-800'
                            : result.exceedsSyringe
                              ? 'text-amber-900'
                              : 'text-white'
                        }`}
                      >
                        {formatNumber(result.unitsU100, 1)}
                      </span>
                      <span
                        className={`text-2xl font-bold ${
                          result.exceedsSyringe ? 'text-slate-800' : 'text-teal-100'
                        }`}
                      >
                        units
                      </span>
                    </div>
                  </div>

                  <div
                    className={`rounded-xl px-4 py-3 text-right ${
                      result.exceedsSyringe
                        ? 'bg-white/90 text-slate-900 border border-slate-200'
                        : 'bg-white/15 text-white backdrop-blur-xs'
                    }`}
                  >
                    <div className="text-xs font-semibold opacity-85">Exact Volume</div>
                    <div className="text-2xl font-extrabold">
                      {formatNumber(result.volumeMl, 3)} mL
                    </div>
                    <div className="text-xs opacity-85">
                      at {formatNumber(result.concentrationMgPerMl, 2)} mg/mL
                    </div>
                  </div>
                </div>

                {/* Quick stat strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                  <div
                    className={`rounded-xl px-3.5 py-2.5 ${
                      result.exceedsSyringe ? 'bg-white border border-slate-200' : 'bg-white/12'
                    }`}
                  >
                    <div className="text-xs opacity-80">Dose</div>
                    <div className="text-base font-bold">
                      {formatNumber(result.doseMg, 3)} mg
                    </div>
                  </div>

                  <div
                    className={`rounded-xl px-3.5 py-2.5 ${
                      result.exceedsSyringe ? 'bg-white border border-slate-200' : 'bg-white/12'
                    }`}
                  >
                    <div className="text-xs opacity-80">Doses per Vial</div>
                    <div className="text-base font-bold">
                      {result.dosesPerVial !== null
                        ? `${formatNumber(result.dosesPerVial, 1)} doses`
                        : 'Add vial mL'}
                    </div>
                  </div>

                  <div
                    className={`col-span-2 sm:col-span-1 rounded-xl px-3.5 py-2.5 ${
                      result.exceedsSyringe ? 'bg-white border border-slate-200' : 'bg-white/12'
                    }`}
                  >
                    <div className="text-xs opacity-80">Est. Cost / Dose</div>
                    <div className="text-base font-bold">
                      {result.costPerDoseGbp !== null
                        ? formatGbp(result.costPerDoseGbp)
                        : 'Add £ & vial mL'}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-slate-600">
                <Calculator className="mx-auto mb-2 h-8 w-8 text-slate-400" />
                <p className="font-semibold text-slate-800">
                  Enter a valid vial concentration (mg/mL) and dose above
                </p>
                <p className="text-sm">
                  The syringe units and visual guide will appear automatically.
                </p>
              </div>
            )}
          </div>

          {/* Warnings */}
          {result.warnings.length > 0 && (
            <div className="space-y-2.5">
              {result.warnings.map((w, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-sm font-medium ${
                    w.level === 'danger'
                      ? 'border-red-300 bg-red-50 text-red-900'
                      : w.level === 'warning'
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-sky-200 bg-sky-50 text-sky-950'
                  }`}
                >
                  {w.level === 'info' ? (
                    <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
                  ) : (
                    <AlertTriangle
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        w.level === 'danger' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    />
                  )}
                  <span>{w.message}</span>
                </div>
              ))}
            </div>
          )}

          {/* Visual Syringe */}
          <SyringeVisual
            units={result.unitsU100}
            volumeMl={result.volumeMl}
            capacity={syringeCapacity}
            valid={result.valid}
          />

          {/* Step-by-step math verification */}
          {result.valid && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <h3 className="mb-2.5 text-sm font-bold text-slate-900">
                Step-by-Step Verification
              </h3>
              <ol className="space-y-1.5 text-sm text-slate-700">
                <li>
                  <span className="font-bold text-slate-900">1. Volume to draw:</span>{' '}
                  {formatNumber(result.doseMg, 3)} mg ÷{' '}
                  {formatNumber(result.concentrationMgPerMl, 3)} mg/mL ={' '}
                  <strong className="text-teal-800">{formatNumber(result.volumeMl, 4)} mL</strong>
                </li>
                <li>
                  <span className="font-bold text-slate-900">2. Convert to U-100 units:</span>{' '}
                  {formatNumber(result.volumeMl, 4)} mL × 100 units/mL ={' '}
                  <strong className="text-teal-800">
                    {formatNumber(result.unitsU100, 2)} units
                  </strong>
                </li>
              </ol>
            </div>
          )}

          {/* One-click Log to Diary */}
          {justLoggedBanner && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
              <div className="flex items-center gap-2.5 font-semibold">
                <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                Dose saved to Diary!
              </div>
              <button
                type="button"
                onClick={onNavigateToDiary}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                View Diary
              </button>
            </div>
          )}

          {result.valid && !showLogPanel && (
            <button
              type="button"
              onClick={handleOpenLogPanel}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-slate-900 px-5 py-4 text-base font-bold text-white shadow-sm hover:bg-slate-800 transition cursor-pointer"
            >
              <NotebookPen className="h-5 w-5" />
              Log {formatNumber(result.unitsU100, 1)} Units ({formatNumber(result.doseMg, 2)} mg) to
              Dosage Diary
            </button>
          )}

          {result.valid && showLogPanel && (
            <div className="rounded-2xl border-2 border-teal-600 bg-white p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">
                  Save This Injection to Diary
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLogPanel(false)}
                  className="text-sm font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div>
                <span className="mb-1.5 block text-sm font-bold text-slate-800">
                  Injection Site (Recommended next:{' '}
                  <span className="text-teal-700">{recommendedSite}</span>)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {INJECTION_SITES.map((site) => (
                    <button
                      key={site}
                      type="button"
                      onClick={() => setLogSite(site)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold text-left transition cursor-pointer ${
                        logSite === site
                          ? 'border-teal-600 bg-teal-700 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-teal-400'
                      }`}
                    >
                      {site}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Blood Sugar (optional)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={logBloodSugar}
                    onChange={(e) => setLogBloodSugar(e.target.value)}
                    placeholder={logBloodSugarUnit === 'mmol/L' ? 'e.g. 6.4' : 'e.g. 115'}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Unit</label>
                  <select
                    value={logBloodSugarUnit}
                    onChange={(e) => setLogBloodSugarUnit(e.target.value as BloodSugarUnit)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold bg-white"
                  >
                    <option value="mmol/L">mmol/L (UK)</option>
                    <option value="mg/dL">mg/dL</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">When</label>
                  <select
                    value={logBloodSugarContext}
                    onChange={(e) =>
                      setLogBloodSugarContext(e.target.value as BloodSugarContext)
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold bg-white"
                  >
                    <option value="Fasting">Fasting</option>
                    <option value="Before Meal">Before Meal</option>
                    <option value="After Meal">After Meal</option>
                    <option value="Bedtime">Bedtime</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="e.g. Felt well, took before breakfast"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="button"
                onClick={handleConfirmLogDose}
                className="w-full rounded-xl bg-teal-700 py-3 text-base font-bold text-white hover:bg-teal-800 transition cursor-pointer"
              >
                Confirm &amp; Save to Diary
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
