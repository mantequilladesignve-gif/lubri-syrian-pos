import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  FileText,
  Minus,
  PackageOpen,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  Customer,
  DocumentType,
  ExchangeRateConfig,
  PaymentMethod,
  Product,
  ProductCategory,
  RateSource,
  Sale,
  SaleDraft,
  SaleItem,
} from '../types';
import {
  DOCUMENT_TYPES,
  formatBs,
  formatCedulaInput,
  formatUsd,
  normalizeCedulaKey,
  PAYMENT_METHODS,
  PRODUCT_CATEGORIES,
  roundMoney,
  sanitizeString,
} from '../types';

interface CartEntry {
  product: Product;
  quantity: number;
}

interface PosTerminalProps {
  products: Product[];
  loadingProducts: boolean;
  customers: Customer[];
  rateConfig: ExchangeRateConfig;
  userId: string;
  cashierName: string;
  onExecuteSale: (draft: SaleDraft) => Promise<Sale>;
  onSaleCompleted: (sale: Sale) => void;
  onNavigateInventory: () => void;
}

export const PosTerminal: React.FC<PosTerminalProps> = ({
  products,
  loadingProducts,
  customers,
  rateConfig,
  userId,
  cashierName,
  onExecuteSale,
  onSaleCompleted,
  onNavigateInventory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Todas' | ProductCategory>('Todas');
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'low' | 'out'>('all');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [documentType, setDocumentType] = useState<DocumentType>('Venta');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Pago Móvil');
  const [cashInput, setCashInput] = useState('');
  const [mixUsdInput, setMixUsdInput] = useState('');
  const [mixBsInput, setMixBsInput] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [customerIdNumber, setCustomerIdNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [matchedCustomerId, setMatchedCustomerId] = useState<string | null>(null);
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);
  const [dueDate, setDueDate] = useState('');
  const [applyTax, setApplyTax] = useState(false);
  const [taxRateInput, setTaxRateInput] = useState('16');
  const [processing, setProcessing] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const activeRate = rateConfig.currentRate > 0 ? rateConfig.currentRate : 1;
  const isQuote = documentType === 'Presupuesto';
  const isHalfLetterDoc = documentType === 'Nota de Entrega' || documentType === 'Presupuesto';

  const handleCedulaChange = (raw: string) => {
    const formatted = formatCedulaInput(raw);
    setCustomerIdNumber(formatted);
    setShowCustomerSuggestions(true);

    const key = normalizeCedulaKey(formatted);
    if (!key) {
      setMatchedCustomerId(null);
      return;
    }

    const exact = customers.find((c) => c.id === key);
    if (exact) {
      if (matchedCustomerId !== exact.id) {
        setCustomerName(exact.name);
        setCustomerAddress(exact.address);
        setMatchedCustomerId(exact.id);
      }
      setShowCustomerSuggestions(false);
      return;
    }

    // If digits-only matches a stored customer with >= 6 digits (e.g. typed 12345678 vs V-12345678)
    const digits = key.replace(/[^0-9]/g, '');
    if (digits.length >= 6 && key === digits) {
      const digitMatch = customers.find((c) => c.id.replace(/[^0-9]/g, '') === digits);
      if (digitMatch && matchedCustomerId !== digitMatch.id) {
        setCustomerName(digitMatch.name);
        setCustomerAddress(digitMatch.address);
        setMatchedCustomerId(digitMatch.id);
        setShowCustomerSuggestions(false);
        return;
      }
    }

    if (matchedCustomerId) {
      setMatchedCustomerId(null);
    }
  };

  const handleSelectCustomer = (customer: Customer) => {
    setCustomerIdNumber(customer.idNumber);
    setCustomerName(customer.name);
    setCustomerAddress(customer.address);
    setMatchedCustomerId(customer.id);
    setShowCustomerSuggestions(false);
  };

  const handleClearCustomer = () => {
    setCustomerIdNumber('');
    setCustomerName('');
    setCustomerAddress('');
    setMatchedCustomerId(null);
    setShowCustomerSuggestions(false);
  };

  const customerSuggestions = useMemo(() => {
    if (!showCustomerSuggestions) return [];
    const key = normalizeCedulaKey(customerIdNumber);
    if (key.length < 2) return [];
    return customers
      .filter((c) => {
        if (c.id === matchedCustomerId) return false;
        const cDigits = c.id.replace(/[^0-9]/g, '');
        return c.id.includes(key) || (key.length >= 2 && cDigits.includes(key));
      })
      .slice(0, 5);
  }, [customers, customerIdNumber, matchedCustomerId, showCustomerSuggestions]);

  const baseFilteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCategory = selectedCategory === 'Todas' || p.category === selectedCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, selectedCategory]);

  const stockCounts = useMemo(() => {
    let available = 0;
    let low = 0;
    let out = 0;
    for (const p of baseFilteredProducts) {
      if (p.stock <= 0) out += 1;
      else {
        available += 1;
        if (p.stock <= p.minStock) low += 1;
      }
    }
    return { total: baseFilteredProducts.length, available, low, out };
  }, [baseFilteredProducts]);

  const filteredProducts = useMemo(() => {
    return baseFilteredProducts.filter((p) => {
      if (stockFilter === 'available') return p.stock > 0;
      if (stockFilter === 'low') return p.stock > 0 && p.stock <= p.minStock;
      if (stockFilter === 'out') return p.stock <= 0;
      return true;
    });
  }, [baseFilteredProducts, stockFilter]);

  const cartMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of cart) {
      map.set(entry.product.id, entry.quantity);
    }
    return map;
  }, [cart]);

  const subtotalUsd = useMemo(
    () =>
      roundMoney(
        cart.reduce((sum, entry) => sum + entry.product.priceUsd * entry.quantity, 0)
      ),
    [cart]
  );

  const subtotalBs = useMemo(() => roundMoney(subtotalUsd * activeRate), [subtotalUsd, activeRate]);

  const effectiveTaxRate = useMemo(() => {
    if (!isHalfLetterDoc || !applyTax) return 0;
    const parsed = Number(taxRateInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return roundMoney(Math.min(100, parsed));
  }, [isHalfLetterDoc, applyTax, taxRateInput]);

  const taxAmountUsd = useMemo(
    () => (effectiveTaxRate > 0 ? roundMoney(subtotalUsd * (effectiveTaxRate / 100)) : 0),
    [subtotalUsd, effectiveTaxRate]
  );

  const taxAmountBs = useMemo(
    () => (effectiveTaxRate > 0 ? roundMoney(subtotalBs * (effectiveTaxRate / 100)) : 0),
    [subtotalBs, effectiveTaxRate]
  );

  const totalUsd = useMemo(
    () => roundMoney(subtotalUsd + taxAmountUsd),
    [subtotalUsd, taxAmountUsd]
  );

  const totalBs = useMemo(
    () => roundMoney(subtotalBs + taxAmountBs),
    [subtotalBs, taxAmountBs]
  );

  const paymentComputation = useMemo(() => {
    if (isQuote) {
      return {
        cashReceived: 0,
        changeAmount: 0,
        usdPaid: 0,
        bsPaid: 0,
        shortfallUsd: 0,
        shortfallBs: 0,
        valid: cart.length > 0,
      };
    }

    if (paymentMethod === 'Binance / Zelle') {
      return {
        cashReceived: totalUsd,
        changeAmount: 0,
        usdPaid: totalUsd,
        bsPaid: 0,
        shortfallUsd: 0,
        shortfallBs: 0,
        valid: cart.length > 0,
      };
    }

    if (paymentMethod === 'Efectivo USD') {
      const received = Number(cashInput.replace(',', '.')) || 0;
      const change = received > totalUsd ? roundMoney(received - totalUsd) : 0;
      const valid = cart.length > 0 && (cashInput === '' || received >= totalUsd);
      return {
        cashReceived: cashInput === '' ? totalUsd : roundMoney(received),
        changeAmount: change,
        usdPaid: totalUsd,
        bsPaid: 0,
        shortfallUsd: cashInput !== '' && received < totalUsd ? roundMoney(totalUsd - received) : 0,
        shortfallBs: 0,
        valid,
      };
    }

    if (paymentMethod === 'Efectivo Bs.') {
      const received = Number(cashInput.replace(',', '.')) || 0;
      const change = received > totalBs ? roundMoney(received - totalBs) : 0;
      const valid = cart.length > 0 && (cashInput === '' || received >= totalBs);
      return {
        cashReceived: cashInput === '' ? totalBs : roundMoney(received),
        changeAmount: change,
        usdPaid: 0,
        bsPaid: totalBs,
        shortfallUsd: 0,
        shortfallBs: cashInput !== '' && received < totalBs ? roundMoney(totalBs - received) : 0,
        valid,
      };
    }

    if (paymentMethod === 'Mixto') {
      const usdVal = Math.max(0, Number(mixUsdInput.replace(',', '.')) || 0);
      const bsVal = Math.max(0, Number(mixBsInput.replace(',', '.')) || 0);
      const totalPaidUsdEq = roundMoney(usdVal + bsVal / activeRate);
      const remainingUsd = Math.max(0, roundMoney(totalUsd - totalPaidUsdEq));
      const remainingBs = roundMoney(remainingUsd * activeRate);
      const overpaidUsd = totalPaidUsdEq > totalUsd ? roundMoney(totalPaidUsdEq - totalUsd) : 0;

      return {
        cashReceived: roundMoney(totalPaidUsdEq),
        changeAmount: overpaidUsd,
        usdPaid: roundMoney(usdVal),
        bsPaid: roundMoney(bsVal),
        shortfallUsd: remainingUsd,
        shortfallBs: remainingBs,
        valid: cart.length > 0 && totalPaidUsdEq + 0.01 >= totalUsd,
      };
    }

    return {
      cashReceived: totalBs,
      changeAmount: 0,
      usdPaid: 0,
      bsPaid: totalBs,
      shortfallUsd: 0,
      shortfallBs: 0,
      valid: cart.length > 0,
    };
  }, [isQuote, paymentMethod, cashInput, mixUsdInput, mixBsInput, totalUsd, totalBs, activeRate, cart.length]);

  const addToCart = (product: Product) => {
    setCheckoutError(null);
    if (!isQuote && product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (!isQuote && existing.quantity >= product.stock) return prev;
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCheckoutError(null);
    setCart((prev) =>
      prev
        .map((entry) => {
          if (entry.product.id !== productId) return entry;
          const latestProduct = products.find((p) => p.id === productId) || entry.product;
          const maxAllowed = isQuote ? 9999 : latestProduct.stock;
          const nextQty = Math.min(maxAllowed, entry.quantity + delta);
          return nextQty > 0 ? { product: latestProduct, quantity: nextQty } : null;
        })
        .filter((x): x is CartEntry => x !== null)
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  };

  const handleConfirmSale = async () => {
    if (cart.length === 0 || processing) return;
    if (!paymentComputation.valid) {
      setCheckoutError('El monto recibido es menor al total de la operación.');
      return;
    }

    setProcessing(true);
    setCheckoutError(null);

    const prefix =
      documentType === 'Nota de Entrega'
        ? 'NE'
        : documentType === 'Presupuesto'
          ? 'PR'
          : 'LS';
    const receiptNumber = `${prefix}-${String(Date.now()).slice(-6)}`;
    const rateSource: RateSource = rateConfig.mode === 'auto' ? 'auto_bcv' : 'manual';

    const saleItems: SaleItem[] = cart.map((entry) => ({
      productId: entry.product.id,
      sku: sanitizeString(entry.product.sku, 64),
      productName: sanitizeString(entry.product.name, 160),
      quantity: Math.trunc(entry.quantity),
      unitPriceUsd: roundMoney(entry.product.priceUsd),
      subtotalUsd: roundMoney(entry.product.priceUsd * entry.quantity),
    }));

    const cleanCustomerIdNumber = sanitizeString(customerIdNumber, 32);
    const cleanCustomerName = sanitizeString(customerName, 160);
    const cleanCustomerAddress = sanitizeString(customerAddress, 240);
    const cleanDueDate = isHalfLetterDoc ? sanitizeString(dueDate, 32) : '';

    const draft: SaleDraft = {
      receiptNumber,
      documentType,
      items: saleItems,
      subtotalUsd,
      subtotalBs,
      ...(effectiveTaxRate > 0
        ? {
            taxRate: effectiveTaxRate,
            taxAmountUsd,
            taxAmountBs,
          }
        : {}),
      totalUsd,
      bcvRateUsed: roundMoney(activeRate),
      rateSource,
      totalBs,
      paymentMethod,
      cashReceived: roundMoney(paymentComputation.cashReceived),
      changeAmount: roundMoney(paymentComputation.changeAmount),
      ...(paymentMethod === 'Mixto' && !isQuote
        ? {
            usdPaid: roundMoney(paymentComputation.usdPaid),
            bsPaid: roundMoney(paymentComputation.bsPaid),
          }
        : {}),
      ...(paymentRef.trim() && !isQuote
        ? { paymentReference: sanitizeString(paymentRef, 64) }
        : {}),
      ...(cleanCustomerIdNumber ? { customerIdNumber: cleanCustomerIdNumber } : {}),
      ...(cleanCustomerName ? { customerName: cleanCustomerName } : {}),
      ...(cleanCustomerAddress ? { customerAddress: cleanCustomerAddress } : {}),
      ...(cleanDueDate ? { dueDate: cleanDueDate } : {}),
      userId,
      cashierName: sanitizeString(cashierName || 'Usuario', 100),
    };

    try {
      const completedSale = await onExecuteSale(draft);
      setCart([]);
      setCashInput('');
      setMixUsdInput('');
      setMixBsInput('');
      setPaymentRef('');
      setCustomerIdNumber('');
      setCustomerName('');
      setCustomerAddress('');
      setMatchedCustomerId(null);
      setShowCustomerSuggestions(false);
      setDueDate('');
      setApplyTax(false);
      setTaxRateInput('16');
      onSaleCompleted(completedSale);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'No se pudo procesar la operación.');
    } finally {
      setProcessing(false);
    }
  };

  const confirmLabel =
    cart.length === 0
      ? 'Agrega productos para continuar'
      : documentType === 'Presupuesto'
        ? `Generar Presupuesto · ${formatUsd(totalUsd)}`
        : documentType === 'Nota de Entrega'
          ? `Emitir Nota de Entrega · ${formatUsd(totalUsd)}`
          : `Cobrar Venta · ${formatUsd(totalUsd)}`;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-7 xl:col-span-8 space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar producto por nombre, SKU, marca o categoría..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#38BDF8] focus:border-[#1E3A8A]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('Todas')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedCategory === 'Todas'
                  ? 'bg-[#1E3A8A] text-[#FACC15]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Todas
            </button>
            {PRODUCT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#1E3A8A] text-[#FACC15]'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setStockFilter('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                stockFilter === 'all'
                  ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Todos: {stockCounts.total}
            </button>
            <button
              type="button"
              onClick={() => setStockFilter('available')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                stockFilter === 'available'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
              }`}
            >
              Disponibles: {stockCounts.available}
            </button>
            <button
              type="button"
              onClick={() => setStockFilter('low')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                stockFilter === 'low'
                  ? 'bg-[#FACC15] text-slate-900'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50'
              }`}
            >
              Stock bajo: {stockCounts.low}
            </button>
            {stockCounts.out > 0 && (
              <button
                type="button"
                onClick={() => setStockFilter('out')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  stockFilter === 'out'
                    ? 'bg-red-600 text-white'
                    : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-900/50'
                }`}
              >
                Agotados: {stockCounts.out}
              </button>
            )}
          </div>
        </div>

        {loadingProducts ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 animate-pulse"
              >
                <div className="h-3 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="mt-3 h-4 w-3/4 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="mt-6 h-6 w-1/3 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
            <PackageOpen className="w-10 h-10 text-[#1E3A8A] dark:text-[#38BDF8] mx-auto" />
            <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
              Aún no hay productos registrados en el inventario
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              Crea tus productos por existencia (Aceites, Cascos, Cauchos, Baterías, Tanques, Rines, Asientos, Bicicletas, Scooter, Accesorios, Repuestos) o importa tu archivo Excel (.xlsx) desde Inventario.
            </p>
            <button
              type="button"
              onClick={onNavigateInventory}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-sm font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Ir a Crear o Importar Inventario
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No se encontraron productos que coincidan con tu búsqueda.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredProducts.map((product) => {
              const inCartQty = cartMap.get(product.id) || 0;
              const isOut = !isQuote && product.stock <= 0;
              const isLow = product.stock > 0 && product.stock <= product.minStock;
              const remaining = isQuote ? 999 : Math.max(0, product.stock - inCartQty);

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={isOut || remaining === 0}
                  onClick={() => addToCart(product)}
                  className={`group text-left bg-white dark:bg-slate-900 border rounded-xl p-4 transition-all flex flex-col justify-between min-h-[144px] ${
                    isOut
                      ? 'border-slate-200 dark:border-slate-800 opacity-60 cursor-not-allowed bg-slate-50 dark:bg-slate-900/50'
                      : inCartQty > 0
                        ? 'border-[#1E3A8A] dark:border-[#38BDF8] ring-1 ring-[#38BDF8] cursor-pointer hover:bg-sky-50/30 dark:hover:bg-slate-800'
                        : 'border-slate-200 dark:border-slate-800 hover:border-[#38BDF8] dark:hover:border-[#38BDF8] cursor-pointer'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {product.brand} · {product.category}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                        {product.sku}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                      {product.name}
                    </h3>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-end justify-between gap-2">
                    <div>
                      <div className="font-mono tabular-nums text-lg font-extrabold text-[#1E3A8A] dark:text-[#38BDF8] leading-none">
                        {formatUsd(product.priceUsd)}
                      </div>
                      <div className="mt-1 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {formatBs(roundMoney(product.priceUsd * activeRate))}
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      {product.stock <= 0 ? (
                        <div className="text-xs font-bold text-red-700 dark:text-red-400">
                          Agotado (0)
                        </div>
                      ) : isLow ? (
                        <>
                          <div className="inline-block px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 text-[10.5px] font-extrabold leading-none">
                            Stock bajo
                          </div>
                          <div className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                            Disponible: {product.stock}
                          </div>
                        </>
                      ) : (
                        <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          Disponible: {product.stock}
                        </div>
                      )}
                      {inCartQty > 0 && (
                        <div className="text-[11px] font-bold text-[#1E3A8A] dark:text-[#FACC15] tabular-nums">
                          En carrito: {inCartQty}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <aside className="lg:col-span-5 xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden lg:sticky lg:top-20">
        <div className="px-5 py-4 bg-[#1E3A8A] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingCart className="w-5 h-5 text-[#FACC15]" />
            <h2 className="text-base font-bold">Despacho y Cobro</h2>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs font-semibold text-sky-200 hover:text-white cursor-pointer"
            >
              Vaciar
            </button>
          )}
        </div>

        {/* Document Type Selector: Venta | Nota de Entrega | Presupuesto */}
        <div className="px-4 pt-4 pb-2">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            Tipo de Documento
          </label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {DOCUMENT_TYPES.map((docType) => (
              <button
                key={docType}
                type="button"
                onClick={() => {
                  setDocumentType(docType);
                  if (docType === 'Venta') {
                    setApplyTax(false);
                  }
                  setCheckoutError(null);
                }}
                className={`py-2 px-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  documentType === docType
                    ? 'bg-[#1E3A8A] text-[#FACC15] shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {docType}
              </button>
            ))}
          </div>
          {isQuote && (
            <p className="mt-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-md px-2.5 py-1.5">
              Modo Presupuesto: genera el documento en hoja tipo Carta (2 copias en una hoja) sin descontar inventario.
            </p>
          )}
          <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#1E3A8A] dark:text-[#38BDF8]">
                Datos del cliente (se guarda por Cédula)
              </span>
              {(customerIdNumber || customerName || customerAddress) && (
                <button
                  type="button"
                  onClick={handleClearCustomer}
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                  title="Limpiar datos del cliente"
                >
                  <X className="w-3 h-3" />
                  Limpiar
                </button>
              )}
            </div>

            <div className="relative">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={32}
                  value={customerIdNumber}
                  onChange={(e) => handleCedulaChange(e.target.value)}
                  onFocus={() => setShowCustomerSuggestions(true)}
                  onBlur={() => window.setTimeout(() => setShowCustomerSuggestions(false), 160)}
                  placeholder="Cédula / RIF (Ej. V-12345678)"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
                {matchedCustomerId && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold whitespace-nowrap shrink-0"
                    title="Cliente encontrado en la base de datos"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Registrado
                  </span>
                )}
              </div>

              {customerSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 z-20 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
                  {customerSuggestions.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectCustomer(c);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-sky-50 dark:hover:bg-slate-800 border-b last:border-b-0 border-slate-100 dark:border-slate-800 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-bold text-[#1E3A8A] dark:text-[#38BDF8]">
                          {c.idNumber}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {c.name || 'Sin nombre'}
                        </span>
                      </div>
                      {c.address && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {c.address}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <input
              type="text"
              maxLength={160}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Nombre del cliente"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />
            <input
              type="text"
              maxLength={240}
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder={isHalfLetterDoc ? 'Dirección / Domicilio fiscal' : 'Dirección'}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
            />

            {isHalfLetterDoc && (
              <div className="grid grid-cols-2 gap-2 items-center pt-1 border-t border-slate-200 dark:border-slate-700">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Fecha vence (opcional)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div className="pt-3.5">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={applyTax}
                      onChange={(e) => setApplyTax(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A] focus:ring-[#38BDF8]"
                    />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Impuesto
                    </span>
                    {applyTax && (
                      <div className="inline-flex items-center gap-0.5">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={taxRateInput}
                          onChange={(e) => setTaxRateInput(e.target.value)}
                          className="w-12 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs text-right tabular-nums"
                        />
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                          %
                        </span>
                      </div>
                    )}
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 max-h-[260px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {cart.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Selecciona productos del catálogo para iniciar.
            </div>
          ) : (
            cart.map((entry) => (
              <div key={entry.product.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    {entry.product.name}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatUsd(entry.product.priceUsd)} c/u · Stock {entry.product.stock}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateCartQty(entry.product.id, -1)}
                    className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label="Restar unidad"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                    {entry.quantity}
                  </span>
                  <button
                    type="button"
                    disabled={!isQuote && entry.quantity >= entry.product.stock}
                    onClick={() => updateCartQty(entry.product.id, 1)}
                    className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    aria-label="Sumar unidad"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFromCart(entry.product.id)}
                    className="ml-1 p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                    aria-label="Eliminar producto"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/70 border-t border-b border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>TASA del DIA</span>
            <span className="font-mono font-semibold tabular-nums">
              {formatBs(activeRate)}
            </span>
          </div>
          {effectiveTaxRate > 0 && (
            <>
              <div className="flex items-baseline justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>Total Bruto</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatUsd(subtotalUsd)} · {formatBs(subtotalBs)}
                </span>
              </div>
              <div className="flex items-baseline justify-between text-xs text-[#1E3A8A] dark:text-[#38BDF8] font-semibold">
                <span>Impuesto ({effectiveTaxRate}%)</span>
                <span className="font-mono tabular-nums">
                  +{formatUsd(taxAmountUsd)} · {formatBs(taxAmountBs)}
                </span>
              </div>
            </>
          )}
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Total USD</span>
            <span className="font-mono text-2xl font-extrabold text-[#1E3A8A] dark:text-[#38BDF8] tabular-nums">
              {formatUsd(totalUsd)}
            </span>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Total en Bs.</span>
            <span className="font-mono text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {formatBs(totalBs)}
            </span>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {!isQuote && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                  Método de Pago
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
                  {PAYMENT_METHODS.map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(method);
                        setCashInput('');
                        setMixUsdInput('');
                        setMixBsInput('');
                        setCheckoutError(null);
                      }}
                      className={`py-2 px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                        paymentMethod === method
                          ? 'bg-[#1E3A8A] text-[#FACC15] border-[#1E3A8A]'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#38BDF8]'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              {(paymentMethod === 'Efectivo USD' || paymentMethod === 'Efectivo Bs.') && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Efectivo recibido ({paymentMethod === 'Efectivo USD' ? 'USD $' : 'Bs.'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    placeholder={
                      paymentMethod === 'Efectivo USD' ? String(totalUsd) : String(totalBs)
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                  {paymentComputation.changeAmount > 0 && (
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400 pt-1">
                      <span>Vuelto a entregar:</span>
                      <span className="font-mono tabular-nums">
                        {paymentMethod === 'Efectivo USD'
                          ? formatUsd(paymentComputation.changeAmount)
                          : formatBs(paymentComputation.changeAmount)}
                      </span>
                    </div>
                  )}
                  {(paymentComputation.shortfallUsd > 0 || paymentComputation.shortfallBs > 0) && (
                    <div className="flex items-center justify-between text-xs font-semibold text-amber-700 dark:text-amber-300 pt-1">
                      <span>Falta por cubrir:</span>
                      <span className="font-mono tabular-nums">
                        {paymentMethod === 'Efectivo USD'
                          ? formatUsd(paymentComputation.shortfallUsd)
                          : formatBs(paymentComputation.shortfallBs)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {paymentMethod === 'Mixto' && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Abono en USD ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={mixUsdInput}
                        onChange={(e) => setMixUsdInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Abono en Bs.
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={mixBsInput}
                        onChange={(e) => setMixBsInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                      />
                    </div>
                  </div>

                  {paymentComputation.shortfallBs > 0 ? (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-amber-800 dark:text-amber-300 font-semibold">
                        Restante: {formatBs(paymentComputation.shortfallBs)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMixBsInput(String(paymentComputation.shortfallBs))}
                        className="text-xs font-bold text-[#1E3A8A] dark:text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        Completar en Bs.
                      </button>
                    </div>
                  ) : (
                    cart.length > 0 && (
                      <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Monto cubierto
                        </span>
                        {paymentComputation.changeAmount > 0 && (
                          <span className="font-mono tabular-nums">
                            Vuelto: {formatUsd(paymentComputation.changeAmount)}
                          </span>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}

              {(paymentMethod === 'Pago Móvil' ||
                paymentMethod === 'Punto de Venta' ||
                paymentMethod === 'Binance / Zelle') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nro. Referencia (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder={
                      paymentMethod === 'Binance / Zelle'
                        ? 'ID de transacción, correo o últimos dígitos'
                        : 'Últimos dígitos de operación'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              )}
            </>
          )}

          {checkoutError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{checkoutError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={cart.length === 0 || processing || !paymentComputation.valid}
            onClick={handleConfirmSale}
            className="w-full py-3.5 px-4 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-slate-900 font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isQuote ? <FileText className="w-4 h-4" /> : <CreditCard className="w-4 h-4" />}
            <span>{processing ? 'Procesando...' : confirmLabel}</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
