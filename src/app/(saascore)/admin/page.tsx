'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import { 
  Shield, 
  Ban, 
  CheckCircle2, 
  CreditCard, 
  Trash2, 
  Plus, 
  X, 
  Search, 
  LogIn, 
  Users, 
  SlidersHorizontal, 
  ToggleLeft, 
  ToggleRight, 
  Save,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Sparkles,
  Building2,
  UserPlus,
  KeyRound,
  Settings2,
  ExternalLink
} from 'lucide-react';
import { 
  getAllTenants, 
  toggleTenantStatus, 
  deleteTenantAdminAction, 
  createTenantAdminAction,
  updateTenantAdminAction 
} from '@/app/actions/tenant';
import { useToast } from '@/components/core/ToastProvider';
import { EmptyState } from '@/components/core/EmptyState';
import { useERPStore } from '@/store/useERPStore';
import { useActionActor } from '@/hooks/useActionActor';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { getActiveEnvironmentInfo } from '@/lib/supabaseConfig';

const ALL_SYSTEM_MODULES = [
  // Comercial & Finanzas
  { id: 'caja', name: 'Caja POS', category: 'comercial', desc: 'Ventas, facturación y cobros rápidos' },
  { id: 'clientes', name: 'Clientes CRM', category: 'comercial', desc: 'Ficha de clientes y control de saldos' },
  { id: 'inventario', name: 'Inventario de Mercancía', category: 'comercial', desc: 'Stock, almacenes y recetas BOM' },
  { id: 'compras', name: 'Compras & Proveedores', category: 'comercial', desc: 'Órdenes de compra y cuentas por pagar' },
  { id: 'contabilidad', name: 'Contabilidad NIIF', category: 'comercial', desc: 'Asientos contables, libro mayor y balances' },
  { id: 'estadisticas', name: 'Reportes & Estadísticas', category: 'comercial', desc: 'Métricas financieras y analítica de ventas' },
  { id: 'suscripciones', name: 'Suscripciones & Membresías', category: 'comercial', desc: 'Planes recurrentes, academias, cortes y cobros' },
  // Operaciones & CRM
  { id: 'produccion', name: 'Producción & Recetas (MRP)', category: 'operaciones', desc: 'Fórmulas, escandallos y transformación de stock' },
  { id: 'calendario', name: 'Citas & Reservas', category: 'operaciones', desc: 'Agenda de turnos y sincronización de citas' },
  { id: 'whatsapp', name: 'WhatsApp CRM', category: 'operaciones', desc: 'Mensajería integrada y recordatorios' },
  { id: 'kanban', name: 'Órdenes de Trabajo', category: 'operaciones', desc: 'Flujos operativos y tracking de servicios' },
  { id: 'equipo', name: 'Personal & Nómina', category: 'operaciones', desc: 'Empleados, comisiones y control de roles' },
  { id: 'franquicias', name: 'Franquicias & Sedes', category: 'operaciones', desc: 'Gestión multisede y consolidación' },
  // Salud & Especialidades Médicas
  { id: 'odontologia', name: 'Odontología Especializada', category: 'salud', desc: 'Odontograma interactivo y sillón dental' },
  { id: 'cardiologia', name: 'Cardiología & Cardiovascular', category: 'salud', desc: 'Electrocardiograma, MAPA, Holter de arritmias y ecocardiograma' },
  { id: 'ginecologia', name: 'Ginecología & Obstetricia', category: 'salud', desc: 'Fórmula obstétrica G-P-C-A, FUM, gestograma, citología Bethesda y control prenatal' },
  { id: 'clinica', name: 'Clínica Médica (Base)', category: 'salud', desc: 'Estación médica, SOAP y récipe digital' },
  { id: 'med_general', name: 'Medicina General e Interna', category: 'salud', desc: 'Examen físico, triaje y PAM cardiovascular' },
  { id: 'med_pediatria', name: 'Pediatría y Puericultura', category: 'salud', desc: 'Dosis por kg, vacunas y curvas de crecimiento' },
  { id: 'med_dermatologia', name: 'Dermatología y Estética', category: 'salud', desc: 'Mapa anatómico, Fitzpatrick y procedimientos' },
  { id: 'med_traumatologia', name: 'Traumatología y Fisioterapia', category: 'salud', desc: 'Goniometría, EVA y paquetes de rehabilitación' },
  { id: 'med_oftalmologia', name: 'Oftalmología y Optometría', category: 'salud', desc: 'Refracción OD/OI, tonometría y fondo de ojo' },
  // Servicios & Sistema
  { id: 'barberia', name: 'Barbería & Estilo', category: 'servicios', desc: 'Sillón express y catálogo masculino' },
  { id: 'grooming', name: 'Grooming Canino', category: 'servicios', desc: 'Mascotas, peluquería y suplementos' },
  { id: 'integraciones', name: 'Conexiones & API', category: 'servicios', desc: 'Webhooks y pasarelas de integración externa' },
  { id: 'config', name: 'Ajustes Generales', category: 'servicios', desc: 'Configuración general de la empresa' }
];

