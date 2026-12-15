import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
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
import { ReceiptModal } from './components/ReceiptModal';
import { SalesDashboard } from './components/SalesDashboard';
import { StaffModal } from './components/StaffModal';
import { TopBar, type ActiveTab } from './components/TopBar';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  exportLocalBackupJson,
  getSavedLocalSessionUser,
  getSavedTheme,
  loadLocalProducts,
  loadLocalRateConfig,
  loadLocalSales,
  loadLocalUsers,
  localBulkImportProducts,
  localCompleteSale,
  localCreateProduct,
  localDeleteProduct,
  localQuickRestock,
  localUpdateProduct,
  localVoidSale,
  saveLocalRateConfig,
  setSavedLocalMode,
  setSavedLocalSessionUid,
  setSavedTheme,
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
  StorageBackendMode,
  ThemeMode,
} from './types';
import { APP_VERSION, BOOTSTRAPPED_ADMIN_EMAIL, makeLocalTimestamp } from './types';

function MainApp() {
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [localUser, setLocalUser] = useState<LocalUserAccount | null>(() =>
    getSavedLocalSessionUser()
  );
  const [localUsers, setLocalUsers] = useState<LocalUserAccount[]>(() => loadLocalUsers());

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [staffRecord, setStaffRecord] = useState<StaffMember | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(false);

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

  const storageMode: StorageBackendMode = localUser ? 'local' : 'firebase';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    setSavedTheme(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // 1. Cloud Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setStaffRecord(null);
        setCheckingAccess(false);
        didInitRateRef.current = false;
      }
    });
    return unsubscribe;
  }, []);

  const isBootstrappedAdmin = Boolean(
    firebaseUser && firebaseUser.emailVerified && firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL
  );

  // 2. Load Local Store when logged into a local user session
  useEffect(() => {
    if (storageMode !== 'local' || !localUser) return;
    setProducts(loadLocalProducts());
    setSales(loadLocalSales());
    setRateConfig(loadLocalRateConfig());
    setLoadingProducts(false);
    setLoadingSales(false);
    setRateError(null);
  }, [storageMode, localUser]);

  // 3. Check staff doc when logged into cloud session
  useEffect(() => {
    if (
      storageMode !== 'firebase' ||
      !authReady ||
      !firebaseUser ||
      !firebaseUser.emailVerified
    ) {
      setCheckingAccess(false);
      return;
    }

    if (isBootstrappedAdmin) {
      setCheckingAccess(false);
      return;
    }

    setCheckingAccess(true);
    const staffPath = `staff/${firebaseUser.uid}`;
    const unsubStaff = onSnapshot(
      doc(db, 'staff', firebaseUser.uid),
      (snap) => {
        setStaffRecord(snap.exists() ? (snap.data() as StaffMember) : null);
        setCheckingAccess(false);
      },
      (err) => handleFirestoreError(err, OperationType.GET, staffPath)
    );

    return unsubStaff;
  }, [storageMode, authReady, firebaseUser, isBootstrappedAdmin]);

  const isFirebaseAuthorized = Boolean(
    firebaseUser && firebaseUser.emailVerified && (isBootstrappedAdmin || staffRecord !== null)
  );

  const isAuthenticated = Boolean(localUser || isFirebaseAuthorized);

  const isAdmin =
    storageMode === 'local'
      ? localUser?.role === 'admin'
      : Boolean(isBootstrappedAdmin || (staffRecord && staffRecord.role === 'admin'));

  // 4. Real-time Products Listener (Cloud mode)
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !firebaseUser || !isFirebaseAuthorized) return;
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
        setLoadingProducts(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );
    return unsubscribe;
  }, [storageMode, authReady, firebaseUser, isFirebaseAuthorized]);

  // 5. Real-time Sales Listener (Cloud mode)
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !firebaseUser || !isFirebaseAuthorized) return;
    setLoadingSales(true);

    const salesQuery = isAdmin
      ? query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(200))
      : query(collection(db, 'sales'), where('userId', '==', firebaseUser.uid), limit(200));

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
  }, [storageMode, authReady, firebaseUser, isFirebaseAuthorized, isAdmin]);

  // 6. Real-time Manual Exchange Rate Config (Cloud mode)
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !firebaseUser || !isFirebaseAuthorized) return;
    const configRef = doc(db, 'exchangeRateConfig', 'bcv');

    const unsubscribe = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          setRateConfig(snap.data() as ExchangeRateConfig);
        } else if (!didInitRateRef.current) {
          didInitRateRef.current = true;
          void setDoc(configRef, {
            currentRate: 50,
            mode: 'manual',
            lastAutoRate: 0,
            lastUpdatedAt: serverTimestamp(),
            updatedBy: firebaseUser.uid,
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'exchangeRateConfig/bcv')
    );

    return unsubscribe;
  }, [storageMode, authReady, firebaseUser, isFirebaseAuthorized]);

  // 7. Admin Staff Listener (Cloud mode)
  useEffect(() => {
    if (
      storageMode !== 'firebase' ||
      !authReady ||
      !firebaseUser ||
      !isFirebaseAuthorized ||
      !isAdmin
    ) {
      return;
    }

    const unsubStaff = onSnapshot(
      query(collection(db, 'staff'), limit(100)),
      (snap) => {
        setStaffList(snap.docs.map((d) => d.data() as StaffMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
    );

    return unsubStaff;
  }, [storageMode, authReady, firebaseUser, isFirebaseAuthorized, isAdmin]);

  // ── Unified Store Handlers ──────────────────────────────────────────────────
  const handleSwitchRateMode = async (_mode: RateMode, manualRate?: number) => {
    setRateError(null);
    if (!manualRate || manualRate <= 0) return;

    if (storageMode === 'local') {
      const saved = saveLocalRateConfig({
        currentRate: manualRate,
        mode: 'manual',
        lastAutoRate: rateConfig.lastAutoRate || 0,
        updatedBy: localUser?.uid || 'local-user',
      });
      setRateConfig(saved);
    } else if (firebaseUser) {
      try {
        await setDoc(doc(db, 'exchangeRateConfig', 'bcv'), {
          currentRate: manualRate,
          mode: 'manual',
          lastAutoRate: rateConfig.lastAutoRate || 0,
          lastUpdatedAt: serverTimestamp(),
          updatedBy: firebaseUser.uid,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, 'exchangeRateConfig/bcv');
      }
    }
  };

  const handleCreateProduct = async (input: ProductInput) => {
    if (storageMode === 'local') {
      setProducts(localCreateProduct(input));
      return;
    }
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
    if (storageMode === 'local') {
      setProducts(localUpdateProduct(id, input));
      return;
    }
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
    if (storageMode === 'local') {
      setProducts(localQuickRestock(product.id, addAmount));
      return;
    }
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
    if (storageMode === 'local') {
      setProducts(localDeleteProduct(product.id));
      return;
    }
    try {
      await deleteDoc(doc(db, 'products', product.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
    }
  };

  const handleBulkImport = async (
    items: ProductInput[]
  ): Promise<{ createdCount: number; updatedCount: number }> => {
    if (storageMode === 'local') {
      const res = localBulkImportProducts(items, isAdmin);
      setProducts(res.products);
      return { createdCount: res.createdCount, updatedCount: res.updatedCount };
    }

    const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), p]));
    let createdCount = 0;
    let updatedCount = 0;

    // Split writes into chunks <= 400 to respect Firestore batch limit (500)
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
            // Standard Usuario can only create new items or add stock to existing ones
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
    if (storageMode === 'local') {
      const result = localCompleteSale(draft);
      setProducts(result.products);
      setSales(result.sales);
      return result.sale;
    }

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
    if (!isAdmin) return;
    if (storageMode === 'local') {
      const res = localVoidSale(sale.id, localUser?.uid || 'local-admin', reason);
      setProducts(res.products);
      setSales(res.sales);
      return;
    }
    if (!firebaseUser) return;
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
          voidedBy: firebaseUser.uid,
          voidReason: reason,
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
    }
  };

  const handleLocalLoginSuccess = (account: LocalUserAccount) => {
    setLocalUser(account);
    setLocalUsers(loadLocalUsers());
  };

  const handleSignOut = () => {
    if (localUser) {
      setSavedLocalSessionUid(null);
      setSavedLocalMode(false);
      setLocalUser(null);
      setStaffModalOpen(false);
      setActiveTab('pos');
    } else if (firebaseUser) {
      void signOut(auth);
      setStaffModalOpen(false);
      setActiveTab('pos');
    }
  };

  const handleExportLocalBackup = () => {
    const json = exportLocalBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lubri-syrian-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock <= p.minStock).length,
    [products]
  );

  if (!isAuthenticated) {
    return (
      <AuthGate
        firebaseUser={firebaseUser}
        authReady={authReady}
        isFirebaseAuthorized={isFirebaseAuthorized}
        checkingAccess={checkingAccess}
        onLocalLoginSuccess={handleLocalLoginSuccess}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  const cashierDisplayName =
    storageMode === 'local'
      ? localUser?.displayName || 'Usuario'
      : firebaseUser?.displayName ||
        staffRecord?.displayName ||
        firebaseUser?.email?.split('@')[0] ||
        'Usuario';

  const activeUserId =
    storageMode === 'local' ? localUser?.uid || 'local-user' : firebaseUser?.uid || 'unknown';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        storageMode={storageMode}
        rateConfig={rateConfig}
        rateError={rateError}
        onSwitchRateMode={handleSwitchRateMode}
        lowStockCount={lowStockCount}
        isAdmin={isAdmin}
        onOpenStaffModal={() => setStaffModalOpen(true)}
        onExportLocalBackup={handleExportLocalBackup}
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
          storageMode={storageMode}
          currentUserId={activeUserId}
          staff={staffList}
          localUsers={localUsers}
          onLocalUsersChanged={(next) => setLocalUsers(next)}
        />
      )}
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
