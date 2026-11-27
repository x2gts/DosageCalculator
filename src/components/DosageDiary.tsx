import { useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  Clock,
  Download,
  MapPin,
  PlusCircle,
  Printer,
  Search,
  Syringe,
  Trash2,
} from 'lucide-react';
import type {
  BloodSugarContext,
  BloodSugarUnit,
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
import { diaryEntriesToCsv } from '../utils/storage';

interface DosageDiaryProps {
  entries: DiaryEntry[];
  presets: MedicationPreset[];
  onAddEntry: (entry: DiaryEntry) => void;
  onDeleteEntry: (id: string) => void;
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDayHeading(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';

  return d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

export function DosageDiary({
  entries,
  presets,
  onAddEntry,
  onDeleteEntry,
}: DosageDiaryProps) {
  const sortedEntries = useMemo(
    () =>
      [...entries].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      ),
    [entries]
  );

  const lastEntry = sortedEntries[0] ?? null;
  const recommendedSite = useMemo(
    () => suggestNextInjectionSite(sortedEntries),
    [sortedEntries]
  );

  // New entry form state
  const [showForm, setShowForm] = useState(entries.length === 0);
  const [dateTime, setDateTime] = useState<string>(() => toLocalDateTimeInputValue(new Date()));
  const [medName, setMedName] = useState<string>(presets[0]?.name ?? 'Diabetes Medication');
  const [concentration, setConcentration] = useState<string>(
    String(presets[0]?.concentrationMgPerMl ?? 5)
  );
  const [doseValue, setDoseValue] = useState<string>(
    String(presets[0]?.defaultDose ?? 2.5)
  );
  const [doseUnit, setDoseUnit] = useState<DoseUnit>(presets[0]?.defaultDoseUnit ?? 'mg');
  const [syringeCapacity, setSyringeCapacity] = useState<SyringeCapacity>(
    presets[0]?.defaultSyringeCapacity ?? 100
  );
  const [site, setSite] = useState<InjectionSite>(recommendedSite);
  const [bloodSugar, setBloodSugar] = useState<string>('');
  const [bloodSugarUnit, setBloodSugarUnit] = useState<BloodSugarUnit>('mmol/L');
  const [bloodSugarContext, setBloodSugarContext] =
    useState<BloodSugarContext>('Fasting');
  const [costGbp, setCostGbp] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Search / filter
  const [searchQuery, setSearchQuery] = useState('');

  const liveCalc = useMemo(
    () =>
      calculateDosage({
        doseValue: parseFloat(doseValue),
        doseUnit,
        concentrationMode: 'direct',
        directConcentrationMgPerMl: parseFloat(concentration),
        vialTotalMg: 0,
        vialVolumeMl: 0,
        syringeCapacity,
      }),
    [doseValue, doseUnit, concentration, syringeCapacity]
  );

  // Summary stats
  const stats = useMemo(() => {
    const now = Date.now();
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

    const last7Days = sortedEntries.filter(
      (e) => new Date(e.timestamp).getTime() >= sevenDaysAgo
    );
    const last30Days = sortedEntries.filter(
      (e) => new Date(e.timestamp).getTime() >= thirtyDaysAgo
    );

    const spend30Days = last30Days.reduce((acc, e) => acc + (e.estimatedCostGbp ?? 0), 0);
    const bsReadings = last7Days.filter(
      (e) => e.bloodSugar !== undefined && e.bloodSugarUnit === 'mmol/L'
    );
    const avgBsMmol =
      bsReadings.length > 0
        ? bsReadings.reduce((acc, e) => acc + (e.bloodSugar ?? 0), 0) / bsReadings.length
        : null;

    return {
      count7Days: last7Days.length,
      spend30Days,
      avgBsMmol,
    };
  }, [sortedEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedEntries;
    return sortedEntries.filter(
      (e) =>
        e.medicationName.toLowerCase().includes(q) ||
        e.injectionSite.toLowerCase().includes(q) ||
        (e.notes && e.notes.toLowerCase().includes(q))
    );
  }, [sortedEntries, searchQuery]);

  const groupedByDay = useMemo(() => {
    const groups: Array<{ heading: string; items: DiaryEntry[] }> = [];
    for (const entry of filteredEntries) {
      const heading = formatDayHeading(entry.timestamp);
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.heading === heading) {
        lastGroup.items.push(entry);
      } else {
        groups.push({ heading, items: [entry] });
      }
    }
    return groups;
  }, [filteredEntries]);

  const handleApplyPreset = (presetId: string) => {
    const preset = presets.find((p) => p.id === presetId);
    if (!preset) return;
    setMedName(preset.name);
    setConcentration(String(preset.concentrationMgPerMl));
    setDoseValue(String(preset.defaultDose));
    setDoseUnit(preset.defaultDoseUnit);
    setSyringeCapacity(preset.defaultSyringeCapacity);

    if (preset.priceGbp && preset.vialTotalMg && preset.defaultDose > 0) {
      const doseMg =
        preset.defaultDoseUnit === 'mcg' ? preset.defaultDose / 1000 : preset.defaultDose;
      const est = (preset.priceGbp / preset.vialTotalMg) * doseMg;
      setCostGbp(est.toFixed(2));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveCalc.valid) return;

    const parsedBs = bloodSugar.trim() ? parseFloat(bloodSugar) : undefined;
    const parsedCost = costGbp.trim() ? parseFloat(costGbp) : undefined;
    const isoTime = dateTime ? new Date(dateTime).toISOString() : new Date().toISOString();

    const newEntry: DiaryEntry = {
      id: `dose-${Date.now()}`,
      timestamp: isoTime,
      medicationName: medName.trim() || 'Diabetes Medication',
      doseMg: Number(liveCalc.doseMg.toFixed(4)),
      doseDisplayValue: parseFloat(doseValue),
      doseDisplayUnit: doseUnit,
      concentrationMgPerMl: Number(liveCalc.concentrationMgPerMl.toFixed(4)),
      volumeMl: Number(liveCalc.volumeMl.toFixed(4)),
      syringeUnits: Number(liveCalc.unitsU100.toFixed(2)),
      syringeCapacity,
      injectionSite: site,
      bloodSugar: parsedBs && Number.isFinite(parsedBs) ? parsedBs : undefined,
      bloodSugarUnit: parsedBs && Number.isFinite(parsedBs) ? bloodSugarUnit : undefined,
      bloodSugarContext:
        parsedBs && Number.isFinite(parsedBs) ? bloodSugarContext : undefined,
      estimatedCostGbp:
        parsedCost && Number.isFinite(parsedCost) && parsedCost > 0 ? parsedCost : undefined,
      notes: notes.trim() || undefined,
    };

    onAddEntry(newEntry);
    setDateTime(toLocalDateTimeInputValue(new Date()));
    setSite(suggestNextInjectionSite([newEntry, ...sortedEntries]));
    setBloodSugar('');
    setNotes('');
    setShowForm(false);
  };

  const handleExportCsv = () => {
    const csv = diaryEntriesToCsv(sortedEntries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dosage-diary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Top Care Summary Cards */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-slate-500">
            <Clock className="h-4 w-4 text-teal-700" />
            Last Injection
          </div>
          {lastEntry ? (
            <>
              <div className="mt-1.5 text-lg font-extrabold text-slate-900">
                {formatNumber(lastEntry.syringeUnits, 1)} units ({formatNumber(lastEntry.doseMg, 2)}{' '}
                mg)
              </div>
              <div className="text-xs font-medium text-slate-600">
                {formatRelativeTime(lastEntry.timestamp)} · {lastEntry.medicationName}
              </div>
            </>
          ) : (
            <div className="mt-1.5 text-sm font-semibold text-slate-500">No doses logged yet</div>
          )}
        </div>

        <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-teal-800">
            <MapPin className="h-4 w-4 text-teal-700" />
            Suggested Next Site
          </div>
          <div className="mt-1.5 text-lg font-extrabold text-teal-950">{recommendedSite}</div>
          <div className="text-xs font-medium text-teal-800">
            {lastEntry ? `Last used: ${lastEntry.injectionSite}` : 'Rotates sites for comfort'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-slate-500">
            <Activity className="h-4 w-4 text-emerald-700" />
            Last 7 Days
          </div>
          <div className="mt-1.5 text-lg font-extrabold text-slate-900">
            {stats.count7Days} {stats.count7Days === 1 ? 'dose' : 'doses'} logged
          </div>
          <div className="text-xs font-medium text-slate-600">
            {stats.avgBsMmol !== null
              ? `Avg blood sugar: ${formatNumber(stats.avgBsMmol, 1)} mmol/L`
              : 'Optional blood sugar tracked here'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-slate-500">
            <Calendar className="h-4 w-4 text-amber-700" />
            30-Day Logged Spend
          </div>
          <div className="mt-1.5 text-lg font-extrabold text-slate-900">
            {formatGbp(stats.spend30Days)}
          </div>
          <div className="text-xs font-medium text-slate-600">Based on doses with £ cost</div>
        </div>
      </section>

      {/* Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setSite(recommendedSite);
            setDateTime(toLocalDateTimeInputValue(new Date()));
            setShowForm((v) => !v);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-base font-bold text-white shadow-xs hover:bg-teal-800 transition cursor-pointer"
        >
          <PlusCircle className="h-5 w-5" />
          {showForm ? 'Hide Entry Form' : 'Log a New Dose'}
        </button>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={sortedEntries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={sortedEntries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            Print for Doctor
          </button>
        </div>
      </div>

      {/* New Dose Entry Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="no-print rounded-2xl border-2 border-teal-600 bg-white p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-slate-900">Record Injection</h2>
            {presets.length > 0 && (
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-600">Fill from preset:</label>
                <select
                  defaultValue=""
                  onChange={(e) => handleApplyPreset(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
                >
                  <option value="" disabled>
                    Choose saved vial...
                  </option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.concentrationMgPerMl} mg/mL)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Medication Name
              </label>
              <input
                type="text"
                required
                value={medName}
                onChange={(e) => setMedName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-semibold text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Date &amp; Time
              </label>
              <input
                type="datetime-local"
                required
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-semibold text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Vial Concentration (mg/mL)
              </label>
              <input
                type="number"
                required
                min="0"
                step="any"
                inputMode="decimal"
                value={concentration}
                onChange={(e) => setConcentration(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 px-3.5 py-2.5 text-base font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Dose Given ({doseUnit})
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={doseValue}
                  onChange={(e) => setDoseValue(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-300 px-3 py-2.5 text-base font-bold text-slate-900"
                />
                <select
                  value={doseUnit}
                  onChange={(e) => setDoseUnit(e.target.value as DoseUnit)}
                  className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-sm font-bold"
                >
                  <option value="mg">mg</option>
                  <option value="mcg">mcg</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-teal-900">Auto-Calculated Syringe Draw</div>
                <div className="text-xs text-teal-800">U-100 scale (100 units = 1 mL)</div>
              </div>
              <div className="text-right">
                <div className="text-xl font-extrabold text-teal-950">
                  {liveCalc.valid ? `${formatNumber(liveCalc.unitsU100, 1)} units` : '—'}
                </div>
                <div className="text-xs font-semibold text-teal-800">
                  {liveCalc.valid ? `${formatNumber(liveCalc.volumeMl, 3)} mL` : ''}
                </div>
              </div>
            </div>
          </div>

          {/* Injection Site Rotation Selector */}
          <div>
            <span className="mb-2 block text-xs font-bold text-slate-700">
              Injection Site (Rotate each time to keep skin comfortable)
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {INJECTION_SITES.map((s) => {
                const isSelected = site === s;
                const isLast = lastEntry?.injectionSite === s;
                const isSuggested = recommendedSite === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSite(s)}
                    className={`rounded-xl border-2 px-3 py-2.5 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : isLast
                          ? 'border-amber-300 bg-amber-50 text-amber-950'
                          : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-teal-400'
                    }`}
                  >
                    <div className="text-sm font-bold">{s}</div>
                    {isSuggested && !isSelected && (
                      <div className="text-[11px] font-bold text-teal-700">Recommended next</div>
                    )}
                    {isLast && !isSelected && (
                      <div className="text-[11px] font-bold text-amber-800">Used last time</div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Blood Sugar, Cost, Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Blood Sugar (Optional)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  value={bloodSugar}
                  onChange={(e) => setBloodSugar(e.target.value)}
                  placeholder={bloodSugarUnit === 'mmol/L' ? '6.2' : '112'}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
                <select
                  value={bloodSugarUnit}
                  onChange={(e) => setBloodSugarUnit(e.target.value as BloodSugarUnit)}
                  className="rounded-xl border border-slate-300 bg-slate-50 px-2 text-xs font-bold"
                >
                  <option value="mmol/L">mmol/L</option>
                  <option value="mg/dL">mg/dL</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Reading Timing
              </label>
              <select
                value={bloodSugarContext}
                onChange={(e) => setBloodSugarContext(e.target.value as BloodSugarContext)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
              >
                <option value="Fasting">Fasting</option>
                <option value="Before Meal">Before Meal</option>
                <option value="After Meal">After Meal</option>
                <option value="Bedtime">Bedtime</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Est. Dose Cost (£, optional)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={costGbp}
                onChange={(e) => setCostGbp(e.target.value)}
                placeholder="e.g. 12.50"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="How you felt, meal, etc."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!liveCalc.valid}
              className="rounded-xl bg-teal-700 px-6 py-2.5 text-base font-bold text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
            >
              Save Dose to Diary
            </button>
          </div>
        </form>
      )}

      {/* Search + History List */}
      <section className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            Injection History ({filteredEntries.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search medication, site, notes..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        {groupedByDay.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Syringe className="mx-auto mb-3 h-9 w-9 text-slate-400" />
            <p className="text-base font-bold text-slate-800">No diary entries found</p>
            <p className="mt-1 text-sm text-slate-600">
              Click <strong>Log a New Dose</strong> above, or calculate a dose in the Dosage
              Calculator and tap <strong>Log to Dosage Diary</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedByDay.map((group) => (
              <div key={group.heading} className="space-y-3">
                <h3 className="text-sm font-extrabold tracking-wide text-slate-500 uppercase">
                  {group.heading}
                </h3>

                <div className="space-y-2.5">
                  {group.items.map((entry) => (
                    <article
                      key={entry.id}
                      className="print-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                            {new Date(entry.timestamp).toLocaleTimeString('en-GB', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span className="text-base font-extrabold text-slate-900">
                            {entry.medicationName}
                          </span>
                          <span className="rounded-full bg-teal-50 px-3 py-0.5 text-xs font-bold text-teal-900 border border-teal-200">
                            {entry.injectionSite}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700">
                          <span>
                            <strong className="text-teal-800 text-base">
                              {formatNumber(entry.syringeUnits, 1)} units
                            </strong>{' '}
                            ({formatNumber(entry.volumeMl, 3)} mL)
                          </span>
                          <span>
                            Dose: <strong>{formatNumber(entry.doseMg, 3)} mg</strong>
                          </span>
                          <span>
                            Vial: <strong>{formatNumber(entry.concentrationMgPerMl, 2)} mg/mL</strong>
                          </span>
                          {entry.estimatedCostGbp !== undefined && (
                            <span className="font-semibold text-emerald-800">
                              {formatGbp(entry.estimatedCostGbp)}
                            </span>
                          )}
                        </div>

                        {(entry.bloodSugar !== undefined || entry.notes) && (
                          <div className="flex flex-wrap items-center gap-3 pt-0.5 text-sm">
                            {entry.bloodSugar !== undefined && (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-900 border border-sky-200">
                                Blood Sugar: {entry.bloodSugar}{' '}
                                {entry.bloodSugarUnit ?? 'mmol/L'}
                                {entry.bloodSugarContext ? ` (${entry.bloodSugarContext})` : ''}
                              </span>
                            )}
                            {entry.notes && (
                              <span className="text-slate-600 italic">&ldquo;{entry.notes}&rdquo;</span>
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onDeleteEntry(entry.id)}
                        aria-label={`Delete dose from ${new Date(entry.timestamp).toLocaleString()}`}
                        className="no-print self-end sm:self-center rounded-xl p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
