import React, { useMemo, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Eye, Receipt, X } from 'lucide-react';
import type { Product, Sale } from '../types';
import { formatBs, formatUsd, roundMoney, sanitizeString } from '../types';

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
  const [periodFilter, setPeriodFilter] = useState<'today' | 'week' | 'all'>('today');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'voided'>('all');
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock <= p.minStock).length,
    [products]
  );

  const todayBounds = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const weekStart = new Date(start);
    weekStart.setDate(weekStart.getDate() - 7);
    return { todayStartMs: start.getTime(), weekStartMs: weekStart.getTime() };
  }, []);

  const todaySummary = useMemo(() => {
    let totalUsd = 0;
    let totalBs = 0;
    let completedCount = 0;
    let voidedCount = 0;

    for (const s of sales) {
      const createdMs = s.createdAt ? s.createdAt.toMillis() : Date.now();
      if (createdMs < todayBounds.todayStartMs) continue;
      if (s.status === 'completed') {
        totalUsd += s.totalUsd;
        totalBs += s.totalBs;
        completedCount += 1;
      } else {
        voidedCount += 1;
      }
    }

    return {
      totalUsd: roundMoney(totalUsd),
      totalBs: roundMoney(totalBs),
      completedCount,
      voidedCount,
    };
  }, [sales, todayBounds]);

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      const createdMs = s.createdAt ? s.createdAt.toMillis() : Date.now();
      if (periodFilter === 'today' && createdMs < todayBounds.todayStartMs) return false;
      if (periodFilter === 'week' && createdMs < todayBounds.weekStartMs) return false;
      return true;
    });
  }, [sales, statusFilter, periodFilter, todayBounds]);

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

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500">Vendido Hoy (USD)</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-[#1E3A8A]">
            {formatUsd(todaySummary.totalUsd)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Solo ventas completadas</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500">Cobrado Hoy (Bs.)</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-slate-900">
            {formatBs(todaySummary.totalBs)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Calculado según tasa de cada operación</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500">Ventas del Día</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-slate-900">
            {todaySummary.completedCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {todaySummary.voidedCount > 0
              ? `${todaySummary.voidedCount} anulada(s) hoy`
              : 'Sin anulaciones hoy'}
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateInventory}
          className={`text-left border rounded-xl p-5 transition-colors cursor-pointer ${
            lowStockCount > 0
              ? 'bg-amber-50/70 border-amber-300 hover:bg-amber-100/60'
              : 'bg-white border-slate-200 hover:border-[#38BDF8]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <span>Ítems con Stock Bajo</span>
            {lowStockCount > 0 && <AlertTriangle className="w-4 h-4 text-amber-700" />}
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-extrabold text-slate-900">
            {lowStockCount}
          </div>
          <div className="mt-1 text-xs text-slate-600">
            {lowStockCount > 0 ? 'Clic para revisar reposición' : 'Todo el inventario al día'}
          </div>
        </button>
      </section>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Receipt className="w-5 h-5 text-[#1E3A8A]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Historial de Ventas</h2>
              <p className="text-xs text-slate-500">
                Mostrando {filteredSales.length} operaciones recientes
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setPeriodFilter('today')}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  periodFilter === 'today' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => setPeriodFilter('week')}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  periodFilter === 'week' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                7 días
              </button>
              <button
                type="button"
                onClick={() => setPeriodFilter('all')}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  periodFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Todas
              </button>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'voided')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            >
              <option value="all">Todos los estados</option>
              <option value="completed">Completadas</option>
              <option value="voided">Anuladas</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-3 px-4">Recibo</th>
                <th className="py-3 px-4">Fecha y Hora</th>
                <th className="py-3 px-4">Cajero</th>
                <th className="py-3 px-4">Pago</th>
                <th className="py-3 px-4 text-right">Tasa BCV</th>
                <th className="py-3 px-4 text-right">Total USD</th>
                <th className="py-3 px-4 text-right">Total Bs.</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loadingSales ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className="py-4 px-4">
                      <div className="h-4 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No hay ventas registradas en este rango.
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => {
                  const dateText = sale.createdAt
                    ? sale.createdAt.toDate().toLocaleString('es-VE', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '-';

                  return (
                    <tr key={sale.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-[#1E3A8A] whitespace-nowrap">
                        {sale.receiptNumber}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {dateText}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {sale.cashierName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {sale.paymentMethod}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatBs(sale.bcvRateUsed)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatUsd(sale.totalUsd)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {formatBs(sale.totalBs)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {sale.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Completada
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700">
                            <Ban className="w-3.5 h-3.5" />
                            Anulada
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectReceipt(sale)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Recibo
                          </button>
                          {isAdmin && sale.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoidTarget(sale);
                                setVoidReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer"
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

      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 bg-red-50 border-b border-red-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-red-900">
                Anular Venta {voidTarget.receiptNumber}
              </h3>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="p-1.5 rounded-lg text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmVoid} className="p-6 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Al confirmar la anulación, la venta por{' '}
                <span className="font-mono font-bold">{formatUsd(voidTarget.totalUsd)}</span> quedará marcada como anulada y{' '}
                <span className="font-semibold">todas las unidades vendidas se devolverán automáticamente al inventario</span>.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Motivo de anulación
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Ej. Error en selección de repuesto o devolución"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                />
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setVoidTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={voiding}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {voiding ? 'Anulando...' : 'Confirmar Anulación y Devolver Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
