import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ExchangeRateConfig, Product, ProductCategory, ProductInput } from '../types';
import {
  formatBs,
  formatUsd,
  PRODUCT_CATEGORIES,
  roundMoney,
  sanitizeString,
  SKU_REGEX,
} from '../types';

interface InventoryManagerProps {
  products: Product[];
  loading: boolean;
  rateConfig: ExchangeRateConfig;
  isAdmin: boolean;
  onCreateProduct: (input: ProductInput) => Promise<void>;
  onUpdateProduct: (id: string, input: ProductInput) => Promise<void>;
  onQuickRestock: (product: Product, addAmount: number) => Promise<void>;
  onDeleteProduct: (product: Product) => Promise<void>;
  onSeedSampleProducts: () => Promise<void>;
  seeding: boolean;
}

const EMPTY_FORM: ProductInput = {
  sku: '',
  name: '',
  category: 'Aceites',
  brand: '',
  costUsd: 0,
  priceUsd: 0,
  stock: 0,
  minStock: 3,
};

export const InventoryManager: React.FC<InventoryManagerProps> = ({
  products,
  loading,
  rateConfig,
  isAdmin,
  onCreateProduct,
  onUpdateProduct,
  onQuickRestock,
  onDeleteProduct,
  onSeedSampleProducts,
  seeding,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | ProductCategory>('Todas');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formState, setFormState] = useState<ProductInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [customRestockTarget, setCustomRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState('10');

  const activeRate = rateConfig.currentRate > 0 ? rateConfig.currentRate : 1;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'Todas' && p.category !== categoryFilter) return false;
      if (stockFilter === 'low' && !(p.stock > 0 && p.stock <= p.minStock)) return false;
      if (stockFilter === 'out' && p.stock !== 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, categoryFilter, stockFilter]);

  const counts = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const p of products) {
      if (p.stock === 0) out += 1;
      else if (p.stock <= p.minStock) low += 1;
    }
    return { total: products.length, low, out };
  }, [products]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormState(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormState({
      sku: product.sku,
      name: product.name,
      category: product.category,
      brand: product.brand,
      costUsd: product.costUsd,
      priceUsd: product.priceUsd,
      stock: product.stock,
      minStock: product.minStock,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleCustomRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customRestockTarget) return;
    const qty = Math.trunc(Number(restockQty));
    if (!Number.isFinite(qty) || qty <= 0) return;
    await onQuickRestock(customRestockTarget, qty);
    setCustomRestockTarget(null);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanSku = sanitizeString(formState.sku.toUpperCase(), 64);
    const cleanName = sanitizeString(formState.name, 160);
    const cleanBrand = sanitizeString(formState.brand, 80);

    if (!cleanSku || !SKU_REGEX.test(cleanSku)) {
      setFormError('El SKU solo puede contener letras, números, guiones, puntos o barras (sin espacios).');
      return;
    }
    if (!cleanName || !cleanBrand) {
      setFormError('Nombre y marca son obligatorios.');
      return;
    }

    const payload: ProductInput = {
      sku: cleanSku,
      name: cleanName,
      category: formState.category,
      brand: cleanBrand,
      costUsd: roundMoney(Math.max(0, Number(formState.costUsd) || 0)),
      priceUsd: roundMoney(Math.max(0, Number(formState.priceUsd) || 0)),
      stock: Math.max(0, Math.trunc(Number(formState.stock) || 0)),
      minStock: Math.max(0, Math.trunc(Number(formState.minStock) || 0)),
    };

    setSaving(true);
    try {
      if (editingProduct) {
        await onUpdateProduct(editingProduct.id, payload);
      } else {
        await onCreateProduct(payload);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Control de Inventario</h1>
          <p className="text-sm text-slate-500">
            {counts.total} productos registrados · {counts.low} con stock bajo · {counts.out} agotados
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {products.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedSampleProducts}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <PackagePlus className="w-4 h-4 text-[#1E3A8A]" />
              {seeding ? 'Cargando...' : 'Cargar 8 Productos de Ejemplo'}
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Nuevo Producto
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrar por SKU, nombre o marca..."
            className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'Todas' | ProductCategory)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
        >
          <option value="Todas">Todas las categorías</option>
          {PRODUCT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setStockFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              stockFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => setStockFilter('low')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              stockFilter === 'low' ? 'bg-[#FACC15] text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Stock Bajo ({counts.low})
          </button>
          <button
            type="button"
            onClick={() => setStockFilter('out')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              stockFilter === 'out' ? 'bg-red-600 text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            Agotado ({counts.out})
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Producto / Marca</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4 text-right">Costo USD</th>
                <th className="py-3 px-4 text-right">Precio USD</th>
                <th className="py-3 px-4 text-right">Precio Bs.</th>
                <th className="py-3 px-4 text-right">Stock</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Ingreso Rápido y Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className="py-4 px-4">
                      <div className="h-4 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No hay productos para mostrar con los filtros actuales.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const isOut = product.stock === 0;
                  const isLow = product.stock > 0 && product.stock <= product.minStock;
                  return (
                    <tr key={product.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {product.sku}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{product.name}</div>
                        <div className="text-xs text-slate-500">{product.brand}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {product.category}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatUsd(product.costUsd)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#1E3A8A] whitespace-nowrap">
                        {formatUsd(product.priceUsd)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatBs(roundMoney(product.priceUsd * activeRate))}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {product.stock}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Agotado
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Stock bajo (mín {product.minStock})
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-700">Óptimo</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onQuickRestock(product, 1)}
                            className="px-2.5 py-1 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#1E3A8A] font-mono text-xs font-bold cursor-pointer"
                            title="Sumar 1 unidad al stock"
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            onClick={() => onQuickRestock(product, 5)}
                            className="px-2.5 py-1 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#1E3A8A] font-mono text-xs font-bold cursor-pointer"
                            title="Sumar 5 unidades al stock"
                          >
                            +5
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomRestockTarget(product);
                              setRestockQty('10');
                            }}
                            className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                          >
                            + Stock
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(product)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-[#1E3A8A] hover:bg-slate-100 cursor-pointer"
                                title="Editar producto"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteProduct(product)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Eliminar producto"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden my-auto">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingProduct ? 'Editar Producto' : 'Nuevo Producto'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SKU / Código
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={formState.sku}
                    onChange={(e) => setFormState({ ...formState, sku: e.target.value })}
                    placeholder="Ej. ACE-MOT-7100"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Categoría
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState({ ...formState, category: e.target.value as ProductCategory })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre del Producto
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    placeholder="Ej. Aceite Motul 7100 10W-40 1L"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Marca</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={formState.brand}
                    onChange={(e) => setFormState({ ...formState, brand: e.target.value })}
                    placeholder="Ej. Motul"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Costo ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formState.costUsd}
                    onChange={(e) =>
                      setFormState({ ...formState, costUsd: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Precio ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formState.priceUsd}
                    onChange={(e) =>
                      setFormState({ ...formState, priceUsd: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Stock
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={formState.stock}
                    onChange={(e) =>
                      setFormState({ ...formState, stock: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Stock Mín.
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={formState.minStock}
                    onChange={(e) =>
                      setFormState({ ...formState, minStock: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Guardando...' : editingProduct ? 'Guardar Cambios' : 'Crear Producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {customRestockTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-xl p-6">
            <h3 className="text-base font-bold text-slate-900">Ingreso de Mercancía</h3>
            <p className="mt-1 text-xs text-slate-600">{customRestockTarget.name}</p>
            <form onSubmit={handleCustomRestockSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Unidades recibidas a sumar (Stock actual: {customRestockTarget.stock})
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCustomRestockTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold cursor-pointer"
                >
                  Sumar al Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
