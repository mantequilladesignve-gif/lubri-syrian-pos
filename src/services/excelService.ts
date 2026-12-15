import * as XLSX from 'xlsx';
import type { Product, ProductCategory, ProductInput } from '../types';
import { PRODUCT_CATEGORIES, roundMoney, sanitizeString, SKU_REGEX } from '../types';

const EXCEL_HEADERS = [
  'SKU',
  'Nombre',
  'Categoria',
  'Marca',
  'Costo_USD',
  'Precio_USD',
  'Stock',
  'Stock_Minimo',
] as const;

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '_');
}

function matchCategory(raw: string): ProductCategory {
  const cleaned = normalizeKey(raw);
  if (!cleaned) return 'Otros';

  for (const cat of PRODUCT_CATEGORIES) {
    if (normalizeKey(cat) === cleaned) return cat;
  }

  if (cleaned.includes('aceit') || cleaned.includes('lubri')) return 'Aceites';
  if (cleaned.includes('casc')) return 'Cascos';
  if (cleaned.includes('cauch') || cleaned.includes('llant') || cleaned.includes('neum')) return 'Cauchos';
  if (cleaned.includes('bater')) return 'Baterías';
  if (cleaned.includes('acces')) return 'Accesorios';
  if (cleaned.includes('repuest')) return 'Repuestos';
  if (cleaned.includes('filtr')) return 'Filtros';
  if (cleaned.includes('tanqu')) return 'Tanques';
  if (cleaned.includes('rin')) return 'Rines';
  if (cleaned.includes('asient') || cleaned.includes('sillin')) return 'Asientos';
  if (cleaned.includes('biciclet') || cleaned.includes('bici')) return 'Bicicletas';
  if (cleaned.includes('scoot')) return 'Scooter';
  if (cleaned.includes('arrastr') || cleaned.includes('caden') || cleaned.includes('kit')) return 'Kit de Arrastre';
  if (cleaned.includes('electr') || cleaned.includes('bujia') || cleaned.includes('bombill')) return 'Eléctrico';

  return 'Otros';
}

export function downloadEmptyInventoryTemplate(): void {
  const wb = XLSX.utils.book_new();
  const templateSheet = XLSX.utils.aoa_to_sheet([[...EXCEL_HEADERS]]);
  templateSheet['!cols'] = [
    { wch: 18 },
    { wch: 38 },
    { wch: 18 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, templateSheet, 'Inventario');

  const guideRows = [
    ['Campo', 'Descripción', 'Ejemplo'],
    ['SKU', 'Código único sin espacios (letras, números, guiones)', 'ACE-MOT-7100'],
    ['Nombre', 'Nombre completo del producto', 'Aceite Motul 7100 10W-40 1L'],
    ['Categoria', `Opciones: ${PRODUCT_CATEGORIES.join(', ')}`, 'Aceites'],
    ['Marca', 'Fabricante o marca', 'Motul'],
    ['Costo_USD', 'Costo unitario en dólares (número)', '11.50'],
    ['Precio_USD', 'Precio de venta en dólares (número)', '16.00'],
    ['Stock', 'Cantidad de unidades a ingresar (entero)', '24'],
    ['Stock_Minimo', 'Cantidad mínima para alerta de reposición (entero)', '6'],
  ];
  const guideSheet = XLSX.utils.aoa_to_sheet(guideRows);
  guideSheet['!cols'] = [{ wch: 16 }, { wch: 58 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, guideSheet, 'Instrucciones');

  XLSX.writeFile(wb, 'Plantilla_Inventario_LUBRI_SYRIAN.xlsx');
}

export function exportInventoryToExcel(products: Product[]): void {
  const rows = products.map((p) => ({
    SKU: p.sku,
    Nombre: p.name,
    Categoria: p.category,
    Marca: p.brand,
    Costo_USD: p.costUsd,
    Precio_USD: p.priceUsd,
    Stock: Math.trunc(p.stock),
    Stock_Minimo: Math.trunc(p.minStock),
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows, { header: [...EXCEL_HEADERS] });
  ws['!cols'] = [
    { wch: 18 },
    { wch: 38 },
    { wch: 18 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Inventario');
  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Inventario_LUBRI_SYRIAN_${today}.xlsx`);
}

export interface ExcelParseResult {
  items: ProductInput[];
  errors: string[];
}

export async function parseInventoryExcelFile(file: File): Promise<ExcelParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('El archivo Excel no contiene hojas válidas.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const items: ProductInput[] = [];
  const errors: string[] = [];

  rawRows.forEach((rawRow, idx) => {
    const rowNum = idx + 2; // header is row 1
    const mapped: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      mapped[normalizeKey(k)] = v;
    }

    const rawSku = String(mapped.sku ?? mapped.codigo ?? '').trim().toUpperCase();
    const rawName = String(mapped.nombre ?? mapped.producto ?? mapped.descripcion ?? '').trim();
    const rawCat = String(mapped.categoria ?? mapped.rubro ?? '').trim();
    const rawBrand = String(mapped.marca ?? '').trim() || 'Genérica';
    const rawCost = Number(String(mapped.costo_usd ?? mapped.costo ?? 0).replace(',', '.'));
    const rawPrice = Number(String(mapped.precio_usd ?? mapped.precio ?? 0).replace(',', '.'));
    const rawStock = Number(String(mapped.stock ?? mapped.existencia ?? mapped.cantidad ?? 0).replace(',', '.'));
    const rawMinStock = Number(String(mapped.stock_minimo ?? mapped.minimo ?? 3).replace(',', '.'));

    if (!rawSku && !rawName) {
      return; // ignore blank trailing rows
    }

    const cleanSku = sanitizeString(rawSku, 64);
    const cleanName = sanitizeString(rawName, 160);
    const cleanBrand = sanitizeString(rawBrand, 80);

    if (!cleanSku || !SKU_REGEX.test(cleanSku)) {
      errors.push(`Fila ${rowNum}: SKU inválido ("${rawSku}"). Usa letras, números o guiones sin espacios.`);
      return;
    }
    if (!cleanName) {
      errors.push(`Fila ${rowNum}: Falta el nombre del producto.`);
      return;
    }
    if (!Number.isFinite(rawPrice) || rawPrice < 0) {
      errors.push(`Fila ${rowNum}: Precio USD inválido.`);
      return;
    }
    if (!Number.isFinite(rawStock) || rawStock < 0) {
      errors.push(`Fila ${rowNum}: Stock inválido.`);
      return;
    }

    items.push({
      sku: cleanSku,
      name: cleanName,
      category: matchCategory(rawCat),
      brand: cleanBrand,
      costUsd: Number.isFinite(rawCost) && rawCost >= 0 ? roundMoney(rawCost) : 0,
      priceUsd: roundMoney(rawPrice),
      stock: Math.max(0, Math.trunc(rawStock)),
      minStock: Number.isFinite(rawMinStock) && rawMinStock >= 0 ? Math.trunc(rawMinStock) : 3,
    });
  });

  return { items, errors };
}
