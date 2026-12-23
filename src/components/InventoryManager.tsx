import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadEmptyInventoryTemplate,
  exportInventoryToExcel,
  parseInventoryExcelFile,
} from '../services/excelService';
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
  onBulkImport: (items: ProductInput[]) => Promise<{ createdCount: number; updatedCount: number }>;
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
  onBulkImport,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | ProductCategory>('Todas');
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'low' | 'out'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formState, setFormState] = useState<ProductInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [customRestockTarget, setCustomRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState('10');
  const [restockError, setRestockError] = useState<string | null>(null);
  const [restocking, setRestocking] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);

  // Excel Bulk Import State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    items: ProductInput[];
    errors: string[];
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const activeRate = rateConfig.currentRate > 0 ? rateConfig.currentRate : 1;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'Todas' && p.category !== categoryFilter) return false;
      if (stockFilter === 'available' && !(p.stock > 0)) return false;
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
    let available = 0;
    let totalUnits = 0;
    let low = 0;
    let out = 0;
    for (const p of products) {
      const qty = Math.max(0, Math.trunc(p.stock));
      totalUnits += qty;
      if (qty === 0) out += 1;
      else {
        available += 1;
        if (qty <= p.minStock) low += 1;
      }
    }
    return { total: products.length, available, totalUnits, low, out };
  }, [products]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormState(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    if (!isAdmin) return;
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

  const handleQuickRestockClick = async (product: Product, addAmount: number) => {
    setActionError(null);
    try {
      await onQuickRestock(product, addAmount);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo actualizar la existencia.'
      );
    }
  };

  const handleCustomRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customRestockTarget || restocking) return;
    const qty = Math.trunc(Number(restockQty));
    if (!Number.isFinite(qty) || qty <= 0) return;
    setRestockError(null);
    setRestocking(true);
    try {
      await onQuickRestock(customRestockTarget, qty);
      setCustomRestockTarget(null);
    } catch (err) {
      setRestockError(
        err instanceof Error ? err.message : 'No se pudo sumar existencia al producto.'
      );
    } finally {
      setRestocking(false);
    }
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
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudo guardar el producto en el sistema.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !isAdmin || deleting) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await onDeleteProduct(deleteTarget);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'No se pudo eliminar el producto.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportFeedback(null);
    setImportError(null);
    try {
      const parsed = await parseInventoryExcelFile(file);
      setImportPreview({
        fileName: file.name,
        items: parsed.items,
        errors: parsed.errors,
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo leer el archivo Excel.'
      );
    }
  };

  const handleConfirmBulkImport = async () => {
    if (!importPreview || importPreview.items.length === 0 || importing) return;
    setImportError(null);
    setImporting(true);
    try {
      const { createdCount, updatedCount } = await onBulkImport(importPreview.items);
      setImportPreview(null);
      setImportFeedback(
        `Importación completada: ${createdCount} producto(s) nuevo(s) y ${updatedCount} existencia(s) actualizada(s).`
      );
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'No se pudo completar la importación.'
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Control de Inventario
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {counts.total} productos · {counts.available} disponibles ({counts.totalUnits} unds) · {counts.low} con stock bajo · {counts.out} agotados
            {!isAdmin && ' · Rol Usuario (Agregar productos y existencias)'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={downloadEmptyInventoryTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title="Descargar plantilla vacía en formato Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8]" />
            Plantilla (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title="Cargar productos de forma masiva desde Excel (.xlsx)"
          >
            <Upload className="w-4 h-4 text-[#1E3A8A] dark:text-[#38BDF8]" />
            Importar (.xlsx)
          </button>
          <button
            type="button"
            disabled={products.length === 0}
            onClick={() => exportInventoryToExcel(products)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            title="Exportar todo el inventario lleno en Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            Exportar (.xlsx)
          </button>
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

      {actionError && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs font-semibold flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {actionError}
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-700 dark:text-red-300 hover:text-red-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {importFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-semibold flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {importFeedback}
          </span>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inventory Availability & Low Stock Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStockFilter('all')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            stockFilter === 'all'
              ? 'bg-white dark:bg-slate-900 border-[#1E3A8A] dark:border-[#38BDF8] ring-1 ring-[#38BDF8]'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#38BDF8]'
          }`}
        >
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total en Catálogo
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {counts.total}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            productos registrados
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter('available')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            stockFilter === 'available'
              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-600 ring-1 ring-emerald-500'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-400'
          }`}
        >
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Disponibilidad
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {counts.available}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            {counts.totalUnits} unidades en existencia
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter('low')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            stockFilter === 'low'
              ? 'bg-amber-50 dark:bg-amber-950/40 border-[#FACC15] ring-1 ring-[#FACC15]'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#FACC15]'
          }`}
        >
          <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            Stock Bajo
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
            {counts.low}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            por debajo o igual al mínimo
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter('out')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            stockFilter === 'out'
              ? 'bg-red-50 dark:bg-red-950/40 border-red-600 ring-1 ring-red-500'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-red-400'
          }`}
        >
          <div className="text-xs font-semibold text-red-700 dark:text-red-400">
            Agotados
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-red-700 dark:text-red-400 tabular-nums">
            {counts.out}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            sin existencia disponible
          </div>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrar por SKU, nombre o marca..."
            className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'Todas' | ProductCategory)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
        >
          <option value="Todas">Todas las categorías</option>
          {PRODUCT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setStockFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              stockFilter === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Todos ({counts.total})
          </button>
          <button
            type="button"
            onClick={() => setStockFilter('available')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              stockFilter === 'available'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Disponibles ({counts.available})
          </button>
          <button
            type="button"
            onClick={() => setStockFilter('low')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              stockFilter === 'low'
                ? 'bg-[#FACC15] text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Stock Bajo ({counts.low})
          </button>
          <button
            type="button"
            onClick={() => setStockFilter('out')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              stockFilter === 'out'
                ? 'bg-red-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Agotado ({counts.out})
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Producto / Marca</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4 text-right">Costo USD</th>
                <th className="py-3 px-4 text-right">Precio USD</th>
                <th className="py-3 px-4 text-right">Precio Bs.</th>
                <th className="py-3 px-4 text-right">Existencia</th>
                <th className="py-3 px-4">Disponibilidad</th>
                <th className="py-3 px-4 text-right">Ingreso Rápido y Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className="py-4 px-4">
                      <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    {products.length === 0
                      ? 'Crea tu primer producto con "Nuevo Producto" o importa una plantilla Excel (.xlsx).'
                      : 'No hay productos para mostrar con los filtros actuales.'}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const isOut = product.stock === 0;
                  const isLow = product.stock > 0 && product.stock <= product.minStock;
                  return (
                    <tr
                      key={product.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {product.sku}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {product.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {product.brand}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {product.category}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatUsd(product.costUsd)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#1E3A8A] dark:text-[#38BDF8] whitespace-nowrap">
                        {formatUsd(product.priceUsd)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatBs(roundMoney(product.priceUsd * activeRate))}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {product.stock}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700 dark:text-red-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Agotado
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Stock bajo (mín {product.minStock})
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            Disponible ({product.stock} unds)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickRestockClick(product, 1)}
                            className="px-2.5 py-1 rounded-md bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 text-[#1E3A8A] dark:text-[#38BDF8] font-mono text-xs font-bold cursor-pointer"
                            title="Sumar 1 unidad a la existencia"
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickRestockClick(product, 5)}
                            className="px-2.5 py-1 rounded-md bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 text-[#1E3A8A] dark:text-[#38BDF8] font-mono text-xs font-bold cursor-pointer"
                            title="Sumar 5 unidades a la existencia"
                          >
                            +5
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomRestockTarget(product);
                              setRestockQty('10');
                              setRestockError(null);
                            }}
                            className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                          >
                            + Stock
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(product)}
                                className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-[#1E3A8A] dark:hover:text-[#38BDF8] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                title="Modificar ítem (Solo Administrador)"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteTarget(product);
                                  setDeleteError(null);
                                }}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                                title="Eliminar ítem (Solo Administrador)"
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

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-auto">
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingProduct ? 'Modificar Producto (Administrador)' : 'Crear Producto por Existencia'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    SKU / Código
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={formState.sku}
                    onChange={(e) => setFormState({ ...formState, sku: e.target.value })}
                    placeholder="Ej. ACE-MOT-7100"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Rubro / Categoría
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState({ ...formState, category: e.target.value as ProductCategory })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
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
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre del Producto
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    placeholder="Ej. Aceite 20W-50 / Casco Integral / Tanque / Rin"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Marca
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={formState.brand}
                    onChange={(e) => setFormState({ ...formState, brand: e.target.value })}
                    placeholder="Ej. Motul"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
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
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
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
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Existencia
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
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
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
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-[#FACC15] text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Guardando...' : editingProduct ? 'Guardar Cambios' : 'Crear Producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Restock Modal */}
      {customRestockTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl p-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Ingreso de Existencia
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {customRestockTarget.name}
            </p>
            <form onSubmit={handleCustomRestockSubmit} className="mt-4 space-y-4">
              {restockError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs">
                  {restockError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Unidades recibidas a sumar (Actual: {customRestockTarget.stock})
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#38BDF8]"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCustomRestockTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={restocking}
                  className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {restocking ? 'Guardando...' : 'Sumar al Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl p-6">
            <h3 className="text-base font-bold text-red-900 dark:text-red-400">
              Eliminar Ítem de Inventario
            </h3>
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
              ¿Confirmas eliminar <span className="font-semibold">{deleteTarget.name}</span> ({deleteTarget.sku})? Esta acción solo está permitida para el Administrador.
            </p>
            {deleteError && (
              <div className="mt-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs">
                {deleteError}
              </div>
            )}
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Eliminando...' : 'Eliminar Ítem'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Excel Import Preview Modal */}
      {importPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-auto">
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Importación Masiva (.xlsx)
              </h3>
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Archivo:{' '}
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {importPreview.fileName}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sm text-[#1E3A8A] dark:text-[#38BDF8] font-semibold">
                {importPreview.items.length} fila(s) válidas listas para ingresar al inventario.
              </div>

              {importPreview.errors.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1 max-h-36 overflow-y-auto">
                  <div className="font-bold">
                    {importPreview.errors.length} fila(s) omitidas por errores:
                  </div>
                  {importPreview.errors.map((err, i) => (
                    <div key={i}>· {err}</div>
                  ))}
                </div>
              )}

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Los SKU nuevos se crearán en el inventario; los SKU existentes sumarán las unidades indicadas en la columna Stock.
              </p>

              {importError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs">
                  {importError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setImportPreview(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={importPreview.items.length === 0 || importing}
                  onClick={handleConfirmBulkImport}
                  className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-yellow-300 text-slate-900 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {importing
                    ? 'Importando...'
                    : `Importar ${importPreview.items.length} Producto(s)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
