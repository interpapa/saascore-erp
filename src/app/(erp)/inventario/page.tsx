'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { CatalogModal } from '@/components/catalog/CatalogModal';
import { CatalogDrawer } from '@/components/catalog/CatalogDrawer';
import { getItemsAction, createItemAction, updateItemAction, deleteItemAction, adjustItemStockAction } from '@/app/actions/items';
import { getAuditLogsAction } from '@/app/actions/audit';
import { Item } from '@/lib/api/items';
import { isValidUUID, isTemporaryId } from '@/lib/core/uuid';
import { QuickStockModal } from '@/components/ui/QuickStockModal';
import { 
  Plus, 
  Minus,
  Package, 
  DollarSign, 
  AlertTriangle, 
  ShoppingCart, 
  Activity, 
  PackagePlus, 
  Search, 
  Download, 
  FileSpreadsheet, 
  TrendingUp, 
  Warehouse, 
  CheckCircle2, 
  XCircle,
  Tag,
  MapPin,
  Barcode
} from 'lucide-react';
import { useERPStore } from '@/store/useERPStore';
import { useTenantResolver } from '@/hooks/useTenantResolver';
import { useToast } from '@/components/core/ToastProvider';
import { ViewToggle, useViewPreference } from '@/components/ui/ViewToggle';
import { SkeletonCardGrid } from '@/components/ui/SkeletonCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { CSVImportModal } from '@/components/catalog/CSVImportModal';
import { useActionActor } from '@/hooks/useActionActor';
import { useRouter } from 'next/navigation';
import { UnderlineTabs } from '@/components/ui/Tabs';
import { AuditTrailSection } from '@/components/ui/AuditTrailSection';
import { exportToCSV } from '@/lib/core/exportToCSV';
import { isModuleActive } from '@/lib/core/kernel/moduleRegistry';
import { syncDentalCatalogToInventoryAction } from '@/lib/dental/dentalInventorySync';
import { useViewModeStore } from '@/store/useViewModeStore';
import { InventarioExpress } from '@/components/inventario/InventarioExpress';
import { supabase } from '@/lib/supabase';

type TabType = 'items' | 'services' | 'reorder' | 'audit';

