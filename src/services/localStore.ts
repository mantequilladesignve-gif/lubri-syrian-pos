import type {
  Customer,
  ExchangeRateConfig,
  InventoryHistoryEntry,
  LocalUserAccount,
  Product,
  ProductInput,
  Sale,
  SaleDraft,
  StaffRole,
  ThemeMode,
} from '../types';
import { makeLocalTimestamp, sanitizeString, STORE_RIF } from '../types';
import { SAMPLE_MOTO_PRODUCTS } from './seedData';

const KEYS = {
  MODE: 'lubri_syrian_storage_mode',
  PRODUCTS: 'lubri_syrian_products_v1',
  SALES: 'lubri_syrian_sales_v1',
  INV_HISTORY: 'lubri_syrian_inv_history_v1',
  CUSTOMERS: 'lubri_syrian_customers_v1',
  RATE: 'lubri_syrian_rate_v1',
  USERS: 'lubri_syrian_users_v1',
  SESSION_UID: 'lubri_syrian_session_uid_v1',
  THEME: 'lubri_syrian_theme_v1',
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

interface StoredUserAccount extends Omit<LocalUserAccount, 'createdAt'> {
  createdAtMs: number;
}

interface StoredInventoryHistoryEntry extends Omit<InventoryHistoryEntry, 'createdAt'> {
  createdAtMs: number;
}

interface StoredCustomer extends Omit<Customer, 'updatedAt'> {
  updatedAtMs: number;
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function hashPassword(plain: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`lubri-syrian:${plain}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `fallback:${plain}`;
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

export function getSavedTheme(): ThemeMode {
  try {
    return window.localStorage.getItem(KEYS.THEME) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setSavedTheme(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // ignore
  }
}

// ── Local User Accounts (Admin-managed) ───────────────────────────────────────
export function loadLocalUsers(): LocalUserAccount[] {
  try {
    const raw = window.localStorage.getItem(KEYS.USERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredUserAccount[];
    return parsed.map((u) => ({
      ...u,
      createdAt: makeLocalTimestamp(u.createdAtMs || Date.now()),
    }));
  } catch {
    return [];
  }
}

function saveLocalUsers(users: LocalUserAccount[]): LocalUserAccount[] {
  const serialized: StoredUserAccount[] = users.map((u) => ({
    uid: u.uid,
    displayName: u.displayName,
    email: u.email,
    role: u.role,
    passwordHash: u.passwordHash,
    ...(u.recoveryPinHash ? { recoveryPinHash: u.recoveryPinHash } : {}),
    createdAtMs: u.createdAt ? u.createdAt.toMillis() : Date.now(),
  }));
  window.localStorage.setItem(KEYS.USERS, JSON.stringify(serialized));
  return users;
}

export function upsertLocalUserCache(account: LocalUserAccount): LocalUserAccount[] {
  const existing = loadLocalUsers();
  const idx = existing.findIndex(
    (u) => u.uid === account.uid || u.email.toLowerCase() === account.email.toLowerCase()
  );
  if (idx >= 0) {
    const next = [...existing];
    next[idx] = account;
    return saveLocalUsers(next);
  }
  return saveLocalUsers([...existing, account]);
}

export function saveLocalUsersCache(accounts: LocalUserAccount[]): void {
  saveLocalUsers(accounts);
}

export function hasLocalAdmin(): boolean {
  return loadLocalUsers().some((u) => u.role === 'admin');
}

export function getSavedLocalSessionUser(): LocalUserAccount | null {
  try {
    const uid = window.localStorage.getItem(KEYS.SESSION_UID);
    if (!uid) return null;
    return loadLocalUsers().find((u) => u.uid === uid) || null;
  } catch {
    return null;
  }
}

export function getSavedLocalSessionUid(): string | null {
  try {
    return window.localStorage.getItem(KEYS.SESSION_UID);
  } catch {
    return null;
  }
}

export function setSavedLocalSessionUid(uid: string | null): void {
  try {
    if (uid) {
      window.localStorage.setItem(KEYS.SESSION_UID, uid);
    } else {
      window.localStorage.removeItem(KEYS.SESSION_UID);
    }
  } catch {
    // ignore
  }
}

export async function createLocalUserAccount(params: {
  displayName: string;
  email: string;
  password: string;
  role: StaffRole;
  recoveryPin?: string;
}): Promise<{ created: LocalUserAccount; users: LocalUserAccount[] }> {
  const cleanEmail = sanitizeString(params.email.toLowerCase(), 160);
  const cleanName = sanitizeString(params.displayName, 100);
  if (!cleanEmail || !cleanName || params.password.length < 6) {
    throw new Error('Completa nombre, correo válido y contraseña de al menos 6 caracteres.');
  }

  const existing = loadLocalUsers();
  if (existing.some((u) => u.email.toLowerCase() === cleanEmail)) {
    throw new Error('Ya existe un usuario registrado con ese correo electrónico.');
  }

  const passwordHash = await hashPassword(params.password);
  const cleanPin = params.recoveryPin ? params.recoveryPin.trim() : '';
  const recoveryPinHash = cleanPin ? await hashPassword(cleanPin) : undefined;
  const created: LocalUserAccount = {
    uid: createId('usr'),
    displayName: cleanName,
    email: cleanEmail,
    role: params.role,
    passwordHash,
    ...(recoveryPinHash ? { recoveryPinHash } : {}),
    createdAt: makeLocalTimestamp(),
  };
  const next = saveLocalUsers([...existing, created]);
  return { created, users: next };
}

export function isLocalAdminEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  if (!clean) return false;
  return loadLocalUsers().some((u) => u.role === 'admin' && u.email.toLowerCase() === clean);
}

export async function updateLocalAdminRecoveryPin(
  uid: string,
  pin: string
): Promise<LocalUserAccount[]> {
  const cleanPin = pin.trim();
  if (cleanPin.length < 4) {
    throw new Error('El código de recuperación debe tener al menos 4 caracteres.');
  }
  const pinHash = await hashPassword(cleanPin);
  const users = loadLocalUsers();
  const next = users.map((u) => (u.uid === uid ? { ...u, recoveryPinHash: pinHash } : u));
  return saveLocalUsers(next);
}

export async function recoverLocalAdminPassword(params: {
  email: string;
  verificationKey: string;
  newPassword: string;
}): Promise<LocalUserAccount> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanKey = params.verificationKey.trim();
  if (!cleanEmail || !cleanKey) {
    throw new Error('Ingresa el correo del Administrador y el código de verificación.');
  }
  if (params.newPassword.length < 6) {
    throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
  }

  const users = loadLocalUsers();
  const admin = users.find((u) => u.role === 'admin' && u.email.toLowerCase() === cleanEmail);
  if (!admin) {
    throw new Error('No se encontró una cuenta de Administrador local con ese correo.');
  }

  if (admin.recoveryPinHash) {
    const providedHash = await hashPassword(cleanKey);
    if (providedHash !== admin.recoveryPinHash) {
      throw new Error('El código de recuperación del Administrador es incorrecto.');
    }
  } else {
    const normProvided = cleanKey.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const normRif = STORE_RIF.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (normProvided !== normRif) {
      throw new Error('Verifica el RIF oficial del negocio (J-29768741-6) para continuar.');
    }
  }

  const nextPasswordHash = await hashPassword(params.newPassword);
  const updatedAdmin: LocalUserAccount = { ...admin, passwordHash: nextPasswordHash };
  saveLocalUsers(users.map((u) => (u.uid === admin.uid ? updatedAdmin : u)));
  return updatedAdmin;
}

export async function authenticateLocalUser(
  email: string,
  password: string
): Promise<LocalUserAccount | null> {
  const cleanEmail = email.trim().toLowerCase();
  const users = loadLocalUsers();
  const match = users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!match) return null;
  const hash = await hashPassword(password);
  if (hash !== match.passwordHash) return null;
  setSavedLocalSessionUid(match.uid);
  setSavedLocalMode(true);
  return match;
}

export function updateLocalUserRole(uid: string, role: StaffRole): LocalUserAccount[] {
  const users = loadLocalUsers();
  const next = users.map((u) => (u.uid === uid ? { ...u, role } : u));
  return saveLocalUsers(next);
}

export async function resetLocalUserPassword(
  uid: string,
  newPassword: string
): Promise<LocalUserAccount[]> {
  if (newPassword.length < 6) {
    throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
  }
  const hash = await hashPassword(newPassword);
  const users = loadLocalUsers();
  const next = users.map((u) => (u.uid === uid ? { ...u, passwordHash: hash } : u));
  return saveLocalUsers(next);
}

export function deleteLocalUser(uid: string): LocalUserAccount[] {
  const users = loadLocalUsers();
  return saveLocalUsers(users.filter((u) => u.uid !== uid));
}

const BACKUP_PRODUCTS_KEY = 'lubri_syrian_products_backup_v1';

// ── Products ──────────────────────────────────────────────────────────────────
export function loadLocalProducts(): Product[] {
  try {
    const raw =
      window.localStorage.getItem(KEYS.PRODUCTS) ||
      window.localStorage.getItem(BACKUP_PRODUCTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredProduct[];
    const list = parsed
      .map((p) => ({
        ...p,
        updatedAt: makeLocalTimestamp(p.updatedAtMs || Date.now()),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    if (list.length > 0 && !window.localStorage.getItem(BACKUP_PRODUCTS_KEY)) {
      window.localStorage.setItem(BACKUP_PRODUCTS_KEY, raw);
    }
    return list;
  } catch {
    return [];
  }
}

export function saveLocalProducts(products: Product[]): Product[] {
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
  const json = JSON.stringify(serialized);
  window.localStorage.setItem(KEYS.PRODUCTS, json);
  if (serialized.length > 0) {
    window.localStorage.setItem(BACKUP_PRODUCTS_KEY, json);
  }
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
        documentType: s.documentType || 'Venta',
        createdAt: makeLocalTimestamp(s.createdAtMs || Date.now()),
        ...(s.voidedAtMs ? { voidedAt: makeLocalTimestamp(s.voidedAtMs) } : {}),
      }))
      .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
  } catch {
    return [];
  }
}

export function saveLocalSales(sales: Sale[]): Sale[] {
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

export function loadLocalInventoryHistory(): InventoryHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(KEYS.INV_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredInventoryHistoryEntry[];
    return parsed
      .map((entry) => ({
        ...entry,
        createdAt: makeLocalTimestamp(entry.createdAtMs || Date.now()),
      }))
      .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
  } catch {
    return [];
  }
}

export function saveLocalInventoryHistory(
  entries: InventoryHistoryEntry[]
): InventoryHistoryEntry[] {
  try {
    const serialized: StoredInventoryHistoryEntry[] = entries.slice(0, 500).map((e) => ({
      id: e.id,
      productId: e.productId,
      sku: e.sku,
      productName: e.productName,
      category: e.category,
      brand: e.brand,
      actionType: e.actionType,
      quantityAdded: Math.trunc(e.quantityAdded),
      previousStock: Math.trunc(e.previousStock),
      newStock: Math.trunc(e.newStock),
      addedByUid: e.addedByUid,
      addedByName: e.addedByName,
      createdAtMs: e.createdAt ? e.createdAt.toMillis() : Date.now(),
    }));
    window.localStorage.setItem(KEYS.INV_HISTORY, JSON.stringify(serialized));
  } catch {
    // ignore storage errors
  }
  return [...entries].sort(
    (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
  );
}

export function loadLocalCustomers(): Customer[] {
  try {
    const raw = window.localStorage.getItem(KEYS.CUSTOMERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredCustomer[];
    return parsed
      .map((c) => ({
        ...c,
        updatedAt: makeLocalTimestamp(c.updatedAtMs || Date.now()),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  } catch {
    return [];
  }
}

export function saveLocalCustomers(customers: Customer[]): Customer[] {
  try {
    const serialized: StoredCustomer[] = customers.slice(0, 1000).map((c) => ({
      id: c.id,
      idNumber: c.idNumber,
      name: c.name,
      address: c.address,
      updatedAtMs: c.updatedAt ? c.updatedAt.toMillis() : Date.now(),
    }));
    window.localStorage.setItem(KEYS.CUSTOMERS, JSON.stringify(serialized));
  } catch {
    // ignore storage errors
  }
  return [...customers].sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function upsertLocalCustomer(customer: Customer): Customer[] {
  const existing = loadLocalCustomers();
  const idx = existing.findIndex((c) => c.id === customer.id);
  const next = idx >= 0 ? existing.map((c, i) => (i === idx ? customer : c)) : [...existing, customer];
  return saveLocalCustomers(next);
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

export function localBulkImportProducts(
  items: ProductInput[],
  canEditExistingFields: boolean
): { products: Product[]; createdCount: number; updatedCount: number } {
  const current = loadLocalProducts();
  const bySku = new Map(current.map((p) => [p.sku.toUpperCase(), p]));
  const now = makeLocalTimestamp();
  let createdCount = 0;
  let updatedCount = 0;

  for (const item of items) {
    const key = item.sku.toUpperCase();
    const existing = bySku.get(key);
    if (existing) {
      if (canEditExistingFields) {
        bySku.set(key, {
          ...existing,
          ...item,
          stock: Math.trunc(existing.stock) + Math.trunc(item.stock),
          updatedAt: now,
        });
      } else {
        bySku.set(key, {
          ...existing,
          stock: Math.trunc(existing.stock) + Math.trunc(item.stock),
          updatedAt: now,
        });
      }
      updatedCount += 1;
    } else {
      bySku.set(key, {
        ...item,
        id: createId('prod'),
        updatedAt: now,
      });
      createdCount += 1;
    }
  }

  return {
    products: saveLocalProducts(Array.from(bySku.values())),
    createdCount,
    updatedCount,
  };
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
  const isQuote = draft.documentType === 'Presupuesto';
  const currentProducts = loadLocalProducts();
  const productMap = new Map(currentProducts.map((p) => [p.id, p]));

  if (!isQuote) {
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
  }

  const now = makeLocalTimestamp();
  const nextProducts = isQuote
    ? currentProducts
    : currentProducts.map((p) => {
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

  const savedProducts = isQuote ? currentProducts : saveLocalProducts(nextProducts);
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
  if (!target) throw new Error('El documento seleccionado ya no existe.');
  if (target.status !== 'completed') {
    throw new Error('Este documento ya fue anulado anteriormente.');
  }

  const isQuote = target.documentType === 'Presupuesto';
  const now = makeLocalTimestamp();
  const currentProducts = loadLocalProducts();

  let savedProducts = currentProducts;
  if (!isQuote) {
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
    savedProducts = saveLocalProducts(nextProducts);
  }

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
    products: savedProducts,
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
