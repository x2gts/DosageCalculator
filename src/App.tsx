import { useEffect, useRef, useState } from 'react';
import {
  Calculator,
  CalendarRange,
  DatabaseBackup,
  Download,
  Moon,
  NotebookPen,
  PoundSterling,
  ShieldCheck,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type {
  DiaryEntry,
  MedicationPreset,
  PriceItem,
  TextSizeMode,
  ThemeMode,
  WeeklyPlanItem,
} from './types';
import {
  buildBackupPayload,
  loadDiaryEntries,
  loadPresets,
  loadPriceItems,
  loadTextSize,
  loadThemeMode,
  loadWeeklyPlan,
  saveDiaryEntries,
  savePresets,
  savePriceItems,
  saveTextSize,
  saveThemeMode,
  saveWeeklyPlan,
  type BackupPayload,
} from './utils/storage';
import { BrandLogo } from './components/BrandLogo';
import { DosageCalculator, type CalculatorPrefill } from './components/DosageCalculator';
import { DosageDiary } from './components/DosageDiary';
import { PriceCalculator } from './components/PriceCalculator';
import { WeeklyPlanner } from './components/WeeklyPlanner';

type ActiveTab = 'calculator' | 'diary' | 'prices' | 'weekly';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('calculator');
  const [textSize, setTextSize] = useState<TextSizeMode>(() => loadTextSize());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [presets, setPresets] = useState<MedicationPreset[]>(() => loadPresets());
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>(() => loadDiaryEntries());
  const [priceItems, setPriceItems] = useState<PriceItem[]>(() => loadPriceItems());
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlanItem[]>(() => loadWeeklyPlan());
  const [calculatorPrefill, setCalculatorPrefill] = useState<CalculatorPrefill | null>(null);

  // Backup modal state
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Sync root font scale class
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('text-scale-normal', 'text-scale-large', 'text-scale-xlarge');
    html.classList.add(`text-scale-${textSize}`);
    saveTextSize(textSize);
  }, [textSize]);

  // Sync Cream + Teal / Search Dark + Teal theme class + mobile browser status bar color
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('theme-dark', themeMode === 'dark');
    saveThemeMode(themeMode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', themeMode === 'dark' ? '#171917' : '#F6F5F0');
    }
  }, [themeMode]);

  // Register offline PWA service worker when hosted over HTTPS / localhost (skipped on file://)
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      window.location.protocol !== 'file:'
    ) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore registration errors in restricted previews
      });
    }
  }, []);

  useEffect(() => {
    savePresets(presets);
  }, [presets]);

  useEffect(() => {
    saveDiaryEntries(diaryEntries);
  }, [diaryEntries]);

  useEffect(() => {
    savePriceItems(priceItems);
  }, [priceItems]);

  useEffect(() => {
    saveWeeklyPlan(weeklyPlan);
  }, [weeklyPlan]);

  const handleSavePreset = (preset: MedicationPreset) => {
    setPresets((prev) => {
      const idx = prev.findIndex((p) => p.id === preset.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = preset;
        return next;
      }
      return [preset, ...prev];
    });
  };

  const handleDeletePreset = (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const handleAddDiaryEntry = (entry: DiaryEntry) => {
    setDiaryEntries((prev) => [entry, ...prev]);
  };

  const handleDeleteDiaryEntry = (id: string) => {
    setDiaryEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const handleAddPriceItems = (items: PriceItem[]) => {
    setPriceItems((prev) => [...items, ...prev]);
  };

  const handleUpdatePriceItem = (updated: PriceItem) => {
    setPriceItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  };

  const handleBulkUpdatePriceItems = (updater: (items: PriceItem[]) => PriceItem[]) => {
    setPriceItems((prev) => updater(prev));
  };

  const handleDeletePriceItem = (id: string) => {
    setPriceItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUseInDosageCalculator = (item: PriceItem, effectivePriceGbp: number) => {
    setCalculatorPrefill({
      medicationName: item.name,
      concentrationMgPerMl: item.concentrationMgPerMl,
      vialTotalMg: item.totalMg,
      vialVolumeMl: item.vialVolumeMl,
      priceGbp: Number(effectivePriceGbp.toFixed(2)),
      nonce: Date.now(),
    });
    setActiveTab('calculator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDownloadBackup = () => {
    const payload = buildBackupPayload(presets, diaryEntries, priceItems, weeklyPlan);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dosagecalculator-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMessage('Backup file downloaded safely.');
  };

  const handleRestoreBackup = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text) as Partial<BackupPayload>;
      if (Array.isArray(data.presets)) setPresets(data.presets);
      if (Array.isArray(data.diary)) setDiaryEntries(data.diary);
      if (Array.isArray(data.prices)) setPriceItems(data.prices);
      if (Array.isArray(data.weeklyPlan)) setWeeklyPlan(data.weeklyPlan);
      setBackupMessage('Backup restored successfully!');
    } catch {
      setBackupMessage(
        'Could not read backup file. Please select a valid DosageCalculator JSON backup.'
      );
    }
  };

  const handleAddWeeklyPlanItem = (item: WeeklyPlanItem) => {
    setWeeklyPlan((prev) => [item, ...prev]);
  };

  const handleUpdateWeeklyPlanItem = (updated: WeeklyPlanItem) => {
    setWeeklyPlan((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  };

  const handleDeleteWeeklyPlanItem = (id: string) => {
    setWeeklyPlan((prev) => prev.filter((item) => item.id !== id));
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof Calculator;
    badge?: number;
  }> = [
    {
      id: 'calculator',
      label: 'Dosage Calculator',
      shortLabel: 'Dosage',
      icon: Calculator,
    },
    {
      id: 'diary',
      label: 'Dosage Diary',
      shortLabel: 'Diary',
      icon: NotebookPen,
      badge: diaryEntries.length > 0 ? diaryEntries.length : undefined,
    },
    {
      id: 'prices',
      label: 'Price Calculator & Extractor',
      shortLabel: 'Prices (£)',
      icon: PoundSterling,
      badge: priceItems.length > 0 ? priceItems.length : undefined,
    },
    {
      id: 'weekly',
      label: 'Weekly Plan',
      shortLabel: 'Weekly',
      icon: CalendarRange,
      badge: weeklyPlan.length > 0 ? weeklyPlan.length : undefined,
    },
  ];

  return (
    <div className="min-h-screen pb-24 md:pb-12">
      {/* Top Header (Search-inspired minimalist header with Logo #6 + Cream/Dark toggle) */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200/90 bg-[#F6F5F0]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <BrandLogo size={28} className="shrink-0" />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-light tracking-tight text-slate-900 sm:text-xl">
                dosage
              </h1>
            </div>
          </div>

          {/* Desktop Navigation Pills inline in header */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  <span>{item.shortLabel}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[11px] font-bold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Light (Cream + Teal) / Dark (Search Dark + Teal) Toggle */}
            <button
              type="button"
              onClick={() => setThemeMode((m) => (m === 'cream' ? 'dark' : 'cream'))}
              title={
                themeMode === 'dark'
                  ? 'Switch to Cream + Teal theme'
                  : 'Switch to Search Dark + Teal theme'
              }
              aria-label="Toggle light and dark theme"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer sm:px-3 sm:text-xs"
            >
              {themeMode === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-teal-700" />
                  <span className="hidden sm:inline">cream</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-teal-700" />
                  <span className="hidden sm:inline">dark</span>
                </>
              )}
            </button>

            {/* Accessible Text Size Switcher */}
            <div
              className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5 shadow-2xs"
              role="group"
              aria-label="Text size"
            >
              {(
                [
                  { mode: 'normal', label: 'A' },
                  { mode: 'large', label: 'A+' },
                  { mode: 'xlarge', label: 'A++' },
                ] as const
              ).map(({ mode, label }) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTextSize(mode)}
                  title={`Set text size to ${mode}`}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold transition cursor-pointer sm:px-2.5 sm:py-1 sm:text-xs ${
                    textSize === mode
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setBackupMessage(null);
                setShowBackupModal(true);
              }}
              aria-label="Backup and Restore"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 cursor-pointer sm:px-3"
            >
              <DatabaseBackup className="h-3.5 w-3.5 text-teal-700" />
              <span className="hidden lg:inline">backup</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {activeTab === 'calculator' && (
          <DosageCalculator
            presets={presets}
            diaryEntries={diaryEntries}
            prefill={calculatorPrefill}
            onSavePreset={handleSavePreset}
            onDeletePreset={handleDeletePreset}
            onLogDose={handleAddDiaryEntry}
            onNavigateToDiary={() => setActiveTab('diary')}
          />
        )}

        {activeTab === 'diary' && (
          <DosageDiary
            entries={diaryEntries}
            presets={presets}
            onAddEntry={handleAddDiaryEntry}
            onDeleteEntry={handleDeleteDiaryEntry}
          />
        )}

        {activeTab === 'prices' && (
          <PriceCalculator
            priceItems={priceItems}
            onAddPriceItems={handleAddPriceItems}
            onUpdatePriceItem={handleUpdatePriceItem}
            onBulkUpdatePriceItems={handleBulkUpdatePriceItems}
            onDeletePriceItem={handleDeletePriceItem}
            onUseInDosageCalculator={handleUseInDosageCalculator}
          />
        )}

        {activeTab === 'weekly' && (
          <WeeklyPlanner
            planItems={weeklyPlan}
            spreadsheetItems={priceItems}
            onAddPlanItem={handleAddWeeklyPlanItem}
            onUpdatePlanItem={handleUpdateWeeklyPlanItem}
            onDeletePlanItem={handleDeleteWeeklyPlanItem}
          />
        )}

        {/* Medical Safety & Privacy Footer */}
        <footer className="no-print mt-10 rounded-2xl border border-slate-200 bg-white/80 p-4 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
            <p>
              <strong>Safety &amp; Privacy Notice:</strong> This tool assists with U-100 syringe
              unit arithmetic (100 units = 1 mL), logging, and GBP cost tracking. Always verify the
              vial concentration on the label and confirm any dosage with a doctor or pharmacist
              before injecting. All records, spreadsheets, and PDFs stay stored privately on this
              device.
            </p>
          </div>
        </footer>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-3 text-xs font-bold transition cursor-pointer ${
                isActive ? 'text-teal-700 bg-teal-50/70' : 'text-slate-600'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Backup & Restore Modal */}
      {showBackupModal && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Backup &amp; Restore Data</h2>
              <button
                type="button"
                onClick={() => setShowBackupModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600">
              All diary entries, saved vials, and extracted prices are stored in this browser. You
              can export a backup file to save or transfer to another phone/computer.
            </p>

            {backupMessage && (
              <div className="rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-sm font-semibold text-teal-900">
                {backupMessage}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white hover:bg-teal-800 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Download Backup (.json)
              </button>

              <input
                ref={restoreInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleRestoreBackup(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                Restore from Backup File
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