export default function InventarioPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [stockModalItemId, setStockModalItemId] = useState<string>('');
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [initialModalTab, setInitialModalTab] = useState<'general' | 'pricing' | 'inventory' | 'service'>('general');
  const [viewMode, setViewMode] = useViewPreference('inventario-view-mode', 'grid');
  const [activeTab, setActiveTab] = useState<TabType>('items');
  const [auditLogs, setAuditLogs] = useState<unknown[]>([]);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);

  // Filtros y Búsqueda en Vivo
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');

  const activeTenant = useTenantResolver();
  const session = useERPStore(s => s.session);
  const { toast } = useToast();
  const router = useRouter();
  const actor = useActionActor();
  const globalViewMode = useViewModeStore(s => s.viewMode);

  const handleExpressStockChange = async (item: Item, newStock: number) => {
    const targetTenantId = item.tenant_id || activeTenant?.id || session?.tenantId;
    if (!targetTenantId || !actor) return;
    const clampedStock = Math.max(0, newStock);
    const oldStock = Number(item.stock_quantity ?? (item as any).stock ?? 0);
    const delta = clampedStock - oldStock;
    if (delta === 0) return;

    // Actualización optimista inmediata
    setItems((prev) =>
      prev.map((i) =>
        i.id === item.id
          ? { ...i, stock_quantity: clampedStock, stock: clampedStock }
          : i
      )
    );

    try {
      const res = await adjustItemStockAction(
        item.id,
        delta,
        targetTenantId,
        actor,
        delta > 0 ? 'Ajuste rápido (+1 ud)' : 'Ajuste rápido (-1 ud)'
      );
      if (!res.success) {
        // Rollback
        setItems((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? { ...i, stock_quantity: oldStock, stock: oldStock }
              : i
          )
        );
        toast({
          variant: 'warning',
          title: 'Aviso de stock',
          description: res.error || 'No se pudo actualizar el stock en la base de datos.',
        });
      }
    } catch (err: any) {
      setItems((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? { ...i, stock_quantity: oldStock, stock: oldStock }
            : i
        )
      );
      toast({
        variant: 'error',
        title: 'Error de red',
        description: err?.message || 'No se pudo conectar con el servidor.',
      });
    }
  };

  const handleStockAdjustSuccess = (updatedItem?: any) => {
    if (updatedItem?.id) {
      setItems((prev) =>
        prev.map((i) =>
          i.id === updatedItem.id
            ? {
                ...i,
                ...updatedItem,
                stock: updatedItem.stock !== undefined ? updatedItem.stock : updatedItem.stock_quantity,
                stock_quantity: updatedItem.stock_quantity !== undefined ? updatedItem.stock_quantity : (updatedItem.stock ?? 0),
              }
            : i
        )
      );
    }
    fetchItems();
  };

  const isDentalActive = isModuleActive(
    activeTenant?.active_modules || (activeTenant?.metadata as any)?.active_modules,
    'odontologia'
  );
  const [isSyncingDental, setIsSyncingDental] = useState(false);

  const handleSyncDentalProcedures = async () => {
    if (!activeTenant?.id || !actor || isSyncingDental) return;
    try {
      setIsSyncingDental(true);
      const res = await syncDentalCatalogToInventoryAction(activeTenant.id, actor);
      if (res.success) {
        toast({
          variant: 'success',
          title: 'Procedimientos Dentales Sincronizados',
          description: `Se sembraron ${res.seededCount} nuevos procedimientos dentales en el catálogo.`,
        });
        fetchItems();
      } else {
        toast({ variant: 'error', title: 'Error', description: res.error });
      }
    } catch (err: unknown) {
      toast({ variant: 'error', title: 'Error', description: (err as Error).message });
    } finally {
      setIsSyncingDental(false);
    }
  };

  const fetchItems = useCallback(async () => {
    if (!activeTenant?.id) {
      setIsLoading(false);
      return;
    }
    const effectiveActor = actor || (session?.userEmail ? {
      email: session.userEmail,
      role: session.role || 'owner',
      token: session.token,
    } : null);

    if (!effectiveActor) {
      setTimeout(() => {
        const latestSession = useERPStore.getState().session;
        if (latestSession?.userEmail) fetchItems();
      }, 1000);
      return;
    }
    try {
      setIsLoading(true);
      // Ampliado a 250 items para soportar inventarios empresariales
      const res = await getItemsAction(activeTenant.id, undefined, 250, effectiveActor);
      if (res.success && res.items && res.items.length > 0) {
        setItems((prev) => {
          const serverNames = new Set((res.items as any[]).map((i) => (i.name || '').trim().toLowerCase()));
          const pendingTemporaries = prev.filter(
            (i) => (isTemporaryId(i.id) || !isValidUUID(i.id)) && !serverNames.has((i.name || '').trim().toLowerCase())
          );
          const seen = new Set<string>();
          const unified: Item[] = [];
          for (const item of [...pendingTemporaries, ...(res.items as any)]) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              unified.push(item);
            }
          }
          return unified;
        });
      } else if (res.success && res.items && res.items.length === 0) {
        setItems([]);
      } else {
        if (!res.success) {
          console.warn('[InventarioPage] Aviso al cargar inventario:', res.error);
        }
        // Fallback directo por cliente Supabase si Server Action no devolvió items
        try {
          const { data: directItems } = await supabase
            .from('items')
            .select('id, tenant_id, type, sku, name, description, category, base_price, cost, stock, is_active, metadata, created_at')
            .eq('tenant_id', activeTenant.id)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .limit(250);

          if (directItems && directItems.length > 0) {
            setItems(directItems as any);
          }
        } catch (directErr) {
          console.warn('[InventarioPage] Fallback cliente Supabase:', directErr);
        }
      }
    } catch (error) {
      console.error('Error cargando inventario:', error);
    } finally {
      setIsLoading(false);
    }
  }, [activeTenant?.id, actor, session?.userEmail, session?.token, session?.role]);

  const loadAuditLogs = useCallback(async () => {
    if (!activeTenant?.id || !actor) return;
    try {
      setIsLoadingAudit(true);
      const res = await getAuditLogsAction(activeTenant.id, 'item', 60, actor);
      if (res.success) {
        setAuditLogs(res.logs);
      }
    } catch (err) {
      console.error('Error cargando auditoría de inventario:', err);
    } finally {
      setIsLoadingAudit(false);
    }
  }, [activeTenant?.id, actor]);

  useEffect(() => {
    fetchItems();
    if (globalViewMode === 'express') {
      loadAuditLogs();
    }
  }, [fetchItems, globalViewMode, loadAuditLogs]);

  useEffect(() => {
    if (activeTab === 'audit') {
      loadAuditLogs();
    }
  }, [activeTab, loadAuditLogs]);

  const handleSaveItem = async (data: any) => {
    const targetTenantId = (editingItem ? editingItem.tenant_id : null) || activeTenant?.id || session?.tenantId;
    if (!targetTenantId) {
      toast({
        variant: 'warning',
        title: 'Empresa no identificada',
        description: 'No se detectó la empresa activa. Por favor selecciona tu empresa en la cabecera.',
      });
      return;
    }

    if (!actor) {
      toast({
        variant: 'warning',
        title: 'Sesión requerida',
        description: 'Por favor inicia sesión nuevamente para guardar cambios.',
      });
      return;
    }

    if (editingItem) {
      if (isTemporaryId(editingItem.id) || !isValidUUID(editingItem.id)) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === editingItem.id
              ? {
                  ...item,
                  ...data,
                  base_price: Number(data.base_price || 0),
                  cost: Number(data.cost || 0),
                  stock_quantity: Number(data.stock_quantity || 0),
                  stock: Number(data.stock_quantity || 0),
                }
              : item
          )
        );
        setEditingItem(null);
        toast({
          variant: 'success',
          title: 'Artículo Actualizado en Memoria',
          description: `"${data.name}" se actualizó localmente.`,
        });
        return;
      }
      // Separar instrucción de ajuste de stock de los metadatos persistentes del ítem
      const stockAdjustment = data.metadata?.stock_adjustment;
      const cleanMetadata = { ...(data.metadata || {}) };
      delete cleanMetadata.stock_adjustment;

      // BLINDAJE ANTI-CANTIDADES FANTASMA:
      // Al editar un ítem nunca pasamos stock_quantity a updateItemAction.
      // Si el usuario realizó un ajuste de existencias físicas, adjustItemStockAction es el ÚNICO
      // responsable de aplicar el delta y asentar el Kardex. De lo contrario, se sumaría dos veces.
      const itemPayload: any = {
        type: data.type,
        name: data.name,
        sku: data.sku,
        category: data.category,
        description: data.description,
        base_price: Number(data.base_price || 0),
        cost: Number(data.cost || 0),
        metadata: cleanMetadata,
      };

      try {
        let res: any;
        try {
          res = await updateItemAction(
            editingItem.id,
            itemPayload,
            targetTenantId,
            actor
          );
        } catch (actionErr) {
          console.warn('[inventario] updateItemAction falló, ejecutando fallback API REST:', actionErr);
          const apiRes = await fetch('/api/inventory/items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'update',
              id: editingItem.id,
              input: itemPayload,
              tenantId: targetTenantId,
              actor,
            }),
          });
          res = await apiRes.json();
        }

        if (res?.success) {
          // Si hubo un ajuste de existencias físicas con Kardex
          if (stockAdjustment && typeof stockAdjustment.delta === 'number' && stockAdjustment.delta !== 0 && !isTemporaryId(editingItem.id)) {
            try {
              const adjRes = await adjustItemStockAction(
                editingItem.id,
                stockAdjustment.delta,
                targetTenantId,
                actor,
                stockAdjustment.reason,
                stockAdjustment.expense ? {
                  recordExpense: true,
                  unitCost: stockAdjustment.expense.unit_cost,
                  totalCost: stockAdjustment.expense.total_cost,
                  paymentSource: stockAdjustment.expense.payment_source,
                  supplierName: stockAdjustment.expense.supplier_name,
                } : undefined
              );
              if (adjRes.success && adjRes.item) {
                res.item = adjRes.item;
              }
            } catch (adjErr) {
              console.warn('[inventario] Error al registrar movimiento de Kardex:', adjErr);
            }
          }

          if (res?.item) {
            setItems((prev) =>
              prev.map((i) =>
                i.id === editingItem.id
                  ? {
                      ...i,
                      ...res.item,
                      stock: res.item.stock !== undefined ? res.item.stock : res.item.stock_quantity,
                      stock_quantity: res.item.stock_quantity !== undefined ? res.item.stock_quantity : (res.item.stock ?? 0),
                    }
                  : i
              )
            );
          }

          toast({ variant: 'success', title: 'Artículo Actualizado', description: `"${data.name}" se actualizó correctamente en inventario.` });
          setEditingItem(null);
          fetchItems();
        } else {
          toast({ variant: 'warning', title: 'Error al actualizar', description: res?.error || 'No se pudieron guardar los cambios.' });
        }
      } catch (err: unknown) {
        toast({ variant: 'error', title: 'Error de red', description: (err as Error).message });
      }
    } else {
      const tempId = `temp_${Date.now()}`;
      const cleanMetadata = { ...(data.metadata || {}) };
      delete cleanMetadata.stock_adjustment;

      const newItem = {
        id: tempId,
        type: data.type,
        name: data.name,
        sku: data.sku || 'SKU-PENDIENTE',
        category: data.category || 'General',
        base_price: Number(data.base_price || 0),
        cost: Number(data.cost || 0),
        stock_quantity: data.type === 'product' ? Number(data.stock_quantity || 0) : 0,
        metadata: cleanMetadata,
        is_active: true,
      } as Item;

      setItems((prev) => [newItem, ...prev]);

      const itemPayload = {
        type: data.type,
        name: data.name,
        sku: data.sku,
        category: data.category,
        description: data.description,
        base_price: Number(data.base_price || 0),
        cost: Number(data.cost || 0),
        stock_quantity: Number(data.stock_quantity || 0),
        metadata: cleanMetadata,
      };

      try {
        let res: any;
        try {
          res = await createItemAction(
            itemPayload,
            targetTenantId,
            actor
          );
        } catch (actionErr) {
          console.warn('[inventario] createItemAction falló, ejecutando fallback API REST:', actionErr);
          const apiRes = await fetch('/api/inventory/items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'create',
              input: itemPayload,
              tenantId: targetTenantId,
              actor,
            }),
          });
          res = await apiRes.json();
        }

        if (!res?.success) {
          // Rollback reactivo: remover el temporal si falla
          setItems((prev) => prev.filter((i) => i.id !== tempId));
          toast({ variant: 'warning', title: 'Aviso', description: res?.error || 'No se pudo sincronizar con la nube.' });
        } else {
          // Sustitución atómica reactiva en memoria
          if (res.item) {
            setItems((prev) =>
              prev.map((i) =>
                i.id === tempId
                  ? ({
                      ...res.item,
                      stock: res.item.stock !== undefined ? res.item.stock : res.item.stock_quantity,
                      stock_quantity: res.item.stock_quantity !== undefined ? res.item.stock_quantity : (res.item.stock ?? 0),
                    } as Item)
                  : i
              )
            );
          }
          toast({ variant: 'success', title: data.type === 'service' ? 'Servicio Registrado' : 'Artículo Creado', description: `"${data.name}" se guardó en el catálogo.` });
          fetchItems();
        }
      } catch (err: unknown) {
        // Rollback defensivo
        setItems((prev) => prev.filter((i) => i.id !== tempId));
        toast({ variant: 'error', title: 'Error al registrar', description: (err as Error).message || 'Artículo no guardado.' });
      }
    }
  };

  const handleDeleteItem = async (id: string) => {
    const itemToDelete = items.find((i) => i.id === id);
    const targetTenantId = itemToDelete?.tenant_id || activeTenant?.id || session?.tenantId;
    if (!targetTenantId || !actor) return;

    // Descarte defensivo directo si es un ID temporal o no es un UUID válido
    if (isTemporaryId(id) || !isValidUUID(id)) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      setSelectedItem(null);
      toast({ variant: 'info', title: 'Artículo temporal descartado', description: 'El artículo ha sido retirado del inventario local.' });
      return;
    }

    try {
      let res: any;
      try {
        res = await deleteItemAction(id, targetTenantId, actor);
      } catch (actionErr) {
        console.warn('[inventario] deleteItemAction falló, ejecutando fallback API REST:', actionErr);
        const apiRes = await fetch('/api/inventory/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'delete',
            id,
            tenantId: targetTenantId,
            actor,
          }),
        });
        res = await apiRes.json();
      }

      if (res?.success) {
        setItems((prev) => prev.filter((i) => i.id !== id));
        toast({ variant: 'success', title: 'Artículo Eliminado', description: 'El artículo ha sido retirado del inventario.' });
        setSelectedItem(null);
        fetchItems();
      } else {
        toast({ variant: 'warning', title: 'Error al eliminar', description: res?.error || 'No se pudo eliminar el artículo.' });
      }
    } catch (err: unknown) {
      toast({ variant: 'error', title: 'Error', description: (err as Error).message });
    }
  };

  // Exportar Inventario a CSV Odoo-Style
  const handleExportCSV = () => {
    const exportData = items.map((i) => {
      const stock = i.stock_quantity ?? (i as any).stock ?? 0;
      const cost = Number(i.cost || 0);
      const price = Number(i.base_price || 0);
      const valuationCost = cost * stock;
      const valuationSale = price * stock;
      const margin = price > 0 ? (((price - cost) / price) * 100).toFixed(1) : '0';

      return {
        SKU: i.sku || '',
        Nombre: i.name,
        Tipo: i.type !== 'service' ? 'Producto Físico' : 'Servicio',
        Categoría: i.category || 'General',
        'Costo Adquisición ($)': cost.toFixed(2),
        'Precio Venta ($)': price.toFixed(2),
        'Margen (%)': `${margin}%`,
        'Existencia Actual': stock,
        'Stock Mínimo': i.metadata?.min_stock ?? 5,
        'Valuación al Costo ($)': valuationCost.toFixed(2),
        'Valuación en Venta ($)': valuationSale.toFixed(2),
        'Ubicación en Bodega': i.metadata?.location || '',
        'Proveedor Preferido': i.metadata?.preferred_supplier_name || '',
      };
    });

    exportToCSV(
      `inventario_${activeTenant?.name?.replace(/\s+/g, '_') || 'empresa'}_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        { header: 'SKU', accessor: (d: any) => d.SKU },
        { header: 'Nombre', accessor: (d: any) => d.Nombre },
        { header: 'Tipo', accessor: (d: any) => d.Tipo },
        { header: 'Categoría', accessor: (d: any) => d.Categoría },
        { header: 'Costo Adquisición ($)', accessor: (d: any) => d['Costo Adquisición ($)'] },
        { header: 'Precio Venta ($)', accessor: (d: any) => d['Precio Venta ($)'] },
        { header: 'Margen (%)', accessor: (d: any) => d['Margen (%)'] },
        { header: 'Existencia Actual', accessor: (d: any) => String(d['Existencia Actual']) },
        { header: 'Stock Mínimo', accessor: (d: any) => String(d['Stock Mínimo']) },
        { header: 'Valuación al Costo ($)', accessor: (d: any) => d['Valuación al Costo ($)'] },
        { header: 'Valuación en Venta ($)', accessor: (d: any) => d['Valuación en Venta ($)'] },
        { header: 'Ubicación en Bodega', accessor: (d: any) => d['Ubicación en Bodega'] },
        { header: 'Proveedor Preferido', accessor: (d: any) => d['Proveedor Preferido'] },
      ],
      exportData
    );

    toast({ variant: 'success', title: 'Inventario Exportado', description: 'Se descargó el archivo CSV con las métricas contables y de existencias.' });
  };

  // Categorías Únicas
  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (
        !isDentalActive &&
        (i.category?.toLowerCase() === 'odontología' ||
          i.category?.toLowerCase() === 'odontologia' ||
          (i.metadata as any)?.is_dental)
      ) {
        return;
      }
      if (i.category) set.add(i.category);
    });
    return Array.from(set).sort();
  }, [items, isDentalActive]);

  // Filtrado de Artículos
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      // Ocultar ítems de odontología si el módulo está inactivo
      if (
        !isDentalActive &&
        (item.category?.toLowerCase() === 'odontología' ||
          item.category?.toLowerCase() === 'odontologia' ||
          (item.metadata as any)?.is_dental)
      ) {
        return false;
      }

      // Filtro por Tab Principal
      if (activeTab === 'items' && item.type === 'service') return false;
      if (activeTab === 'services' && item.type !== 'service') return false;
      
      const stock = item.stock_quantity ?? (item as any).stock ?? 0;
      const minStock = Number(item.metadata?.min_stock ?? 5);

      if (activeTab === 'reorder') {
        if (item.type === 'service') return false;
        if (stock > minStock) return false;
      }

      // Filtro por Búsqueda
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchName = item.name.toLowerCase().includes(query);
        const matchSku = item.sku?.toLowerCase().includes(query);
        const matchBarcode = (item.metadata?.barcode as string)?.toLowerCase().includes(query);
        const matchCat = item.category?.toLowerCase().includes(query);
        const matchLoc = (item.metadata?.location as string)?.toLowerCase().includes(query);
        if (!matchName && !matchSku && !matchBarcode && !matchCat && !matchLoc) {
          return false;
        }
      }

      // Filtro por Categoría
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }

      // Filtro por Estado de Stock
      if (statusFilter !== 'all' && item.type !== 'service') {
        if (statusFilter === 'out_of_stock' && stock > 0) return false;
        if (statusFilter === 'low_stock' && (stock <= 0 || stock > minStock)) return false;
        if (statusFilter === 'in_stock' && stock <= minStock) return false;
      }

      return true;
    });
  }, [items, activeTab, searchQuery, selectedCategory, statusFilter]);

  // Métricas Financieras y de Inventario Nivel Odoo
  const metrics = useMemo(() => {
    const products = items.filter((i) => i.type !== 'service');
    const services = items.filter((i) => i.type === 'service');

    let totalCostValuation = 0;
    let totalSaleValuation = 0;
    let reorderAlertCount = 0;
    let outOfStockCount = 0;

    products.forEach((p) => {
      const stock = p.stock_quantity ?? (p as any).stock ?? 0;
      const cost = Number(p.cost || 0);
      const price = Number(p.base_price || 0);
      const minStock = Number(p.metadata?.min_stock ?? 5);

      totalCostValuation += cost * stock;
      totalSaleValuation += price * stock;

      if (stock <= 0) {
        outOfStockCount++;
        reorderAlertCount++;
      } else if (stock <= minStock) {
        reorderAlertCount++;
      }
    });

    const projectedProfit = Math.max(0, totalSaleValuation - totalCostValuation);
    const overallMargin = totalSaleValuation > 0 ? ((projectedProfit / totalSaleValuation) * 100).toFixed(1) : '0';

    return {
      totalProducts: products.length,
      totalServices: services.length,
      totalCostValuation,
      totalSaleValuation,
      projectedProfit,
      overallMargin,
      reorderAlertCount,
      outOfStockCount,
    };
  }, [items]);

  const tabs = [
    { id: 'items', label: 'Productos & Existencias', icon: Package, count: metrics.totalProducts },
    { id: 'services', label: 'Servicios', icon: Activity, count: metrics.totalServices },
    { id: 'reorder', label: 'Alertas de Reorden', icon: AlertTriangle, count: metrics.reorderAlertCount },
    { id: 'audit', label: 'Kardex & Auditoría', icon: Warehouse },
  ];

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 relative">
      {/* ─────────────────────────────────────────────────────────────
          1. VISTA MÓVIL OPTIMIZADA (0 Ruido, Táctil, Fotos y Pestañas)
         ───────────────────────────────────────────────────────────── */}
      <div data-testid="inventory-mobile-view" className="block md:hidden">
        <InventarioExpress
          items={items}
          tenantId={activeTenant?.id || ''}
          onStockChange={handleExpressStockChange}
          onOpenAdjustmentModal={(id) => {
            const item = items.find((i) => i.id === id);
            if (item) {
              setEditingItem(item);
              setInitialModalTab('inventory');
              setIsModalOpen(true);
            }
          }}
          onNewItem={() => {
            setEditingItem(null);
            setInitialModalTab('general');
            setIsModalOpen(true);
          }}
          onSelectItem={(item) => {
            setEditingItem(item);
            setInitialModalTab('general');
            setIsModalOpen(true);
          }}
          onEditItem={(item) => {
            setEditingItem(item);
            setInitialModalTab('general');
            setIsModalOpen(true);
          }}
          auditLogs={auditLogs}
          isLoading={isLoading}
        />
      </div>

      {/* ─────────────────────────────────────────────────────────────
          2. VISTA ESCRITORIO (Centro de Mando Gerencial y Métricas)
         ───────────────────────────────────────────────────────────── */}
      <div className="hidden md:block space-y-6">
        {/* Cabecera Principal Escritorio */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center border border-primary/20 shrink-0">
                <Package size={24} />
              </div>
              <div>
                <h1 className="text-3xl font-black text-foreground tracking-tight">Inventario de Mercancías</h1>
                <p className="text-slate-500 text-sm font-medium">Control de existencias, valuación contable, costos de adquisición y reposición</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap w-full md:w-auto justify-end">
            <button
              onClick={() => {
                setStockModalItemId('');
                setIsStockModalOpen(true);
              }}
              className="btn-base bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3.5 py-2.5 rounded-xl shadow-xs btn-haptic flex items-center gap-2"
            >
              <PackagePlus size={16} />
              Ajuste de Stock
            </button>

            <button
              onClick={handleExportCSV}
              className="btn-base bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-foreground font-bold text-xs px-3 py-2.5 rounded-xl border border-border btn-haptic flex items-center gap-1.5"
              title="Exportar a CSV / Excel"
            >
              <Download size={15} />
              Exportar CSV
            </button>

            <button
              onClick={() => setIsCsvModalOpen(true)}
              className="btn-base bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-foreground font-bold text-xs px-3 py-2.5 rounded-xl border border-border btn-haptic flex items-center gap-1.5"
            >
              <FileSpreadsheet size={15} />
              Importar
            </button>

            {isDentalActive && (
              <button
                onClick={handleSyncDentalProcedures}
                disabled={isSyncingDental}
                className="btn-base bg-teal-600/10 hover:bg-teal-600/20 text-teal-700 dark:text-teal-400 font-bold text-xs px-3 py-2.5 rounded-xl border border-teal-500/30 btn-haptic flex items-center gap-1.5"
                title="Sincronizar procedimientos maestros de odontología en este catálogo"
              >
                <span>🦷</span>
                <span>{isSyncingDental ? 'Sincronizando...' : 'Sincronizar Odontología'}</span>
              </button>
            )}

            <button
              onClick={() => {
                setEditingItem(null);
                setIsModalOpen(true);
              }}
              className="btn-base bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs px-4 py-2.5 rounded-xl shadow-md btn-haptic flex items-center gap-2"
            >
              <Plus size={16} />
              Nuevo Artículo
            </button>
          </div>
        </div>
          {/* Tarjetas de Métricas Odoo / SAP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* KPI 1: Valuación al Costo (Activo Realizable) */}
        <div className="bg-card border border-border rounded-2xl p-4.5 space-y-1 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Valuación al Costo</span>
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-primary flex items-center justify-center">
              <Warehouse size={15} />
            </div>
          </div>
          <p className="text-2xl font-black text-foreground">
            ${metrics.totalCostValuation.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-500">Activo contable real en bodega</p>
        </div>

        {/* KPI 2: Valuación en Venta */}
        <div className="bg-card border border-border rounded-2xl p-4.5 space-y-1 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Ingreso Potencial</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <DollarSign size={15} />
            </div>
          </div>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            ${metrics.totalSaleValuation.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-500">Margen proyectado: <span className="font-bold text-foreground">{metrics.overallMargin}%</span></p>
        </div>

        {/* KPI 3: Ganancia Bruta Proyectada */}
        <div className="bg-card border border-border rounded-2xl p-4.5 space-y-1 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Utilidad Bruta Bodega</span>
            <div className="w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <TrendingUp size={15} />
            </div>
          </div>
          <p className="text-2xl font-black text-foreground">
            +${metrics.projectedProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-500">{metrics.totalProducts} productos registrados</p>
        </div>

        {/* KPI 4: Alertas de Reorden */}
        <div className="bg-card border border-border rounded-2xl p-4.5 space-y-1 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Alertas de Reorden</span>
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${metrics.reorderAlertCount > 0 ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-slate-100 text-slate-400'}`}>
              <AlertTriangle size={15} />
            </div>
          </div>
          <p className={`text-2xl font-black ${metrics.reorderAlertCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'}`}>
            {metrics.reorderAlertCount}
          </p>
          <p className="text-[11px] text-slate-500">
            {metrics.outOfStockCount > 0 ? `${metrics.outOfStockCount} agotados críticos` : 'Existencias bajo mínimo'}
          </p>
        </div>
      </div>

      {/* Tabs Principales */}
      <UnderlineTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as TabType)}
      />

      {/* Vistas de Inventario / Servicios / Reorden */}
      {activeTab !== 'audit' ? (
        <div className="space-y-4">
          {/* Barra de Búsqueda y Filtros Rápidos */}
          <div className="bg-card border border-border rounded-2xl p-3.5 flex flex-col md:flex-row items-center justify-between gap-3 shadow-xs">
            {/* Buscador Universal */}
            <div className="relative w-full md:w-80">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por Nombre, SKU, Código, Ubicación..."
                className="w-full bg-background border border-border rounded-xl pl-9 pr-4 py-2 text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-primary/20 text-foreground"
              />
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-foreground text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Filtros Dropdowns y Estado */}
            <div className="flex items-center gap-2 flex-wrap w-full md:w-auto justify-end">
              {/* Selector de Categoría */}
              {categories.length > 0 && (
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">Todas las Categorías</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}

              {/* Selector de Estado de Stock */}
              {activeTab === 'items' && (
                <div className="flex bg-slate-100 dark:bg-slate-800/60 p-1 rounded-xl text-xs font-bold">
                  <button
                    onClick={() => setStatusFilter('all')}
                    className={`px-2.5 py-1 rounded-lg transition-all ${statusFilter === 'all' ? 'bg-white dark:bg-slate-700 text-foreground shadow-xs' : 'text-slate-500 hover:text-foreground'}`}
                  >
                    Todos
                  </button>
                  <button
                    onClick={() => setStatusFilter('low_stock')}
                    className={`px-2.5 py-1 rounded-lg transition-all ${statusFilter === 'low_stock' ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 shadow-xs' : 'text-slate-500 hover:text-foreground'}`}
                  >
                    Bajo Mínimo
                  </button>
                  <button
                    onClick={() => setStatusFilter('out_of_stock')}
                    className={`px-2.5 py-1 rounded-lg transition-all ${statusFilter === 'out_of_stock' ? 'bg-white dark:bg-slate-700 text-red-600 dark:text-red-400 shadow-xs' : 'text-slate-500 hover:text-foreground'}`}
                  >
                    Agotados
                  </button>
                </div>
              )}

              {/* Conmutador de Vista (Grid vs Tabla) */}
              <ViewToggle storageKey="inventario-view-mode" currentView={viewMode} onViewChange={setViewMode} />
            </div>
          </div>

          {/* Renderizado de Artículos */}
          {isLoading ? (
            <SkeletonCardGrid count={6} columns={3} />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={Package}
              title={searchQuery ? 'No se encontraron artículos' : 'Inventario vacío'}
              description={searchQuery ? 'No hay productos que coincidan con los filtros de búsqueda aplicados.' : 'Comienza registrando tus artículos, mercancías físicas o servicios en inventario.'}
              actionLabel={searchQuery ? 'Limpiar filtros' : 'Agregar primer artículo'}
              onAction={() => {
                if (searchQuery) {
                  setSearchQuery('');
                  setSelectedCategory('all');
                  setStatusFilter('all');
                } else {
                  setIsModalOpen(true);
                }
              }}
            />
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredItems.map((item) => {
                const stock = item.stock_quantity ?? (item as any).stock ?? 0;
                const cost = Number(item.cost || 0);
                const price = Number(item.base_price || 0);
                const minStock = Number(item.metadata?.min_stock ?? 5);

                const isLowStock = item.type === 'product' && stock <= minStock && stock > 0;
                const isOut = item.type === 'product' && stock <= 0;
                const profitUnit = Math.max(0, price - cost);
                const marginPct = price > 0 ? ((profitUnit / price) * 100).toFixed(0) : '0';
                const itemImage = item.metadata?.image_url || (item as any).image_url;

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    className="bg-card border border-border rounded-2xl p-5 flex flex-col justify-between hover:border-primary/50 hover:shadow-md transition-all cursor-pointer group relative overflow-hidden animate-in fade-in duration-200"
                  >
                    <div>
                      {/* Imagen / Foto del Producto */}
                      {itemImage && (
                        <div className="w-full h-36 rounded-xl overflow-hidden border border-border/60 bg-slate-100 dark:bg-slate-900 mb-3 relative">
                          <img
                            src={itemImage}
                            alt={item.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            onError={(e) => {
                              const parent = (e.target as HTMLElement).parentElement;
                              if (parent) parent.style.display = 'none';
                            }}
                          />
                        </div>
                      )}

                      {/* Fila Superior: Categoría y Badge de Stock */}
                      <div className="flex justify-between items-start mb-2.5">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 truncate max-w-[140px]">
                          {item.category || 'General'}
                        </span>
                        <span
                          className={`badge text-[11px] font-black ${
                            item.type === 'service'
                              ? 'badge-info'
                              : isOut
                              ? 'badge-danger'
                              : isLowStock
                              ? 'badge-warning'
                              : 'badge-success'
                          }`}
                        >
                          {item.type === 'service'
                            ? 'Servicio'
                            : isOut
                            ? 'Agotado'
                            : isLowStock
                            ? `Bajo Mínimo (${stock})`
                            : `Stock: ${stock}`}
                        </span>
                      </div>

                      {/* Nombre y SKU */}
                      <h3 className="text-base font-black text-foreground mb-1 group-hover:text-primary transition-colors leading-snug line-clamp-2">
                        {item.name}
                      </h3>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-3 flex-wrap">
                        <span className="font-mono bg-background px-1.5 py-0.5 rounded border border-border text-[10px]">
                          {item.sku || 'Sin SKU'}
                        </span>
                        {item.metadata?.location && (
                          <span className="flex items-center gap-1 text-[11px] text-slate-400">
                            <MapPin size={12} /> {item.metadata.location}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Precios, Costos y Valuación */}
                    <div className="mt-3 pt-3 border-t border-border/60">
                      <div className="flex justify-between items-end">
                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Precio Venta (Detal)</p>
                          <p className="text-xl font-black text-foreground">
                            ${price.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </p>
                          {Boolean((item.metadata as any)?.wholesale_price && Number((item.metadata as any).wholesale_price) > 0) && (
                            <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 font-mono">
                              Mayor: ${Number((item.metadata as any).wholesale_price).toFixed(2)} (≥{Number((item.metadata as any).wholesale_min_qty || 3)}u)
                            </p>
                          )}
                          {cost > 0 && (
                            <p className="text-[10px] text-slate-400">
                              Costo: ${cost.toFixed(2)} ({marginPct}% mrg.)
                            </p>
                          )}
                        </div>

                        {item.type !== 'service' && (
                          <div className="text-right">
                            <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Valuación Bodega</p>
                            <p className="text-sm font-black font-mono text-foreground">
                              ${(cost * stock).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {stock} {item.metadata?.unit_of_measure || 'uds'}
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Controles de Stock Grandes y Visibles en Tarjeta */}
                      {item.type !== 'service' && (
                        <div 
                          className="mt-3 pt-2.5 border-t border-border/40 flex items-center justify-between gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-2xl p-1 border border-border shadow-2xs gap-1">
                            <button
                              type="button"
                              disabled={stock <= 0}
                              onClick={() => handleExpressStockChange(item, Math.max(0, stock - 1))}
                              className="w-9 h-9 flex items-center justify-center rounded-xl bg-card hover:bg-rose-500 hover:text-white text-slate-700 dark:text-slate-200 border border-border/60 disabled:opacity-30 disabled:pointer-events-none active:scale-90 transition-all btn-haptic shadow-2xs"
                              title="Restar 1 unidad"
                            >
                              <Minus size={16} strokeWidth={3} />
                            </button>
                            <span
                              onClick={() => {
                                setStockModalItemId(item.id);
                                setIsStockModalOpen(true);
                              }}
                              className={`min-w-[42px] px-2 text-center text-sm font-black font-mono cursor-pointer hover:underline ${
                                isOut
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isLowStock
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                              title="Toca para ajustar existencias con motivo"
                            >
                              {stock}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleExpressStockChange(item, stock + 1)}
                              className="w-9 h-9 flex items-center justify-center rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-30 active:scale-90 transition-all btn-haptic shadow-xs font-black"
                              title="Sumar 1 unidad"
                            >
                              <Plus size={16} strokeWidth={3} />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {(isLowStock || isOut) && (
                              <button
                                onClick={() => router.push(`/compras?item=${item.id}`)}
                                className="btn-base text-xs font-black bg-orange-600 hover:bg-orange-700 text-white px-2.5 py-2 rounded-xl shadow-2xs btn-haptic flex items-center gap-1"
                                title="Emitir orden de compra"
                              >
                                <ShoppingCart size={13} />
                                <span>Comprar</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setStockModalItemId(item.id);
                                setIsStockModalOpen(true);
                              }}
                              className="text-xs font-black px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-foreground border border-border shadow-2xs btn-haptic"
                            >
                              Ajustar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Vista de Tabla Detallada estilo Odoo */
            <div className="bg-card border border-border rounded-2xl overflow-hidden overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse min-w-[850px]">
                <thead>
                  <tr className="border-b border-border bg-slate-50/70 dark:bg-slate-900/70 text-xs font-bold text-slate-500 uppercase tracking-wider">
                    <th className="p-3.5">SKU / Ref</th>
                    <th className="p-3.5">Artículo</th>
                    <th className="p-3.5">Categoría</th>
                    <th className="p-3.5 hidden xl:table-cell">Ubicación</th>
                    <th className="p-3.5 text-right">Costo ($)</th>
                    <th className="p-3.5 text-right">Precio Venta ($)</th>
                    <th className="p-3.5 text-right">Margen</th>
                    <th className="p-3.5 text-right">Existencias</th>
                    <th className="p-3.5 text-right hidden xl:table-cell">Valuación Costo</th>
                    <th className="p-3.5">Estado</th>
                    <th className="p-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 text-xs">
                  {filteredItems.map((item) => {
                    const stock = item.stock_quantity ?? (item as any).stock ?? 0;
                    const cost = Number(item.cost || 0);
                    const price = Number(item.base_price || 0);
                    const minStock = Number(item.metadata?.min_stock ?? 5);

                    const isLowStock = item.type === 'product' && stock <= minStock && stock > 0;
                    const isOut = item.type === 'product' && stock <= 0;
                    const profitUnit = Math.max(0, price - cost);
                    const marginPct = price > 0 ? ((profitUnit / price) * 100).toFixed(1) : '0';

                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedItem(item)}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-900/30 cursor-pointer transition-colors"
                      >
                        <td className="p-3.5 font-mono text-xs text-slate-600 dark:text-slate-400 font-bold">
                          {item.sku || '-'}
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center gap-3">
                            {item.metadata?.image_url || (item as any).image_url ? (
                              <img
                                src={item.metadata?.image_url || (item as any).image_url}
                                alt={item.name}
                                className="w-9 h-9 rounded-lg object-cover border border-border/80 shrink-0 bg-slate-100 dark:bg-slate-800"
                                onError={(e) => {
                                  (e.target as HTMLElement).style.display = 'none';
                                }}
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-border/60 flex items-center justify-center text-slate-400 shrink-0">
                                <Package size={16} />
                              </div>
                            )}
                            <div className="min-w-0">
                              <span className="font-bold text-foreground text-sm block truncate">{item.name}</span>
                              {item.metadata?.brand && (
                                <span className="text-[10px] text-slate-400 block truncate">{item.metadata.brand}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-3.5 text-slate-500 font-semibold">{item.category || 'General'}</td>
                        <td className="p-3.5 text-muted-foreground font-medium hidden xl:table-cell">
                          {item.metadata?.location || '-'}
                        </td>
                        <td className="p-3.5 text-right font-mono font-bold text-slate-500">
                          ${cost.toFixed(2)}
                        </td>
                        <td className="p-3.5 text-right font-mono">
                          <span className="font-black text-foreground block">${price.toFixed(2)}</span>
                          {Boolean((item.metadata as any)?.wholesale_price && Number((item.metadata as any).wholesale_price) > 0) && (
                            <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold block" title={`Precio al mayor a partir de ${Number((item.metadata as any).wholesale_min_qty || 3)} unidades`}>
                              Mayor: ${Number((item.metadata as any).wholesale_price).toFixed(2)} (≥{Number((item.metadata as any).wholesale_min_qty || 3)}u)
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {marginPct}%
                        </td>
                        <td className="p-3.5 text-right font-bold" onClick={(e) => e.stopPropagation()}>
                          {item.type !== 'service' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={stock <= 0}
                                onClick={() => handleExpressStockChange(item, Math.max(0, stock - 1))}
                                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-500 hover:text-white text-slate-700 dark:text-slate-200 flex items-center justify-center font-black active:scale-90 transition-all disabled:opacity-30 border border-border shadow-2xs btn-haptic"
                                title="Restar 1 unidad"
                              >
                                <Minus size={15} strokeWidth={3} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setStockModalItemId(item.id);
                                  setIsStockModalOpen(true);
                                }}
                                className={`min-w-[48px] px-2 py-1 text-center font-mono font-black text-sm rounded-lg hover:underline ${
                                  isOut ? 'text-red-500' : isLowStock ? 'text-amber-500' : 'text-foreground'
                                }`}
                                title="Clic para abrir ajuste detallado con motivo"
                              >
                                {stock} <span className="text-[10px] font-normal text-slate-400">{item.metadata?.unit_of_measure || 'uds'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExpressStockChange(item, stock + 1)}
                                className="w-8 h-8 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground flex items-center justify-center font-black active:scale-90 transition-all shadow-xs btn-haptic"
                                title="Sumar 1 unidad"
                              >
                                <Plus size={15} strokeWidth={3} />
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="p-3.5 text-right font-mono font-bold text-foreground hidden xl:table-cell">
                          {item.type !== 'service' ? `$${(cost * stock).toFixed(2)}` : '-'}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`badge text-[10px] font-black ${
                              item.type === 'service'
                                ? 'badge-info'
                                : isOut
                                ? 'badge-danger'
                                : isLowStock
                                ? 'badge-warning'
                                : 'badge-success'
                            }`}
                          >
                            {item.type === 'service'
                              ? 'Servicio'
                              : isOut
                              ? 'Agotado'
                              : isLowStock
                              ? 'Bajo Mínimo'
                              : 'Normal'}
                          </span>
                        </td>
                        <td className="p-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            {item.type !== 'service' && (
                              <>
                                <button
                                  onClick={() => {
                                    setStockModalItemId(item.id);
                                    setIsStockModalOpen(true);
                                  }}
                                  className="btn-base text-xs font-black bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-foreground px-3 py-1.5 rounded-xl border border-border shadow-2xs btn-haptic"
                                  title="Ajustar Stock"
                                >
                                  + Stock
                                </button>
                                {(isLowStock || isOut) && (
                                  <button
                                    onClick={() => router.push(`/compras?item=${item.id}`)}
                                    className="btn-base text-xs font-black bg-orange-600 hover:bg-orange-700 text-white px-3 py-1.5 rounded-xl shadow-2xs btn-haptic"
                                    title="Emitir Orden de Compra"
                                  >
                                    Comprar
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Pestaña de Kardex & Auditoría Inmutable */
        <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="text-lg font-black text-foreground">Kardex & Bitácora de Movimientos</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Trazabilidad inmutable de entradas de almacén, ajustes por conteo físico, ventas y modificaciones de costo.
            </p>
          </div>
          <AuditTrailSection logs={auditLogs as any} isLoading={isLoadingAudit} />
        </div>
      )}
      </div>

      {/* Modal de Creación / Edición Odoo */}
      <CatalogModal
        key={editingItem?.id || (isModalOpen ? `new-${initialModalTab}` : 'closed')}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveItem}
        editItem={editingItem}
        initialTab={initialModalTab}
      />

      {/* Drawer Lateral de Ficha Detallada */}
      <CatalogDrawer
        item={selectedItem}
        isOpen={!!selectedItem}
        onClose={() => setSelectedItem(null)}
        onEdit={(item) => {
          setSelectedItem(null);
          setEditingItem(item);
          setIsModalOpen(true);
        }}
        onDelete={handleDeleteItem}
        onQuickStock={(item) => {
          setStockModalItemId(item.id);
          setIsStockModalOpen(true);
        }}
      />

      {/* Modal de Ajuste de Stock con Motivo */}
      <QuickStockModal
        isOpen={isStockModalOpen}
        onClose={() => {
          setIsStockModalOpen(false);
          setStockModalItemId('');
        }}
        onSuccess={handleStockAdjustSuccess}
        items={items}
        initialItemId={stockModalItemId}
        tenantId={activeTenant?.id || ''}
      />

      {/* Modal de Importación CSV */}
      <CSVImportModal
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
        onSuccess={fetchItems}
      />
    </div>
  );
}
