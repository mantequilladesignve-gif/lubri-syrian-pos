import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  LogOut,
  Moon,
  SlidersHorizontal,
  Sun,
  Users,
} from 'lucide-react';
import type { ExchangeRateConfig, RateMode, ThemeMode } from '../types';
import { APP_VERSION, formatBs } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';
import { PWAInstallButton } from './PWAInstallButton';

export type ActiveTab = 'pos' | 'inventory' | 'history' | 'sales';

interface TopBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  rateConfig: ExchangeRateConfig;
  rateError: string | null;
  onSwitchRateMode: (mode: RateMode, manualRate?: number) => Promise<void>;
  lowStockCount: number;
  isAdmin: boolean;
  onOpenStaffModal: () => void;
  userName: string;
  onSignOut: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onTabChange,
  rateConfig,
  rateError,
  onSwitchRateMode,
  lowStockCount,
  isAdmin,
  onOpenStaffModal,
  userName,
  onSignOut,
  theme,
  onToggleTheme,
}) => {
  const [rateOpen, setRateOpen] = useState(false);
  const [manualInput, setManualInput] = useState(
    rateConfig.currentRate > 0 ? String(rateConfig.currentRate) : ''
  );
  const [savingMode, setSavingMode] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setManualInput(rateConfig.currentRate > 0 ? String(rateConfig.currentRate) : '');
  }, [rateConfig.currentRate]);

  useEffect(() => {
    if (!rateOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setRateOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [rateOpen]);

  const systemDateStr = now.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const systemTimeStr = now.toLocaleTimeString('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const lastUpdatedText = rateConfig.lastUpdatedAt
    ? rateConfig.lastUpdatedAt.toDate().toLocaleString('es-VE', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Hoy';

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = Number(manualInput.replace(',', '.'));
    if (!Number.isFinite(normalized) || normalized <= 0) {
      setLocalError('Ingresa una tasa válida mayor a 0.');
      return;
    }
    setLocalError(null);
    setSavingMode(true);
    try {
      await onSwitchRateMode('manual', Math.round(normalized * 100) / 100);
      setRateOpen(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'No se pudo guardar la TASA del DIA.');
    } finally {
      setSavingMode(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 no-print transition-colors">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="shrink-0 flex items-center gap-2.5">
          <LubriSyrianBrand size="sm" showRif />
          <span className="hidden sm:inline-block font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
            v{APP_VERSION}
          </span>
        </div>

        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-700"
        >
          <button
            type="button"
            onClick={() => onTabChange('pos')}
            className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'pos'
                ? 'bg-[#1E3A8A] text-[#FACC15] shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Punto de Venta
          </button>
          <button
            type="button"
            onClick={() => onTabChange('inventory')}
            className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'inventory'
                ? 'bg-[#1E3A8A] text-[#FACC15] shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>Inventario</span>
            {lowStockCount > 0 && (
              <span
                className={`font-mono tabular-nums text-xs font-bold px-1.5 py-0.5 rounded ${
                  activeTab === 'inventory'
                    ? 'bg-[#FACC15] text-slate-900'
                    : 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                }`}
              >
                {lowStockCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('history')}
            className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-[#1E3A8A] text-[#FACC15] shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Historial
          </button>
          <button
            type="button"
            onClick={() => onTabChange('sales')}
            className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'sales'
                ? 'bg-[#1E3A8A] text-[#FACC15] shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Resumen y Ventas
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {/* System Date & Time */}
          <div
            className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            title="Hora del sistema"
          >
            <Clock className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#38BDF8] shrink-0" />
            <div className="leading-tight font-mono tabular-nums">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {systemDateStr}
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
                {systemTimeStr}
              </div>
            </div>
          </div>

          {/* TASA del DIA Control */}
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setRateOpen(!rateOpen)}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border bg-sky-50/70 dark:bg-slate-800 border-[#38BDF8] hover:bg-sky-100/60 dark:hover:bg-slate-700 text-left transition-colors cursor-pointer"
              title="Editar TASA del DIA"
            >
              <div className="leading-tight">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  <span>TASA del DIA</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{lastUpdatedText}</span>
                </div>
                <div className="font-mono tabular-nums text-sm font-bold text-[#1E3A8A] dark:text-[#38BDF8] whitespace-nowrap">
                  {formatBs(rateConfig.currentRate)} / $1
                </div>
              </div>
              <SlidersHorizontal className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8] shrink-0" />
            </button>

            {rateOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4 z-50">
                <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    TASA del DIA
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Último ajuste: {lastUpdatedText}
                  </p>
                </div>

                {(rateError || localError) && (
                  <div className="mt-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{localError || rateError}</span>
                  </div>
                )}

                <form onSubmit={handleSaveManual} className="mt-3 space-y-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Valor TASA del DIA (Bs. por $1 USD)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={manualInput}
                        onChange={(e) => setManualInput(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                        placeholder="Ej. 52.50"
                      />
                      <button
                        type="submit"
                        disabled={savingMode}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Aplicar
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}
          </div>

          <PWAInstallButton />

          {/* Theme Switcher: Claro / Oscuro */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title={theme === 'dark' ? 'Cambiar a aspecto Claro' : 'Cambiar a aspecto Oscuro'}
            aria-label={theme === 'dark' ? 'Cambiar a aspecto Claro' : 'Cambiar a aspecto Oscuro'}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-[#FACC15]" />
            ) : (
              <Moon className="w-4 h-4 text-[#1E3A8A]" />
            )}
            <span className="hidden lg:inline">{theme === 'dark' ? 'Claro' : 'Oscuro'}</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenStaffModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              title="Registrar y administrar usuarios"
            >
              <Users className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8]" />
              <span className="hidden sm:inline">Usuarios</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title={`${userName} · ${isAdmin ? 'Administrador' : 'Usuario'}`}
          >
            <LogOut className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span className="hidden lg:inline">Salir</span>
          </button>
        </div>
      </div>

      {/* Mobile Navigation & Clock Row */}
      <div className="md:hidden border-t border-slate-100 dark:border-slate-800 px-3 py-2 bg-slate-50 dark:bg-slate-900 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 px-1">
          <span className="font-semibold truncate">
            {userName} · {isAdmin ? 'Administrador' : 'Usuario'} · v{APP_VERSION}
          </span>
          <span className="font-mono tabular-nums">
            {systemDateStr} · {systemTimeStr}
          </span>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => onTabChange('pos')}
            className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold whitespace-nowrap ${
              activeTab === 'pos'
                ? 'bg-[#1E3A8A] text-[#FACC15]'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            Punto de Venta
          </button>
          <button
            type="button"
            onClick={() => onTabChange('inventory')}
            className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold whitespace-nowrap ${
              activeTab === 'inventory'
                ? 'bg-[#1E3A8A] text-[#FACC15]'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            Inventario {lowStockCount > 0 ? `(${lowStockCount})` : ''}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('history')}
            className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-[#1E3A8A] text-[#FACC15]'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            Historial
          </button>
          <button
            type="button"
            onClick={() => onTabChange('sales')}
            className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold whitespace-nowrap ${
              activeTab === 'sales'
                ? 'bg-[#1E3A8A] text-[#FACC15]'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            Resumen y Ventas
          </button>
        </div>
      </div>
    </header>
  );
};
