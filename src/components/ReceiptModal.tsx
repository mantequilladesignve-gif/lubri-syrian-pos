import React, { useState } from 'react';
import { AlertCircle, Download, Printer, Usb, X } from 'lucide-react';
import {
  buildReceipt58mmTwoCopiesText,
  isWebUsbAvailable,
  printRoccia5801Usb,
  printThermalReceipt58mm,
  printTwoUpLetterSheet,
} from '../services/printHelper';
import type { Sale } from '../types';
import {
  formatBs,
  formatUsd,
  roundMoney,
  STORE_LEGAL_NAME,
  STORE_PRINT_ADDRESS,
  STORE_PRINT_RIF,
} from '../types';
import { formatAmountInWordsBs } from '../utils/numberToWordsEs';
import { LubriSyrianMark } from './LubriSyrianLogo';

interface ReceiptModalProps {
  sale: Sale | null;
  onClose: () => void;
}

function formatPlainBsNumber(value: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatOptionalDueDate(raw?: string): string {
  if (!raw) return '';
  const parts = raw.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return raw;
}

interface ThermalTicketCopyProps {
  sale: Sale;
  docTitle: string;
  saleDateShort: string;
  copyLabel: 'ORIGINAL - CLIENTE' | 'COPIA - TIENDA';
  extraClassName?: string;
}

const ThermalTicketCopy: React.FC<ThermalTicketCopyProps> = ({
  sale,
  docTitle,
  saleDateShort,
  copyLabel,
  extraClassName = '',
}) => {
  const isBsPayment =
    sale.paymentMethod === 'Efectivo Bs.' ||
    sale.paymentMethod === 'Pago Móvil' ||
    sale.paymentMethod === 'Punto de Venta';

  return (
    <div className={`thermal-ticket-copy px-2.5 py-2.5 bg-white text-black font-sans ${extraClassName}`}>
      <div className="flex flex-col items-center text-center pb-1.5 border-b border-dashed border-black">
        <div className="flex items-center justify-center gap-1.5">
          <LubriSyrianMark className="w-6 h-6 shrink-0 print:hidden" />
          <LubriSyrianMark className="w-6 h-6 shrink-0 hidden print:block" monochrome />
          <span className="text-xs font-black tracking-tight text-black leading-none">
            LUBRI SYRIAN
          </span>
        </div>
        <div className="font-mono text-[8.5px] font-bold text-black mt-0.5">
          RIF: J-29768741-6
        </div>
        <div className="text-[8px] text-black leading-tight">
          Moto Partes y Lubricantes
        </div>
        <div className="mt-1 font-mono text-[8.5px] font-extrabold tracking-tight text-black uppercase">
          {docTitle}
        </div>
        <div className="font-mono text-[7.5px] font-bold text-black uppercase">
          [{copyLabel}]
        </div>
        {sale.status === 'voided' && (
          <div className="mt-1 px-1.5 py-0.5 border border-black text-black font-bold text-[7.5px] uppercase">
            ANULADO
          </div>
        )}
      </div>

      <div className="py-1.5 border-b border-dashed border-black text-[8.5px] space-y-0.5 leading-tight">
        <div className="flex justify-between gap-1">
          <span className="font-semibold shrink-0">Doc:</span>
          <span className="font-mono font-bold text-right break-all tabular-nums">
            {sale.receiptNumber}
          </span>
        </div>
        <div className="flex justify-between gap-1">
          <span className="font-semibold shrink-0">Fecha:</span>
          <span className="font-mono font-bold text-right tabular-nums">{saleDateShort}</span>
        </div>
        <div className="flex justify-between gap-1">
          <span className="font-semibold shrink-0">Caja:</span>
          <span className="font-mono font-bold text-right break-words min-w-0">
            {sale.cashierName}
          </span>
        </div>
      </div>

      {(sale.customerIdNumber || sale.customerName || sale.customerAddress) && (
        <div className="py-1.5 border-b border-dashed border-black text-[8px] space-y-0.5 leading-tight break-words">
          {sale.customerName && (
            <div>
              <span className="font-semibold">Cliente:</span>{' '}
              <span className="uppercase font-bold">{sale.customerName}</span>
            </div>
          )}
          {sale.customerIdNumber && (
            <div>
              <span className="font-semibold">C.I./RIF:</span>{' '}
              <span className="font-mono font-bold tabular-nums">{sale.customerIdNumber}</span>
            </div>
          )}
          {sale.customerAddress && (
            <div>
              <span className="font-semibold">Dir.:</span>{' '}
              <span className="uppercase font-bold">{sale.customerAddress}</span>
            </div>
          )}
        </div>
      )}

      <div className="py-1.5 border-b border-dashed border-black">
        <div className="flex justify-between text-[8px] font-bold text-black pb-1 border-b border-dotted border-black/40">
          <span>Cant / Artículo</span>
          <span>Subtotal</span>
        </div>
        <div className="space-y-1 pt-1">
          {sale.items.map((item, idx) => (
            <div
              key={`${copyLabel}-${item.productId}-${idx}`}
              className="text-[8.5px] leading-tight"
            >
              <div className="font-bold text-black break-words">
                {item.quantity}x {item.productName}
              </div>
              <div className="flex justify-between gap-1 font-mono text-[8px] text-black pl-2 tabular-nums">
                <span>{formatUsd(item.unitPriceUsd)} c/u</span>
                <span className="font-bold">{formatUsd(item.subtotalUsd)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="py-1.5 border-b border-dashed border-black space-y-0.5 text-[9px]">
        <div className="flex justify-between items-baseline gap-1 font-extrabold">
          <span>TOTAL USD:</span>
          <span className="font-mono text-[10px] font-extrabold tabular-nums">
            {formatUsd(sale.totalUsd)}
          </span>
        </div>
        <div className="flex justify-between items-baseline gap-1 font-extrabold">
          <span>TOTAL BS.:</span>
          <span className="font-mono text-[9.5px] font-extrabold tabular-nums">
            {formatBs(sale.totalBs)}
          </span>
        </div>
      </div>

      <div className="pt-1.5 text-[8.5px] space-y-0.5 leading-tight">
        <div className="flex justify-between gap-1">
          <span className="font-semibold shrink-0">Pago:</span>
          <span className="font-bold text-right">{sale.paymentMethod}</span>
        </div>

        {sale.paymentMethod === 'Mixto' && (
          <>
            <div className="flex justify-between gap-1">
              <span>Abono USD:</span>
              <span className="font-mono tabular-nums">{formatUsd(sale.usdPaid || 0)}</span>
            </div>
            <div className="flex justify-between gap-1">
              <span>Abono Bs.:</span>
              <span className="font-mono tabular-nums">{formatBs(sale.bsPaid || 0)}</span>
            </div>
          </>
        )}

        {sale.cashReceived > 0 && sale.paymentMethod !== 'Mixto' && (
          <div className="flex justify-between gap-1">
            <span>Recibido:</span>
            <span className="font-mono tabular-nums">
              {isBsPayment ? formatBs(sale.cashReceived) : formatUsd(sale.cashReceived)}
            </span>
          </div>
        )}

        {sale.changeAmount > 0 && (
          <div className="flex justify-between gap-1 font-bold text-black">
            <span>Vuelto:</span>
            <span className="font-mono tabular-nums">
              {isBsPayment ? formatBs(sale.changeAmount) : formatUsd(sale.changeAmount)}
            </span>
          </div>
        )}

        {sale.paymentReference && (
          <div className="flex justify-between gap-1">
            <span>Ref.:</span>
            <span className="font-mono tabular-nums text-right break-all">
              {sale.paymentReference}
            </span>
          </div>
        )}
      </div>

      <p className="mt-2 text-center text-[8px] font-bold text-black leading-tight">
        ¡Gracias por su preferencia!
        <br />
        LUBRI SYRIAN
      </p>
    </div>
  );
};

interface HalfLetterSheetCopyProps {
  sale: Sale;
  docTitle: string;
  emissionDateShort: string;
  dueDateFormatted: string;
  activeRate: number;
  hasTax: boolean;
  totalBrutoBs: number;
  taxAmountBs: number;
  totalGeneralBs: number;
  copyLabel: 'ORIGINAL' | 'COPIA';
  extraClassName?: string;
}

const HalfLetterSheetCopy: React.FC<HalfLetterSheetCopyProps> = ({
  sale,
  docTitle,
  emissionDateShort,
  dueDateFormatted,
  activeRate,
  hasTax,
  totalBrutoBs,
  taxAmountBs,
  totalGeneralBs,
  copyLabel,
  extraClassName = '',
}) => (
  <div
    className={`letter-half-copy mx-auto bg-white text-black p-5 sm:p-6 border border-slate-300 shadow-sm flex flex-col justify-between ${extraClassName}`}
    style={{ width: '100%', maxWidth: '790px', minHeight: '420px' }}
  >
    <div>
      {/* Header: Company Left + Document Title & Emision/Vence Box Right */}
      <div className="flex items-start justify-between gap-5">
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-extrabold tracking-tight uppercase text-black leading-tight">
            {STORE_LEGAL_NAME}
          </h2>
          <p className="text-[10px] font-semibold text-black mt-0.5">
            RIF: {STORE_PRINT_RIF} &nbsp;/&nbsp; NIT:
          </p>
          <p className="text-[9.5px] text-black mt-0.5 leading-snug">{STORE_PRINT_ADDRESS}</p>

          {/* Client, Cedula/RIF & Fiscal Domicile Box */}
          <div className="mt-2 border border-black rounded-md overflow-hidden text-[10px]">
            <div className="grid grid-cols-12 border-b border-black min-h-[22px]">
              <div className="col-span-8 px-2 py-1 flex items-center gap-1.5 min-w-0">
                <span className="font-semibold shrink-0">cliente:</span>
                <span className="uppercase font-medium truncate">{sale.customerName || ''}</span>
              </div>
              <div className="col-span-4 px-2 py-1 border-l border-black flex items-center gap-1 min-w-0">
                <span className="font-semibold shrink-0">C.I.:</span>
                <span className="font-mono font-semibold uppercase truncate">
                  {sale.customerIdNumber || ''}
                </span>
              </div>
            </div>
            <div className="px-2 py-1 min-h-[22px] flex items-center gap-2">
              <span className="font-semibold shrink-0">domicilio fiscal:</span>
              <span className="uppercase font-medium truncate">{sale.customerAddress || ''}</span>
            </div>
          </div>
        </div>

        <div className="w-[215px] shrink-0 flex flex-col items-center">
          <div className="flex items-baseline gap-2 mb-1">
            <span className="text-base font-bold text-black tracking-tight">{docTitle}</span>
            <span className="text-[9px] font-mono font-bold border border-black px-1.5 py-0.5 rounded uppercase">
              {copyLabel}
            </span>
          </div>
          {sale.status === 'voided' && (
            <div className="mb-1 px-2 py-0.5 border border-red-700 text-red-700 font-bold text-[9px] uppercase tracking-wider">
              Documento Anulado
            </div>
          )}
          <div className="w-full border border-black rounded-md overflow-hidden text-[10px]">
            <div className="grid grid-cols-2 border-b border-black text-center font-semibold bg-white">
              <div className="py-0.5 border-r border-black">emisión</div>
              <div className="py-0.5">vence</div>
            </div>
            <div className="grid grid-cols-2 text-center font-mono tabular-nums min-h-[22px] items-center">
              <div className="py-0.5 border-r border-black">{emissionDateShort}</div>
              <div className="py-0.5">{dueDateFormatted}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Items Table */}
      <div className="mt-2.5">
        <table className="w-full border-collapse text-[10px] text-black">
          <thead>
            <tr className="border-t-2 border-b border-black font-semibold">
              <th className="py-1 px-1 text-left w-[14%]">código</th>
              <th className="py-1 px-1 text-left w-[40%]">nombre del artículo</th>
              <th className="py-1 px-1 text-center w-[10%]">unidad</th>
              <th className="py-1 px-1 text-right w-[13%]">precio unitario</th>
              <th className="py-1 px-1 text-right w-[10%]">cantidad</th>
              <th className="py-1 px-1 text-right w-[13%]">total neto</th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((item, idx) => {
              const unitBs = roundMoney(item.unitPriceUsd * activeRate);
              const lineNetBs = roundMoney(item.subtotalUsd * activeRate);
              return (
                <tr key={`${copyLabel}-${item.productId}-${idx}`} className="align-top">
                  <td className="py-1 px-1 font-mono text-[9.5px]">{item.sku}</td>
                  <td className="py-1 px-1 font-medium uppercase leading-tight">{item.productName}</td>
                  <td className="py-1 px-1 text-center">UND</td>
                  <td className="py-1 px-1 text-right font-mono tabular-nums">
                    {formatPlainBsNumber(unitBs)}
                  </td>
                  <td className="py-1 px-1 text-right font-mono tabular-nums">{item.quantity}</td>
                  <td className="py-1 px-1 text-right font-mono tabular-nums font-semibold">
                    {formatPlainBsNumber(lineNetBs)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>

    {/* Totals Box & Amount in Words */}
    <div className="pt-2 mt-2">
      <div className="border border-black rounded-md px-3 py-1.5 grid grid-cols-2 gap-x-8 gap-y-0.5 text-[10px] font-bold text-black">
        <div className="flex items-center justify-between gap-3">
          <span>total bruto :</span>
          <span className="font-mono tabular-nums">{formatPlainBsNumber(totalBrutoBs)}</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span>descuento:</span>
          <span className="font-mono tabular-nums"></span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span>{hasTax ? `impuesto (${sale.taxRate}%):` : 'impuesto:'}</span>
          <span className="font-mono tabular-nums">
            {hasTax ? formatPlainBsNumber(taxAmountBs) : ''}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span>total general:</span>
          <span className="font-mono tabular-nums text-[11px] font-extrabold">
            {formatPlainBsNumber(totalGeneralBs)}
          </span>
        </div>
      </div>
      <div className="mt-1 text-[9.5px] font-semibold text-black uppercase tracking-tight">
        son: {formatAmountInWordsBs(totalGeneralBs)}
      </div>
    </div>
  </div>
);

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ sale, onClose }) => {
  const [usbError, setUsbError] = useState<string | null>(null);
  const [usbBusy, setUsbBusy] = useState(false);

  if (!sale) return null;

  const docType = sale.documentType || 'Venta';
  const isTwoUpLetterDoc = docType === 'Nota de Entrega' || docType === 'Presupuesto';

  const docTitle =
    docType === 'Nota de Entrega'
      ? 'Nota de entrega'
      : docType === 'Presupuesto'
        ? 'Presupuesto'
        : 'COMPROBANTE DE VENTA';

  const createdDateObj = sale.createdAt ? sale.createdAt.toDate() : new Date();
  const saleDateShort = createdDateObj.toLocaleString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const emissionDateShort = formatShortDate(createdDateObj);
  const dueDateFormatted = formatOptionalDueDate(sale.dueDate);

  const activeRate = sale.bcvRateUsed > 0 ? sale.bcvRateUsed : 1;
  const hasTax = Boolean(sale.taxRate && sale.taxRate > 0 && (sale.taxAmountBs || 0) > 0);
  const totalBrutoBs =
    sale.subtotalBs !== undefined
      ? sale.subtotalBs
      : hasTax && sale.taxAmountBs !== undefined
        ? roundMoney(sale.totalBs - sale.taxAmountBs)
        : sale.totalBs;
  const taxAmountBs = sale.taxAmountBs || 0;
  const totalGeneralBs = sale.totalBs;

  const handlePrintRoccia58mm = () => {
    setUsbError(null);
    printThermalReceipt58mm();
  };

  const handlePrintTwoUpLetter = () => {
    setUsbError(null);
    printTwoUpLetterSheet();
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
          : 'No se pudo enviar a USB directo. Usa "Imprimir (2 copias RC-5801)".'
      );
    } finally {
      setUsbBusy(false);
    }
  };

  const handleDownloadThermal58Txt = () => {
    const content = buildReceipt58mmTwoCopiesText(sale);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `roccia-58mm-2copias-${sale.receiptNumber}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const showUsbButton = isWebUsbAvailable();

  return (
    <div className="print-modal-shell fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div
        className={`w-full ${
          isTwoUpLetterDoc ? 'max-w-4xl' : 'max-w-md'
        } bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-auto`}
      >
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between no-print">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase">
              {docTitle} · {sale.receiptNumber}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isTwoUpLetterDoc
                ? 'Hoja tipo Carta (2 en 1 misma hoja) · HP LaserJet P1005'
                : 'Papel térmico 58mm · Roccia RC-5801 (2 copias exactas por impresión)'}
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

        {isTwoUpLetterDoc ? (
          <div className="p-4 sm:p-6 bg-slate-100 dark:bg-slate-950 overflow-x-auto">
            <div id="printable-two-up-letter">
              <HalfLetterSheetCopy
                sale={sale}
                docTitle={docTitle}
                emissionDateShort={emissionDateShort}
                dueDateFormatted={dueDateFormatted}
                activeRate={activeRate}
                hasTax={hasTax}
                totalBrutoBs={totalBrutoBs}
                taxAmountBs={taxAmountBs}
                totalGeneralBs={totalGeneralBs}
                copyLabel="ORIGINAL"
              />
              <div className="two-up-print-only letter-cut-divider">
                <span className="letter-cut-label">✂ CORTE AQUÍ</span>
              </div>
              <HalfLetterSheetCopy
                sale={sale}
                docTitle={docTitle}
                emissionDateShort={emissionDateShort}
                dueDateFormatted={dueDateFormatted}
                activeRate={activeRate}
                hasTax={hasTax}
                totalBrutoBs={totalBrutoBs}
                taxAmountBs={taxAmountBs}
                totalGeneralBs={totalGeneralBs}
                copyLabel="COPIA"
                extraClassName="two-up-print-only"
              />
            </div>
            <p className="mt-3 text-center text-[11px] font-medium text-slate-600 dark:text-slate-400 no-print">
              Vista previa de una mitad. Al imprimir en <strong>HP LaserJet P1005</strong> saldrán <strong>2 copias en una misma hoja tipo Carta</strong> listas para cortar.
            </p>
          </div>
        ) : (
          <div className="bg-slate-100 dark:bg-slate-950 py-4 px-3 flex flex-col items-center">
            <div
              id="printable-receipt"
              className="w-full max-w-[230px] bg-white border border-slate-200 shadow-sm overflow-hidden"
            >
              <ThermalTicketCopy
                sale={sale}
                docTitle={docTitle}
                saleDateShort={saleDateShort}
                copyLabel="ORIGINAL - CLIENTE"
              />
              <div className="thermal-copy-only-print thermal-cut-divider">
                ✂ CORTE (1 / 2)
              </div>
              <ThermalTicketCopy
                sale={sale}
                docTitle={docTitle}
                saleDateShort={saleDateShort}
                copyLabel="COPIA - TIENDA"
                extraClassName="thermal-copy-only-print"
              />
            </div>
            <p className="mt-2.5 text-center text-[11px] font-medium text-slate-600 dark:text-slate-400 no-print">
              Ajustado al ancho seguro de papel térmico <strong>58mm (RC-5801)</strong> · Se imprimen exactamente <strong>2 copias</strong> (Cliente + Tienda).
            </p>
          </div>
        )}

        {usbError && (
          <div className="mx-5 mb-3 mt-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2 no-print">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{usbError}</span>
          </div>
        )}

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 no-print">
          {isTwoUpLetterDoc ? (
            <>
              <button
                type="button"
                onClick={handlePrintTwoUpLetter}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-[#FACC15] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                Imprimir Hoja Carta (2 copias · P1005)
              </button>
              <button
                type="button"
                onClick={handleDownloadThermal58Txt}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Respaldo (.txt)
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handlePrintRoccia58mm}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-[#FACC15] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                Imprimir (2 copias RC-5801)
              </button>
              {showUsbButton && (
                <button
                  type="button"
                  disabled={usbBusy}
                  onClick={handleDirectUsbPrint}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  title="Enviar 2 copias directo por USB ESC/POS a Roccia RC-5801"
                >
                  <Usb className="w-4 h-4" />
                  {usbBusy ? 'Enviando...' : 'USB (2 copias)'}
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadThermal58Txt}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Ticket (.txt)
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
