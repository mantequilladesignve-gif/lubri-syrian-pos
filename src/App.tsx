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
import { auth, db, OperationType } from './firebase';
import { fetchStaffByUid, syncLocalDataToCloud } from './services/cloudAuth';
import {
  getSavedLocalSessionUid,
  getSavedLocalSessionUser,
  getSavedTheme,
  loadLocalProducts,
  loadLocalRateConfig,
  loadLocalSales,
  saveLocalProducts,
  saveLocalRateConfig,
  saveLocalSales,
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

function logAndThrowDbError(
  error: unknown,
  operationType: OperationType,
  path: string,
  friendlyMessage: string
): never {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(
    'Database Error: ',
    JSON.stringify({
      error: detail,
      operationType,
      path,
      userId: auth.currentUser?.uid || null,
    })
  );
  if (detail.includes('PERMISSION_DENIED') || detail.includes('permission-denied')) {
    throw new Error(`${friendlyMessage} (Verifica permisos o formato de los campos).`);
  }
  if (detail.includes('offline') || detail.includes('unavailable')) {
    throw new Error(`${friendlyMessage} (Sin conexión con la base de datos).`);
  }
  throw new Error(friendlyMessage);
}

function MainApp() {
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [activeStaff, setActiveStaff] = useState<StaffMember | null>(() =>
    getSavedLocalSessionUser()
  );
  const [restoringSession, setRestoringSession] = useState<boolean>(() =>
    Boolean(getSavedLocalSessionUid())
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('pos');
  const [products, setProducts] = useState<Product[]>(() => loadLocalProducts());
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [sales, setSales] = useState<Sale[]>(() => loadLocalSales());
  const [loadingSales, setLoadingSales] = useState(true);

  const [rateConfig, setRateConfig] = useState<ExchangeRateConfig>(() =>
    loadLocalRateConfig()
  );
  const [rateError, setRateError] = useState<string | null>(null);
  const [dbSyncWarning, setDbSyncWarning] = useState<string | null>(null);
  const [dbRecoveryNotice, setDbRecoveryNotice] = useState<string | null>(null);
  const [syncNonce, setSyncNonce] = useState(0);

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
  }, [activeStaff?.uid, syncNonce]);

  // 2b. Auto-recover & migrate any locally saved products/sales/rate/staff into Cloud Firestore
  useEffect(() => {
    if (!activeStaff) return;
    let cancelled = false;

    void syncLocalDataToCloud(activeStaff.uid).then((result) => {
      if (cancelled) return;
      if (result.recoveredProducts > 0 || result.recoveredSales > 0) {
        const parts: string[] = [];
        if (result.recoveredProducts > 0) {
          parts.push(`${result.recoveredProducts} producto(s)`);
        }
        if (result.recoveredSales > 0) {
          parts.push(`${result.recoveredSales} comprobante(s)`);
        }
        setDbRecoveryNotice(
          `Se recuperaron y sincronizaron ${parts.join(' y ')} desde el respaldo local a la nube.`
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeStaff?.uid, syncNonce]);

  const isAuthenticated = Boolean(activeStaff);
  const isAdmin = activeStaff?.role === 'admin';
  const activeUserId = activeStaff?.uid || 'unknown';
  const cashierDisplayName = activeStaff?.displayName || 'Usuario';

  // 3. Real-time Products Listener (Cloud Firestore with safe local backup fallback)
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
        if (list.length > 0) {
          setProducts(list);
          saveLocalProducts(list);
        } else {
          const cached = loadLocalProducts();
          if (cached.length > 0) {
            setProducts(cached);
          } else {
            setProducts([]);
          }
        }
        setDbSyncWarning(null);
        setLoadingProducts(false);
      },
      (err) => {
        console.error('Products listener error:', err.message);
        const cached = loadLocalProducts();
        if (cached.length > 0) {
          setProducts(cached);
        }
        setDbSyncWarning(
          'No se pudo sincronizar con la base de datos en la nube. Mostrando respaldo local.'
        );
        setLoadingProducts(false);
      }
    );
    return unsubscribe;
  }, [activeStaff?.uid, syncNonce]);

  // 4. Real-time Sales Listener (Cloud Firestore with safe local backup fallback)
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
        if (list.length > 0) {
          setSales(list);
          saveLocalSales(list);
        } else {
          const cached = loadLocalSales();
          setSales(cached.length > 0 ? cached : []);
        }
        setLoadingSales(false);
      },
      (err) => {
        console.error('Sales listener error:', err.message);
        const cached = loadLocalSales();
        if (cached.length > 0) {
          setSales(cached);
        }
        setLoadingSales(false);
      }
    );
    return unsubscribe;
  }, [activeStaff?.uid, isAdmin, syncNonce]);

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
          const localRate = loadLocalRateConfig();
          void setDoc(configRef, {
            currentRate: localRate.currentRate > 0 ? localRate.currentRate : 50,
            mode: 'manual',
            lastAutoRate: 0,
            lastUpdatedAt: serverTimestamp(),
            updatedBy: activeStaff.uid,
          }).catch((e) => {
            console.warn('Init rate config warning:', e);
          });
        }
      },
      (err) => {
        console.error('Rate listener error:', err.message);
        setRateConfig(loadLocalRateConfig());
      }
    );

    return unsubscribe;
  }, [activeStaff?.uid, syncNonce]);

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
      (err) => {
        console.error('Staff listener error:', err.message);
      }
    );

    return unsubStaff;
  }, [activeStaff?.uid, isAdmin, syncNonce]);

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
      const msg = 'No se pudo actualizar la tasa del día en la nube.';
      setRateError(msg);
      logAndThrowDbError(err, OperationType.UPDATE, 'exchangeRateConfig/bcv', msg);
    }
  };

  const handleCreateProduct = async (input: ProductInput) => {
    try {
      await addDoc(collection(db, 'products'), {
        ...input,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logAndThrowDbError(
        err,
        OperationType.CREATE,
        'products',
        'No se pudo guardar el producto en la base de datos.'
      );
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
      logAndThrowDbError(
        err,
        OperationType.UPDATE,
        `products/${id}`,
        'No se pudo modificar el producto.'
      );
    }
  };

  const handleQuickRestock = async (product: Product, addAmount: number) => {
    try {
      await updateDoc(doc(db, 'products', product.id), {
        stock: Math.trunc(product.stock) + Math.trunc(addAmount),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logAndThrowDbError(
        err,
        OperationType.UPDATE,
        `products/${product.id}`,
        'No se pudo sumar existencia al producto.'
      );
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'products', product.id));
    } catch (err) {
      logAndThrowDbError(
        err,
        OperationType.DELETE,
        `products/${product.id}`,
        'No se pudo eliminar el producto.'
      );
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
        logAndThrowDbError(
          err,
          OperationType.WRITE,
          'products',
          'No se pudo completar la importación masiva.'
        );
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
      logAndThrowDbError(
        err,
        OperationType.WRITE,
        `sales/${saleRef.id}`,
        'No se pudo registrar la operación en la base de datos.'
      );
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
      if (
        err instanceof Error &&
        (err.message.includes('ya no existe') || err.message.includes('ya fue anulado'))
      ) {
        throw err;
      }
      logAndThrowDbError(
        err,
        OperationType.UPDATE,
        `sales/${sale.id}`,
        'No se pudo anular el documento.'
      );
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
    setDbSyncWarning(null);
    setDbRecoveryNotice(null);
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

      {(dbSyncWarning || dbRecoveryNotice) && (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4 space-y-2 no-print">
          {dbRecoveryNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-semibold flex items-center justify-between gap-3">
              <span>{dbRecoveryNotice}</span>
              <button
                type="button"
                onClick={() => setDbRecoveryNotice(null)}
                className="px-2 py-0.5 rounded hover:bg-emerald-200/50 dark:hover:bg-emerald-900/50 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          )}
          {dbSyncWarning && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold flex items-center justify-between gap-3 flex-wrap">
              <span>{dbSyncWarning}</span>
              <button
                type="button"
                onClick={() => setSyncNonce((n) => n + 1)}
                className="px-3 py-1 rounded-lg bg-[#1E3A8A] text-[#FACC15] text-xs font-bold hover:bg-blue-900 cursor-pointer"
              >
                Reintentar conexión
              </button>
            </div>
          )}
        </div>
      )}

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
