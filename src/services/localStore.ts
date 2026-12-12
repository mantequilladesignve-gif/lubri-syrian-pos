import type {
  ExchangeRateConfig,
  Product,
  ProductInput,
  Sale,
  SaleDraft,
} from '../types';
import { makeLocalTimestamp } from '../types';
import { SAMPLE_MOTO_PRODUCTS } from './seedData';

const KEYS = {
  MODE: 'lubri_syrian_storage_mode',
  PRODUCTS: 'lubri_syrian_products_v1',
  SALES: 'lubri_syrian_sales_v1',
  RATE: 'lubri_syrian_rate_v1',
} as const;

interface StoredProduct extends Omit<Product, 'updatedAt'> {
  updatedAtMs: number;
}

interface StoredSale extends Omit<Sale, 'createdAt' | 'voidedAt'> {
  createdAtMs: number;
  voidedAtMs?: number;
}

interface StoredRateConfig extends Omit<ExchangeRateConfig, 'lastUpdatedAt'> {
  lastUpdatedAtMs: number;
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getSavedLocalMode(): boolean {
  try {
    return window.localStorage.getItem(KEYS.MODE) === 'local';
  } catch {
    return false;
  }
}

export function setSavedLocalMode(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(KEYS.MODE, 'local');
    } else {
      window.localStorage.removeItem(KEYS.MODE);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadLocalProducts(): Product[] {
  try {
    const raw = window.localStorage.getItem(KEYS.PRODUCTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredProduct[];
    return parsed
      .map((p) => ({
        ...p,
        updatedAt: makeLocalTimestamp(p.updatedAtMs || Date.now()),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  } catch {
    return [];
  }
}

function saveLocalProducts(products: Product[]): Product[] {
  const serialized: StoredProduct[] = products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    brand: p.brand,
    costUsd: p.costUsd,
    priceUsd: p.priceUsd,
    stock: Math.trunc(p.stock),
    minStock: Math.trunc(p.minStock),
    updatedAtMs: p.updatedAt ? p.updatedAt.toMillis() : Date.now(),
  }));
  window.localStorage.setItem(KEYS.PRODUCTS, JSON.stringify(serialized));
  return [...products].sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function loadLocalSales(): Sale[] {
  try {
    const raw = window.localStorage.getItem(KEYS.SALES);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredSale[];
    return parsed
      .map((s) => ({
        ...s,
        createdAt: makeLocalTimestamp(s.createdAtMs || Date.now()),
        ...(s.voidedAtMs ? { voidedAt: makeLocalTimestamp(s.voidedAtMs) } : {}),
      }))
      .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
  } catch {
    return [];
  }
}

function saveLocalSales(sales: Sale[]): Sale[] {
  const serialized: StoredSale[] = sales.map((s) => ({
    ...s,
    createdAtMs: s.createdAt ? s.createdAt.toMillis() : Date.now(),
    ...(s.voidedAt ? { voidedAtMs: s.voidedAt.toMillis() } : {}),
  }));
  window.localStorage.setItem(KEYS.SALES, JSON.stringify(serialized));
  return [...sales].sort(
    (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
  );
}

export function loadLocalRateConfig(): ExchangeRateConfig {
  try {
    const raw = window.localStorage.getItem(KEYS.RATE);
    if (!raw) {
      return {
        currentRate: 50,
        mode: 'manual',
        lastAutoRate: 0,
        lastUpdatedAt: makeLocalTimestamp(),
        updatedBy: 'local-user',
      };
    }
    const parsed = JSON.parse(raw) as StoredRateConfig;
    return {
      currentRate: parsed.currentRate > 0 ? parsed.currentRate : 50,
      mode: parsed.mode || 'manual',
      lastAutoRate: parsed.lastAutoRate || 0,
      lastUpdatedAt: makeLocalTimestamp(parsed.lastUpdatedAtMs || Date.now()),
      updatedBy: parsed.updatedBy || 'local-user',
    };
  } catch {
    return {
      currentRate: 50,
      mode: 'manual',
      lastAutoRate: 0,
      lastUpdatedAt: makeLocalTimestamp(),
      updatedBy: 'local-user',
    };
  }
}

export function saveLocalRateConfig(config: ExchangeRateConfig): ExchangeRateConfig {
  const nowMs = Date.now();
  const next: ExchangeRateConfig = {
    ...config,
    lastUpdatedAt: makeLocalTimestamp(nowMs),
  };
  const serialized: StoredRateConfig = {
    currentRate: next.currentRate,
    mode: next.mode,
    lastAutoRate: next.lastAutoRate,
    lastUpdatedAtMs: nowMs,
    updatedBy: next.updatedBy,
  };
  window.localStorage.setItem(KEYS.RATE, JSON.stringify(serialized));
  return next;
}

export function localCreateProduct(input: ProductInput): Product[] {
  const current = loadLocalProducts();
  const nextProduct: Product = {
    ...input,
    id: createId('prod'),
    updatedAt: makeLocalTimestamp(),
  };
  return saveLocalProducts([...current, nextProduct]);
}

export function localUpdateProduct(id: string, input: ProductInput): Product[] {
  const current = loadLocalProducts();
  const updated = current.map((p) =>
    p.id === id ? { ...input, id, updatedAt: makeLocalTimestamp() } : p
  );
  return saveLocalProducts(updated);
}

export function localQuickRestock(id: string, addQty: number): Product[] {
  const current = loadLocalProducts();
  const updated = current.map((p) =>
    p.id === id
      ? {
          ...p,
          stock: Math.max(0, Math.trunc(p.stock) + Math.trunc(addQty)),
          updatedAt: makeLocalTimestamp(),
        }
      : p
  );
  return saveLocalProducts(updated);
}

export function localDeleteProduct(id: string): Product[] {
  const current = loadLocalProducts();
  return saveLocalProducts(current.filter((p) => p.id !== id));
}

export function localSeedProducts(): Product[] {
  const current = loadLocalProducts();
  if (current.length > 0) return current;
  const now = makeLocalTimestamp();
  const seeded: Product[] = SAMPLE_MOTO_PRODUCTS.map((item, idx) => ({
    ...item,
    id: `seed-${idx + 1}-${Date.now().toString(36)}`,
    updatedAt: now,
  }));
  return saveLocalProducts(seeded);
}

export function localCompleteSale(draft: SaleDraft): {
  sale: Sale;
  products: Product[];
  sales: Sale[];
} {
  const currentProducts = loadLocalProducts();
  const productMap = new Map(currentProducts.map((p) => [p.id, p]));

  for (const item of draft.items) {
    const prod = productMap.get(item.productId);
    if (!prod) {
      throw new Error(`El producto "${item.productName}" ya no existe en inventario.`);
    }
    if (prod.stock < item.quantity) {
      throw new Error(
        `Stock insuficiente para "${prod.name}". Disponible: ${prod.stock}.`
      );
    }
  }

  const now = makeLocalTimestamp();
  const nextProducts = currentProducts.map((p) => {
    const sold = draft.items.find((i) => i.productId === p.id);
    if (!sold) return p;
    return {
      ...p,
      stock: Math.max(0, Math.trunc(p.stock) - Math.trunc(sold.quantity)),
      updatedAt: now,
    };
  });

  const newSale: Sale = {
    ...draft,
    id: createId('sale'),
    status: 'completed',
    createdAt: now,
  };

  const savedProducts = saveLocalProducts(nextProducts);
  const savedSales = saveLocalSales([newSale, ...loadLocalSales()]);

  return {
    sale: newSale,
    products: savedProducts,
    sales: savedSales,
  };
}

export function localVoidSale(
  saleId: string,
  voidedBy: string,
  reason: string
): { products: Product[]; sales: Sale[] } {
  const currentSales = loadLocalSales();
  const target = currentSales.find((s) => s.id === saleId);
  if (!target) throw new Error('La venta seleccionada ya no existe.');
  if (target.status !== 'completed') {
    throw new Error('Esta venta ya fue anulada anteriormente.');
  }

  const now = makeLocalTimestamp();
  const currentProducts = loadLocalProducts();
  const qtyByProduct = new Map<string, number>();
  for (const item of target.items) {
    qtyByProduct.set(
      item.productId,
      (qtyByProduct.get(item.productId) || 0) + Math.trunc(item.quantity)
    );
  }

  const nextProducts = currentProducts.map((p) => {
    const restoreQty = qtyByProduct.get(p.id);
    if (!restoreQty) return p;
    return {
      ...p,
      stock: Math.trunc(p.stock) + restoreQty,
      updatedAt: now,
    };
  });

  const nextSales = currentSales.map((s) =>
    s.id === saleId
      ? {
          ...s,
          status: 'voided' as const,
          voidedAt: now,
          voidedBy,
          voidReason: reason,
        }
      : s
  );

  return {
    products: saveLocalProducts(nextProducts),
    sales: saveLocalSales(nextSales),
  };
}

export function exportLocalBackupJson(): string {
  return JSON.stringify(
    {
      store: 'LUBRI SYRIAN',
      rif: 'J-29768741-6',
      exportedAt: new Date().toISOString(),
      products: loadLocalProducts().map((p) => ({
        ...p,
        updatedAtMs: p.updatedAt?.toMillis() || Date.now(),
      })),
      sales: loadLocalSales().map((s) => ({
        ...s,
        createdAtMs: s.createdAt?.toMillis() || Date.now(),
        ...(s.voidedAt ? { voidedAtMs: s.voidedAt.toMillis() } : {}),
      })),
      rateConfig: {
        ...loadLocalRateConfig(),
        lastUpdatedAtMs: loadLocalRateConfig().lastUpdatedAt?.toMillis() || Date.now(),
      },
    },
    null,
    2
  );
}
