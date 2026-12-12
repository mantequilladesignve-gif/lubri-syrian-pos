import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { ExchangeRateConfig, RateMode, StorageBackendMode } from '../types';
import { formatBs } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';

export type ActiveTab = 'pos' | 'inventory' | 'sales';

interface TopBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  storageMode: StorageBackendMode;
  rateConfig: ExchangeRateConfig;
  rateRefreshing: boolean;
  rateError: string | null;
  onRefreshAutoRate: () => Promise<void>;
  onSwitchRateMode: (mode: RateMode, manualRate?: number) => Promise<void>;
  lowStockCount: number;
  isAdmin: boolean;
  pendingRequestsCount: number;
  onOpenStaffModal: () => void;
  onExportLocalBackup?: () => void;
  userName: string;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onTabChange,
  storageMode,
  rateConfig,
  rateRefreshing,
  rateError,
  onRefreshAutoRate,
  onSwitchRateMode,
  lowStockCount,
  isAdmin,
  pendingRequestsCount,
  onOpenStaffModal,
  onExportLocalBackup,
  userName,
  onSignOut,
}) => {
  const [rateOpen, setRateOpen] = useState(false);
  const [manualInput, setManualInput] = useState(
    rateConfig.currentRate > 0 ? String(rateConfig.currentRate) : ''
  );
  const [savingMode, setSavingMode] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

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

  const lastUpdatedText = rateConfig.lastUpdatedAt
    ? rateConfig.lastUpdatedAt.toDate().toLocaleString('es-VE', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Manual';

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
      setLocalError(err instanceof Error ? err.message : 'No se pudo guardar la tasa manual.');
    } finally {
      setSavingMode(false);
    }
  };

  const handleActivateAuto = async () => {
    setLocalError(null);
    setSavingMode(true);
    try {
      await onSwitchRateMode('auto');
      setRateOpen(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'No se pudo consultar la tasa BCV.');
    } finally {
      setSavingMode(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 no-print">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="shrink-0">
          <LubriSyrianBrand size="sm" showRif />
        </div>

        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80"
        >
          <button
            type="button"
            onClick={() => onTabChange('pos')}
            className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'pos'
                ? 'bg-[#1E3A8A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Punto de Venta
          </button>
          <button
            type="button"
            onClick={() => onTabChange('inventory')}
            className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'inventory'
                ? 'bg-[#1E3A8A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Inventario</span>
            {lowStockCount > 0 && (
              <span
                className={`font-mono tabular-nums text-xs font-bold px-1.5 py-0.5 rounded ${
                  activeTab === 'inventory'
                    ? 'bg-[#FACC15] text-slate-900'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {lowStockCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('sales')}
            className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'sales'
                ? 'bg-[#1E3A8A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Resumen y Ventas
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setRateOpen(!rateOpen)}
              className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                rateConfig.mode === 'manual'
                  ? 'bg-amber-50 border-amber-300 hover:bg-amber-100/70'
                  : 'bg-sky-50/70 border-[#38BDF8] hover:bg-sky-100/60'
              }`}
              title="Configurar tasa BCV / Manual"
            >
              <div className="leading-tight">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                  <span>{rateConfig.mode === 'auto' ? 'Tasa BCV' : 'Tasa Manual'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{lastUpdatedText}</span>
                </div>
                <div className="font-mono tabular-nums text-sm font-bold text-[#1E3A8A] whitespace-nowrap">
                  {formatBs(rateConfig.currentRate)} / $1
                </div>
              </div>
              <SlidersHorizontal className="w-4 h-4 text-[#1E3A8A] shrink-0" />
            </button>

            {rateOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-4 z-50">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Tasa de Cambio del Día</h3>
                    <p className="text-xs text-slate-500">Actualizado: {lastUpdatedText}</p>
                  </div>
                  <button
                    type="button"
                    disabled={rateRefreshing}
                    onClick={() => onRefreshAutoRate()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${rateRefreshing ? 'animate-spin' : ''}`} />
                    <span>BCV Web</span>
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    disabled={savingMode}
                    onClick={handleActivateAuto}
                    className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      rateConfig.mode === 'auto'
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Automática (BCV)
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualInput(String(rateConfig.currentRate))}
                    className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      rateConfig.mode === 'manual'
                        ? 'bg-[#FACC15] text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Manual (Sin API)
                  </button>
                </div>

                {(rateError || localError) && (
                  <div className="mt-3 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{localError || rateError}</span>
                  </div>
                )}

                <form onSubmit={handleSaveManual} className="mt-3 space-y-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Fijar tasa manual (Bs. por $1 USD)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={manualInput}
                        onChange={(e) => setManualInput(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300 font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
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
                  {rateConfig.lastAutoRate > 0 && (
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      Última tasa BCV guardada: {formatBs(rateConfig.lastAutoRate)}
                    </p>
                  )}
                </form>
              </div>
            )}
          </div>

          {storageMode === 'local' && onExportLocalBackup && (
            <button
              type="button"
              onClick={onExportLocalBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              title="Descargar respaldo de tu base de datos gratuita local"
            >
              <Download className="w-4 h-4 text-[#1E3A8A]" />
              <span className="hidden sm:inline">Respaldo</span>
            </button>
          )}

          {storageMode === 'firebase' && isAdmin && (
            <button
              type="button"
              onClick={onOpenStaffModal}
              className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              title="Gestionar personal autorizado"
            >
              <Users className="w-4 h-4 text-[#1E3A8A]" />
              <span className="hidden sm:inline">Equipo</span>
              {pendingRequestsCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-bold px-1.5 py-0.2 rounded bg-[#FACC15] text-slate-900">
                  {pendingRequestsCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title={`Sesión: ${userName}`}
          >
            <LogOut className="w-4 h-4 text-slate-500" />
            <span className="hidden lg:inline">
              {storageMode === 'local' ? 'Cambiar Modo' : 'Salir'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Navigation Row */}
      <div className="md:hidden border-t border-slate-100 px-3 py-2 bg-slate-50 flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => onTabChange('pos')}
          className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold whitespace-nowrap ${
            activeTab === 'pos' ? 'bg-[#1E3A8A] text-white' : 'bg-white text-slate-700 border border-slate-200'
          }`}
        >
          Punto de Venta
        </button>
        <button
          type="button"
          onClick={() => onTabChange('inventory')}
          className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold whitespace-nowrap ${
            activeTab === 'inventory'
              ? 'bg-[#1E3A8A] text-white'
              : 'bg-white text-slate-700 border border-slate-200'
          }`}
        >
          Inventario {lowStockCount > 0 ? `(${lowStockCount})` : ''}
        </button>
        <button
          type="button"
          onClick={() => onTabChange('sales')}
          className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold whitespace-nowrap ${
            activeTab === 'sales'
              ? 'bg-[#1E3A8A] text-white'
              : 'bg-white text-slate-700 border border-slate-200'
          }`}
        >
          Resumen y Ventas
        </button>
      </div>
    </header>
  );
};
