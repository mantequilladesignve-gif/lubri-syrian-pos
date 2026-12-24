import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  Eye,
  Printer,
  Receipt,
  X,
} from 'lucide-react';
import { printLaserReportLetter } from '../services/printHelper';
import type { DocumentType, Product, Sale } from '../types';
import { DOCUMENT_TYPES, formatBs, formatUsd, roundMoney, sanitizeString } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';

type PeriodFilter = 'today' | 'day' | 'month' | 'week' | 'all';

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

interface SalesDashboardProps {
  sales: Sale[];
  loadingSales: boolean;
  products: Product[];
  isAdmin: boolean;
  onVoidSale: (sale: Sale, reason: string) => Promise<void>;
  onSelectReceipt: (sale: Sale) => void;
  onNavigateInventory: () => void;
}

export const SalesDashboard: React.FC<SalesDashboardProps> = ({
  sales,
  loadingSales,
  products,
  isAdmin,
  onVoidSale,
  onSelectReceipt,
  onNavigateInventory,
}) => {
  const now = useMemo(() => new Date(), []);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('today');
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateKey(now));
  const [selectedMonth, setSelectedMonth] = useState(() => toLocalMonthKey(now));
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'voided'>('all');
  const [docTypeFilter, setDocTypeFilter] = useState<'all' | DocumentType>('all');
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [printTrigger, setPrintTrigger] = useState(0);

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock <= p.minStock),
    [products]
  );

  const todayBounds = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const weekStart = new Date(start);
    weekStart.setDate(weekStart.getDate() - 7);
    return { todayStartMs: start.getTime(), weekStartMs: weekStart.getTime() };
  }, []);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      const docType = s.documentType || 'Venta';
      if (docTypeFilter !== 'all' && docType !== docTypeFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      const createdDate = s.createdAt ? s.createdAt.toDate() : new Date();
      const createdMs = createdDate.getTime();
      if (periodFilter === 'today' && createdMs < todayBounds.todayStartMs) return false;
      if (periodFilter === 'day' && toLocalDateKey(createdDate) !== selectedDate) return false;
      if (periodFilter === 'month' && toLocalMonthKey(createdDate) !== selectedMonth) return false;
      if (periodFilter === 'week' && createdMs < todayBounds.weekStartMs) return false;
      return true;
    });
  }, [sales, docTypeFilter, statusFilter, periodFilter, selectedDate, selectedMonth, todayBounds]);

  const periodLabel = useMemo(() => {
    if (periodFilter === 'today') return `Hoy (${formatDayLabel(toLocalDateKey(new Date()))})`;
    if (periodFilter === 'day') return `Día ${formatDayLabel(selectedDate)}`;
    if (periodFilter === 'month') return `Mes ${formatMonthLabel(selectedMonth)}`;
    if (periodFilter === 'week') return 'Últimos 7 días';
    return 'Histórico completo';
  }, [periodFilter, selectedDate, selectedMonth]);

  const reportSummary = useMemo(() => {
    let usd = 0;
    let bs = 0;
    let completedCount = 0;
    let quotesCount = 0;
    let voidedCount = 0;
    const byPayment = new Map<string, { count: number; usd: number; bs: number }>();
    const byDay = new Map<string, { count: number; usd: number; bs: number }>();

    for (const s of filteredSales) {
      const docType = s.documentType || 'Venta';
      if (docType === 'Presupuesto') {
        if (s.status === 'completed') quotesCount += 1;
        continue;
      }
      if (s.status !== 'completed') {
        voidedCount += 1;
        continue;
      }
      usd += s.totalUsd;
      bs += s.totalBs;
      completedCount += 1;

      const prevPay = byPayment.get(s.paymentMethod) || { count: 0, usd: 0, bs: 0 };
      byPayment.set(s.paymentMethod, {
        count: prevPay.count + 1,
        usd: roundMoney(prevPay.usd + s.totalUsd),
        bs: roundMoney(prevPay.bs + s.totalBs),
      });

      const dKey = toLocalDateKey(s.createdAt ? s.createdAt.toDate() : new Date());
      const prevDay = byDay.get(dKey) || { count: 0, usd: 0, bs: 0 };
      byDay.set(dKey, {
        count: prevDay.count + 1,
        usd: roundMoney(prevDay.usd + s.totalUsd),
        bs: roundMoney(prevDay.bs + s.totalBs),
      });
    }

    return {
      totalUsd: roundMoney(usd),
      totalBs: roundMoney(bs),
      completedCount,
      quotesCount,
      voidedCount,
      byPayment: Array.from(byPayment.entries()),
      byDay: Array.from(byDay.entries()).sort((a, b) => a[0].localeCompare(b[0])),
    };
  }, [filteredSales]);

  // Execute HP LaserJet print after React renders the updated period report
  useEffect(() => {
    if (printTrigger === 0) return;
    const frame = window.requestAnimationFrame(() => {
      printLaserReportLetter();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printTrigger]);

  const handlePrintDay = () => {
    if (periodFilter !== 'day') {
      setPeriodFilter('day');
    }
    setPrintTrigger((n) => n + 1);
  };

  const handlePrintMonth = () => {
    if (periodFilter !== 'month') {
      setPeriodFilter('month');
    }
    setPrintTrigger((n) => n + 1);
  };

  const handlePrintCurrent = () => {
    setPrintTrigger((n) => n + 1);
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || voiding) return;
    setVoiding(true);
    try {
      await onVoidSale(voidTarget, sanitizeString(voidReason || 'Anulación de mostrador', 200));
      setVoidTarget(null);
      setVoidReason('');
    } finally {
      setVoiding(false);
    }
  };

  const kpiScopeShort =
    periodFilter === 'today'
      ? 'Hoy'
      : periodFilter === 'day'
        ? formatDayLabel(selectedDate)
        : periodFilter === 'month'
          ? formatMonthLabel(selectedMonth)
          : periodFilter === 'week'
            ? '7 días'
            : 'Total';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Resumen y Ventas
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Control e impresión de ventas por día, por mes, notas de entrega y presupuestos
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handlePrintDay}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-[#FACC15] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Imprimir Día ({formatDayLabel(selectedDate)})
          </button>
          <button
            type="button"
            onClick={handlePrintMonth}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Imprimir Mes ({formatMonthLabel(selectedMonth)})
          </button>
          <button
            type="button"
            onClick={handlePrintCurrent}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title="Imprimir la vista actual en HP LaserJet P1005"
          >
            <Printer className="w-4 h-4" />
            Imprimir Vista
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 no-print">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Vendido ({kpiScopeShort}) · USD
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-[#1E3A8A] dark:text-[#38BDF8]">
            {formatUsd(reportSummary.totalUsd)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ventas y Notas de Entrega
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Cobrado ({kpiScopeShort}) · Bs.
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
            {formatBs(reportSummary.totalBs)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Calculado según tasa de cada operación
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Operaciones ({kpiScopeShort})
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
            {reportSummary.completedCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {reportSummary.quotesCount} presupuesto(s) · {reportSummary.voidedCount} anulada(s)
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateInventory}
          className={`text-left border rounded-xl p-5 transition-colors cursor-pointer ${
            lowStockProducts.length > 0
              ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 hover:bg-amber-100/60 dark:hover:bg-amber-950/50'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#38BDF8]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span>Ítems con Stock Bajo</span>
            {lowStockProducts.length > 0 && (
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            )}
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
            {lowStockProducts.length}
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {lowStockProducts.length > 0 ? 'Clic para revisar reposición' : 'Todo el inventario al día'}
          </div>
        </button>
      </section>

      {/* Sales History Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden no-print">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Receipt className="w-5 h-5 text-[#1E3A8A] dark:text-[#38BDF8]" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Historial de Documentos
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mostrando {filteredSales.length} operaciones recientes
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'today', label: 'Hoy' },
                  { id: 'day', label: 'Por Día' },
                  { id: 'month', label: 'Por Mes' },
                  { id: 'week', label: '7 días' },
                  { id: 'all', label: 'Todas' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPeriodFilter(item.id)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    periodFilter === item.id
                      ? 'bg-[#1E3A8A] text-[#FACC15] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {periodFilter === 'day' && (
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Calendar className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8]" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </label>
            )}

            {periodFilter === 'month' && (
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Calendar className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8]" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </label>
            )}

            <select
              value={docTypeFilter}
              onChange={(e) => setDocTypeFilter(e.target.value as 'all' | DocumentType)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            >
              <option value="all">Todos los tipos</option>
              {DOCUMENT_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {dt}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'voided')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            >
              <option value="all">Todos los estados</option>
              <option value="completed">Emitidos</option>
              <option value="voided">Anulados</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">Nro.</th>
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">Fecha y Hora</th>
                <th className="py-3 px-4">Atendido por</th>
                <th className="py-3 px-4">Pago</th>
                <th className="py-3 px-4 text-right">Total USD</th>
                <th className="py-3 px-4 text-right">Total Bs.</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loadingSales ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className="py-4 px-4">
                      <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No hay documentos registrados en este rango.
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => {
                  const docType = sale.documentType || 'Venta';
                  const dateText = sale.createdAt
                    ? sale.createdAt.toDate().toLocaleString('es-VE', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '-';

                  return (
                    <tr
                      key={sale.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-bold text-[#1E3A8A] dark:text-[#38BDF8] whitespace-nowrap">
                        {sale.receiptNumber}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {docType}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {dateText}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {sale.cashierName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {docType === 'Presupuesto' ? 'Cotización' : sale.paymentMethod}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {formatUsd(sale.totalUsd)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatBs(sale.totalBs)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {sale.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Emitido
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700 dark:text-red-400">
                            <Ban className="w-3.5 h-3.5" />
                            Anulado
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectReceipt(sale)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Imprimir
                          </button>
                          {isAdmin && sale.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoidTarget(sale);
                                setVoidReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-semibold cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              Anular
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Hidden Full-Page Printable Report for HP LaserJet P1005 */}
      <section id="printable-report" className="hidden print:block bg-white text-black p-4">
        <div className="flex items-start justify-between border-b-2 border-black pb-3">
          <LubriSyrianBrand size="md" showRif />
          <div className="text-right text-xs text-black">
            <div className="font-bold text-base">
              {periodFilter === 'month'
                ? 'REPORTE MENSUAL DE VENTAS'
                : periodFilter === 'day' || periodFilter === 'today'
                  ? 'REPORTE DE VENTAS DEL DÍA'
                  : 'REPORTE DE OPERACIONES'}
            </div>
            <div className="font-semibold">Período: {periodLabel}</div>
            <div className="font-mono">
              Impreso: {new Date().toLocaleString('es-VE')}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 my-4">
          <div className="border border-slate-700 rounded p-2.5">
            <div className="text-[11px] font-semibold text-black">Total Vendido (USD)</div>
            <div className="font-mono text-lg font-bold text-black tabular-nums">
              {formatUsd(reportSummary.totalUsd)}
            </div>
          </div>
          <div className="border border-slate-700 rounded p-2.5">
            <div className="text-[11px] font-semibold text-black">Total Cobrado (Bs.)</div>
            <div className="font-mono text-lg font-bold text-black tabular-nums">
              {formatBs(reportSummary.totalBs)}
            </div>
          </div>
          <div className="border border-slate-700 rounded p-2.5">
            <div className="text-[11px] font-semibold text-black">Ventas / Notas Emitidas</div>
            <div className="font-mono text-lg font-bold text-black tabular-nums">
              {reportSummary.completedCount}
            </div>
          </div>
        </div>

        {periodFilter === 'month' && reportSummary.byDay.length > 0 && (
          <div className="mb-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
              Resumen Diario del Mes ({formatMonthLabel(selectedMonth)})
            </h3>
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 py-1.5 px-2 text-left">Fecha</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">Operaciones</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">Total USD</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">Total Bs.</th>
                </tr>
              </thead>
              <tbody>
                {reportSummary.byDay.map(([dayKey, stats]) => (
                  <tr key={dayKey}>
                    <td className="border border-slate-300 py-1 px-2 font-mono">
                      {formatDayLabel(dayKey)}
                    </td>
                    <td className="border border-slate-300 py-1 px-2 text-right font-mono tabular-nums">
                      {stats.count}
                    </td>
                    <td className="border border-slate-300 py-1 px-2 text-right font-mono tabular-nums">
                      {formatUsd(stats.usd)}
                    </td>
                    <td className="border border-slate-300 py-1 px-2 text-right font-mono tabular-nums">
                      {formatBs(stats.bs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportSummary.byPayment.length > 0 && (
          <div className="mb-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
              Desglose por Forma de Pago (Ventas y Notas de Entrega)
            </h3>
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 py-1.5 px-2 text-left">Método</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">Cantidad</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">Total USD</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">Total Bs.</th>
                </tr>
              </thead>
              <tbody>
                {reportSummary.byPayment.map(([method, stats]) => (
                  <tr key={method}>
                    <td className="border border-slate-300 py-1.5 px-2">{method}</td>
                    <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums">
                      {stats.count}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums">
                      {formatUsd(stats.usd)}
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums">
                      {formatBs(stats.bs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mb-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
            Detalle de Documentos
          </h3>
          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 py-1.5 px-2 text-left">Nro.</th>
                <th className="border border-slate-300 py-1.5 px-2 text-left">Tipo</th>
                <th className="border border-slate-300 py-1.5 px-2 text-left">Fecha</th>
                <th className="border border-slate-300 py-1.5 px-2 text-left">Pago</th>
                <th className="border border-slate-300 py-1.5 px-2 text-right">USD</th>
                <th className="border border-slate-300 py-1.5 px-2 text-right">Bs.</th>
                <th className="border border-slate-300 py-1.5 px-2 text-left">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.map((s) => (
                <tr key={s.id}>
                  <td className="border border-slate-300 py-1 px-2 font-mono">{s.receiptNumber}</td>
                  <td className="border border-slate-300 py-1 px-2">{s.documentType || 'Venta'}</td>
                  <td className="border border-slate-300 py-1 px-2 font-mono">
                    {s.createdAt ? s.createdAt.toDate().toLocaleString('es-VE') : '-'}
                  </td>
                  <td className="border border-slate-300 py-1 px-2">
                    {s.documentType === 'Presupuesto' ? 'Cotización' : s.paymentMethod}
                  </td>
                  <td className="border border-slate-300 py-1 px-2 text-right font-mono tabular-nums">
                    {formatUsd(s.totalUsd)}
                  </td>
                  <td className="border border-slate-300 py-1 px-2 text-right font-mono tabular-nums">
                    {formatBs(s.totalBs)}
                  </td>
                  <td className="border border-slate-300 py-1 px-2">
                    {s.status === 'completed' ? 'Emitido' : 'Anulado'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {lowStockProducts.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
              Productos con Stock Bajo o Agotado ({lowStockProducts.length})
            </h3>
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 py-1 px-2 text-left">SKU</th>
                  <th className="border border-slate-300 py-1 px-2 text-left">Producto</th>
                  <th className="border border-slate-300 py-1 px-2 text-right">Existencia</th>
                  <th className="border border-slate-300 py-1 px-2 text-right">Mínimo</th>
                </tr>
              </thead>
              <tbody>
                {lowStockProducts.map((p) => (
                  <tr key={p.id}>
                    <td className="border border-slate-300 py-1 px-2 font-mono">{p.sku}</td>
                    <td className="border border-slate-300 py-1 px-2">{p.name}</td>
                    <td className="border border-slate-300 py-1 px-2 text-right font-mono">{p.stock}</td>
                    <td className="border border-slate-300 py-1 px-2 text-right font-mono">{p.minStock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
            <div className="px-6 py-4 bg-red-50 dark:bg-red-950/50 border-b border-red-100 dark:border-red-900 flex items-center justify-between">
              <h3 className="text-base font-bold text-red-900 dark:text-red-300">
                Anular Documento {voidTarget.receiptNumber}
              </h3>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="p-1.5 rounded-lg text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmVoid} className="p-6 space-y-4">
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                Al confirmar la anulación, el documento por{' '}
                <span className="font-mono font-bold">{formatUsd(voidTarget.totalUsd)}</span> quedará anulado
                {voidTarget.documentType !== 'Presupuesto'
                  ? ' y todas las unidades vendidas regresarán automáticamente al inventario.'
                  : '.'}
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Motivo de anulación
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Ej. Error en ítem seleccionado"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                />
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setVoidTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={voiding}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {voiding ? 'Anulando...' : 'Confirmar Anulación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
