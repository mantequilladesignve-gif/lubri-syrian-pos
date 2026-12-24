import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  FileSpreadsheet,
  History,
  PackagePlus,
  Printer,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { printLaserReportLetter } from '../services/printHelper';
import type { InventoryHistoryEntry, InventoryHistoryType } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';

interface InventoryHistoryViewProps {
  entries: InventoryHistoryEntry[];
  loading: boolean;
}

type DateFilterMode = 'all' | 'day' | 'month' | 'week';
type TypeFilterMode = 'all' | 'new_products' | 'restocks' | 'imports' | 'edits';

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toLocalMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const label = new Date(y, m - 1, 1).toLocaleDateString('es-VE', {
    month: 'long',
    year: 'numeric',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const ACTION_META: Record<
  InventoryHistoryType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  nuevo_producto: {
    label: 'Producto nuevo',
    shortLabel: 'Nuevo',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
  reposicion: {
    label: 'Reposición de stock',
    shortLabel: 'Reposición',
    badgeClass:
      'bg-sky-50 text-[#1E3A8A] border-sky-200 dark:bg-sky-950/50 dark:text-[#38BDF8] dark:border-sky-800',
  },
  importacion_nuevo: {
    label: 'Excel (Producto nuevo)',
    shortLabel: 'Excel nuevo',
    badgeClass:
      'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  },
  importacion_reposicion: {
    label: 'Excel (Reposición)',
    shortLabel: 'Excel +Stock',
    badgeClass:
      'bg-blue-50 text-[#1E3A8A] border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  },
  ajuste_edicion: {
    label: 'Ajuste por edición',
    shortLabel: 'Ajuste',
    badgeClass:
      'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
};

export const InventoryHistoryView: React.FC<InventoryHistoryViewProps> = ({
  entries,
  loading,
}) => {
  const now = useMemo(() => new Date(), []);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateMode, setDateMode] = useState<DateFilterMode>('all');
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateKey(now));
  const [selectedMonth, setSelectedMonth] = useState(() => toLocalMonthKey(now));
  const [typeFilter, setTypeFilter] = useState<TypeFilterMode>('all');

  const weekStartMs = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 7);
    return start.getTime();
  }, []);

  const filteredEntries = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    return entries.filter((entry) => {
      const entryDate = entry.createdAt ? entry.createdAt.toDate() : new Date();
      const entryMs = entryDate.getTime();

      if (dateMode === 'day' && toLocalDateKey(entryDate) !== selectedDate) return false;
      if (dateMode === 'month' && toLocalMonthKey(entryDate) !== selectedMonth) return false;
      if (dateMode === 'week' && entryMs < weekStartMs) return false;

      if (
        typeFilter === 'new_products' &&
        entry.actionType !== 'nuevo_producto' &&
        entry.actionType !== 'importacion_nuevo'
      ) {
        return false;
      }
      if (
        typeFilter === 'restocks' &&
        entry.actionType !== 'reposicion' &&
        entry.actionType !== 'importacion_reposicion'
      ) {
        return false;
      }
      if (
        typeFilter === 'imports' &&
        entry.actionType !== 'importacion_nuevo' &&
        entry.actionType !== 'importacion_reposicion'
      ) {
        return false;
      }
      if (typeFilter === 'edits' && entry.actionType !== 'ajuste_edicion') {
        return false;
      }

      if (term) {
        const metaLabel = ACTION_META[entry.actionType]?.label.toLowerCase() || '';
        const matches =
          entry.sku.toLowerCase().includes(term) ||
          entry.productName.toLowerCase().includes(term) ||
          entry.brand.toLowerCase().includes(term) ||
          entry.category.toLowerCase().includes(term) ||
          entry.addedByName.toLowerCase().includes(term) ||
          metaLabel.includes(term);
        if (!matches) return false;
      }

      return true;
    });
  }, [entries, searchTerm, dateMode, selectedDate, selectedMonth, typeFilter, weekStartMs]);

  const summary = useMemo(() => {
    let totalPieces = 0;
    let newProductsCount = 0;
    let restocksCount = 0;
    const uniqueSkus = new Set<string>();

    for (const e of filteredEntries) {
      totalPieces += Math.trunc(e.quantityAdded || 0);
      uniqueSkus.add(e.sku.toUpperCase());
      if (e.actionType === 'nuevo_producto' || e.actionType === 'importacion_nuevo') {
        newProductsCount += 1;
      } else {
        restocksCount += 1;
      }
    }

    return {
      totalPieces,
      newProductsCount,
      restocksCount,
      uniqueProductsCount: uniqueSkus.size,
      totalMovements: filteredEntries.length,
    };
  }, [filteredEntries]);

  const dailyTotals = useMemo(() => {
    const map = new Map<string, { pieces: number; newItems: number; movements: number }>();
    for (const e of filteredEntries) {
      const d = e.createdAt ? e.createdAt.toDate() : new Date();
      const key = toLocalDateKey(d);
      const prev = map.get(key) || { pieces: 0, newItems: 0, movements: 0 };
      const isNew = e.actionType === 'nuevo_producto' || e.actionType === 'importacion_nuevo';
      map.set(key, {
        pieces: prev.pieces + Math.trunc(e.quantityAdded || 0),
        newItems: prev.newItems + (isNew ? 1 : 0),
        movements: prev.movements + 1,
      });
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredEntries]);

  const activePeriodLabel = useMemo(() => {
    if (dateMode === 'day') return `Día ${formatDayLabel(selectedDate)}`;
    if (dateMode === 'month') return `Mes ${formatMonthLabel(selectedMonth)}`;
    if (dateMode === 'week') return 'Últimos 7 días';
    return 'Todo el historial';
  }, [dateMode, selectedDate, selectedMonth]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-5 h-5 text-[#1E3A8A] dark:text-[#38BDF8]" />
            Historial de Inventario Agregado
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Registro por fecha de productos nuevos, reposiciones y cargas desde Excel
          </p>
        </div>

        <button
          type="button"
          onClick={() => printLaserReportLetter()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-[#FACC15] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
        >
          <Printer className="w-4 h-4" />
          Imprimir Historial (HP LaserJet)
        </button>
      </div>

      {/* KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 no-print">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Piezas Agregadas</span>
            <RefreshCw className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8]" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-[#1E3A8A] dark:text-[#38BDF8]">
            +{summary.totalPieces}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {activePeriodLabel}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Productos Nuevos</span>
            <PackagePlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-emerald-700 dark:text-emerald-400">
            {summary.newProductsCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Altas manuales y por Excel
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Reposiciones y Ajustes</span>
            <SlidersHorizontal className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.restocksCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Entradas a productos existentes
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Movimientos / SKUs</span>
            <FileSpreadsheet className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
            {summary.totalMovements}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.uniqueProductsCount} código(s) distinto(s)
          </div>
        </div>
      </section>

      {/* Search & Filters Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden no-print">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por código SKU, producto, marca, categoría o usuario..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilterMode)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            >
              <option value="all">Todos los tipos</option>
              <option value="new_products">Solo productos nuevos</option>
              <option value="restocks">Solo reposiciones</option>
              <option value="imports">Solo importación Excel</option>
              <option value="edits">Solo ajuste por edición</option>
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Todo' },
                  { id: 'day', label: 'Por Día' },
                  { id: 'month', label: 'Por Mes' },
                  { id: 'week', label: '7 días' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDateMode(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    dateMode === tab.id
                      ? 'bg-[#1E3A8A] text-[#FACC15] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {dateMode === 'day' && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Calendar className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8]" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </label>
              )}

              {dateMode === 'month' && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Calendar className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8]" />
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </label>
              )}

              {(searchTerm || dateMode !== 'all' || typeFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setDateMode('all');
                    setTypeFilter('all');
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

          {dailyTotals.length > 0 && dateMode !== 'day' && (
            <div className="pt-1 flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Resumen rápido por fecha:
              </span>
              {dailyTotals.slice(0, 6).map(([dateKey, stat]) => (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => {
                    setSelectedDate(dateKey);
                    setDateMode('day');
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-[#38BDF8] text-[11px] font-mono text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                  title="Ver solo este día"
                >
                  {formatDayLabel(dateKey)}: <strong className="text-[#1E3A8A] dark:text-[#38BDF8]">+{stat.pieces} pzs</strong>
                  {stat.newItems > 0 ? ` (${stat.newItems} nuevo${stat.newItems === 1 ? '' : 's'})` : ''}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">Fecha y Hora</th>
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Producto / Marca</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4 text-center">Stock</th>
                <th className="py-3 px-4 text-right">Agregado</th>
                <th className="py-3 px-4">Registrado por</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="py-4 px-4">
                      <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center text-slate-500 dark:text-slate-400">
                    {entries.length === 0 ? (
                      <div className="space-y-1">
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Aún no hay movimientos registrados en el historial.
                        </div>
                        <div className="text-xs">
                          Cada producto nuevo, reposición (+ Stock) o importación desde Excel aparecerá automáticamente aquí con su fecha y cantidad agregada.
                        </div>
                      </div>
                    ) : (
                      'No se encontraron registros que coincidan con la búsqueda o fecha seleccionada.'
                    )}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => {
                  const meta = ACTION_META[entry.actionType] || ACTION_META.reposicion;
                  const dateText = entry.createdAt
                    ? entry.createdAt.toDate().toLocaleString('es-VE', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '-';

                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {dateText}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-bold text-[#1E3A8A] dark:text-[#38BDF8] whitespace-nowrap">
                        {entry.sku}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white leading-tight">
                          {entry.productName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {entry.brand}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {entry.category}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-xs tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <span>{entry.previousStock}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className="font-bold text-slate-900 dark:text-white">
                            {entry.newStock}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-extrabold">
                          +{entry.quantityAdded}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {entry.addedByName}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable Report for HP LaserJet P1005 */}
      <section id="printable-report" className="hidden print:block bg-white text-black p-4">
        <div className="flex items-start justify-between border-b-2 border-black pb-3">
          <LubriSyrianBrand size="md" showRif />
          <div className="text-right text-xs text-black">
            <div className="font-bold text-base">HISTORIAL DE INVENTARIO AGREGADO</div>
            <div>Período: {activePeriodLabel}</div>
            {searchTerm.trim() && <div>Filtro de búsqueda: {searchTerm.trim()}</div>}
            <div className="font-mono">Impreso: {new Date().toLocaleString('es-VE')}</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 my-4">
          <div className="border border-slate-700 rounded p-2.5">
            <div className="text-[11px] font-semibold">Total Piezas Agregadas</div>
            <div className="font-mono text-lg font-bold tabular-nums">+{summary.totalPieces}</div>
          </div>
          <div className="border border-slate-700 rounded p-2.5">
            <div className="text-[11px] font-semibold">Productos Nuevos</div>
            <div className="font-mono text-lg font-bold tabular-nums">
              {summary.newProductsCount}
            </div>
          </div>
          <div className="border border-slate-700 rounded p-2.5">
            <div className="text-[11px] font-semibold">Total Movimientos</div>
            <div className="font-mono text-lg font-bold tabular-nums">
              {summary.totalMovements}
            </div>
          </div>
        </div>

        <table className="w-full text-xs border-collapse border border-slate-300">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-300 py-1.5 px-2 text-left">Fecha</th>
              <th className="border border-slate-300 py-1.5 px-2 text-left">Tipo</th>
              <th className="border border-slate-300 py-1.5 px-2 text-left">SKU</th>
              <th className="border border-slate-300 py-1.5 px-2 text-left">Producto</th>
              <th className="border border-slate-300 py-1.5 px-2 text-center">Ant. → Nuevo</th>
              <th className="border border-slate-300 py-1.5 px-2 text-right">Agregado</th>
              <th className="border border-slate-300 py-1.5 px-2 text-left">Usuario</th>
            </tr>
          </thead>
          <tbody>
            {filteredEntries.map((e) => (
              <tr key={e.id}>
                <td className="border border-slate-300 py-1 px-2 font-mono whitespace-nowrap">
                  {e.createdAt ? e.createdAt.toDate().toLocaleString('es-VE') : '-'}
                </td>
                <td className="border border-slate-300 py-1 px-2">
                  {ACTION_META[e.actionType]?.shortLabel || e.actionType}
                </td>
                <td className="border border-slate-300 py-1 px-2 font-mono">{e.sku}</td>
                <td className="border border-slate-300 py-1 px-2">
                  {e.productName} ({e.brand})
                </td>
                <td className="border border-slate-300 py-1 px-2 text-center font-mono">
                  {e.previousStock} → {e.newStock}
                </td>
                <td className="border border-slate-300 py-1 px-2 text-right font-mono font-bold">
                  +{e.quantityAdded}
                </td>
                <td className="border border-slate-300 py-1 px-2">{e.addedByName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
};
