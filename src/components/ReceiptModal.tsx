import React, { useState } from 'react';
import { AlertCircle, Download, Printer, Usb, X } from 'lucide-react';
import {
  buildReceipt58mmLines,
  isWebUsbAvailable,
  printRoccia5801Usb,
  printThermalReceipt58mm,
} from '../services/printHelper';
import type { Sale } from '../types';
import { formatBs, formatUsd } from '../types';
import { LubriSyrianBrand } from './LubriSyrianLogo';

interface ReceiptModalProps {
  sale: Sale | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ sale, onClose }) => {
  const [usbError, setUsbError] = useState<string | null>(null);
  const [usbBusy, setUsbBusy] = useState(false);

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

  const handlePrintRoccia58mm = () => {
    setUsbError(null);
    printThermalReceipt58mm();
  };

  const handleDirectUsbPrint = async () => {
    setUsbError(null);
    setUsbBusy(true);
    try {
      await printRoccia5801Usb(sale);
    } catch (err) {
      setUsbError(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar a USB directo. Usa "Imprimir (Roccia 58mm)".'
      );
    } finally {
      setUsbBusy(false);
    }
  };

  const handleDownloadThermal58Txt = () => {
    const lines = buildReceipt58mmLines(sale);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `roccia-58mm-${sale.receiptNumber}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const showUsbButton = isWebUsbAvailable();

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-auto">
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between no-print">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{docTitle}</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Formato térmico 58mm · Roccia RC-5801
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            aria-label="Cerrar comprobante"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div id="printable-receipt" className="p-5 bg-white text-black">
          <div className="flex flex-col items-center text-center pb-3 border-b border-dashed border-slate-400">
            <LubriSyrianBrand size="sm" showRif />
            <p className="text-[11px] text-slate-600 print:text-black mt-1">
              Moto Partes y Lubricantes
            </p>
            <div className="mt-1.5 font-mono text-[11px] font-extrabold tracking-wide text-[#1E3A8A] print:text-black">
              {docTitle}
            </div>
            {sale.status === 'voided' && (
              <div className="mt-1 px-2.5 py-0.5 rounded bg-red-100 text-red-800 font-bold text-[10px] uppercase tracking-wider">
                Documento Anulado
              </div>
            )}
          </div>

          <div className="py-2.5 border-b border-dashed border-slate-400 text-[11px] space-y-0.5">
            <div className="flex justify-between gap-2">
              <span className="text-slate-600 print:text-black">Documento:</span>
              <span className="font-mono font-bold tabular-nums">{sale.receiptNumber}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600 print:text-black">Fecha:</span>
              <span className="font-mono tabular-nums text-right">{saleDate}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600 print:text-black">Atendido:</span>
              <span className="font-medium truncate max-w-[160px] text-right">
                {sale.cashierName}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600 print:text-black">TASA del DIA:</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatBs(sale.bcvRateUsed)}
              </span>
            </div>
          </div>

          <div className="py-2.5 border-b border-dashed border-slate-400">
            <div className="grid grid-cols-12 text-[10px] font-bold text-slate-600 print:text-black pb-1">
              <span className="col-span-2">Cant</span>
              <span className="col-span-6">Descripción</span>
              <span className="col-span-4 text-right">Subtotal</span>
            </div>
            <div className="space-y-1.5">
              {sale.items.map((item, idx) => (
                <div
                  key={`${item.productId}-${idx}`}
                  className="grid grid-cols-12 text-[11px] items-start"
                >
                  <span className="col-span-2 font-mono tabular-nums font-bold">
                    {item.quantity}x
                  </span>
                  <div className="col-span-6 pr-1.5">
                    <div className="font-semibold text-black leading-tight">
                      {item.productName}
                    </div>
                    <div className="font-mono text-[10px] text-slate-600 print:text-black tabular-nums">
                      {formatUsd(item.unitPriceUsd)} c/u
                    </div>
                  </div>
                  <span className="col-span-4 text-right font-mono font-bold tabular-nums">
                    {formatUsd(item.subtotalUsd)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
            <div className="flex justify-between items-baseline">
              <span className="text-xs font-bold text-black">TOTAL USD</span>
              <span className="font-mono text-base font-extrabold text-[#1E3A8A] print:text-black tabular-nums">
                {formatUsd(sale.totalUsd)}
              </span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-xs font-bold text-black">TOTAL BS.</span>
              <span className="font-mono text-sm font-extrabold text-black tabular-nums">
                {formatBs(sale.totalBs)}
              </span>
            </div>
          </div>

          {docType === 'Presupuesto' ? (
            <div className="pt-2.5 text-center text-[10px] text-slate-700 print:text-black font-medium">
              Presupuesto informativo · Sujeto a disponibilidad de existencia.
            </div>
          ) : (
            <div className="pt-2.5 text-[11px] space-y-0.5">
              <div className="flex justify-between">
                <span className="text-slate-600 print:text-black">Pago:</span>
                <span className="font-bold text-black">{sale.paymentMethod}</span>
              </div>

              {sale.paymentMethod === 'Mixto' && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-600 print:text-black">Abono USD:</span>
                    <span className="font-mono tabular-nums">{formatUsd(sale.usdPaid || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 print:text-black">Abono Bs.:</span>
                    <span className="font-mono tabular-nums">{formatBs(sale.bsPaid || 0)}</span>
                  </div>
                </>
              )}

              {sale.cashReceived > 0 && sale.paymentMethod !== 'Mixto' && (
                <div className="flex justify-between">
                  <span className="text-slate-600 print:text-black">Recibido:</span>
                  <span className="font-mono tabular-nums">
                    {sale.paymentMethod === 'Efectivo Bs.'
                      ? formatBs(sale.cashReceived)
                      : formatUsd(sale.cashReceived)}
                  </span>
                </div>
              )}

              {sale.changeAmount > 0 && (
                <div className="flex justify-between font-bold text-emerald-700 print:text-black">
                  <span>Vuelto:</span>
                  <span className="font-mono tabular-nums">
                    {sale.paymentMethod === 'Efectivo Bs.'
                      ? formatBs(sale.changeAmount)
                      : formatUsd(sale.changeAmount)}
                  </span>
                </div>
              )}

              {sale.paymentReference && (
                <div className="flex justify-between">
                  <span className="text-slate-600 print:text-black">Ref.:</span>
                  <span className="font-mono tabular-nums">{sale.paymentReference}</span>
                </div>
              )}
            </div>
          )}

          <p className="mt-4 text-center text-[10px] font-medium text-slate-600 print:text-black">
            ¡Gracias por su preferencia en LUBRI SYRIAN!
          </p>
        </div>

        {usbError && (
          <div className="mx-5 mb-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2 no-print">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{usbError}</span>
          </div>
        )}

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handlePrintRoccia58mm}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-[#FACC15] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Imprimir (Roccia 58mm)
          </button>
          {showUsbButton && (
            <button
              type="button"
              disabled={usbBusy}
              onClick={handleDirectUsbPrint}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title="Enviar directo por USB ESC/POS a Roccia RC-5801"
            >
              <Usb className="w-4 h-4" />
              {usbBusy ? 'Enviando...' : 'USB Directo'}
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadThermal58Txt}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Ticket 58mm
          </button>
        </div>
      </div>
    </div>
  );
};
