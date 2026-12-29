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

/**
 * Exact 58mm thermal roll print for Roccia RC-5801 (2 copies inside #printable-receipt).
 */
export function printThermalReceipt58mm(): void {
  document.body.classList.remove('print-report-mode');
  document.body.classList.remove('print-two-up-letter-mode');
  setDynamicPageRule('@media print { @page { size: 58mm auto; margin: 0mm; } }');
  window.print();
}

/**
 * Two-up US Letter Portrait print for HP LaserJet P1005:
 * prints 2 copies of Nota de Entrega or Presupuesto on the SAME single Letter sheet.
 */
export function printTwoUpLetterSheet(): void {
  document.body.classList.remove('print-report-mode');
  document.body.classList.add('print-two-up-letter-mode');
  setDynamicPageRule('@media print { @page { size: letter portrait; margin: 4mm; } }');
  const cleanup = () => {
    document.body.classList.remove('print-two-up-letter-mode');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  window.setTimeout(cleanup, 1200);
}

/**
 * Full-page US Letter Portrait report print for HP LaserJet P1005.
 */
export function printLaserReportLetter(): void {
  document.body.classList.remove('print-two-up-letter-mode');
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

function centerText(str: string, width: number): string {
  const clean = str.slice(0, width);
  const leftPad = Math.max(0, Math.floor((width - clean.length) / 2));
  return ' '.repeat(leftPad) + clean;
}

function wrapLines(label: string, value: string, width: number): string[] {
  const full = `${label}${value.trim()}`;
  const out: string[] = [];
  for (let i = 0; i < full.length; i += width) {
    out.push(full.slice(i, i + width));
  }
  return out;
}

/**
 * Generates a 28-column thermal receipt text formatted safely for 58mm roll printers (Roccia RC-5801).
 */
export function buildReceipt58mmLines(sale: Sale, copyLabel?: string): string[] {
  const WIDTH = 28;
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
    '============================',
    centerText('LUBRI SYRIAN', WIDTH),
    centerText('RIF: J-29768741-6', WIDTH),
    centerText('Moto Partes y Lubricantes', WIDTH),
    ...(copyLabel ? [centerText(`[${copyLabel}]`, WIDTH)] : []),
    '============================',
    `DOC:   ${docTitle}`,
    `NRO:   ${sale.receiptNumber}`,
    `FECHA: ${saleDate}`,
    `CAJA:  ${sale.cashierName.slice(0, 20)}`,
  ];

  if (sale.customerName || sale.customerIdNumber || sale.customerAddress) {
    lines.push('----------------------------');
    if (sale.customerName) {
      lines.push(...wrapLines('CLI: ', sale.customerName.toUpperCase(), WIDTH));
    }
    if (sale.customerIdNumber) {
      lines.push(...wrapLines('C.I: ', sale.customerIdNumber, WIDTH));
    }
    if (sale.customerAddress) {
      lines.push(...wrapLines('DIR: ', sale.customerAddress.toUpperCase(), WIDTH));
    }
  }

  lines.push('----------------------------');
  lines.push('ARTICULO / CANT     SUBTOTAL');
  lines.push('----------------------------');

  for (const item of sale.items) {
    lines.push(`${item.quantity}x ${item.productName.slice(0, WIDTH - 4)}`);
    const unitPart = padRight(`  ${formatUsd(item.unitPriceUsd)} c/u`, 17);
    const totalPart = padLeft(formatUsd(item.subtotalUsd), WIDTH - 17);
    lines.push(`${unitPart}${totalPart}`);
  }

  lines.push('----------------------------');
  if (sale.taxRate && sale.taxRate > 0 && sale.taxAmountBs !== undefined) {
    const grossUsd = sale.subtotalUsd ?? sale.totalUsd;
    const grossBs = sale.subtotalBs ?? sale.totalBs;
    lines.push(`${padRight('BRUTO USD:', 13)}${padLeft(formatUsd(grossUsd), WIDTH - 13)}`);
    lines.push(`${padRight('BRUTO BS.:', 11)}${padLeft(formatBs(grossBs), WIDTH - 11)}`);
    lines.push(
      `${padRight(`IMP (${sale.taxRate}%):`, 11)}${padLeft(formatBs(sale.taxAmountBs), WIDTH - 11)}`
    );
  }
  lines.push(`${padRight('TOTAL USD:', 13)}${padLeft(formatUsd(sale.totalUsd), WIDTH - 13)}`);
  lines.push(`${padRight('TOTAL BS.:', 11)}${padLeft(formatBs(sale.totalBs), WIDTH - 11)}`);

  if (docType !== 'Presupuesto') {
    lines.push(`PAGO: ${sale.paymentMethod}`);
    if (sale.paymentMethod === 'Mixto') {
      lines.push(`  USD: ${formatUsd(sale.usdPaid || 0)}`);
      lines.push(`  BS.: ${formatBs(sale.bsPaid || 0)}`);
    } else if (sale.cashReceived > 0) {
      const isBsPayment =
        sale.paymentMethod === 'Efectivo Bs.' ||
        sale.paymentMethod === 'Pago Móvil' ||
        sale.paymentMethod === 'Punto de Venta';
      const rec = isBsPayment ? formatBs(sale.cashReceived) : formatUsd(sale.cashReceived);
      lines.push(`RECIBIDO: ${rec}`);
    }
    if (sale.changeAmount > 0) {
      const isBsPayment =
        sale.paymentMethod === 'Efectivo Bs.' ||
        sale.paymentMethod === 'Pago Móvil' ||
        sale.paymentMethod === 'Punto de Venta';
      const chg = isBsPayment ? formatBs(sale.changeAmount) : formatUsd(sale.changeAmount);
      lines.push(`VUELTO:   ${chg}`);
    }
    if (sale.paymentReference) {
      lines.push(`REF.: ${sale.paymentReference}`);
    }
  } else {
    lines.push('* PRESUPUESTO INFORMATIVO *');
  }

  lines.push('============================');
  lines.push(centerText('GRACIAS POR SU COMPRA!', WIDTH));
  lines.push('============================');
  return lines;
}

/**
 * Generates exact 2-copy thermal receipt output (ORIGINAL - CLIENTE and COPIA - TIENDA).
 */
export function buildReceipt58mmTwoCopiesText(sale: Sale): string {
  const copy1 = buildReceipt58mmLines(sale, 'ORIGINAL - CLIENTE').join('\n');
  const copy2 = buildReceipt58mmLines(sale, 'COPIA - TIENDA').join('\n');
  return `${copy1}\n\n- - - - -  CORTE AQUI  - - - - -\n\n${copy2}\n`;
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

function encodeThermalAscii(text: string): Uint8Array {
  const encoder = new TextEncoder();
  const asciiSafe = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x09\x0a\x20-\x7e]/g, ' ');
  return encoder.encode(asciiSafe);
}

