import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Calculator,
  CheckCircle2,
  Info,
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
  const [showDetailedSyringe, setShowDetailedSyringe] = useState(false);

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
    <div className="space-y-5">
      {/* Compact Saved Vial Pills Strip (debloated — keeps calculator high on screen) */}
      <section className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Saved vials:</span>
          {presets.map((preset) => (
            <div
              key={preset.id}
              className="inline-flex items-center rounded-full border border-slate-200 bg-white hover:border-teal-400 transition"
            >
              <button
                type="button"
                onClick={() => handleLoadPreset(preset)}
                className="px-3 py-1 text-left cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-900">{preset.name}</span>
                <span className="ml-1.5 text-[11px] text-slate-500">
                  {formatNumber(preset.concentrationMgPerMl, 2)} mg/mL · {preset.defaultDose}{' '}
                  {preset.defaultDoseUnit}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onDeletePreset(preset.id)}
                title={`Remove ${preset.name}`}
                aria-label={`Remove preset ${preset.name}`}
                className="mr-1 rounded-full p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={handleSaveCurrentPreset}
          disabled={!result.valid}
          className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-900 border border-teal-200 hover:bg-teal-100 disabled:opacity-40 transition cursor-pointer"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          Save Current Vial
        </button>
      </section>

      {presetSavedBanner && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          Saved &ldquo;{medicationName || 'Vial'}&rdquo; to presets!
        </div>
      )}

      {/* Main Two-Column Calculator (Search-inspired minimalist layout) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Clean Hairline-Divided Custom Inputs */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {/* Medication Name */}
          <div className="px-5 py-4">
            <label
              htmlFor="calc-med-name"
              className="mb-1 block text-xs text-slate-500"
            >
              medication name
            </label>
            <input
              id="calc-med-name"
              type="text"
              value={medicationName}
              onChange={(e) => setMedicationName(e.target.value)}
              placeholder="e.g. Morning Medication Vial"
              className="w-full bg-transparent text-base font-normal text-slate-900 focus:outline-none"
            />
          </div>

          {/* Vial Concentration (Direct mg/mL vs Total mg ÷ mL) */}
          <div className="px-5 py-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">vial concentration</span>
              <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setConcentrationMode('direct')}
                  className={`rounded-full px-3 py-0.5 transition cursor-pointer ${
                    concentrationMode === 'direct'
                      ? 'bg-teal-700 text-white font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  direct (mg/mL)
                </button>
                <button
                  type="button"
                  onClick={() => setConcentrationMode('vial')}
                  className={`rounded-full px-3 py-0.5 transition cursor-pointer ${
                    concentrationMode === 'vial'
                      ? 'bg-teal-700 text-white font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  total mg ÷ mL
                </button>
              </div>
            </div>

            {concentrationMode === 'direct' ? (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="direct-conc" className="block text-xs text-slate-500">
                    concentration
                  </label>
                  <div className="mt-1 flex items-baseline gap-1.5 border-b border-slate-200 pb-1 focus-within:border-teal-600">
                    <input
                      id="direct-conc"
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={directConcentration}
                      onChange={(e) => setDirectConcentration(e.target.value)}
                      placeholder="5"
                      className="w-full bg-transparent text-xl font-light tabular-nums text-slate-900 focus:outline-none"
                    />
                    <span className="shrink-0 text-xs text-slate-500">mg/mL</span>
                  </div>
                </div>

                <div>
                  <label htmlFor="optional-vial-vol" className="block text-xs text-slate-500">
                    vial volume (opt.)
                  </label>
                  <div className="mt-1 flex items-baseline gap-1.5 border-b border-slate-200 pb-1 focus-within:border-teal-600">
                    <input
                      id="optional-vial-vol"
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={vialVolumeMl}
                      onChange={(e) => setVialVolumeMl(e.target.value)}
                      placeholder="2"
                      className="w-full bg-transparent text-xl font-light tabular-nums text-slate-900 focus:outline-none"
                    />
                    <span className="shrink-0 text-xs text-slate-500">mL</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="vial-total-mg" className="block text-xs text-slate-500">
                      total mg in vial
                    </label>
                    <div className="mt-1 flex items-baseline gap-1.5 border-b border-slate-200 pb-1 focus-within:border-teal-600">
                      <input
                        id="vial-total-mg"
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={vialTotalMg}
                        onChange={(e) => setVialTotalMg(e.target.value)}
                        placeholder="10"
                        className="w-full bg-transparent text-xl font-light tabular-nums text-slate-900 focus:outline-none"
                      />
                      <span className="shrink-0 text-xs text-slate-500">mg</span>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="vial-vol-ml" className="block text-xs text-slate-500">
                      liquid volume
                    </label>
                    <div className="mt-1 flex items-baseline gap-1.5 border-b border-slate-200 pb-1 focus-within:border-teal-600">
                      <input
                        id="vial-vol-ml"
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={vialVolumeMl}
                        onChange={(e) => setVialVolumeMl(e.target.value)}
                        placeholder="2"
                        className="w-full bg-transparent text-xl font-light tabular-nums text-slate-900 focus:outline-none"
                      />
                      <span className="shrink-0 text-xs text-slate-500">mL</span>
                    </div>
                  </div>
                </div>
                {result.concentrationMgPerMl > 0 && (
                  <p className="text-xs text-teal-800">
                    = {formatNumber(result.concentrationMgPerMl, 3)} mg/mL
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Prescribed Dose (mg / mcg + quick pills) */}
          <div className="px-5 py-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="desired-dose" className="text-xs text-slate-500">
                prescribed dose
              </label>
              <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-xs">
                {(['mg', 'mcg'] as DoseUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setDoseUnit(u)}
                    className={`rounded-full px-3 py-0.5 transition cursor-pointer ${
                      doseUnit === u
                        ? 'bg-teal-700 text-white font-medium'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-baseline gap-2 border-b border-slate-200 pb-1 focus-within:border-teal-600">
              <input
                id="desired-dose"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={doseValue}
                onChange={(e) => setDoseValue(e.target.value)}
                placeholder="2.5"
                className="w-full bg-transparent text-2xl font-light tabular-nums text-slate-900 focus:outline-none"
              />
              <span className="text-xs text-slate-500">{doseUnit}</span>
            </div>

            {doseUnit === 'mg' && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_DOSES_MG.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setDoseValue(String(q))}
                    className={`rounded-full px-2.5 py-0.5 text-xs transition cursor-pointer ${
                      parseFloat(doseValue) === q
                        ? 'bg-teal-700 text-white font-medium'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {q} mg
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Syringe Capacity & Optional Vial Cost */}
          <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <span className="mb-1.5 block text-xs text-slate-500">u-100 syringe</span>
              <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-xs">
                {SYRINGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSyringeCapacity(opt.value)}
                    className={`rounded-full px-3 py-1 transition cursor-pointer ${
                      syringeCapacity === opt.value
                        ? 'bg-teal-700 text-white font-medium'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.value}u
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="vial-price-gbp" className="block text-xs text-slate-500">
                vial cost (opt.)
              </label>
              <div className="mt-1 flex items-baseline gap-1.5 border-b border-slate-200 pb-1 focus-within:border-teal-600">
                <span className="text-xs text-slate-500">£</span>
                <input
                  id="vial-price-gbp"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={vialPriceGbp}
                  onChange={(e) => setVialPriceGbp(e.target.value)}
                  placeholder="85.00"
                  className="w-full bg-transparent text-lg font-light tabular-nums text-slate-900 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Right: Serene Unified Draw Card + Minimal Syringe Gauge + Log Pill */}
        <section className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            {result.valid ? (
              <>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500">u-100 syringe draw</div>
                    <div className="mt-1 flex items-baseline gap-2.5">
                      <span
                        className={`text-6xl font-light tracking-tight tabular-nums ${
                          result.exceedsOneMl
                            ? 'text-red-700'
                            : result.exceedsSyringe
                              ? 'text-amber-700'
                              : 'text-teal-800'
                        }`}
                      >
                        {formatNumber(result.unitsU100, 1)}
                      </span>
                      <span className="text-lg font-light text-slate-500">units</span>
                    </div>
                  </div>

                  <div className="text-right tabular-nums">
                    <div className="text-2xl font-light text-slate-900">
                      {formatNumber(result.volumeMl, 3)} mL
                    </div>
                    <div className="text-xs text-slate-500">
                      at {formatNumber(result.concentrationMgPerMl, 2)} mg/mL
                    </div>
                  </div>
                </div>

                {/* Minimal Pill Syringe Gauge */}
                {(() => {
                  const clamped = Math.max(0, Math.min(result.unitsU100, syringeCapacity));
                  const pct = (clamped / syringeCapacity) * 100;
                  const overflow = result.unitsU100 > syringeCapacity;
                  const ticks =
                    syringeCapacity === 100
                      ? [0, 20, 40, 60, 80, 100]
                      : syringeCapacity === 50
                        ? [0, 10, 20, 30, 40, 50]
                        : [0, 5, 10, 15, 20, 25, 30];

                  return (
                    <div className="space-y-2">
                      <div className="relative flex h-10 w-full items-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                        <div
                          className="h-full rounded-l-full transition-all duration-200"
                          style={{
                            width: `${pct}%`,
                            background: overflow
                              ? 'rgba(239, 68, 68, 0.28)'
                              : 'var(--accent-soft)',
                          }}
                        />
                        <div
                          className="absolute top-1 bottom-1 w-1 rounded-full transition-all duration-200"
                          style={{
                            left: `calc(${pct}% - 2px)`,
                            background: overflow ? '#EF4444' : 'var(--accent)',
                          }}
                        />
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-4 text-xs">
                          <span
                            className={`font-medium ${
                              overflow ? 'text-red-700' : 'text-teal-800'
                            }`}
                          >
                            {overflow
                              ? `exceeds ${syringeCapacity} units`
                              : `draw to ${formatNumber(result.unitsU100, 1)}`}
                          </span>
                          <span className="tabular-nums text-slate-500">
                            u-100 · {syringeCapacity} max
                          </span>
                        </div>
                      </div>
                      <div className="flex justify-between px-2 text-xs tabular-nums text-slate-500">
                        {ticks.map((t) => (
                          <span key={t}>{t}</span>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Clean 3-column Stat Row (no nested boxes) */}
                <div className="grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-xs tabular-nums">
                  <div>
                    <div className="text-slate-500">dose</div>
                    <div className="mt-0.5 text-sm font-medium text-slate-900">
                      {formatNumber(result.doseMg, 3)} mg
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">doses / vial</div>
                    <div className="mt-0.5 text-sm font-medium text-slate-900">
                      {result.dosesPerVial !== null ? formatNumber(result.dosesPerVial, 1) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">cost / dose</div>
                    <div className="mt-0.5 text-sm font-medium text-slate-900">
                      {result.costPerDoseGbp !== null ? formatGbp(result.costPerDoseGbp) : '—'}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-slate-500">
                <Calculator className="mx-auto mb-2 h-7 w-7 opacity-50" />
                <p className="text-sm font-medium text-slate-800">
                  enter a vial concentration and dose
                </p>
              </div>
            )}
          </div>

          {/* Warnings */}
          {result.warnings.length > 0 && (
            <div className="space-y-2">
              {result.warnings.map((w, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs font-medium ${
                    w.level === 'danger'
                      ? 'border-red-300 bg-red-50 text-red-900'
                      : w.level === 'warning'
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-sky-200 bg-sky-50 text-sky-950'
                  }`}
                >
                  {w.level === 'info' ? (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                  ) : (
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        w.level === 'danger' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    />
                  )}
                  <span>{w.message}</span>
                </div>
              ))}
            </div>
          )}

          {/* 1-Line Math Check + Optional Detailed Syringe Toggle */}
          {result.valid && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 tabular-nums">
              <span>
                check: {formatNumber(result.doseMg, 3)} mg ÷{' '}
                {formatNumber(result.concentrationMgPerMl, 3)} mg/mL × 100 ={' '}
                <strong className="font-medium text-slate-900">
                  {formatNumber(result.unitsU100, 2)} units
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setShowDetailedSyringe((v) => !v)}
                className="text-teal-700 hover:underline cursor-pointer"
              >
                {showDetailedSyringe ? 'hide needle guide' : 'needle guide ▾'}
              </button>
            </div>
          )}

          {showDetailedSyringe && (
            <SyringeVisual
              units={result.unitsU100}
              volumeMl={result.volumeMl}
              capacity={syringeCapacity}
              valid={result.valid}
            />
          )}

          {/* One-click Log to Diary */}
          {justLoggedBanner && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-950">
              <div className="flex items-center gap-2 text-sm font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Dose saved to Diary!
              </div>
              <button
                type="button"
                onClick={onNavigateToDiary}
                className="rounded-full bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
              >
                View Diary
              </button>
            </div>
          )}

          {result.valid && !showLogPanel && (
            <button
              type="button"
              onClick={handleOpenLogPanel}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-teal-700 px-6 py-3.5 text-sm font-semibold text-white hover:bg-teal-800 transition cursor-pointer"
            >
              log {formatNumber(result.unitsU100, 1)} units to diary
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
