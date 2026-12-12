import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { fetchOfficialBcvRate } from './services/bcvService';
import {
  exportLocalBackupJson,
  getSavedLocalMode,
  loadLocalProducts,
  loadLocalRateConfig,
  loadLocalSales,
  localCompleteSale,
  localCreateProduct,
  localDeleteProduct,
  localQuickRestock,
  localSeedProducts,
  localUpdateProduct,
  localVoidSale,
  saveLocalRateConfig,
  setSavedLocalMode,
} from './services/localStore';
import { SAMPLE_MOTO_PRODUCTS } from './services/seedData';
import type {
  AccessRequest,
  ExchangeRateConfig,
  Product,
  ProductInput,
  RateMode,
  Sale,
  SaleDraft,
  StaffMember,
  StorageBackendMode,
} from './types';
import { BOOTSTRAPPED_ADMIN_EMAIL, makeLocalTimestamp } from './types';

function MainApp() {
  const [storageMode, setStorageMode] = useState<StorageBackendMode>(() =>
    getSavedLocalMode() ? 'local' : 'firebase'
  );
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [staffRecord, setStaffRecord] = useState<StaffMember | null>(null);
  const [accessRequest, setAccessRequest] = useState<AccessRequest | null>(null);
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
  const [rateRefreshing, setRateRefreshing] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [seeding, setSeeding] = useState(false);

  const didAutoSyncRateRef = useRef(false);

  // 1. Auth Listener (Firebase mode)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setStaffRecord(null);
        setAccessRequest(null);
        setCheckingAccess(false);
        didAutoSyncRateRef.current = false;
      }
    });
    return unsubscribe;
  }, []);

  const isBootstrappedAdmin = Boolean(
    user && user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL
  );

  // 2. Load Free Local Database when storageMode === 'local'
  useEffect(() => {
    if (storageMode !== 'local') return;
    setProducts(loadLocalProducts());
    setSales(loadLocalSales());
    setRateConfig(loadLocalRateConfig());
    setLoadingProducts(false);
    setLoadingSales(false);
    setRateError(null);
  }, [storageMode]);

  // 3. Check staff & access request docs when in Firebase mode
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !user || !user.emailVerified) {
      setCheckingAccess(false);
      return;
    }

    if (isBootstrappedAdmin) {
      setCheckingAccess(false);
      return;
    }

    setCheckingAccess(true);
    const staffPath = `staff/${user.uid}`;
    const unsubStaff = onSnapshot(
      doc(db, 'staff', user.uid),
      (snap) => {
        setStaffRecord(snap.exists() ? (snap.data() as StaffMember) : null);
        setCheckingAccess(false);
      },
      (err) => handleFirestoreError(err, OperationType.GET, staffPath)
    );

    const reqPath = `accessRequests/${user.uid}`;
    const unsubReq = onSnapshot(
      doc(db, 'accessRequests', user.uid),
      (snap) => {
        setAccessRequest(snap.exists() ? (snap.data() as AccessRequest) : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, reqPath)
    );

    return () => {
      unsubStaff();
      unsubReq();
    };
  }, [storageMode, authReady, user, isBootstrappedAdmin]);

  const isFirebaseAuthorized = Boolean(
    user && user.emailVerified && (isBootstrappedAdmin || staffRecord !== null)
  );
  const isAdmin =
    storageMode === 'local' ||
    Boolean(isBootstrappedAdmin || (staffRecord && staffRecord.role === 'admin'));

  // 4. Real-time Products Listener (Firebase mode)
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !user || !isFirebaseAuthorized) return;
    setLoadingProducts(true);
    const q = query(collection(db, 'products'), orderBy('name', 'asc'), limit(300));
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
  }, [storageMode, authReady, user, isFirebaseAuthorized]);

  // 5. Real-time Sales Listener (Firebase mode)
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !user || !isFirebaseAuthorized) return;
    setLoadingSales(true);

    const salesQuery = isAdmin
      ? query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(200))
      : query(collection(db, 'sales'), where('userId', '==', user.uid), limit(200));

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
  }, [storageMode, authReady, user, isFirebaseAuthorized, isAdmin]);

  // 6. Real-time ExchangeRateConfig Listener (Firebase mode, silent fallback without forcing external API errors)
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !user || !isFirebaseAuthorized) return;
    const configRef = doc(db, 'exchangeRateConfig', 'bcv');

    const unsubscribe = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ExchangeRateConfig;
          setRateConfig(data);

          if (!didAutoSyncRateRef.current && data.mode === 'auto') {
            didAutoSyncRateRef.current = true;
            const ageMs = data.lastUpdatedAt
              ? Date.now() - data.lastUpdatedAt.toMillis()
              : Infinity;
            if (ageMs > 1000 * 60 * 30) {
              void (async () => {
                setRateRefreshing(true);
                try {
                  const fetched = await fetchOfficialBcvRate();
                  await setDoc(configRef, {
                    currentRate: fetched.rate,
                    mode: 'auto',
                    lastAutoRate: fetched.rate,
                    lastUpdatedAt: serverTimestamp(),
                    updatedBy: user.uid,
                  });
                } catch {
                  // Silent fallback: keep existing saved rate without throwing API errors on boot
                } finally {
                  setRateRefreshing(false);
                }
              })();
            }
          }
        } else if (!didAutoSyncRateRef.current) {
          didAutoSyncRateRef.current = true;
          void (async () => {
            setRateRefreshing(true);
            try {
              const fetched = await fetchOfficialBcvRate();
              await setDoc(configRef, {
                currentRate: fetched.rate,
                mode: 'auto',
                lastAutoRate: fetched.rate,
                lastUpdatedAt: serverTimestamp(),
                updatedBy: user.uid,
              });
            } catch {
              await setDoc(configRef, {
                currentRate: 50,
                mode: 'manual',
                lastAutoRate: 0,
                lastUpdatedAt: serverTimestamp(),
                updatedBy: user.uid,
              });
            } finally {
              setRateRefreshing(false);
            }
          })();
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'exchangeRateConfig/bcv')
    );

    return unsubscribe;
  }, [storageMode, authReady, user, isFirebaseAuthorized]);

  // 7. Admin Staff & Access Requests Listeners (Firebase mode)
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !user || !isFirebaseAuthorized || !isAdmin) {
      return;
    }

    const unsubStaff = onSnapshot(
      query(collection(db, 'staff'), limit(50)),
      (snap) => {
        setStaffList(snap.docs.map((d) => d.data() as StaffMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
    );

    const unsubRequests = onSnapshot(
      query(collection(db, 'accessRequests'), limit(50)),
      (snap) => {
        setAccessRequests(snap.docs.map((d) => d.data() as AccessRequest));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'accessRequests')
    );

    return () => {
      unsubStaff();
      unsubRequests();
    };
  }, [storageMode, authReady, user, isFirebaseAuthorized, isAdmin]);

  // ── Unified Store Handlers ──────────────────────────────────────────────────
  const refreshAutoRate = useCallback(async () => {
    setRateRefreshing(true);
    setRateError(null);
    try {
      const fetched = await fetchOfficialBcvRate();
      if (storageMode === 'local') {
        const saved = saveLocalRateConfig({
          currentRate: fetched.rate,
          mode: 'auto',
          lastAutoRate: fetched.rate,
          updatedBy: 'local-user',
        });
        setRateConfig(saved);
      } else if (user) {
        await setDoc(doc(db, 'exchangeRateConfig', 'bcv'), {
          currentRate: fetched.rate,
          mode: 'auto',
          lastAutoRate: fetched.rate,
          lastUpdatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });
      }
    } catch (err) {
      setRateError(
        err instanceof Error
          ? err.message
          : 'No se pudo consultar la tasa BCV. Usa el modo manual.'
      );
    } finally {
      setRateRefreshing(false);
    }
  }, [storageMode, user]);

  const handleSwitchRateMode = async (mode: RateMode, manualRate?: number) => {
    setRateError(null);

    if (mode === 'auto') {
      setRateRefreshing(true);
      try {
        const fetched = await fetchOfficialBcvRate();
        if (storageMode === 'local') {
          const saved = saveLocalRateConfig({
            currentRate: fetched.rate,
            mode: 'auto',
            lastAutoRate: fetched.rate,
            updatedBy: 'local-user',
          });
          setRateConfig(saved);
        } else if (user) {
          await setDoc(doc(db, 'exchangeRateConfig', 'bcv'), {
            currentRate: fetched.rate,
            mode: 'auto',
            lastAutoRate: fetched.rate,
            lastUpdatedAt: serverTimestamp(),
            updatedBy: user.uid,
          });
        }
      } finally {
        setRateRefreshing(false);
      }
      return;
    }

    if (manualRate && manualRate > 0) {
      if (storageMode === 'local') {
        const saved = saveLocalRateConfig({
          currentRate: manualRate,
          mode: 'manual',
          lastAutoRate: rateConfig.lastAutoRate || 0,
          updatedBy: 'local-user',
        });
        setRateConfig(saved);
      } else if (user) {
        try {
          await setDoc(doc(db, 'exchangeRateConfig', 'bcv'), {
            currentRate: manualRate,
            mode: 'manual',
            lastAutoRate: rateConfig.lastAutoRate || 0,
            lastUpdatedAt: serverTimestamp(),
            updatedBy: user.uid,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, 'exchangeRateConfig/bcv');
        }
      }
    }
  };

  const handleSeedSampleProducts = async () => {
    if (products.length > 0 || seeding) return;
    setSeeding(true);
    try {
      if (storageMode === 'local') {
        setProducts(localSeedProducts());
      } else {
        const batch = writeBatch(db);
        for (const item of SAMPLE_MOTO_PRODUCTS) {
          const ref = doc(collection(db, 'products'));
          batch.set(ref, {
            ...item,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (err) {
      if (storageMode === 'firebase') {
        handleFirestoreError(err, OperationType.WRITE, 'products');
      }
    } finally {
      setSeeding(false);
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

  const handleExecuteSale = async (draft: SaleDraft): Promise<Sale> => {
    if (storageMode === 'local') {
      const result = localCompleteSale(draft);
      setProducts(result.products);
      setSales(result.sales);
      return result.sale;
    }

    const saleRef = doc(collection(db, 'sales'));
    const salePayload = {
      ...draft,
      status: 'completed' as const,
      createdAt: serverTimestamp(),
    };

    try {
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
    if (storageMode === 'local') {
      const res = localVoidSale(sale.id, 'local-user', reason);
      setProducts(res.products);
      setSales(res.sales);
      return;
    }
    if (!user) return;
    const saleRef = doc(db, 'sales', sale.id);
    try {
      await runTransaction(db, async (transaction) => {
        const saleSnap = await transaction.get(saleRef);
        if (!saleSnap.exists()) throw new Error('La venta ya no existe.');
        const saleData = saleSnap.data() as Sale;
        if (saleData.status !== 'completed') {
          throw new Error('Esta venta ya fue anulada.');
        }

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

        transaction.update(saleRef, {
          status: 'voided',
          voidedAt: serverTimestamp(),
          voidedBy: user.uid,
          voidReason: reason,
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
    }
  };

  const handleEnterLocalMode = () => {
    setSavedLocalMode(true);
    setStorageMode('local');
  };

  const handleExitOrSignOut = () => {
    if (storageMode === 'local') {
      setSavedLocalMode(false);
      setStorageMode('firebase');
    } else {
      void signOut(auth);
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

  const pendingRequestsCount = useMemo(
    () => accessRequests.filter((r) => r.status === 'pending').length,
    [accessRequests]
  );

  if (storageMode === 'firebase' && (!authReady || !user || !isFirebaseAuthorized)) {
    return (
      <AuthGate
        user={user}
        authReady={authReady}
        isAuthorized={isFirebaseAuthorized}
        accessRequest={accessRequest}
        checkingAccess={checkingAccess}
        onEnterLocalMode={handleEnterLocalMode}
      />
    );
  }

  const cashierDisplayName =
    storageMode === 'local'
      ? 'Caja Principal (Local)'
      : user?.displayName || staffRecord?.displayName || user?.email?.split('@')[0] || 'Cajero';

  const activeUserId = storageMode === 'local' ? 'local-user' : user?.uid || 'unknown';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        storageMode={storageMode}
        rateConfig={rateConfig}
        rateRefreshing={rateRefreshing}
        rateError={rateError}
        onRefreshAutoRate={refreshAutoRate}
        onSwitchRateMode={handleSwitchRateMode}
        lowStockCount={lowStockCount}
        isAdmin={isAdmin}
        pendingRequestsCount={pendingRequestsCount}
        onOpenStaffModal={() => setStaffModalOpen(true)}
        onExportLocalBackup={handleExportLocalBackup}
        userName={cashierDisplayName}
        onSignOut={handleExitOrSignOut}
      />

      <main className="flex-1 pb-10">
        {activeTab === 'pos' && (
          <PosTerminal
            products={products}
            loadingProducts={loadingProducts}
            rateConfig={rateConfig}
            userId={activeUserId}
            cashierName={cashierDisplayName}
            onExecuteSale={handleExecuteSale}
            onSaleCompleted={(sale) => setReceiptSale(sale)}
            onSeedSampleProducts={handleSeedSampleProducts}
            seeding={seeding}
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
            onSeedSampleProducts={handleSeedSampleProducts}
            seeding={seeding}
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

      <ReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} />

      {storageMode === 'firebase' && (
        <StaffModal
          open={staffModalOpen}
          onClose={() => setStaffModalOpen(false)}
          staff={staffList}
          accessRequests={accessRequests}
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