/**
 * Direct WebUSB ESC/POS printing for Roccia RC-5801 (58mm USB Thermal Printer).
 * Always prints EXACTLY 2 copies (ORIGINAL - CLIENTE and COPIA - TIENDA).
 */
export async function printRoccia5801Usb(sale: Sale): Promise<void> {
  const usb = (navigator as UsbNavigator).usb;
  if (!usb) {
    throw new Error(
      'Tu navegador no soporta conexión USB directa. Usa "Imprimir (2 copias RC-5801)".'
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

  const initCmd = new Uint8Array([0x1b, 0x40]); // ESC @ Initialize
  const cutCmd = new Uint8Array([0x1d, 0x56, 0x42, 0x00]); // GS V B 0 Feed & Cut

  const copyLabels = ['ORIGINAL - CLIENTE', 'COPIA - TIENDA'] as const;
  for (const label of copyLabels) {
    const payload = buildReceipt58mmLines(sale, label).join('\n') + '\n\n\n\n';
    const textBytes = encodeThermalAscii(payload);
    const combined = new Uint8Array(initCmd.length + textBytes.length + cutCmd.length);
    combined.set(initCmd, 0);
    combined.set(textBytes, initCmd.length);
    combined.set(cutCmd, initCmd.length + textBytes.length);
    await device.transferOut(outEndpoint.endpointNumber, combined);
  }

  await device.close();
}
