export interface TimestampLike {
  toDate(): Date;
  toMillis(): number;
}

export function makeLocalTimestamp(ms: number = Date.now()): TimestampLike {
  return {
    toDate: () => new Date(ms),
    toMillis: () => ms,
  };
}

export const PRODUCT_CATEGORIES = [
  'Aceites',
  'Cascos',
  'Cauchos',
  'Baterías',
  'Accesorios',
  'Repuestos',
  'Filtros',
  'Tanques',
  'Rines',
  'Asientos',
  'Bicicletas',
  'Scooter',
  'Kit de Arrastre',
  'Eléctrico',
  'Otros',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PAYMENT_METHODS = [
  'Pago Móvil',
  'Punto de Venta',
  'Efectivo Bs.',
  'Efectivo USD',
  'Binance / Zelle',
  'Mixto',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const DOCUMENT_TYPES = ['Venta', 'Nota de Entrega', 'Presupuesto'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export type RateMode = 'auto' | 'manual';
export type RateSource = 'auto_bcv' | 'manual';
export type SaleStatus = 'completed' | 'voided';
export type StaffRole = 'admin' | 'cashier';
export type StorageBackendMode = 'firebase' | 'local';
export type ThemeMode = 'light' | 'dark';

export const APP_VERSION = '1.1.5';
export const STORE_RIF = 'J-29768741-6';
export const STORE_LEGAL_NAME = 'INVERSIONES SYRIAN, C.A.';
export const STORE_PRINT_RIF = 'J-297687416';
export const STORE_PRINT_ADDRESS =
  'CALLE URRIBARRI CASA NO. 20 SECTOR ALONSO DE OJEDA Telf: 02656410000';

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  brand: string;
  costUsd: number;
  priceUsd: number;
  stock: number;
  minStock: number;
  updatedAt?: TimestampLike | null;
}

export interface ProductInput {
  sku: string;
  name: string;
  category: ProductCategory;
  brand: string;
  costUsd: number;
  priceUsd: number;
  stock: number;
  minStock: number;
}

export type InventoryHistoryType =
  | 'nuevo_producto'
  | 'reposicion'
  | 'importacion_nuevo'
  | 'importacion_reposicion'
  | 'ajuste_edicion';

export interface InventoryHistoryEntry {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  category: ProductCategory;
  brand: string;
  actionType: InventoryHistoryType;
  quantityAdded: number;
  previousStock: number;
  newStock: number;
  addedByUid: string;
  addedByName: string;
  createdAt?: TimestampLike | null;
}

export interface SaleItem {
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitPriceUsd: number;
  subtotalUsd: number;
}

export interface SaleDraft {
  receiptNumber: string;
  documentType: DocumentType;
  items: SaleItem[];
  subtotalUsd?: number;
  subtotalBs?: number;
  taxRate?: number;
  taxAmountUsd?: number;
  taxAmountBs?: number;
  totalUsd: number;
  bcvRateUsed: number;
  rateSource: RateSource;
  totalBs: number;
  paymentMethod: PaymentMethod;
  cashReceived: number;
  changeAmount: number;
  usdPaid?: number;
  bsPaid?: number;
  paymentReference?: string;
  customerIdNumber?: string;
  customerName?: string;
  customerAddress?: string;
  dueDate?: string;
  userId: string;
  cashierName: string;
}

export interface Customer {
  id: string;
  idNumber: string;
  name: string;
  address: string;
  updatedAt?: TimestampLike | null;
}

export interface Sale extends SaleDraft {
  id: string;
  status: SaleStatus;
  createdAt?: TimestampLike | null;
  voidedAt?: TimestampLike | null;
  voidedBy?: string;
  voidReason?: string;
}

export interface ExchangeRateConfig {
  currentRate: number;
  mode: RateMode;
  lastAutoRate: number;
  lastUpdatedAt?: TimestampLike | null;
  updatedBy: string;
}

export interface StaffMember {
  uid: string;
  displayName: string;
  email: string;
  role: StaffRole;
  passwordHash?: string;
  recoveryPinHash?: string;
  createdAt?: TimestampLike | null;
}

export interface LocalUserAccount extends StaffMember {
  passwordHash: string;
  recoveryPinHash?: string;
}

export interface AccessRequest {
  uid: string;
  displayName: string;
  email: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: TimestampLike | null;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'mantequilladesignve@gmail.com';
export const SKU_REGEX = /^[A-Za-z0-9_\-./]+$/;

export function sanitizeString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function normalizeCedulaKey(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 32);
}

export function formatCedulaInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9\-.\s]/g, '').slice(0, 32);
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatBs(value: number): string {
  return `Bs. ${new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`;
}
