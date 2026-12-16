import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryManager } from './components/InventoryManager';
import { PosTerminal } from './components/PosTerminal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ReceiptModal } from './components/ReceiptModal';
import { SalesDashboard } from './components/SalesDashboard';
import { StaffModal } from './components/StaffModal';
import { TopBar, type ActiveTab } from './components/TopBar';
import { db, handleFirestoreError, OperationType } from './firebase';
import { fetchStaffByUid } from './services/cloudAuth';
import {
  getSavedLocalSessionUid,
  getSavedLocalSessionUser,
  getSavedTheme,
  saveLocalProducts,
  saveLocalRateConfig,
  setSavedLocalMode,
  setSavedLocalSessionUid,
  setSavedTheme,
  upsertLocalUserCache,
} from './services/localStore';
import type {
  ExchangeRateConfig,
  LocalUserAccount,
  Product,
  ProductInput,
  RateMode,
  Sale,
  SaleDraft,
  StaffMember,
  ThemeMode,
} from './types';
import { APP_VERSION, makeLocalTimestamp } from './types';

function MainApp() {
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [activeStaff, setActiveStaff] = useState<StaffMember | null>(() =>
    getSavedLocalSessionUser()
  );
  const [restoringSession, setRestoringSession] = useState<boolean>(() =>
    Boolean(getSavedLocalSessionUid())
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('pos');
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [sales, setSales] = useState<Sale[]>([]);
  const [loadingSales, setLoadingSales] = useState(true);

  const [rateConfig, setRateConfig] = useState<ExchangeRateConfig>({
    currentRate: 50,
    mode: 'manual',
    lastAutoRate: 0,
    lastUpdatedAt: makeLocalTimestamp(),
    updatedBy: 'system',
  });
  const [rateError, setRateError] = useState<string | null>(null);

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);

  const didInitRateRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    setSavedTheme(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // 1. Restore active session from Cloud Firestore staff collection
  useEffect(() => {
    const savedUid = getSavedLocalSessionUid();
    if (!savedUid) {
      setRestoringSession(false);
      return;
    }

    let cancelled = false;
    void fetchStaffByUid(savedUid)
      .then((member) => {
        if (cancelled) return;
        if (member) {
          setActiveStaff(member);
        } else {
          setSavedLocalSessionUid(null);
          setActiveStaff(null);
        }
      })
      .finally(() => {
        if (!cancelled) setRestoringSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Keep active user role/profile synced live with Cloud Firestore
  useEffect(() => {
    if (!activeStaff) return;
    const unsubSelf = onSnapshot(
      doc(db, 'staff', activeStaff.uid),
      (snap) => {
        if (snap.exists()) {
          const fresh = snap.data() as StaffMember;
          setActiveStaff(fresh);
          if (fresh.passwordHash) {
            upsertLocalUserCache({
              ...(fresh as LocalUserAccount),
              createdAt: fresh.createdAt || makeLocalTimestamp(),
            });
          }
        }
      },
      (err) => {
        console.warn('Staff profile sync warning:', err.message);
      }
    );
    return unsubSelf;
  }, [activeStaff?.uid]);

  const isAuthenticated = Boolean(activeStaff);
  const isAdmin = activeStaff?.role === 'admin';
  const activeUserId = activeStaff?.uid || 'unknown';
  const cashierDisplayName = activeStaff?.displayName || 'Usuario';

  // 3. Real-time Products Listener (Cloud Firestore)
  useEffect(() => {
    if (!activeStaff) return;
    setLoadingProducts(true);
    const q = query(collection(db, 'products'), orderBy('name', 'asc'), limit(500));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Product, 'id'>),
        }));
        setProducts(list);
        saveLocalProducts(list);
        setLoadingProducts(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );
    return unsubscribe;
  }, [activeStaff?.uid]);

  // 4. Real-time Sales Listener (Cloud Firestore)
  useEffect(() => {
    if (!activeStaff) return;
    setLoadingSales(true);

    const salesQuery = isAdmin
      ? query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(200))
      : query(collection(db, 'sales'), where('userId', '==', activeStaff.uid), limit(200));

    const unsubscribe = onSnapshot(
      salesQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Sale, 'id'>),
        }));
        list.sort((a, b) => {
          const msA = a.createdAt ? a.createdAt.toMillis() : 0;
          const msB = b.createdAt ? b.createdAt.toMillis() : 0;
          return msB - msA;
        });
        setSales(list);
        setLoadingSales(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
    );
    return unsubscribe;
  }, [activeStaff?.uid, isAdmin]);

  // 5. Real-time TASA del DIA Config (Cloud Firestore)
  useEffect(() => {
    if (!activeStaff) return;
    const configRef = doc(db, 'exchangeRateConfig', 'bcv');

    const unsubscribe = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ExchangeRateConfig;
          setRateConfig(data);
          saveLocalRateConfig(data);
        } else if (!didInitRateRef.current) {
          didInitRateRef.current = true;
          void setDoc(configRef, {
            currentRate: 50,
            mode: 'manual',
            lastAutoRate: 0,
            lastUpdatedAt: serverTimestamp(),
            updatedBy: activeStaff.uid,
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'exchangeRateConfig/bcv')
    );

    return unsubscribe;
  }, [activeStaff?.uid]);

  // 6. Real-time Staff List Listener (Admin Only)
  useEffect(() => {
    if (!activeStaff || !isAdmin) return;

    const unsubStaff = onSnapshot(
      query(collection(db, 'staff'), limit(100)),
      (snap) => {
        const members = snap.docs.map((d) => d.data() as StaffMember);
        setStaffList(members);
        for (const m of members) {
          if (m.passwordHash) {
            upsertLocalUserCache({
              ...(m as LocalUserAccount),
              createdAt: m.createdAt || makeLocalTimestamp(),
            });
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
    );

    return unsubStaff;
  }, [activeStaff?.uid, isAdmin]);

  // ── Cloud Database Handlers ──────────────────────────────────────────────────
  const handleSwitchRateMode = async (_mode: RateMode, manualRate?: number) => {
    setRateError(null);
    if (!manualRate || manualRate <= 0 || !activeStaff) return;

    try {
      await setDoc(doc(db, 'exchangeRateConfig', 'bcv'), {
        currentRate: manualRate,
        mode: 'manual',
        lastAutoRate: rateConfig.lastAutoRate || 0,
        lastUpdatedAt: serverTimestamp(),
        updatedBy: activeStaff.uid,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'exchangeRateConfig/bcv');
    }
  };

  const handleCreateProduct = async (input: ProductInput) => {
    try {
      await addDoc(collection(db, 'products'), {
        ...input,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'products');
    }
  };

  const handleUpdateProduct = async (id: string, input: ProductInput) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'products', id), {
        ...input,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${id}`);
    }
  };

  const handleQuickRestock = async (product: Product, addAmount: number) => {
    try {
      await updateDoc(doc(db, 'products', product.id), {
        stock: Math.trunc(product.stock) + Math.trunc(addAmount),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'products', product.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
    }
  };

  const handleBulkImport = async (
    items: ProductInput[]
  ): Promise<{ createdCount: number; updatedCount: number }> => {
    const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), { ...p }]));
    let createdCount = 0;
    let updatedCount = 0;

    const CHUNK_SIZE = 400;
    for (let start = 0; start < items.length; start += CHUNK_SIZE) {
      const chunk = items.slice(start, start + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const item of chunk) {
        const key = item.sku.toUpperCase();
        const existing = bySku.get(key);
        if (existing) {
          const ref = doc(db, 'products', existing.id);
          const nextStock = Math.trunc(existing.stock) + Math.trunc(item.stock);
          if (isAdmin) {
            batch.update(ref, {
              ...item,
              stock: nextStock,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.update(ref, {
              stock: nextStock,
              updatedAt: serverTimestamp(),
            });
          }
          existing.stock = nextStock;
          updatedCount += 1;
        } else {
          const ref = doc(collection(db, 'products'));
          batch.set(ref, {
            ...item,
            updatedAt: serverTimestamp(),
          });
          bySku.set(key, { ...item, id: ref.id });
          createdCount += 1;
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'products');
      }
    }

    return { createdCount, updatedCount };
  };

  const handleExecuteSale = async (draft: SaleDraft): Promise<Sale> => {
    const isQuote = draft.documentType === 'Presupuesto';
    const saleRef = doc(collection(db, 'sales'));
    const salePayload = {
      ...draft,
      status: 'completed' as const,
      createdAt: serverTimestamp(),
    };

    try {
      if (isQuote) {
        await setDoc(saleRef, salePayload);
      } else {
        await runTransaction(db, async (transaction) => {
          const productSnapshots = await Promise.all(
            draft.items.map((item) => transaction.get(doc(db, 'products', item.productId)))
          );

          for (let i = 0; i < draft.items.length; i++) {
            const snap = productSnapshots[i];
            const item = draft.items[i];
            if (!snap.exists()) {
              throw new Error(`El producto "${item.productName}" ya no existe en inventario.`);
            }
            const currentStock = Math.trunc(Number((snap.data() as Product).stock) || 0);
            if (currentStock < item.quantity) {
              throw new Error(
                `Stock insuficiente para "${item.productName}". Disponible: ${currentStock}.`
              );
            }
          }

          for (let i = 0; i < draft.items.length; i++) {
            const snap = productSnapshots[i];
            const item = draft.items[i];
            const currentStock = Math.trunc(Number((snap.data() as Product).stock) || 0);
            transaction.update(doc(db, 'products', item.productId), {
              stock: currentStock - Math.trunc(item.quantity),
              updatedAt: serverTimestamp(),
            });
          }

          transaction.set(saleRef, salePayload);
        });
      }

      return {
        ...draft,
        id: saleRef.id,
        status: 'completed',
        createdAt: Timestamp.now(),
      };
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes('Stock insuficiente') || err.message.includes('ya no existe'))
      ) {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, `sales/${saleRef.id}`);
    }
  };

  const handleVoidSale = async (sale: Sale, reason: string) => {
    if (!isAdmin || !activeStaff) return;
    const saleRef = doc(db, 'sales', sale.id);
    try {
      await runTransaction(db, async (transaction) => {
        const saleSnap = await transaction.get(saleRef);
        if (!saleSnap.exists()) throw new Error('El documento ya no existe.');
        const saleData = saleSnap.data() as Sale;
        if (saleData.status !== 'completed') {
          throw new Error('Este documento ya fue anulado.');
        }

        const isQuote = saleData.documentType === 'Presupuesto';
        if (!isQuote) {
          const productSnaps = await Promise.all(
            saleData.items.map((item) => transaction.get(doc(db, 'products', item.productId)))
          );

          for (let i = 0; i < saleData.items.length; i++) {
            const item = saleData.items[i];
            const pSnap = productSnaps[i];
            if (pSnap.exists()) {
              const currentStock = Math.trunc(Number((pSnap.data() as Product).stock) || 0);
              transaction.update(doc(db, 'products', item.productId), {
                stock: currentStock + Math.trunc(item.quantity),
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        transaction.update(saleRef, {
          status: 'voided',
          voidedAt: serverTimestamp(),
          voidedBy: activeStaff.uid,
          voidReason: reason,
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
    }
  };

  const handleLoginSuccess = (staff: StaffMember) => {
    setSavedLocalSessionUid(staff.uid);
    setSavedLocalMode(false);
    setActiveStaff(staff);
  };

  const handleSignOut = () => {
    setSavedLocalSessionUid(null);
    setSavedLocalMode(false);
    setActiveStaff(null);
    setStaffModalOpen(false);
    setActiveTab('pos');
    didInitRateRef.current = false;
  };

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock <= p.minStock).length,
    [products]
  );

  if (restoringSession) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          Cargando sesión de LUBRI SYRIAN POS v{APP_VERSION}...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <AuthGate
          onLoginSuccess={handleLoginSuccess}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        rateConfig={rateConfig}
        rateError={rateError}
        onSwitchRateMode={handleSwitchRateMode}
        lowStockCount={lowStockCount}
        isAdmin={isAdmin}
        onOpenStaffModal={() => setStaffModalOpen(true)}
        userName={cashierDisplayName}
        onSignOut={handleSignOut}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="flex-1 pb-8">
        {activeTab === 'pos' && (
          <PosTerminal
            products={products}
            loadingProducts={loadingProducts}
            rateConfig={rateConfig}
            userId={activeUserId}
            cashierName={cashierDisplayName}
            onExecuteSale={handleExecuteSale}
            onSaleCompleted={(sale) => setReceiptSale(sale)}
            onNavigateInventory={() => setActiveTab('inventory')}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryManager
            products={products}
            loading={loadingProducts}
            rateConfig={rateConfig}
            isAdmin={isAdmin}
            onCreateProduct={handleCreateProduct}
            onUpdateProduct={handleUpdateProduct}
            onQuickRestock={handleQuickRestock}
            onDeleteProduct={handleDeleteProduct}
            onBulkImport={handleBulkImport}
          />
        )}

        {activeTab === 'sales' && (
          <SalesDashboard
            sales={sales}
            loadingSales={loadingSales}
            products={products}
            isAdmin={isAdmin}
            onVoidSale={handleVoidSale}
            onSelectReceipt={(sale) => setReceiptSale(sale)}
            onNavigateInventory={() => setActiveTab('inventory')}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-3 px-6 text-center text-xs text-slate-500 dark:text-slate-400 no-print">
        LUBRI SYRIAN · RIF: J-29768741-6 · Versión {APP_VERSION}
      </footer>

      <ReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />

      {isAdmin && (
        <StaffModal
          open={staffModalOpen}
          onClose={() => setStaffModalOpen(false)}
          currentUserId={activeUserId}
          staff={staffList}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
