import type { Sale } from '../types';
import { formatBs, formatUsd } from '../types';

function setDynamicPageRule(cssRule: string): void {
  const styleId = 'lubri-print-page-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = cssRule;
}

export function printThermalReceipt58mm(): void {
  document.body.classList.remove('print-report-mode');
  document.body.classList.remove('print-half-letter-mode');
  setDynamicPageRule('@media print { @page { size: 58mm auto; margin: 1.5mm; } }');
  window.print();
}

export function printHalfLetterLandscape(): void {
  document.body.classList.remove('print-report-mode');
  document.body.classList.add('print-half-letter-mode');
  setDynamicPageRule('@media print { @page { size: 8.5in 5.5in; margin: 5mm; } }');
  const cleanup = () => {
    document.body.classList.remove('print-half-letter-mode');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  window.setTimeout(cleanup, 1200);
}

export function printLaserReportLetter(): void {
  document.body.classList.remove('print-half-letter-mode');
  document.body.classList.add('print-report-mode');
  setDynamicPageRule('@media print { @page { size: letter portrait; margin: 12mm; } }');
  const cleanup = () => {
    document.body.classList.remove('print-report-mode');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  window.setTimeout(cleanup, 1200);
}

function padRight(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : str + ' '.repeat(len - str.length);
}

function padLeft(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : ' '.repeat(len - str.length) + str;
}

/**
 * Generates a 32-column thermal receipt text formatted for 58mm roll printers (Roccia RC-5801).
 */
export function buildReceipt58mmLines(sale: Sale): string[] {
  const docType = sale.documentType || 'Venta';
  const docTitle =
    docType === 'Nota de Entrega'
      ? 'NOTA DE ENTREGA'
      : docType === 'Presupuesto'
        ? 'PRESUPUESTO'
        : 'COMPROBANTE DE VENTA';

  const saleDate = sale.createdAt
    ? sale.createdAt.toDate().toLocaleString('es-VE', {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : new Date().toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' });

  const lines: string[] = [
    '================================',
    '          LUBRI SYRIAN          ',
    '        RIF: J-29768741-6       ',
    '   Moto Partes y Lubricantes    ',
    '================================',
    `DOC:   ${docTitle}`,
    `NRO:   ${sale.receiptNumber}`,
    `FECHA: ${saleDate}`,
    `CAJA:  ${sale.cashierName.slice(0, 24)}`,
    `EST.:  ${sale.status === 'voided' ? 'ANULADO' : 'EMITIDO'}`,
    `TASA del DIA: ${formatBs(sale.bcvRateUsed)}`,
    '--------------------------------',
    'CNT DESCRIPCION          TOTAL  ',
    '--------------------------------',
  ];

  for (const item of sale.items) {
    const qtyStr = padRight(`${item.quantity}x`, 4);
    const totalStr = padLeft(formatUsd(item.subtotalUsd), 9);
    const nameStr = padRight(item.productName.slice(0, 18), 19);
    lines.push(`${qtyStr}${nameStr}${totalStr}`);
  }

  lines.push('--------------------------------');
  if (sale.taxRate && sale.taxRate > 0 && sale.taxAmountBs !== undefined) {
    const grossUsd = sale.subtotalUsd ?? sale.totalUsd;
    const grossBs = sale.subtotalBs ?? sale.totalBs;
    lines.push(`${padRight('BRUTO USD:', 16)}${padLeft(formatUsd(grossUsd), 16)}`);
    lines.push(`${padRight('BRUTO BS.:', 14)}${padLeft(formatBs(grossBs), 18)}`);
    lines.push(
      `${padRight(`IMP (${sale.taxRate}%):`, 14)}${padLeft(formatBs(sale.taxAmountBs), 18)}`
    );
  }
  lines.push(`${padRight('TOTAL USD:', 16)}${padLeft(formatUsd(sale.totalUsd), 16)}`);
  lines.push(`${padRight('TOTAL BS.:', 14)}${padLeft(formatBs(sale.totalBs), 18)}`);

  if (docType !== 'Presupuesto') {
    lines.push(`PAGO: ${sale.paymentMethod}`);
    if (sale.paymentMethod === 'Mixto') {
      lines.push(`  USD: ${formatUsd(sale.usdPaid || 0)}`);
      lines.push(`  BS.: ${formatBs(sale.bsPaid || 0)}`);
    } else if (sale.cashReceived > 0) {
      const rec =
        sale.paymentMethod === 'Efectivo Bs.'
          ? formatBs(sale.cashReceived)
          : formatUsd(sale.cashReceived);
      lines.push(`RECIBIDO: ${rec}`);
    }
    if (sale.changeAmount > 0) {
      const chg =
        sale.paymentMethod === 'Efectivo Bs.'
          ? formatBs(sale.changeAmount)
          : formatUsd(sale.changeAmount);
      lines.push(`VUELTO:   ${chg}`);
    }
    if (sale.paymentReference) {
      lines.push(`REF.: ${sale.paymentReference}`);
    }
  } else {
    lines.push('* PRESUPUESTO INFORMATIVO *');
  }

  lines.push('================================');
  lines.push(' GRACIAS POR SU PREFERENCIA!    ');
  lines.push('================================');
  return lines;
}

interface UsbNavigator extends Navigator {
  usb?: {
    requestDevice(options: { filters: Array<{ vendorId?: number }> }): Promise<{
      open(): Promise<void>;
      selectConfiguration(cfg: number): Promise<void>;
      claimInterface(iface: number): Promise<void>;
      transferOut(endpoint: number, data: BufferSource): Promise<unknown>;
      close(): Promise<void>;
      configuration?: {
        interfaces: Array<{
          interfaceNumber: number;
          alternate: {
            endpoints: Array<{ direction: string; endpointNumber: number }>;
          };
        }>;
      };
    }>;
  };
}

export function isWebUsbAvailable(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as UsbNavigator).usb);
}

/**
 * Direct WebUSB ESC/POS printing for Roccia RC-5801 (58mm USB Thermal Printer).
 */
export async function printRoccia5801Usb(sale: Sale): Promise<void> {
  const usb = (navigator as UsbNavigator).usb;
  if (!usb) {
    throw new Error(
      'Tu navegador no soporta conexión USB directa. Usa "Imprimir (Roccia 58mm)" con el controlador del sistema.'
    );
  }

  const device = await usb.requestDevice({ filters: [] });
  await device.open();
  if (!device.configuration) {
    await device.selectConfiguration(1);
  }

  const iface = device.configuration?.interfaces[0];
  if (!iface) {
    await device.close();
    throw new Error('No se encontró la interfaz USB de la impresora.');
  }

  await device.claimInterface(iface.interfaceNumber);
  const outEndpoint = iface.alternate.endpoints.find((ep) => ep.direction === 'out');
  if (!outEndpoint) {
    await device.close();
    throw new Error('No se encontró el canal de salida USB de la impresora.');
  }

  const encoder = new TextEncoder();
  const textPayload = buildReceipt58mmLines(sale).join('\n') + '\n\n\n\n';
  // Replace non-ASCII accents safely for basic thermal ESC/POS codepages
  const asciiSafe = textPayload
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x09\x0a\x20-\x7e]/g, ' ');

  const initCmd = new Uint8Array([0x1b, 0x40]); // ESC @ Initialize
  const cutCmd = new Uint8Array([0x1d, 0x56, 0x42, 0x00]); // GS V B 0 Feed & Cut
  const textBytes = encoder.encode(asciiSafe);

  const combined = new Uint8Array(initCmd.length + textBytes.length + cutCmd.length);
  combined.set(initCmd, 0);
  combined.set(textBytes, initCmd.length);
  combined.set(cutCmd, initCmd.length + textBytes.length);

  await device.transferOut(outEndpoint.endpointNumber, combined);
  await device.close();
}