export default function AdminTenantsPage() {
  const { session, impersonateTenant } = useERPStore();
  const actor = useActionActor();
  const router = useRouter();
  const { toast } = useToast();
  const [tenants, setTenants] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Fila expandida con profundidad operativa inline
  const [expandedTenantId, setExpandedTenantId] = useState<string | null>(null);

  // Filtros y Búsqueda
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');

  // Modal Nuevo Tenant
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantOwner, setNewTenantOwner] = useState('');
  const [newTenantPlan, setNewTenantPlan] = useState('pro');
  const [isCreating, setIsCreating] = useState(false);

  // Modal Control Rápido de Módulos
  const [selectedTenantForModules, setSelectedTenantForModules] = useState<any | null>(null);
  const [tenantActiveModules, setTenantActiveModules] = useState<string[]>([]);
  const [isSavingModules, setIsSavingModules] = useState(false);
  const [modulesCategoryFilter, setModulesCategoryFilter] = useState<'all' | 'comercial' | 'operaciones' | 'salud' | 'servicios'>('all');

  const [loadError, setLoadError] = useState<string | null>(null);
  const [envInfo, setEnvInfo] = useState<ReturnType<typeof getActiveEnvironmentInfo> | null>(null);

  useEffect(() => {
    setEnvInfo(getActiveEnvironmentInfo());
  }, []);

  const fetchTenants = async () => {
    setIsLoading(true);
    setLoadError(null);

    try {
      // 1. Obtener email y sesión desde el store, el actor o supabase.auth
      let email = session?.userEmail;
      let token = actor?.token || session?.token;

      if (!email) {
        try {
          const { data } = await supabase.auth.getSession();
          if (data.session?.user?.email) {
            email = data.session.user.email;
            token = token || data.session.access_token;
          }
        } catch {
          // ignore
        }
      }

      if (!email) {
        setLoadError('No se pudo validar tu sesión de Super Administrador.');
        setIsLoading(false);
        return;
      }

      const activeActor = actor || {
        email,
        role: 'superadmin' as const,
        token: token,
      };

      const result = await getAllTenants(activeActor);
      if (result.success && result.tenants) {
        setTenants(result.tenants);
      } else {
        setLoadError(result.error || 'No se pudieron recuperar las empresas.');
      }
    } catch (err: any) {
      console.error('[fetchTenants error]:', err);
      setLoadError(err?.message || 'Error de comunicación con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTenants();
  }, [session?.userEmail, actor?.token]);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTenantName.trim()) {
      toast({ variant: 'error', title: 'Error', description: 'El nombre de la empresa es obligatorio.' });
      return;
    }
    const activeActor = actor || { email: session!.userEmail!, role: 'superadmin' as const };
    setIsCreating(true);
    const result = await createTenantAdminAction(newTenantName.trim(), newTenantOwner.trim(), newTenantPlan, activeActor);
    if (result.success) {
      toast({ variant: 'success', title: 'Tenant Creado', description: `La empresa "${newTenantName}" ha sido registrada con éxito.` });
      setIsModalOpen(false);
      setNewTenantName('');
      setNewTenantOwner('');
      setNewTenantPlan('pro');
      fetchTenants();
    } else {
      toast({ variant: 'error', title: 'Error al crear', description: result.error });
    }
    setIsCreating(false);
  };

  const handleToggleStatus = async (id: string, currentStatus: string) => {
    if (!session?.userEmail) return;
    const newStatus = currentStatus === 'active' ? 'suspended' : 'active';
    const activeActor = actor || { email: session.userEmail, role: 'superadmin' as const };
    // Actualización optimista
    setTenants(prev => prev.map(t => t.id === id ? { ...t, status: newStatus } : t));
    
    const result = await toggleTenantStatus(id, newStatus, activeActor);
    if (!result.success) {
      toast({ variant: 'error', title: 'Error', description: result.error });
      fetchTenants(); // Revertir
    }
  };

  const handleDelete = async (id: string) => {
    if (!session?.userEmail) return;
    if (!window.confirm('¿Seguro que quieres borrar a esta empresa de Supabase por completo?')) return;

    const activeActor = actor || { email: session.userEmail, role: 'superadmin' as const };
    setTenants(prev => prev.filter(t => t.id !== id));
    const result = await deleteTenantAdminAction(id, activeActor);
    if (result.success) {
      toast({ variant: 'success', title: 'Eliminado', description: 'Empresa borrada.' });
    } else {
      toast({ variant: 'error', title: 'Error', description: result.error });
      fetchTenants(); // Revertir
    }
  };

  const handleImpersonate = (tenant: any) => {
    impersonateTenant({
      id: tenant.id,
      name: tenant.name,
      blocked: tenant.status === 'suspended',
      active_modules: tenant.active_modules,
      metadata: tenant.metadata,
    });
    toast({
      variant: 'success',
      title: 'Modo Soporte Activado',
      description: `Ingresando al ERP como "${tenant.name}".`,
    });
    router.push('/dashboard');
  };

  const handleAccessTenantModule = (tenant: any, moduleId?: string) => {
    impersonateTenant({
      id: tenant.id,
      name: tenant.name,
      blocked: tenant.status === 'suspended',
      active_modules: tenant.active_modules,
      metadata: tenant.metadata,
    });
    const getModuleRoute = (mId: string) => {
      if (mId === 'catalogo') return '/inventario';
      if (mId === 'config') return '/configuracion';
      if (mId === 'ginecologia') return '/ginecologia';
      if (mId.startsWith('med_')) return `/clinica?spec=${mId.replace('med_', '')}`;
      if (['cardiologia', 'pediatria', 'dermatologia', 'traumatologia', 'oftalmologia', 'general'].includes(mId)) {
        return `/clinica?spec=${mId}`;
      }
      return `/${mId}`;
    };
    const target = moduleId ? getModuleRoute(moduleId) : '/dashboard';
    toast({
      variant: 'success',
      title: 'Accediendo al Módulo',
      description: `Entrando a "${tenant.name}" en modo soporte (${moduleId ? moduleId.toUpperCase() : 'Dashboard'}).`,
    });
    router.push(target);
  };

  const ADMIN_ALIAS_MAP: Record<string, string> = {
    ginecologia: 'med_ginecologia',
    med_ginecologia: 'ginecologia',
    cardiologia: 'med_cardiologia',
    med_cardiologia: 'cardiologia',
    pediatria: 'med_pediatria',
    med_pediatria: 'pediatria',
    dermatologia: 'med_dermatologia',
    med_dermatologia: 'dermatologia',
    traumatologia: 'med_traumatologia',
    med_traumatologia: 'traumatologia',
    oftalmologia: 'med_oftalmologia',
    med_oftalmologia: 'oftalmologia',
  };

  const isModuleActiveInTenantState = (modId: string) => {
    const companion = ADMIN_ALIAS_MAP[modId];
    return tenantActiveModules.includes(modId) || (companion ? tenantActiveModules.includes(companion) : false);
  };

  const handleOpenModulesModal = (tenant: any) => {
    setSelectedTenantForModules(tenant);
    const rawMods = Array.isArray(tenant.active_modules)
      ? tenant.active_modules
      : ((tenant.metadata as any)?.active_modules || ALL_SYSTEM_MODULES.map(m => m.id));
    const cleaned = (Array.isArray(rawMods) ? rawMods : []).filter((m: string) => m !== 'catalogo');
    setTenantActiveModules(cleaned);
  };

  const handleToggleTenantModule = (modId: string) => {
    const companion = ADMIN_ALIAS_MAP[modId];
    const currentlyActive = isModuleActiveInTenantState(modId);

    if (currentlyActive) {
      setTenantActiveModules(tenantActiveModules.filter(m => m !== modId && m !== companion));
    } else {
      const next = [...tenantActiveModules, modId];
      if (companion && !next.includes(companion)) {
        next.push(companion);
      }
      setTenantActiveModules(Array.from(new Set(next)));
    }
  };

  const handleSelectAllTenantModules = () => {
    setTenantActiveModules(ALL_SYSTEM_MODULES.map(m => m.id));
  };

  const handleDeselectAllTenantModules = () => {
    setTenantActiveModules([]);
  };

  const handleSaveTenantModules = async () => {
    if (!selectedTenantForModules) return;
    setIsSavingModules(true);

    let email = session?.userEmail;
    let token = actor?.token || session?.token;
    if (!email) {
      try {
        const { data } = await supabase.auth.getSession();
        email = data.session?.user?.email;
        token = token || data.session?.access_token;
      } catch {}
    }
    if (!email) {
      toast({ variant: 'error', title: 'Sesión requerida', description: 'Inicia sesión nuevamente.' });
      setIsSavingModules(false);
      return;
    }
    const activeActor = actor || { email, role: 'superadmin' as const, token };

    const finalModules = tenantActiveModules;

    const result = await updateTenantAdminAction(
      selectedTenantForModules.id,
      { active_modules: finalModules },
      activeActor
    );

    if (result.success) {
      toast({
        variant: 'success',
        title: 'Módulos Guardados',
        description: `Los módulos de "${selectedTenantForModules.name}" se guardaron exitosamente.`
      });
      setTenants(prev => prev.map(t => 
        t.id === selectedTenantForModules.id 
          ? { 
              ...t, 
              active_modules: finalModules,
              metadata: { ...(t.metadata || {}), active_modules: finalModules }
            } 
          : t
      ));
      const currentStoreTenant = useERPStore.getState().currentTenant;
      if (currentStoreTenant && currentStoreTenant.id === selectedTenantForModules.id) {
        useERPStore.getState().setCurrentTenant({
          ...currentStoreTenant,
          active_modules: finalModules,
          metadata: { ...(currentStoreTenant.metadata || {}), active_modules: finalModules }
        });
      }
      setSelectedTenantForModules(null);
    } else {
      toast({
        variant: 'error',
        title: 'Error al actualizar',
        description: result.error || 'No se pudieron guardar los módulos.'
      });
    }
    setIsSavingModules(false);
  };

  const totalCount = tenants.length;
  const activeCount = tenants.filter(t => t.status === 'active').length;
  const suspendedCount = tenants.filter(t => t.status === 'suspended').length;

  const filteredTenants = tenants.filter(t => {
    const term = searchTerm.toLowerCase().trim();
    const matchesSearch = !term ||
      (t.name || '').toLowerCase().includes(term) ||
      (t.id || '').toLowerCase().includes(term);
    const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
    const matchesPlan = planFilter === 'all' || (t.subscription_plan || 'basic').toLowerCase() === planFilter.toLowerCase();
    return matchesSearch && matchesStatus && matchesPlan;
  });

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight mb-1">Gestión de Empresas (Tenants)</h1>
          <p className="text-muted-foreground text-xs sm:text-sm font-medium">Control maestro de acceso, telemetría y empresas de tu plataforma SaaS.</p>
        </div>
        <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={fetchTenants}
            disabled={isLoading}
            className="justify-center bg-card hover:bg-muted text-foreground border border-border px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 shadow-xs disabled:opacity-50 btn-haptic"
            title="Sincronizar y detectar automáticamente nuevos usuarios de Supabase"
          >
            <RefreshCw size={14} className={`text-primary shrink-0 ${isLoading ? 'animate-spin' : ''}`} />
            <span className="truncate">Sync</span>
          </button>
          <Link
            href="/admin/users"
            className="justify-center bg-card hover:bg-muted text-foreground border border-border px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 shadow-xs btn-haptic"
          >
            <Users size={15} className="text-primary shrink-0" /> 
            <span className="truncate">Usuarios</span>
          </Link>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="justify-center bg-primary hover:bg-primary/90 text-primary-foreground px-3 py-2 sm:px-5 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 shadow-xs btn-haptic truncate"
          >
            <Shield size={15} className="shrink-0" /> 
            <span className="truncate">+ Empresa</span>
          </button>
        </div>
      </div>

      {/* Barra de Búsqueda y Filtros Rápidos */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-card p-3 sm:p-4 rounded-2xl border border-border shadow-xs">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar por nombre o ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-background border border-border rounded-xl pl-10 pr-4 py-2.5 text-xs sm:text-sm text-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none placeholder:text-muted-foreground transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-hidden">
          <div className="flex-1 md:flex-none flex bg-muted/60 p-1 rounded-xl border border-border overflow-x-auto no-scrollbar">
            <button
              onClick={() => setStatusFilter('all')}
              className={`flex-1 md:flex-none px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap text-center ${
                statusFilter === 'all'
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Todos ({totalCount})
            </button>
            <button
              onClick={() => setStatusFilter('active')}
              className={`flex-1 md:flex-none px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap text-center ${
                statusFilter === 'active'
                  ? 'bg-emerald-500 text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Activos ({activeCount})
            </button>
            <button
              onClick={() => setStatusFilter('suspended')}
              className={`flex-1 md:flex-none px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap text-center ${
                statusFilter === 'suspended'
                  ? 'bg-rose-500 text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Suspendidos ({suspendedCount})
            </button>
          </div>

          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="bg-card border border-border rounded-xl px-2.5 sm:px-3 py-2 text-xs text-foreground font-bold outline-none focus:border-primary shrink-0 shadow-xs"
          >
            <option value="all">Planes: Todos</option>
            <option value="basic">Basic ($49)</option>
            <option value="pro">Pro ($99)</option>
            <option value="enterprise">Enterprise ($199)</option>
          </select>
        </div>
      </div>

      {envInfo && (
        <div className={`px-4 py-2.5 rounded-2xl border text-xs font-mono flex flex-wrap items-center gap-x-4 gap-y-1 ${envInfo.isProd ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400' : 'bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400'}`}>
          <span><b>Base de datos:</b> {envInfo.environmentName} · {envInfo.projectRef}</span>
          <span className="truncate max-w-[240px]"><b>Usuario:</b> {session?.userEmail || 'sin sesión'}</span>
          <span><b>Empresas cargadas:</b> {tenants.length}</span>
        </div>
      )}

      {loadError && (
        <div className="p-4 bg-destructive/10 border border-destructive/20 text-destructive rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm animate-in fade-in">
          <div className="flex items-center gap-2 font-medium">
            <Ban size={18} className="shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            onClick={fetchTenants}
            className="px-3.5 py-1.5 bg-destructive text-destructive-foreground font-bold text-xs rounded-xl shadow-xs hover:bg-destructive/90 transition-all shrink-0"
          >
            Reintentar Conexión
          </button>
        </div>
      )}

      {/* Vista de Tabla para Escritorio / Pantallas Medianas y Grandes */}
      <div className="hidden md:block bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left min-w-[800px]">
          <thead className="bg-muted/50 border-b border-border text-xs uppercase tracking-wider font-bold text-muted-foreground">
            <tr>
              <th className="p-4 pl-6">Empresa (Tenant)</th>
              <th className="p-4">Estado</th>
              <th className="p-4">Plan & Módulos Activos</th>
              <th className="p-4">Creado</th>
              <th className="p-4 text-right pr-6">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-slate-400">
                  <div className="flex justify-center mb-2">
                    <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  </div>
                  Cargando inquilinos...
                </td>
              </tr>
            ) : filteredTenants.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8">
                  <EmptyState
                    icon={<Search size={40} />}
                    title="No se encontraron inquilinos"
                    description={
                      searchTerm || statusFilter !== 'all' || planFilter !== 'all'
                        ? 'No hay resultados que coincidan con los filtros de búsqueda aplicados.'
                        : 'Crea un nuevo inquilino para comenzar a gestionar clientes SaaS'
                    }
                  />
                </td>
              </tr>
            ) : filteredTenants.map(tenant => {
              const isExpanded = expandedTenantId === tenant.id;
              const members = tenant.members || [];
              const ownerEmail = tenant.owner_email || members.find((m: any) => m.role === 'owner')?.email || 'Sin dueño asignado';

              return (
                <React.Fragment key={tenant.id}>
                  <tr className={`hover:bg-muted/40 transition-colors ${isExpanded ? 'bg-muted/30' : ''}`}>
                    <td className="p-4 pl-6">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setExpandedTenantId(isExpanded ? null : tenant.id)}
                          className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-all shrink-0"
                          title={isExpanded ? 'Ocultar detalles' : 'Ver usuarios y configuración operativa'}
                        >
                          {isExpanded ? <ChevronDown size={18} className="text-primary" /> : <ChevronRight size={18} />}
                        </button>
                        <div>
                          <div className="font-bold text-foreground text-sm sm:text-base flex items-center gap-2">
                            <span>{tenant.name}</span>
                            {tenant.user_count !== undefined && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                                {tenant.user_count} {tenant.user_count === 1 ? 'usuario' : 'usuarios'}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground font-mono mt-0.5 flex items-center gap-2">
                            <span>ID: {tenant.id.slice(0, 8)}...</span>
                            <span>•</span>
                            <span className="truncate max-w-[180px]" title={ownerEmail}>👤 {ownerEmail}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      {tenant.status === 'active' ? (
                        <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider">
                          <CheckCircle2 size={13} /> Activo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider">
                          <Ban size={13} /> Suspendido
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="text-sm text-foreground mb-1">
                        <span className="uppercase font-bold text-primary text-xs">{tenant.subscription_plan || 'basic'}</span>
                        <span className="text-xs text-muted-foreground ml-1.5 font-medium">({(tenant.active_modules || []).length} módulos)</span>
                      </div>
                      <div className="flex gap-1 flex-wrap max-w-[220px]">
                        {(tenant.active_modules || []).slice(0, 4).map((mod: string) => (
                          <button
                            key={mod}
                            onClick={() => handleAccessTenantModule(tenant, mod)}
                            className="bg-muted hover:bg-primary/20 text-muted-foreground hover:text-primary text-[10px] px-1.5 py-0.5 rounded-md uppercase font-bold tracking-wider border border-border hover:border-primary/40 transition-colors btn-haptic cursor-pointer inline-flex items-center gap-0.5"
                            title={`Acceder directamente al módulo ${mod.toUpperCase()} en ${tenant.name}`}
                          >
                            <span>{mod}</span>
                            <span className="opacity-40 text-[8px]">↗</span>
                          </button>
                        ))}
                        {(tenant.active_modules || []).length > 4 && (
                          <button
                            onClick={() => handleOpenModulesModal(tenant)}
                            className="text-[10px] text-primary font-bold hover:underline self-center px-1"
                            title="Ver todos los módulos"
                          >
                            +{(tenant.active_modules || []).length - 4} más
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <CreditCard size={13} className={tenant.status === 'suspended' ? 'text-rose-500' : 'text-muted-foreground'} />
                        {tenant.created_at && !isNaN(new Date(tenant.created_at).getTime()) 
                          ? new Date(tenant.created_at).toLocaleDateString() 
                          : 'N/A'}
                      </div>
                    </td>
                    <td className="p-4 pr-6 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleImpersonate(tenant)}
                          className="px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all bg-primary/10 hover:bg-primary text-primary hover:text-primary-foreground border border-primary/20 flex items-center gap-1.5 btn-haptic shadow-2xs"
                          title="Entrar al ERP como esta empresa (Modo Soporte)"
                        >
                          <LogIn size={13} /> Entrar
                        </button>
                        <button
                          onClick={() => handleOpenModulesModal(tenant)}
                          className="px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all bg-muted hover:bg-accent text-foreground border border-border flex items-center gap-1.5 btn-haptic"
                          title="Gestionar módulos activos de esta empresa"
                        >
                          <SlidersHorizontal size={13} className="text-primary" /> Módulos
                        </button>
                        <Link 
                          href={`/admin/tenant/${tenant.id}`} 
                          className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted border border-border transition-colors btn-haptic"
                          title="Configuración y Detalles de la Empresa"
                        >
                          <Settings2 size={15} />
                        </Link>
                        <button 
                          onClick={() => handleToggleStatus(tenant.id, tenant.status)}
                          className={`p-1.5 rounded-xl border transition-colors btn-haptic ${
                            tenant.status === 'active' 
                              ? 'text-rose-500 hover:bg-rose-500/10 border-rose-500/20' 
                              : 'text-emerald-500 hover:bg-emerald-500/10 border-emerald-500/20'
                          }`}
                          title={tenant.status === 'active' ? 'Suspender Empresa' : 'Reactivar Empresa'}
                        >
                          {tenant.status === 'active' ? <Ban size={15} /> : <CheckCircle2 size={15} />}
                        </button>
                        <button 
                          onClick={() => handleDelete(tenant.id)}
                          className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-xl transition-colors btn-haptic"
                          title="Eliminar empresa permanentemente"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* Fila expandida: Profundidad Operativa & Gestión de Usuarios Inline */}
                  {isExpanded && (
                    <tr className="bg-muted/20 border-b border-border">
                      <td colSpan={5} className="p-5 pl-14">
                        <div className="bg-card border border-border rounded-xl p-4 space-y-4 shadow-xs animate-in fade-in">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
                            <div>
                              <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
                                <Users size={16} className="text-primary" />
                                Usuarios vinculados a {tenant.name} ({members.length})
                              </h4>
                              <p className="text-xs text-muted-foreground">
                                Cuentas con credenciales en Supabase Auth asociadas a esta organización.
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => handleImpersonate(tenant)}
                                className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-primary/90 transition-all shadow-xs btn-haptic"
                              >
                                <LogIn size={13} /> Acceso Soporte Inmediato
                              </button>
                              <Link
                                href={`/admin/tenant/${tenant.id}`}
                                className="px-3 py-1.5 bg-muted hover:bg-accent text-foreground text-xs font-bold rounded-lg border border-border transition-colors"
                              >
                                Configuración Avanzada ↗
                              </Link>
                            </div>
                          </div>

                          {/* Lista de Miembros */}
                          {members.length === 0 ? (
                            <div className="text-xs text-muted-foreground py-2 italic">
                              No hay usuarios explícitamente registrados en user_tenants para esta empresa.
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                              {members.map((member: any) => (
                                <div key={member.id} className="p-3 bg-muted/40 border border-border rounded-lg flex items-center justify-between">
                                  <div className="truncate mr-2">
                                    <div className="font-bold text-xs text-foreground truncate">{member.email}</div>
                                    <div className="text-[10px] text-muted-foreground uppercase font-mono">
                                      Rol: <span className="text-primary font-bold">{member.role}</span>
                                    </div>
                                  </div>
                                  <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
                                    member.role === 'owner' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20' : 'bg-primary/10 text-primary border border-primary/20'
                                  }`}>
                                    {member.role}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Acceso Rápido a Todos los Módulos Habilitados */}
                          <div className="pt-2 border-t border-border">
                            <div className="text-xs font-bold text-foreground mb-2 flex items-center justify-between">
                              <span>Módulos Operativos Activos ({tenant.active_modules?.length || 0}):</span>
                              <button
                                onClick={() => handleOpenModulesModal(tenant)}
                                className="text-primary hover:underline font-bold text-xs"
                              >
                                Administrar Módulos
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {(tenant.active_modules || []).map((mod: string) => (
                                <button
                                  key={mod}
                                  onClick={() => handleAccessTenantModule(tenant, mod)}
                                  className="px-2.5 py-1 bg-background hover:bg-primary hover:text-primary-foreground border border-border rounded-lg text-xs font-medium text-foreground transition-all flex items-center gap-1.5 shadow-2xs btn-haptic"
                                >
                                  <span>{mod.toUpperCase()}</span>
                                  <span className="opacity-40 text-[9px]">↗</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      {/* Vista Móvil: Tarjetas Adaptativas Touch-First */}
      <div className="md:hidden space-y-3">
        {isLoading ? (
          <div className="p-8 text-center text-slate-400 bg-card rounded-2xl border border-border">
            <div className="flex justify-center mb-2">
              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
            Cargando inquilinos...
          </div>
        ) : filteredTenants.length === 0 ? (
          <div className="p-6 bg-card rounded-2xl border border-border">
            <EmptyState
              icon={<Search size={40} />}
              title="No se encontraron inquilinos"
              description={
                searchTerm || statusFilter !== 'all' || planFilter !== 'all'
                  ? 'No hay resultados que coincidan con los filtros de búsqueda aplicados.'
                  : 'Crea un nuevo inquilino para comenzar a gestionar clientes SaaS'
              }
            />
          </div>
        ) : (
          filteredTenants.map((tenant) => {
            const isExpanded = expandedTenantId === tenant.id;
            const members = tenant.members || [];
            const ownerEmail = tenant.owner_email || members.find((m: any) => m.role === 'owner')?.email || 'Sin dueño asignado';

            return (
              <div
                key={tenant.id}
                className={`bg-card border border-border rounded-2xl p-4 space-y-3 shadow-xs transition-all ${
                  isExpanded ? 'ring-1 ring-primary/30' : ''
                }`}
              >
                {/* Cabecera de la Tarjeta */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-foreground text-base truncate">{tenant.name}</h3>
                      {tenant.user_count !== undefined && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 shrink-0">
                          {tenant.user_count} {tenant.user_count === 1 ? 'usuario' : 'usuarios'}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground font-mono mt-0.5 truncate">
                      ID: {tenant.id.slice(0, 8)}... · 👤 {ownerEmail}
                    </div>
                  </div>

                  {/* Estado Activo / Suspendido */}
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                      tenant.status === 'active'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                    }`}
                  >
                    {tenant.status === 'active' ? (
                      <>
                        <CheckCircle2 size={12} /> Activo
                      </>
                    ) : (
                      <>
                        <Ban size={12} /> Suspendido
                      </>
                    )}
                  </span>
                </div>

                {/* Info Plan & Módulos */}
                <div className="flex items-center justify-between text-xs text-muted-foreground border-y border-border/50 py-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase block text-slate-400">Plan</span>
                    <span className="font-bold text-primary uppercase text-xs">
                      {tenant.subscription_plan || 'basic'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase block text-slate-400">Creado</span>
                    <span className="text-xs">
                      {tenant.created_at && !isNaN(new Date(tenant.created_at).getTime())
                        ? new Date(tenant.created_at).toLocaleDateString()
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase block text-slate-400 text-right">Módulos</span>
                    <span className="font-bold text-foreground text-xs block text-right">
                      {(tenant.active_modules || []).length} activos
                    </span>
                  </div>
                </div>

                {/* Módulos de Acceso Rápido */}
                <div className="flex gap-1.5 flex-wrap">
                  {(tenant.active_modules || []).slice(0, 5).map((mod: string) => (
                    <button
                      key={mod}
                      onClick={() => handleAccessTenantModule(tenant, mod)}
                      className="bg-muted hover:bg-primary/20 text-muted-foreground hover:text-primary text-[10px] px-2 py-0.5 rounded-md uppercase font-bold tracking-wider border border-border transition-colors flex items-center gap-1"
                    >
                      <span>{mod}</span>
                      <span className="opacity-40 text-[8px]">↗</span>
                    </button>
                  ))}
                  {(tenant.active_modules || []).length > 5 && (
                    <button
                      onClick={() => setExpandedTenantId(isExpanded ? null : tenant.id)}
                      className="text-[10px] text-primary font-bold px-1.5 py-0.5"
                    >
                      +{(tenant.active_modules || []).length - 5} más
                    </button>
                  )}
                </div>

                {/* Botones de Acción Móviles con buen tamaño de toque */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={() => handleImpersonate(tenant)}
                    className="py-2.5 px-3 rounded-xl text-xs font-bold bg-primary text-primary-foreground flex items-center justify-center gap-1.5 shadow-xs btn-haptic"
                  >
                    <LogIn size={14} /> Entrar al ERP
                  </button>
                  <button
                    onClick={() => handleOpenModulesModal(tenant)}
                    className="py-2.5 px-3 rounded-xl text-xs font-bold bg-muted hover:bg-accent text-foreground border border-border flex items-center justify-center gap-1.5 btn-haptic"
                  >
                    <SlidersHorizontal size={14} className="text-primary" /> Módulos
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    onClick={() => handleToggleStatus(tenant.id, tenant.status)}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-colors btn-haptic text-center ${
                      tenant.status === 'active'
                        ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                        : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                    }`}
                  >
                    {tenant.status === 'active' ? 'Suspender' : 'Reactivar'}
                  </button>

                  <Link
                    href={`/admin/tenant/${tenant.id}`}
                    className="py-2 px-3 text-foreground hover:bg-accent border border-border rounded-xl text-xs font-bold transition-colors text-center"
                  >
                    Detalles
                  </Link>

                  <button
                    onClick={() => handleDelete(tenant.id)}
                    className="p-2 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-colors shrink-0"
                    title="Eliminar empresa"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                {/* Subpanel Expandido en Móvil */}
                {isExpanded && (
                  <div className="p-3 bg-muted/30 border border-border rounded-xl space-y-3 mt-2 text-xs">
                    <div className="font-bold text-foreground flex items-center justify-between">
                      <span>Usuarios vinculados ({members.length})</span>
                      <Link
                        href={`/admin/tenant/${tenant.id}`}
                        className="text-primary hover:underline text-[11px]"
                      >
                        Gestionar
                      </Link>
                    </div>
                    {members.length === 0 ? (
                      <p className="text-muted-foreground text-[11px] italic">No hay miembros registrados.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {members.map((member: any) => (
                          <div
                            key={member.id}
                            className="p-2 bg-card border border-border rounded-lg flex items-center justify-between"
                          >
                            <span className="truncate font-medium text-foreground">{member.email}</span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-primary/10 text-primary">
                              {member.role}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      
      <div className="mt-8 bg-blue-500/10 border border-blue-500/20 rounded-2xl p-6 flex gap-4">
        <Shield className="text-blue-500 shrink-0 mt-1" />
        <div>
          <h4 className="font-bold text-blue-600 dark:text-blue-400 mb-1">Seguridad RLS Activa</h4>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Al suspender a un cliente aquí, las políticas de Row Level Security (RLS) en Supabase 
            le bloquearán inmediatamente el acceso a <b>TODAS</b> sus tablas (Facturas, Clientes, Inventario). 
            No hay forma de evadirlo desde el Frontend.
          </p>
        </div>
      </div>

      {/* Modal Crear Tenant */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors"
            >
              <X size={20} />
            </button>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                <Shield size={20} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-foreground">Nueva Empresa (Tenant)</h3>
                <p className="text-xs text-muted-foreground">Crear una nueva instancia aislada en Supabase</p>
              </div>
            </div>

            <form onSubmit={handleCreateTenant} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-foreground uppercase tracking-wider block mb-1.5">
                  Nombre del Negocio *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Taller Mecánico Los Próceres"
                  value={newTenantName}
                  onChange={(e) => setNewTenantName(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-foreground text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all placeholder:text-muted-foreground"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground uppercase tracking-wider block mb-1.5">
                  Correo del Dueño (Opcional)
                </label>
                <input
                  type="email"
                  placeholder="admin@empresa.com"
                  value={newTenantOwner}
                  onChange={(e) => setNewTenantOwner(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-foreground text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all placeholder:text-muted-foreground"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground uppercase tracking-wider block mb-1.5">
                  Plan de Suscripción
                </label>
                <select
                  value={newTenantPlan}
                  onChange={(e) => setNewTenantPlan(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-foreground text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                >
                  <option value="basic">Basic ($49/mes)</option>
                  <option value="pro">Pro ($99/mes)</option>
                  <option value="enterprise">Enterprise ($199/mes)</option>
                </select>
              </div>

              <div className="flex gap-3 pt-4 border-t border-border justify-end">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 shadow-sm disabled:opacity-50"
                >
                  {isCreating ? 'Creando...' : 'Crear Empresa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Control Rápido de Módulos */}
      {selectedTenantForModules && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-md animate-in fade-in">
          <div className="bg-card border border-border rounded-3xl w-full max-w-4xl p-4 sm:p-6 shadow-2xl relative max-h-[90dvh] sm:max-h-[85vh] flex flex-col overflow-hidden">
            <button
              onClick={() => setSelectedTenantForModules(null)}
              className="absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground rounded-xl hover:bg-muted transition-colors btn-haptic z-10"
              title="Cerrar modal"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-3 mb-3 pr-10 shrink-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                <SlidersHorizontal size={20} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-black text-foreground tracking-tight truncate">
                  Módulos de {selectedTenantForModules.name}
                </h3>
                <p className="text-xs text-muted-foreground font-medium truncate">
                  Activa o desactiva qué aplicaciones y especialidades operan en esta empresa.
                </p>
              </div>
            </div>

            {/* Pestañas de Categoría */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-2 border-b border-border/70 -mx-1 px-1 shrink-0">
              <button
                type="button"
                onClick={() => setModulesCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all btn-haptic ${
                  modulesCategoryFilter === 'all'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                Todos ({ALL_SYSTEM_MODULES.length})
              </button>
              <button
                type="button"
                onClick={() => setModulesCategoryFilter('comercial')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all btn-haptic ${
                  modulesCategoryFilter === 'comercial'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                💼 Comercial ({ALL_SYSTEM_MODULES.filter(m => m.category === 'comercial').length})
              </button>
              <button
                type="button"
                onClick={() => setModulesCategoryFilter('operaciones')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all btn-haptic ${
                  modulesCategoryFilter === 'operaciones'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                ⚡ Operaciones ({ALL_SYSTEM_MODULES.filter(m => m.category === 'operaciones').length})
              </button>
              <button
                type="button"
                onClick={() => setModulesCategoryFilter('salud')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all btn-haptic ${
                  modulesCategoryFilter === 'salud'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                🩺 Salud & Especialidades ({ALL_SYSTEM_MODULES.filter(m => m.category === 'salud').length})
              </button>
              <button
                type="button"
                onClick={() => setModulesCategoryFilter('servicios')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all btn-haptic ${
                  modulesCategoryFilter === 'servicios'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                ✂️ Belleza & Servicios ({ALL_SYSTEM_MODULES.filter(m => m.category === 'servicios').length})
              </button>
            </div>

            {/* Contador y Acciones Rápidas */}
            <div className="flex items-center justify-between pb-2 mb-2 text-xs shrink-0">
              <span className="font-bold text-muted-foreground">
                <b className="text-primary font-black">{tenantActiveModules.length}</b> de {ALL_SYSTEM_MODULES.length} habilitados
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleSelectAllTenantModules}
                  className="text-xs text-primary font-bold hover:underline btn-haptic"
                >
                  Activar Todos
                </button>
                <span className="text-muted-foreground">•</span>
                <button
                  type="button"
                  onClick={handleDeselectAllTenantModules}
                  className="text-xs text-destructive font-bold hover:underline btn-haptic"
                >
                  Desactivar Todos
                </button>
              </div>
            </div>

            {/* Cuadrícula de Módulos */}
            <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 py-1">
              {ALL_SYSTEM_MODULES
                .filter(m => modulesCategoryFilter === 'all' || m.category === modulesCategoryFilter)
                .map((mod) => {
                  const isActive = isModuleActiveInTenantState(mod.id);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => handleToggleTenantModule(mod.id)}
                      className={`flex items-start justify-between p-3 sm:p-3.5 rounded-2xl border text-left transition-all btn-haptic ${
                        isActive
                          ? 'bg-primary/10 border-primary/40 text-foreground shadow-2xs'
                          : 'bg-muted/30 border-border/60 text-muted-foreground opacity-60 hover:opacity-100'
                      }`}
                    >
                      <div className="pr-3 flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="font-bold text-xs sm:text-sm text-foreground leading-snug">
                            {mod.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                          {mod.desc}
                        </p>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-md bg-background border border-border text-muted-foreground">
                            {mod.id}
                          </span>
                          <span className="text-[9px] font-bold uppercase text-muted-foreground">
                            {mod.category}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 mt-0.5">
                        {isActive ? (
                          <ToggleRight size={24} className="text-primary" />
                        ) : (
                          <ToggleLeft size={24} className="text-muted-foreground" />
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>

            {/* Footer Fijo */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-3 border-t border-border mt-2 shrink-0 bg-card">
              <button
                type="button"
                onClick={() => setSelectedTenantForModules(null)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-all btn-haptic text-center"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveTenantModules}
                disabled={isSavingModules}
                className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-xs disabled:opacity-50 btn-haptic"
              >
                <Save size={16} />
                <span>{isSavingModules ? 'Guardando...' : 'Confirmar y Guardar Módulos'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
