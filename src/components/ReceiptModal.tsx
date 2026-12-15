import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { Sale } from '../types';
import { formatBs, formatUsd } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';

interface ReceiptModalProps {
  sale: Sale | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ sale, onClose }) => {
  if (!sale) return null;

  const docType = sale.documentType || 'Venta';
  const docTitle =
    docType === 'Nota de Entrega'
      ? 'NOTA DE ENTREGA'
      : docType === 'Presupuesto'
        ? 'PRESUPUESTO'
        : 'FACTURA / COMPROBANTE DE VENTA';

  const saleDate = sale.createdAt
    ? sale.createdAt.toDate().toLocaleString('es-VE', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : new Date().toLocaleString('es-VE');

  const handlePrintFiscalTicket = () => {
    document.body.classList.remove('print-report-mode');
    window.print();
  };

  const handleDownloadFiscalTxt = () => {
    const lines = [
      '========================================',
      '              LUBRI SYRIAN              ',
      '            RIF: J-29768741-6           ',
      '       Moto Partes y Lubricantes        ',
      '========================================',
      `DOCUMENTO:   ${docTitle}`,
      `NUMERO:      ${sale.receiptNumber}`,
      `FECHA/HORA:  ${saleDate}`,
      `ATENDIDO:    ${sale.cashierName}`,
      `ESTADO:      ${sale.status === 'voided' ? 'ANULADO' : 'EMITIDO'}`,
      `TASA:        ${formatBs(sale.bcvRateUsed)} / $1`,
      '----------------------------------------',
      'CANT  PRODUCTO                SUBTOTAL  ',
      '----------------------------------------',
      ...sale.items.map(
        (item) =>
          `${String(item.quantity).padEnd(5)} ${item.productName.slice(0, 22).padEnd(23)} ${formatUsd(item.subtotalUsd)}`
      ),
      '----------------------------------------',
      `TOTAL USD:   ${formatUsd(sale.totalUsd)}`,
      `TOTAL BS.:   ${formatBs(sale.totalBs)}`,
      ...(docType !== 'Presupuesto'
        ? [
            `PAGO:        ${sale.paymentMethod}`,
            ...(sale.paymentMethod === 'Mixto'
              ? [
                  `  PAGO USD:  ${formatUsd(sale.usdPaid || 0)}`,
                  `  PAGO BS.:  ${formatBs(sale.bsPaid || 0)}`,
                ]
              : []),
            ...(sale.cashReceived > 0 && sale.paymentMethod !== 'Mixto'
              ? [
                  `RECIBIDO:    ${
                    sale.paymentMethod === 'Efectivo Bs.'
                      ? formatBs(sale.cashReceived)
                      : formatUsd(sale.cashReceived)
                  }`,
                ]
              : []),
            ...(sale.changeAmount > 0
              ? [
                  `VUELTO:      ${
                    sale.paymentMethod === 'Efectivo Bs.'
                      ? formatBs(sale.changeAmount)
                      : formatUsd(sale.changeAmount)
                  }`,
                ]
              : []),
            ...(sale.paymentReference ? [`REFERENCIA:  ${sale.paymentReference}`] : []),
          ]
        : ['* PRESUPUESTO VALIDO POR 24 HORAS *']),
      '========================================',
      '    GRACIAS POR PREFERIR LUBRI SYRIAN   ',
      '========================================',
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fiscal-${sale.receiptNumber}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-auto">
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between no-print">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{docTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            aria-label="Cerrar comprobante"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div id="printable-receipt" className="p-6 bg-white text-slate-900">
          <div className="flex flex-col items-center text-center pb-4 border-b border-dashed border-slate-300">
            <LubriSyrianBrand size="md" showRif />
            <p className="text-xs text-slate-500 mt-1.5">Moto Partes y Lubricantes</p>
            <div className="mt-2 font-mono text-xs font-extrabold tracking-wide text-[#1E3A8A]">
              {docTitle}
            </div>
            {sale.status === 'voided' && (
              <div className="mt-1.5 px-3 py-1 rounded bg-red-100 text-red-800 font-bold text-xs uppercase tracking-wider">
                Documento Anulado
              </div>
            )}
          </div>

          <div className="py-3 border-b border-dashed border-slate-300 text-xs space-y-1">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Nro. Documento:</span>
              <span className="font-mono font-semibold tabular-nums">{sale.receiptNumber}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Fecha y Hora:</span>
              <span className="font-mono tabular-nums">{saleDate}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Emitido por:</span>
              <span className="font-medium truncate max-w-[200px]">{sale.cashierName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Tasa del Día:</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatBs(sale.bcvRateUsed)}
              </span>
            </div>
          </div>

          <div className="py-3 border-b border-dashed border-slate-300">
            <div className="grid grid-cols-12 text-[11px] font-semibold text-slate-500 pb-1.5">
              <span className="col-span-2">Cant</span>
              <span className="col-span-6">Descripción</span>
              <span className="col-span-4 text-right">Subtotal</span>
            </div>
            <div className="space-y-2">
              {sale.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="grid grid-cols-12 text-xs items-start">
                  <span className="col-span-2 font-mono tabular-nums font-semibold">
                    {item.quantity}x
                  </span>
                  <div className="col-span-6 pr-2">
                    <div className="font-medium text-slate-900 leading-snug">
                      {item.productName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatUsd(item.unitPriceUsd)} c/u
                    </div>
                  </div>
                  <span className="col-span-4 text-right font-mono font-semibold tabular-nums">
                    {formatUsd(item.subtotalUsd)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="py-3 border-b border-dashed border-slate-300 space-y-1.5">
            <div className="flex justify-between items-baseline">
              <span className="text-sm font-bold text-slate-800">TOTAL USD</span>
              <span className="font-mono text-lg font-extrabold text-[#1E3A8A] tabular-nums">
                {formatUsd(sale.totalUsd)}
              </span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-sm font-bold text-slate-800">TOTAL BS.</span>
              <span className="font-mono text-base font-extrabold text-slate-900 tabular-nums">
                {formatBs(sale.totalBs)}
              </span>
            </div>
          </div>

          {docType === 'Presupuesto' ? (
            <div className="pt-3 text-center text-xs text-slate-600 font-medium">
              Presupuesto informativo · Sujeto a disponibilidad de existencia.
            </div>
          ) : (
            <div className="pt-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Forma de pago:</span>
                <span className="font-semibold text-slate-900">{sale.paymentMethod}</span>
              </div>

              {sale.paymentMethod === 'Mixto' && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Abono en USD:</span>
                    <span className="font-mono tabular-nums">{formatUsd(sale.usdPaid || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Abono en Bs.:</span>
                    <span className="font-mono tabular-nums">{formatBs(sale.bsPaid || 0)}</span>
                  </div>
                </>
              )}

              {sale.cashReceived > 0 && sale.paymentMethod !== 'Mixto' && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Recibido:</span>
                  <span className="font-mono tabular-nums">
                    {sale.paymentMethod === 'Efectivo Bs.'
                      ? formatBs(sale.cashReceived)
                      : formatUsd(sale.cashReceived)}
                  </span>
                </div>
              )}

              {sale.changeAmount > 0 && (
                <div className="flex justify-between font-semibold text-emerald-700">
                  <span>Vuelto entregado:</span>
                  <span className="font-mono tabular-nums">
                    {sale.paymentMethod === 'Efectivo Bs.'
                      ? formatBs(sale.changeAmount)
                      : formatUsd(sale.changeAmount)}
                  </span>
                </div>
              )}

              {sale.paymentReference && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Referencia:</span>
                  <span className="font-mono tabular-nums">{sale.paymentReference}</span>
                </div>
              )}
            </div>
          )}

          <p className="mt-5 text-center text-[11px] text-slate-500">
            ¡Gracias por su preferencia en LUBRI SYRIAN!
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center gap-2.5 no-print">
          <button
            type="button"
            onClick={handlePrintFiscalTicket}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-[#FACC15] text-xs font-bold transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Imprimir (Fiscal)
          </button>
          <button
            type="button"
            onClick={handleDownloadFiscalTxt}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Ticket (.txt)
          </button>
        </div>
      </div>
    </div>
  );
};
