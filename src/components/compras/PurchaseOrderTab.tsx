'use client';

import { useState, useEffect } from 'react';
import { Entity } from '@/lib/api/entities';
import { 
  createDocumentAction, 
  updateDocumentStatusAction, 
  receivePurchaseOrderAction 
} from '@/app/actions/documents';
import { useActionActor } from '@/hooks/useActionActor';
import { useToast } from '@/components/core/ToastProvider';
import { 
  ShoppingCart, 
  Plus, 
  AlertCircle, 
  CheckCircle2, 
  PackageCheck, 
  Eye, 
  X, 
  ShieldCheck, 
  FileText, 
  Ban,
  Package,
  Layers,
  ChevronRight,
  Info,
  MessageCircle,
  Search
} from 'lucide-react';
import { logExternalWhatsAppMessageAction } from '@/app/actions/whatsapp';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface PurchaseOrderTabProps {
  purchaseOrders: any[];
  suppliers: Entity[];
  catalogItems: any[];
  tenantId: string;
  onRefresh: () => void;
  initialItem?: string | null;
  onClearInitialItem?: () => void;
  isInventoryEnabled?: boolean;
  isCRMEnabled?: boolean;
}

export function PurchaseOrderTab({
  purchaseOrders,
  suppliers,
  catalogItems,
  tenantId,
  onRefresh,
  initialItem,
  onClearInitialItem,
  isInventoryEnabled = true,
  isCRMEnabled = true,
}: PurchaseOrderTabProps) {
  const actor = useActionActor();
  const { toast } = useToast();

  // Estados de modales
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPoForView, setSelectedPoForView] = useState<any | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  // Formulario Nueva Orden
  const [supplierMode, setSupplierMode] = useState<'select' | 'manual'>('select');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [manualSupplierName, setManualSupplierName] = useState('');
  const [poNotes, setPoNotes] = useState('');

  // Tipo de línea: 'inventory' o 'custom'
  const [lineType, setLineType] = useState<'inventory' | 'custom'>(isInventoryEnabled && catalogItems.length > 0 ? 'inventory' : 'custom');
  
  // Input para producto de inventario
  const [selectedItemId, setSelectedItemId] = useState('');
  const [itemQty, setItemQty] = useState(1);
  const [itemCost, setItemCost] = useState(0);

  // Input para concepto libre (anti-fastidio / compras sin inventario)
  const [customConcept, setCustomConcept] = useState('');
  const [customQty, setCustomQty] = useState(1);
  const [customCost, setCustomCost] = useState(0);

  // Líneas agregadas a la orden
  const [poLines, setPoLines] = useState<Array<{
    item_id?: string;
    description: string;
    quantity: number;
    unit_price: number;
  }>>([]);

  // Automatizaciones inmediatas en emisión
  const [autoReceiveStock, setAutoReceiveStock] = useState(false);
  const [autoMarkPaid, setAutoMarkPaid] = useState(false);
  const [paymentChannel, setPaymentChannel] = useState<'cash_usd' | 'bank_transfer' | 'zelle' | 'binance'>('cash_usd');
  const [poSearch, setPoSearch] = useState('');
  const [poStatusFilter, setPoStatusFilter] = useState<'all' | 'in_transit' | 'unpaid' | 'completed' | 'annulled'>('all');

  // Helper para evaluar el estado dual de entrega y pago
  const getPoStatusFlags = (po: any) => {
    const isReceived = po?.status === 'received' || po?.status === 'completed' || po?.metadata?.delivery_status === 'received';
    const isPaid = po?.status === 'paid' || po?.status === 'completed' || po?.metadata?.payment_status === 'paid';
    const isAnnulled = po?.status === 'annulled' || po?.status === 'voided';
    return { isReceived, isPaid, isAnnulled };
  };

  const renderPoStatusBadge = (po: any) => {
    const { isReceived, isPaid, isAnnulled } = getPoStatusFlags(po);
    if (isAnnulled) return <StatusBadge tone="danger">Anulada</StatusBadge>;
    if (isReceived && isPaid) {
      return (
        <StatusBadge tone="success" icon={<CheckCircle2 size={11} />}>
          Completada (Recibida y Pagada)
        </StatusBadge>
      );
    }
    if (isReceived && !isPaid) return <StatusBadge tone="warning">Recibida · Por Pagar</StatusBadge>;
    if (!isReceived && isPaid) return <StatusBadge tone="primary">Pagada · En Tránsito</StatusBadge>;
    return <StatusBadge tone="neutral">En Tránsito · Por Pagar</StatusBadge>;
  };

  const filteredPOs = purchaseOrders.filter((po) => {
    const { isReceived, isPaid, isAnnulled } = getPoStatusFlags(po);
    if (poStatusFilter === 'annulled' && !isAnnulled) return false;
    if (poStatusFilter === 'completed' && (!isReceived || !isPaid || isAnnulled)) return false;
    if (poStatusFilter === 'in_transit' && (isReceived || isAnnulled)) return false;
    if (poStatusFilter === 'unpaid' && (isPaid || isAnnulled)) return false;
    const q = poSearch.toLowerCase().trim();
    if (!q) return true;
    const supplier = (po.entity?.name || po.metadata?.supplier_name || '').toLowerCase();
    return (
      String(po.document_number || '').toLowerCase().includes(q) ||
      supplier.includes(q)
    );
  });

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedItemId('');
    setItemQty(1);
    setItemCost(0);
    setCustomConcept('');
    setCustomQty(1);
    setCustomCost(0);
    setPoLines([]);
    setPoNotes('');
    setAutoReceiveStock(false);
    setAutoMarkPaid(false);
    if (onClearInitialItem) {
      onClearInitialItem();
    }
  };

  // Referencia para no re-abrir en bucle cuando el usuario cierra la ventana
  const lastInitialItemRef = useState<string | null>(null);

  // Si se pasa un ítem inicial por URL (ej: /compras?item=123)
  useEffect(() => {
    if (initialItem && catalogItems.length > 0 && initialItem !== lastInitialItemRef[0]) {
      const item = catalogItems.find((i: any) => i.id === initialItem);
      if (item) {
        lastInitialItemRef[1](initialItem);
        setIsModalOpen(true);
        setLineType('inventory');
        setSelectedItemId(initialItem);
        setItemCost(item.cost || item.base_price || 0);
      }
    }
  }, [initialItem, catalogItems, lastInitialItemRef]);

  // Si cambia la disponibilidad de inventario
  useEffect(() => {
    if (!isInventoryEnabled || catalogItems.length === 0) {
      setLineType('custom');
    }
  }, [isInventoryEnabled, catalogItems.length]);

  // Si no hay proveedores registrados o CRM está inactivo, cambiar automáticamente a manual
  useEffect(() => {
    if (!isCRMEnabled || suppliers.length === 0) {
      setSupplierMode('manual');
    }
  }, [isCRMEnabled, suppliers.length]);

  const handleAddInventoryLine = () => {
    if (!selectedItemId) return;
    const itemObj = catalogItems.find(i => i.id === selectedItemId);
    if (!itemObj) return;

    const uom = itemObj.metadata?.unit_of_measure || itemObj.metadata?.unit || 'Unidad';

    setPoLines([
      ...poLines,
      {
        item_id: itemObj.id,
        description: `${itemObj.name} (${uom})`,
        quantity: Math.max(1, Number(itemQty)),
        unit_price: Math.max(0, Number(itemCost || itemObj.cost || itemObj.base_price || 0)),
      },
    ]);

    setSelectedItemId('');
    setItemQty(1);
    setItemCost(0);
  };

  const handleAddCustomLine = () => {
    if (!customConcept.trim()) return;

    setPoLines([
      ...poLines,
      {
        item_id: `custom-${Date.now()}`,
        description: customConcept.trim(),
        quantity: Math.max(1, Number(customQty)),
        unit_price: Math.max(0, Number(customCost)),
      },
    ]);

    setCustomConcept('');
    setCustomQty(1);
    setCustomCost(0);
  };

  const handleRemoveLine = (idx: number) => {
    setPoLines(poLines.filter((_, i) => i !== idx));
  };

  const calculateTotal = () => {
    return poLines.reduce((acc, line) => acc + (line.quantity * line.unit_price), 0);
  };

  const handleCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;

    const activeLines = [...poLines];

    // Si el usuario llenó los inputs pero olvidó presionar "Agregar línea", agregarla al vuelo
    if (lineType === 'inventory' && selectedItemId) {
      const itemObj = catalogItems.find(i => i.id === selectedItemId);
      if (itemObj) {
        const uom = itemObj.metadata?.unit_of_measure || itemObj.metadata?.unit || 'Unidad';
        activeLines.push({
          item_id: itemObj.id,
          description: `${itemObj.name} (${uom})`,
          quantity: Math.max(1, Number(itemQty)),
          unit_price: Math.max(0, Number(itemCost || itemObj.cost || itemObj.base_price || 0)),
        });
      }
    } else if (lineType === 'custom' && customConcept.trim()) {
      activeLines.push({
        item_id: `custom-${Date.now()}`,
        description: customConcept.trim(),
        quantity: Math.max(1, Number(customQty)),
        unit_price: Math.max(0, Number(customCost)),
      });
    }

    if (activeLines.length === 0) {
      toast({ 
        variant: 'error', 
        title: 'Sin Productos ni Conceptos', 
        description: 'Agrega al menos un artículo o concepto de compra.' 
      });
      return;
    }

    const supplierName = supplierMode === 'manual' 
      ? (manualSupplierName.trim() || 'Proveedor Ocasional')
      : (suppliers.find(s => s.id === selectedSupplierId)?.name || 'Proveedor General');

    try {
      setIsSubmitting(true);
      const res = await createDocumentAction(
        {
          type: 'purchase_order',
          status: 'in_progress',
          entity_id: supplierMode === 'select' ? (selectedSupplierId || null) : null,
          notes: poNotes || null,
          metadata: {
            supplier_name: supplierName,
            is_manual_supplier: supplierMode === 'manual',
            payment_channel: autoMarkPaid ? paymentChannel : undefined,
          },
          lines: activeLines.map(l => ({
            item_id: l.item_id,
            description: l.description,
            quantity: l.quantity,
            unit_price: l.unit_price,
            tax_amount: 0,
          })),
        },
        tenantId,
        actor
      );

      if (res.success && res.document?.id) {
        let successDesc = `Orden ${res.document?.document_number || ''} registrada a nombre de ${supplierName}.`;

        // Ingreso directo a stock si el usuario marcó la opción
        if (autoReceiveStock) {
          try {
            const recRes = await receivePurchaseOrderAction(res.document.id, tenantId, actor);
            if (recRes.success) {
              successDesc += ' Existencias ingresadas a inventario.';
            }
          } catch (rErr) {
            console.warn('Error al auto-recibir orden:', rErr);
          }
        }

        // Marcado directo como pagada si fue compra al contado
        if (autoMarkPaid) {
          try {
            const payRes = await updateDocumentStatusAction(res.document.id, 'paid', tenantId, actor);
            if (payRes.success) {
              successDesc += ' Marcada como pagada.';
            }
          } catch (pErr) {
            console.warn('Error al auto-pagar orden:', pErr);
          }
        }

        toast({ 
          variant: 'success', 
          title: 'Orden de Compra Procesada', 
          description: successDesc 
        });
        handleCloseModal();
        onRefresh();
      } else {
        toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo crear la orden de compra.' });
      }
    } catch (err: unknown) {
      toast({ variant: 'error', title: 'Error de servidor', description: (err as Error).message });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Acción: Recibir Mercancía (Incrementa stock atómicamente)
  const handleReceiveOrder = async (po: any) => {
    if (!actor || !po?.id) return;
    try {
      setIsProcessingAction(true);
      const res = await receivePurchaseOrderAction(po.id, tenantId, actor);
      if (res.success) {
        toast({
          variant: 'success',
          title: 'Mercancía Recibida',
          description: `Se confirmó la recepción de ${po.document_number}. Las existencias en inventario fueron actualizadas.`,
        });
        setSelectedPoForView((prev: any) => prev ? {
          ...prev,
          status: res.document?.status || (prev.status === 'paid' ? 'completed' : 'received'),
          metadata: {
            ...(prev.metadata || {}),
            delivery_status: 'received',
            received_at: new Date().toISOString(),
          }
        } : null);
        onRefresh();
      } else {
        toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo recibir la mercancía.' });
      }
    } catch (err: unknown) {
      toast({ variant: 'error', title: 'Error', description: (err as Error).message });
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Acción: Marcar como Pagada
  const handleMarkAsPaid = async (po: any) => {
    if (!actor || !po?.id) return;
    try {
      setIsProcessingAction(true);
      const res = await updateDocumentStatusAction(po.id, 'paid', tenantId, actor);
      if (res.success) {
        toast({
          variant: 'success',
          title: 'Orden Pagada',
          description: `La orden ${po.document_number} ha sido marcada como pagada.`,
        });
        setSelectedPoForView((prev: any) => prev ? {
          ...prev,
          status: res.document?.status || (prev.status === 'received' ? 'completed' : 'paid'),
          metadata: {
            ...(prev.metadata || {}),
            payment_status: 'paid',
            paid_at: new Date().toISOString(),
          }
        } : null);
        onRefresh();
      } else {
        toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo actualizar el pago.' });
      }
    } catch (err: unknown) {
      toast({ variant: 'error', title: 'Error', description: (err as Error).message });
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Acción: Anular Orden
  const handleAnnulOrder = async (po: any) => {
    if (!actor || !po?.id) return;
    try {
      setIsProcessingAction(true);
      const res = await updateDocumentStatusAction(po.id, 'annulled', tenantId, actor);
      if (res.success) {
        toast({
          variant: 'success',
          title: 'Orden Anulada',
          description: `La orden ${po.document_number} ha sido cancelada.`,
        });
        setSelectedPoForView(null);
        onRefresh();
      } else {
        toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo anular la orden.' });
      }
    } catch (err: unknown) {
      toast({ variant: 'error', title: 'Error', description: (err as Error).message });
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Acción: Compartir Orden de Compra por WhatsApp
  const handleSendPoWhatsApp = (po: any) => {
    const supplierPhone = po.entity?.phone || po.metadata?.supplier_phone || '';
    const cleanPhone = supplierPhone.replace(/[^0-9]/g, '');
    const supplierName = po.entity?.name || po.metadata?.supplier_name || 'Proveedor';

    const linesText = (po.lines || [])
      .map((l: any) => `- ${l.description}: ${l.quantity}x a $${Number(l.unit_price || 0).toFixed(2)} ($${(Number(l.quantity || 1) * Number(l.unit_price || 0)).toFixed(2)})`)
      .join('\n');

    const message = `*ORDEN DE COMPRA: ${po.document_number}*\n` +
      `Estimado/a ${supplierName},\n` +
      `Le compartimos la orden de compra emitida:\n\n` +
      `${linesText || '- Total global acordado'}\n\n` +
      `*TOTAL: $${Number(po.total_amount || 0).toFixed(2)} USD*\n` +
      (po.notes ? `*Observaciones:* ${po.notes}\n\n` : '\n') +
      `Por favor confirme recepción y tiempo estimado de entrega. ¡Muchas gracias!`;

    if (cleanPhone) {
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`, '_blank');
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
    }

    if (actor && tenantId) {
      logExternalWhatsAppMessageAction(
        {
          phone: cleanPhone || '580000000000',
          client_name: supplierName,
          client_id: po.entity_id || undefined,
          text: message,
          module_source: 'compras',
          metadata: {
            po_id: po.id,
            document_number: po.document_number,
            total_amount: po.total_amount,
          },
        },
        tenantId,
        actor
      ).catch((err) => console.warn('[WhatsApp Compras Log Warning]:', err));
    }

    toast({ variant: 'success', title: 'WhatsApp Preparado', description: 'Abriendo WhatsApp con la orden de compra.' });
  };

  return (
    <div className="space-y-6">
      {/* Sub-header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <ShoppingCart size={20} className="text-orange-500" />
            Órdenes de Compra ({filteredPOs.length})
          </h2>
          <p className="text-xs text-muted-foreground font-medium mt-0.5">
            Registro de compromisos de compra, recepción de existencias y egresos operativos
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="btn-base btn-primary text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Plus size={16} />
          Nueva Orden de Compra
        </button>
      </div>

      {/* Filtros y búsqueda de Órdenes */}
      {purchaseOrders.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={poSearch}
              onChange={(e) => setPoSearch(e.target.value)}
              placeholder="Buscar por N° orden o proveedor..."
              className="w-full min-h-[42px] bg-card border border-border rounded-xl pl-10 pr-4 py-2 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
            {[
              { id: 'all', label: 'Todas' },
              { id: 'in_transit', label: 'En Tránsito' },
              { id: 'unpaid', label: 'Por Pagar' },
              { id: 'completed', label: 'Completadas' },
              { id: 'annulled', label: 'Anuladas' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPoStatusFilter(f.id as any)}
                className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap border transition-all ${
                  poStatusFilter === f.id
                    ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                    : 'bg-card text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Grid / Feed de Órdenes Interactivo */}
      {filteredPOs.length === 0 ? (
        <div className="text-center py-14 bg-card border border-dashed border-border rounded-3xl space-y-3 px-4">
          <ShoppingCart size={36} className="mx-auto text-muted-foreground opacity-50" />
          <p className="text-sm font-bold text-foreground">
            {poSearch || poStatusFilter !== 'all' ? 'Sin órdenes para ese filtro' : 'No hay órdenes de compra registradas'}
          </p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {poSearch || poStatusFilter !== 'all'
              ? 'Prueba ajustando el término de búsqueda o selecciona Todas.'
              : 'Emite órdenes a tus proveedores o registra compras de insumos para reabastecer inventario o registrar gastos.'}
          </p>
          <button
            onClick={() => {
              if (poSearch || poStatusFilter !== 'all') {
                setPoSearch('');
                setPoStatusFilter('all');
              } else {
                setIsModalOpen(true);
              }
            }}
            className="btn-base btn-secondary btn-sm inline-flex items-center gap-2 mt-2"
          >
            {poSearch || poStatusFilter !== 'all' ? 'Limpiar Filtros' : <><Plus size={14} /> Registrar Primera Compra</>}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPOs.map((po) => {
            const supplierDisplayName = po.entity?.name || po.metadata?.supplier_name || 'Proveedor General';
            const linesCount = Array.isArray(po.lines) ? po.lines.length : 0;
            const { isReceived, isPaid, isAnnulled } = getPoStatusFlags(po);

            return (
              <div
                key={po.id}
                onClick={() => setSelectedPoForView(po)}
                className="bg-card hover:bg-slate-50 dark:hover:bg-slate-900/60 border border-border hover:border-orange-500/40 rounded-2xl p-5 shadow-xs transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
              >
                <div className="flex items-center gap-4">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center font-black text-xs shrink-0 transition-transform group-hover:scale-105 ${
                    isAnnulled
                      ? 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20'
                      : isReceived && isPaid
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                      : isReceived 
                      ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20'
                      : isPaid
                      ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                      : 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20'
                  }`}>
                    {isReceived ? <PackageCheck size={20} /> : <ShoppingCart size={20} />}
                  </div>

                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-foreground text-sm tracking-tight">{po.document_number}</span>
                      
                      {/* Estado Dual Coherente */}
                      {renderPoStatusBadge(po)}

                      {/* Badge 3-Way Match */}
                      {po.metadata?.three_way_match && (
                        <StatusBadge tone="success" icon={<ShieldCheck size={11} />}>
                          3-Way Conciliado
                        </StatusBadge>
                      )}
                    </div>

                    <p className="text-xs text-slate-500 mt-1">
                      Proveedor: <span className="font-bold text-foreground">{supplierDisplayName}</span>
                      {linesCount > 0 && (
                        <span className="ml-2 text-slate-400">· {linesCount} {linesCount === 1 ? 'artículo' : 'artículos'}</span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-5 border-t sm:border-t-0 pt-2 sm:pt-0 border-border/50">
                  <div className="text-left sm:text-right">
                    <p className="text-lg font-black text-foreground">${Number(po.total_amount || 0).toFixed(2)}</p>
                    <span className="text-[11px] text-slate-400 block font-mono">
                      {new Date(po.issue_date || po.created_at).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="text-slate-400 group-hover:text-primary transition-colors">
                    <ChevronRight size={18} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal 1: Asistente Anti-Fastidio de Creación de Orden */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-3xl p-6 w-full max-w-xl shadow-2xl animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
              <div>
                <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                  <ShoppingCart size={18} className="text-orange-500" />
                  Emitir Orden de Compra (PO)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registra compras de inventario o gastos operativos con proveedor opcional
                </p>
              </div>
              <button 
                type="button" 
                onClick={handleCloseModal}
                className="text-slate-400 hover:text-foreground p-1 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreatePO} className="space-y-5">
              {/* Sección Proveedor Anti-Fricción */}
              <div className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-2xl border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    🏢 Proveedor
                  </label>
                  {isCRMEnabled && suppliers.length > 0 && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSupplierMode('select')}
                        className={`px-2 py-0.5 rounded-md font-bold transition-all ${
                          supplierMode === 'select'
                            ? 'bg-primary text-primary-foreground'
                            : 'text-slate-400 hover:text-foreground'
                        }`}
                      >
                        Registrado ({suppliers.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSupplierMode('manual')}
                        className={`px-2 py-0.5 rounded-md font-bold transition-all ${
                          supplierMode === 'manual'
                            ? 'bg-primary text-primary-foreground'
                            : 'text-slate-400 hover:text-foreground'
                        }`}
                      >
                        Rápido / Ocasional
                      </button>
                    </div>
                  )}
                </div>

                {supplierMode === 'select' && suppliers.length > 0 ? (
                  <select
                    value={selectedSupplierId}
                    onChange={(e) => setSelectedSupplierId(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">-- Seleccionar Proveedor de la lista --</option>
                    {suppliers.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.tax_id || 'Sin RIF'})</option>
                    ))}
                  </select>
                ) : (
                  <div>
                    <input
                      type="text"
                      value={manualSupplierName}
                      onChange={(e) => setManualSupplierName(e.target.value)}
                      placeholder="Nombre del proveedor o tienda (ej: Don Pedro, Ferretería Central...)"
                      className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-primary/20"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      Si lo dejas en blanco, se registrará automáticamente como &quot;Proveedor General&quot;.
                    </p>
                  </div>
                )}
              </div>

              {/* Selector de Modo de Línea: Inventario vs Concepto Libre */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-foreground">Artículos o Conceptos a Comprar</h4>
                  {isInventoryEnabled && catalogItems.length > 0 && (
                    <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setLineType('inventory')}
                        className={`px-2.5 py-1 rounded-md transition-all flex items-center gap-1 ${
                          lineType === 'inventory'
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-slate-400 hover:text-foreground'
                        }`}
                      >
                        <Package size={12} /> Del Inventario
                      </button>
                      <button
                        type="button"
                        onClick={() => setLineType('custom')}
                        className={`px-2.5 py-1 rounded-md transition-all flex items-center gap-1 ${
                          lineType === 'custom'
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-slate-400 hover:text-foreground'
                        }`}
                      >
                        <Layers size={12} /> Concepto Libre / Gasto
                      </button>
                    </div>
                  )}
                </div>

                {/* Formulario de Línea según el tipo */}
                <div className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-2xl border border-border space-y-3">
                  {lineType === 'inventory' && isInventoryEnabled && catalogItems.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[10px] font-extrabold text-slate-500 block mb-1 uppercase tracking-wider">Producto *</label>
                        <select
                          value={selectedItemId}
                          onChange={(e) => {
                            setSelectedItemId(e.target.value);
                            const item = catalogItems.find(i => i.id === e.target.value);
                            if (item) setItemCost(item.cost || item.base_price || 0);
                          }}
                          className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-primary"
                        >
                          <option value="">-- Seleccionar --</option>
                          {catalogItems.map(i => (
                            <option key={i.id} value={i.id}>{i.name} (Stock: {i.stock ?? 0})</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-extrabold text-slate-500 block mb-1 uppercase tracking-wider">Cantidad</label>
                        <input
                          type="number"
                          min="1"
                          value={itemQty}
                          onChange={(e) => setItemQty(Number(e.target.value))}
                          placeholder="Cant."
                          className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-primary font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-extrabold text-slate-500 block mb-1 uppercase tracking-wider">Costo U. (USD)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={itemCost}
                          onChange={(e) => setItemCost(Number(e.target.value))}
                          placeholder="Costo U."
                          className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-primary font-mono"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-1">
                        <label className="text-[10px] font-extrabold text-slate-500 block mb-1 uppercase tracking-wider">Concepto o Insumo *</label>
                        <input
                          type="text"
                          value={customConcept}
                          onChange={(e) => setCustomConcept(e.target.value)}
                          placeholder="Ej: Resmas de papel, Tóner, Café..."
                          className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-primary"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-extrabold text-slate-500 block mb-1 uppercase tracking-wider">Cantidad</label>
                        <input
                          type="number"
                          min="1"
                          value={customQty}
                          onChange={(e) => setCustomQty(Number(e.target.value))}
                          placeholder="Cant."
                          className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-primary font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-extrabold text-slate-500 block mb-1 uppercase tracking-wider">Costo Total U. (USD)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={customCost}
                          onChange={(e) => setCustomCost(Number(e.target.value))}
                          placeholder="Monto"
                          className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-primary font-mono"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={lineType === 'inventory' ? handleAddInventoryLine : handleAddCustomLine}
                    className="w-full bg-slate-200 dark:bg-slate-800 hover:bg-primary hover:text-white text-slate-700 dark:text-slate-300 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    + Agregar a la Orden
                  </button>
                </div>
              </div>

              {/* Tabla de Líneas Agregadas */}
              {poLines.length > 0 && (
                <div className="border border-border rounded-2xl overflow-x-auto">
                  <table className="w-full text-xs text-left min-w-[550px]">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold">
                      <tr>
                        <th className="p-3">Descripción</th>
                        <th className="p-3 text-center">Cant.</th>
                        <th className="p-3 text-right">Costo U.</th>
                        <th className="p-3 text-right">Total</th>
                        <th className="p-3"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {poLines.map((line, idx) => (
                        <tr key={idx}>
                          <td className="p-3 font-semibold text-foreground">{line.description}</td>
                          <td className="p-3 text-center font-mono">{line.quantity}</td>
                          <td className="p-3 text-right font-mono">${line.unit_price.toFixed(2)}</td>
                          <td className="p-3 text-right font-bold font-mono">${(line.quantity * line.unit_price).toFixed(2)}</td>
                          <td className="p-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(idx)}
                              className="text-red-500 hover:text-red-700 font-bold p-1 cursor-pointer"
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  
                  <div className="bg-slate-50 dark:bg-slate-900 p-3 text-right font-black text-sm border-t border-border">
                    Total Orden: ${calculateTotal().toFixed(2)} USD
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">Notas / Observaciones (Opcional)</label>
                <textarea
                  rows={2}
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Condiciones de pago, observaciones, plazo de entrega..."
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-primary/20"
                />
              </div>

              {/* Opciones Inmediatas de Flujo */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-border space-y-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Flujo Directo (Opcional)</span>
                <label className="flex items-center gap-2.5 text-xs text-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoReceiveStock}
                    onChange={(e) => setAutoReceiveStock(e.target.checked)}
                    className="rounded border-border text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                  />
                  <span>
                    <strong>Ingreso directo a inventario:</strong> Recibir mercancía e incrementar existencias inmediatamente al emitir.
                  </span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoMarkPaid}
                    onChange={(e) => setAutoMarkPaid(e.target.checked)}
                    className="rounded border-border text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                  />
                  <span>
                    <strong>Compra al contado:</strong> Marcar como pagada de inmediato.
                  </span>
                </label>
                {autoMarkPaid && (
                  <div className="pt-2 pl-6">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                      Canal de Desembolso
                    </label>
                    <select
                      value={paymentChannel}
                      onChange={(e) => setPaymentChannel(e.target.value as any)}
                      className="w-full sm:w-64 min-h-[38px] bg-background border border-border rounded-xl px-3 py-1.5 text-xs font-semibold text-foreground"
                    >
                      <option value="cash_usd">Caja / Gaveta Efectivo ($)</option>
                      <option value="bank_transfer">Banco / Transferencia</option>
                      <option value="zelle">Zelle ($)</option>
                      <option value="binance">Binance Pay (USDT)</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-foreground cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || (poLines.length === 0 && !selectedItemId && !customConcept.trim())}
                  className="bg-primary text-primary-foreground px-5 py-2 rounded-xl text-xs font-bold btn-haptic disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Emitiendo...' : 'Emitir Orden de Compra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Inspección y Detalle de la Orden de Compra */}
      {selectedPoForView && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-3xl p-6 w-full max-w-xl shadow-2xl animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <span className="font-mono text-xs font-bold text-slate-400">Orden de Compra</span>
                <h3 className="text-xl font-black text-foreground">{selectedPoForView.document_number}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPoForView(null)}
                className="text-slate-400 hover:text-foreground p-1 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>

            {/* Cabecera de Datos */}
            <div className="grid grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-900/60 p-4 rounded-2xl border border-border text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] font-bold uppercase tracking-wider">Proveedor</span>
                <span className="font-bold text-foreground text-sm">
                  {selectedPoForView.entity?.name || selectedPoForView.metadata?.supplier_name || 'Proveedor General'}
                </span>
                {selectedPoForView.entity?.tax_id && (
                  <span className="text-slate-500 block text-[11px] font-mono mt-0.5">
                    RIF: {selectedPoForView.entity.tax_id}
                  </span>
                )}
              </div>

              <div>
                <span className="text-slate-400 block text-[10px] font-bold uppercase tracking-wider">Estado</span>
                <div className="flex items-center gap-1.5 flex-wrap mt-1">
                  {renderPoStatusBadge(selectedPoForView)}
                </div>
              </div>

              <div>
                <span className="text-slate-400 block text-[10px] font-bold uppercase tracking-wider">Fecha de Emisión</span>
                <span className="font-mono text-slate-600 dark:text-slate-300">
                  {new Date(selectedPoForView.issue_date || selectedPoForView.created_at).toLocaleDateString()}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block text-[10px] font-bold uppercase tracking-wider">Monto Total</span>
                <span className="font-black text-foreground text-base">
                  ${Number(selectedPoForView.total_amount || 0).toFixed(2)} USD
                </span>
              </div>
            </div>

            {/* Banner 3-Way Match si existe */}
            {selectedPoForView.metadata?.three_way_match && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex items-center gap-3 text-xs text-emerald-700 dark:text-emerald-300">
                <ShieldCheck size={20} className="shrink-0" />
                <div>
                  <p className="font-bold">Conciliada con Éxito (3-Way Match)</p>
                  <p className="text-[11px] opacity-90">
                    Factura N° {selectedPoForView.metadata.three_way_match.supplier_bill_number} · Recibido: ${selectedPoForView.metadata.three_way_match.goods_receipt_amount}
                  </p>
                </div>
              </div>
            )}

            {/* Tabla de Artículos de la Orden */}
            <div>
              <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
                <FileText size={14} className="text-slate-400" />
                Desglose de Líneas de la Orden
              </h4>

              {Array.isArray(selectedPoForView.lines) && selectedPoForView.lines.length > 0 ? (
                <div className="border border-border rounded-2xl overflow-x-auto">
                  <table className="w-full text-xs text-left min-w-[550px]">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold">
                      <tr>
                        <th className="p-3">Descripción</th>
                        <th className="p-3 text-center">Cant.</th>
                        <th className="p-3 text-right">Costo U.</th>
                        <th className="p-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {selectedPoForView.lines.map((l: any, i: number) => (
                        <tr key={i}>
                          <td className="p-3 font-semibold text-foreground">{l.description}</td>
                          <td className="p-3 text-center font-mono">{l.quantity}</td>
                          <td className="p-3 text-right font-mono">${Number(l.unit_price || 0).toFixed(2)}</td>
                          <td className="p-3 text-right font-bold font-mono">
                            ${(Number(l.quantity || 1) * Number(l.unit_price || 0)).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-4 bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-dashed border-border text-center text-xs text-slate-400">
                  Total global registrado: ${Number(selectedPoForView.total_amount || 0).toFixed(2)} USD
                </div>
              )}
            </div>

            {/* Notas si existen */}
            {selectedPoForView.notes && (
              <div className="text-xs text-slate-500 bg-slate-50 dark:bg-slate-900/40 p-3 rounded-xl border border-border">
                <span className="font-bold block text-foreground mb-0.5">Observaciones:</span>
                {selectedPoForView.notes}
              </div>
            )}

            {/* Barra de Acciones de Ciclo de Vida */}
            <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedPoForView(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-foreground cursor-pointer"
              >
                Cerrar
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Botón WhatsApp a Proveedor */}
                <button
                  type="button"
                  onClick={() => handleSendPoWhatsApp(selectedPoForView)}
                  className="bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Enviar orden al proveedor por WhatsApp"
                >
                  <MessageCircle size={15} />
                  <span>WhatsApp</span>
                </button>

                {/* Botón Recibir Mercancía (si no fue recibida aún) */}
                {!getPoStatusFlags(selectedPoForView).isReceived && !getPoStatusFlags(selectedPoForView).isAnnulled ? (
                  <button
                    type="button"
                    disabled={isProcessingAction}
                    onClick={() => handleReceiveOrder(selectedPoForView)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <PackageCheck size={15} />
                    {isProcessingAction ? 'Recibiendo...' : 'Recibir Mercancía'}
                  </button>
                ) : getPoStatusFlags(selectedPoForView).isReceived ? (
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/20 flex items-center gap-1.5">
                    <CheckCircle2 size={14} /> Mercancía Recibida
                  </span>
                ) : null}

                {/* Botón Marcar como Pagada */}
                {!getPoStatusFlags(selectedPoForView).isPaid && !getPoStatusFlags(selectedPoForView).isAnnulled ? (
                  <button
                    type="button"
                    disabled={isProcessingAction}
                    onClick={() => handleMarkAsPaid(selectedPoForView)}
                    className="btn-base btn-secondary btn-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} className="text-blue-500" />
                    Marcar como Pagada
                  </button>
                ) : getPoStatusFlags(selectedPoForView).isPaid ? (
                  <span className="text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 px-3 py-1.5 rounded-xl border border-blue-500/20 flex items-center gap-1.5">
                    <CheckCircle2 size={14} /> Orden Pagada
                  </span>
                ) : null}

                {/* Botón Anular */}
                {!getPoStatusFlags(selectedPoForView).isAnnulled && !getPoStatusFlags(selectedPoForView).isReceived && !getPoStatusFlags(selectedPoForView).isPaid && (
                  <button
                    type="button"
                    disabled={isProcessingAction}
                    onClick={() => handleAnnulOrder(selectedPoForView)}
                    className="text-red-500 hover:bg-red-500/10 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                  >
                    Anular
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
