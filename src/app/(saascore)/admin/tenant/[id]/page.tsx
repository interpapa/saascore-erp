'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useERPStore } from '@/store/useERPStore';
import { useActionActor } from '@/hooks/useActionActor';
import { 
  getTenantByIdAdmin, 
  updateTenantAdminAction, 
  deleteTenantAdminAction,
  getTenantUsersAdminAction,
  resetTenantUserPasswordAdminAction,
  createTenantUserAction
} from '@/app/actions/tenant';
import { 
  ArrowLeft, 
  Save, 
  ShieldCheck, 
  ToggleLeft, 
  ToggleRight, 
  LayoutTemplate, 
  Briefcase, 
  ChevronDown, 
  ChevronRight, 
  Settings2, 
  Trash2,
  Users,
  KeyRound,
  LogIn,
  UserPlus,
  X,
  Scale,
  Lock
} from 'lucide-react';
import { useToast } from '@/components/core/ToastProvider';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { TenantAccountingSettings, AccountingBusinessProfile } from '@/types/accounting';
import { DEFAULT_TENANT_ACCOUNTING_SETTINGS, ACCOUNTING_PROFILE_LABELS } from '@/lib/core/accounting/chartOfAccounts';

const ALL_MODULES = [
  // Comercial & Finanzas
  { 
    id: 'caja', 
    name: 'Caja POS', 
    category: 'comercial',
    features: [
      { key: 'use_pos_discounts', label: 'Permitir aplicar descuentos manuales' },
      { key: 'use_pos_credits', label: 'Habilitar ventas a crédito' }
    ]
  },
  { id: 'clientes', name: 'Clientes (CRM)', category: 'comercial', features: [] },
  { 
    id: 'inventario', 
    name: 'Inventario de Mercancía',
    category: 'comercial',
    features: [
      { key: 'use_inventory_recipes', label: 'Usar Recetas e Insumos (BOM)' },
      { key: 'use_multiple_warehouses', label: 'Habilitar Múltiples Almacenes' }
    ]
  },
  { id: 'compras', name: 'Compras AP', category: 'comercial', features: [] },
  { id: 'contabilidad', name: 'Contabilidad y Finanzas', category: 'comercial', features: [] },
  { id: 'estadisticas', name: 'Estadísticas & Reportes', category: 'comercial', features: [] },
  { id: 'suscripciones', name: 'Suscripciones & Membresías', category: 'comercial', features: [] },
  { id: 'produccion', name: 'Producción & Recetas (MRP)', category: 'operaciones', features: [] },
  // Operaciones & CRM
  { 
    id: 'calendario', 
    name: 'Citas y Turnos',
    category: 'operaciones',
    features: [
      { key: 'use_calendar_employees', label: 'Selección de Múltiples Profesionales/Empleados' },
      { key: 'use_calendar_whatsapp', label: 'Habilitar link de confirmación de WhatsApp' }
    ]
  },
  { id: 'whatsapp', name: 'WhatsApp Inbox', category: 'operaciones', features: [] },
  { id: 'kanban', name: 'Órdenes de Trabajo', category: 'operaciones', features: [] },
  { id: 'equipo', name: 'Personal HRMS', category: 'operaciones', features: [] },
  { id: 'franquicias', name: 'Franquicias & Sedes', category: 'operaciones', features: [] },
  // Salud & Especialidades Médicas
  { id: 'odontologia', name: 'Odontología & Salud Dental', category: 'salud', features: [] },
  { id: 'cardiologia', name: 'Cardiología & Cardiovascular', category: 'salud', features: [] },
  { id: 'ginecologia', name: 'Ginecología & Obstetricia', category: 'salud', features: [] },
  { id: 'clinica', name: 'Clínica Médica (Base)', category: 'salud', features: [] },
  { id: 'med_general', name: 'Especialidad: Medicina General e Interna', category: 'salud', features: [] },
  { id: 'med_pediatria', name: 'Especialidad: Pediatría y Puericultura', category: 'salud', features: [] },
  { id: 'med_dermatologia', name: 'Especialidad: Dermatología y Estética', category: 'salud', features: [] },
  { id: 'med_traumatologia', name: 'Especialidad: Traumatología y Fisioterapia', category: 'salud', features: [] },
  { id: 'med_oftalmologia', name: 'Especialidad: Oftalmología y Optometría', category: 'salud', features: [] },
  // Servicios & Sistema
  { id: 'barberia', name: 'Barbería & Estilo Masculino', category: 'servicios', features: [] },
  { id: 'grooming', name: 'Peluquería & Spa Canino', category: 'servicios', features: [] },
  { id: 'integraciones', name: 'Conexiones & API', category: 'servicios', features: [] },
  { id: 'config', name: 'Ajustes del Sistema', category: 'servicios', features: [] }
];

import { UserRole } from '@/lib/rbac';

export default function TenantAdminPage() {
  const { id } = useParams();
  const router = useRouter();
  const { session, impersonateTenant } = useERPStore();
  const actor = useActionActor();
  const { toast } = useToast();
  const [tenant, setTenant] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [expandedModule, setExpandedModule] = useState<string | null>(null);

  // Formularios locales
  const [name, setName] = useState('');
  const [subscriptionPlan, setSubscriptionPlan] = useState('basic');
  const [status, setStatus] = useState<'active' | 'suspended'>('active');
  const [activeModules, setActiveModules] = useState<string[]>([]);
  const [featureFlags, setFeatureFlags] = useState<Record<string, boolean>>({});
  const [modulesCategoryFilter, setModulesCategoryFilter] = useState<'all' | 'comercial' | 'operaciones' | 'salud' | 'servicios'>('all');

  // Gobernanza Fiscal Exclusiva (Superadmin Rendo Hub)
  const [fiscalSettings, setFiscalSettings] = useState({
    taxes_enabled: false,
    region: 'exento_salud',
    tax_rate: 0,
    enable_igtf: false,
    igtf_rate: 3,
  });

  // Gobernanza de Balances Contables Adaptables por Empresa
  const [accountingSettings, setAccountingSettings] = useState<TenantAccountingSettings>(
    DEFAULT_TENANT_ACCOUNTING_SETTINGS
  );

  // Gestión de Usuarios del Tenant
  const [users, setUsers] = useState<any[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('seller');
  const [isSubmittingUser, setIsSubmittingUser] = useState(false);

  // Detección reactiva de cambios pendientes para barra de confirmación inmediata
  const hasUnsavedChanges = useMemo(() => {
    if (!tenant) return false;
    if (name !== (tenant.name || '')) return true;
    if (subscriptionPlan !== (tenant.subscription_plan || tenant.metadata?.plan || 'basic')) return true;
    const initialStatus = tenant.status === 'suspended' ? 'suspended' : 'active';
    if (status !== initialStatus) return true;
    
    const initialModules = Array.isArray(tenant.active_modules) ? tenant.active_modules.filter((m: string) => m !== 'catalogo') : [];
    const currentSorted = [...activeModules].sort().join(',');
    const initialSorted = [...initialModules].sort().join(',');
    if (currentSorted !== initialSorted) return true;

    const initialFeatures = tenant.metadata?.features || {
      use_inventory_recipes: true,
      use_calendar_employees: true,
      use_pos_discounts: true,
      use_calendar_whatsapp: true
    };
    if (JSON.stringify(featureFlags) !== JSON.stringify(initialFeatures)) return true;

    const initialFiscal = tenant.metadata?.fiscal_settings || {
      taxes_enabled: false,
      region: 'exento_salud',
      tax_rate: 0,
      enable_igtf: false,
      igtf_rate: 3,
    };
    if (
      fiscalSettings.taxes_enabled !== Boolean(initialFiscal.taxes_enabled) ||
      fiscalSettings.region !== (initialFiscal.region || 'exento_salud') ||
      fiscalSettings.tax_rate !== (typeof initialFiscal.tax_rate === 'number' ? initialFiscal.tax_rate : (tenant.metadata?.tax_rate || 0)) ||
      fiscalSettings.enable_igtf !== Boolean(initialFiscal.enable_igtf) ||
      fiscalSettings.igtf_rate !== (typeof initialFiscal.igtf_rate === 'number' ? initialFiscal.igtf_rate : 3)
    ) {
      return true;
    }

    const initialAccounting = {
      ...DEFAULT_TENANT_ACCOUNTING_SETTINGS,
      ...(tenant.metadata?.accounting_settings || {}),
    };
    if (JSON.stringify(accountingSettings) !== JSON.stringify(initialAccounting)) {
      return true;
    }

    return false;
  }, [tenant, name, subscriptionPlan, status, activeModules, featureFlags, fiscalSettings, accountingSettings]);

  useEffect(() => {
    if ((session?.userEmail || actor?.email) && id) {
      fetchTenant();
      fetchUsers();
    }
  }, [session?.userEmail, actor?.token, id]);

  const fetchTenant = async () => {
    setIsLoading(true);
    const email = session?.userEmail;
    const activeActor = actor || { email: email!, role: 'superadmin' as const };
    const result = await getTenantByIdAdmin(id as string, activeActor);
    if (result.success && result.tenant) {
      setTenant(result.tenant);
      setName(result.tenant.name || '');
      setSubscriptionPlan(result.tenant.subscription_plan || result.tenant.metadata?.plan || 'basic');
      setStatus(result.tenant.status === 'suspended' ? 'suspended' : 'active');
      // Si está vacío en BD asume que todos estaban activos por retrocompatibilidad
      const rawModules: string[] = Array.isArray(result.tenant.active_modules)
        ? result.tenant.active_modules
        : (Array.isArray(result.tenant.metadata?.active_modules)
          ? result.tenant.metadata.active_modules
          : ALL_MODULES.map(m => m.id));
      // Purgar 'catalogo' legado para respetar deshabilitaciones reales
      const normalizedModules = Array.from(new Set(rawModules.filter(m => m !== 'catalogo')));
      setActiveModules(normalizedModules);
      
      setFeatureFlags(result.tenant.metadata?.features || {
        use_inventory_recipes: true,
        use_calendar_employees: true,
        use_pos_discounts: true,
        use_calendar_whatsapp: true
      });

      const tenantFiscal = result.tenant.metadata?.fiscal_settings || {};
      setFiscalSettings({
        taxes_enabled: Boolean(tenantFiscal.taxes_enabled),
        region: tenantFiscal.region || 'exento_salud',
        tax_rate: typeof tenantFiscal.tax_rate === 'number' ? tenantFiscal.tax_rate : (result.tenant.metadata?.tax_rate || 0),
        enable_igtf: Boolean(tenantFiscal.enable_igtf),
        igtf_rate: typeof tenantFiscal.igtf_rate === 'number' ? tenantFiscal.igtf_rate : 3,
      });

      setAccountingSettings({
        ...DEFAULT_TENANT_ACCOUNTING_SETTINGS,
        ...(result.tenant.metadata?.accounting_settings || {}),
      });
    } else if (result.error) {
      toast({ variant: 'error', title: 'Error de lectura', description: result.error });
    }
    setIsLoading(false);
  };

  const fetchUsers = async () => {
    if (!id) return;
    setIsLoadingUsers(true);
    const email = session?.userEmail;
    const activeActor = actor || { email: email!, role: 'superadmin' as const };
    const res = await getTenantUsersAdminAction(id as string, activeActor);
    if (res.success && res.users) {
      setUsers(res.users);
    }
    setIsLoadingUsers(false);
  };

  const handleImpersonate = () => {
    if (!tenant) return;
    impersonateTenant({
      id: tenant.id,
      name: tenant.name,
      blocked: tenant.status === 'suspended',
      active_modules: activeModules,
      metadata: { ...(tenant.metadata || {}), features: featureFlags },
    });
    toast({
      variant: 'success',
      title: 'Modo Soporte Activado',
      description: `Has ingresado al ERP como "${tenant.name}".`,
    });
    router.push('/dashboard');
  };

  const handleOpenModuleInERP = (modId: string) => {
    if (!tenant) return;
    impersonateTenant({
      id: tenant.id,
      name: tenant.name,
      blocked: tenant.status === 'suspended',
      active_modules: activeModules,
      metadata: { ...(tenant.metadata || {}), features: featureFlags },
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
    const target = getModuleRoute(modId);
    toast({
      variant: 'success',
      title: 'Acceso Directo al Módulo',
      description: `Abriendo "${modId.toUpperCase()}" para "${tenant.name}".`,
    });
    router.push(target);
  };

  const handleResetPassword = async (email: string) => {
    const newPass = window.prompt(`Ingrese la nueva contraseña para ${email} (mínimo 6 caracteres):`);
    if (!newPass) return;
    if (newPass.length < 6) {
      toast({ variant: 'error', title: 'Error', description: 'La contraseña debe tener al menos 6 caracteres.' });
      return;
    }
    const activeActor = actor || { email: session!.userEmail!, role: 'superadmin' as const };
    const res = await resetTenantUserPasswordAdminAction(email, newPass, activeActor);
    if (res.success) {
      toast({ variant: 'success', title: 'Contraseña Actualizada', description: `La clave de ${email} ha sido cambiada con éxito.` });
    } else {
      toast({ variant: 'error', title: 'Error', description: res.error });
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserEmail.trim() || !newUserPassword.trim()) {
      toast({ variant: 'error', title: 'Error', description: 'Correo y contraseña requeridos.' });
      return;
    }
    setIsSubmittingUser(true);
    const activeActor = actor || { email: session!.userEmail!, role: 'superadmin' as const };
    const res = await createTenantUserAction(id as string, newUserEmail.trim(), newUserPassword.trim(), newUserRole, activeActor);
    if (res.success) {
      toast({ variant: 'success', title: 'Usuario Creado', description: `Cuenta creada para ${newUserEmail}.` });
      setIsUserModalOpen(false);
      setNewUserEmail('');
      setNewUserPassword('');
      fetchUsers();
    } else {
      toast({ variant: 'error', title: 'Error', description: res.error });
    }
    setIsSubmittingUser(false);
  };

  const ALIAS_MAP: Record<string, string> = {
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

  const isModuleActiveInState = (modId: string) => {
    const companion = ALIAS_MAP[modId];
    return activeModules.includes(modId) || (companion ? activeModules.includes(companion) : false);
  };

  const toggleModule = (modId: string, e: React.MouseEvent) => {
    e.stopPropagation(); // Evitar que el click expanda/colapse si le dimos al interruptor
    const companion = ALIAS_MAP[modId];
    const currentlyActive = isModuleActiveInState(modId);

    if (currentlyActive) {
      // Desactivar: eliminar modId y su alias acompañante
      setActiveModules(activeModules.filter(m => m !== modId && m !== companion));
      if (expandedModule === modId) setExpandedModule(null);
    } else {
      // Activar: agregar modId (de forma independiente)
      const next = [...activeModules, modId];
      if (companion && !next.includes(companion)) {
        next.push(companion);
      }
      setActiveModules(Array.from(new Set(next)));
      setExpandedModule(modId); // Expandir automáticamente al activarlo
    }
  };

  const toggleFeature = (key: string) => {
    setFeatureFlags(prev => ({ ...prev, [key]: prev[key] === undefined ? false : !prev[key] }));
  };

  const handleSave = async () => {
    setIsSaving(true);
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
      toast({ variant: 'error', title: 'Sesión requerida', description: 'Inicia sesión nuevamente para guardar.' });
      setIsSaving(false);
      return;
    }
    const activeActor = actor || { email, role: 'superadmin' as const, token };
    
    const finalModules = activeModules;

    const newMetadata = {
      ...(tenant.metadata || {}),
      features: featureFlags,
      active_modules: finalModules,
      fiscal_settings: fiscalSettings,
      accounting_settings: accountingSettings,
      tax_rate: fiscalSettings.taxes_enabled ? fiscalSettings.tax_rate : 0
    };

    const updates = {
      name,
      status,
      subscription_plan: subscriptionPlan,
      plan: subscriptionPlan,
      active_modules: finalModules,
      metadata: newMetadata
    };

    const result = await updateTenantAdminAction(tenant.id, updates, activeActor);
    if (result.success) {
      toast({ variant: 'success', title: 'Guardado', description: 'Empresa y configuración de módulos actualizadas exitosamente.' });
      setTenant((prev: any) => ({ ...prev, name, status, subscription_plan: subscriptionPlan, active_modules: finalModules, metadata: newMetadata }));
      const currentStoreTenant = useERPStore.getState().currentTenant;
      if (currentStoreTenant && currentStoreTenant.id === tenant.id) {
        useERPStore.getState().setCurrentTenant({
          ...currentStoreTenant,
          id: currentStoreTenant.id,
          name,
          active_modules: finalModules,
          metadata: newMetadata,
        });
      }
    } else {
      toast({ variant: 'error', title: 'Error al guardar', description: result.error || 'No se pudo guardar la configuración.' });
    }
    setIsSaving(false);
  };

  const handleDelete = async () => {
    if (!session?.userEmail) return;
    
    // Doble confirmación por seguridad
    const confirm1 = window.confirm(`¿Estás seguro de que quieres ELIMINAR permanentemente a "${tenant.name}"?`);
    if (!confirm1) return;
    const confirm2 = window.confirm(`CUIDADO: Esto borrará la empresa y no se puede deshacer. ¿Proceder?`);
    if (!confirm2) return;

    setIsSaving(true);
    const activeActor = actor || { email: session.userEmail, role: 'superadmin' as const };
    const result = await deleteTenantAdminAction(tenant.id, activeActor);
    if (result.success) {
      toast({ variant: 'success', title: 'Eliminado', description: 'La empresa fue borrada de la base de datos.' });
      router.replace('/admin');
    } else {
      toast({ variant: 'error', title: 'Error al eliminar', description: result.error });
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64 text-slate-400">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mr-3" />
        Cargando perfil del cliente...
      </div>
    );
  }

  if (!tenant) {
    return <div className="p-8 text-rose-400 text-center font-bold">Inquilino no encontrado.</div>;
  }

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 pb-32 animate-in fade-in">
      {/* Header Unificado */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border/80 pb-5">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <Link
            href="/admin"
            className="p-2 sm:p-2.5 rounded-xl bg-card border border-border text-slate-400 hover:text-foreground transition-colors btn-haptic shrink-0"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg sm:text-2xl font-black text-foreground tracking-tight break-words leading-tight">
              {tenant.name}
            </h1>
            <p className="text-muted-foreground font-mono text-[10px] sm:text-xs mt-0.5 truncate">ID: {tenant.id}</p>
          </div>
        </div>
        <div className="grid grid-cols-3 sm:flex w-full sm:w-auto gap-2">
          <button
            onClick={handleImpersonate}
            className="justify-center flex items-center gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all shadow-xs btn-haptic truncate"
            title="Ingresar a la sesión de este negocio en modo soporte (Modo Dios)"
          >
            <LogIn size={15} className="shrink-0" />
            <span className="truncate">Entrar</span>
          </button>
          <button 
            onClick={handleDelete}
            disabled={isSaving}
            className="justify-center flex items-center bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/20 px-3 py-2.5 rounded-xl transition-all btn-haptic text-xs font-bold"
            title="Eliminar Empresa"
          >
            <Trash2 size={16} />
          </button>
          <button 
            onClick={handleSave}
            disabled={isSaving}
            className="justify-center bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white px-3 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 shadow-xs btn-haptic truncate"
          >
            {isSaving ? 'Guardando...' : <><Save size={16} className="shrink-0" /> <span className="truncate">Guardar</span></>}
          </button>
        </div>
      </div>

      {/* Datos Generales */}
      <div className="bg-card border border-border rounded-2xl p-5 sm:p-6 shadow-xs">
        <h3 className="font-bold text-foreground mb-4 flex items-center gap-2">
          <Briefcase size={18} className="text-muted-foreground"/> Información General
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">Nombre del Negocio</label>
            <input 
              type="text" 
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-background border border-border rounded-xl px-4 py-3 text-foreground text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">Plan de Suscripción</label>
              <select 
                value={subscriptionPlan}
                onChange={(e) => setSubscriptionPlan(e.target.value)}
                className="w-full bg-background border border-border rounded-xl px-3 py-3 text-primary font-bold text-sm uppercase focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all cursor-pointer"
              >
                <option value="basic">Basic ($49/mes)</option>
                <option value="pro">Pro ($99/mes)</option>
                <option value="enterprise">Enterprise ($199/mes)</option>
              </select>
            </div>
            <div className="flex-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">Estado del Negocio</label>
              <select 
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'suspended')}
                className={`w-full bg-background border border-border rounded-xl px-3 py-3 text-sm font-bold focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all cursor-pointer ${
                  status === 'active' ? 'text-emerald-500' : 'text-rose-500'
                }`}
              >
                <option value="active" className="text-emerald-600 font-bold">Activo (Operativo)</option>
                <option value="suspended" className="text-rose-600 font-bold">Suspendido (Bloqueado)</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Gobernanza Fiscal Exclusiva (Superadmin Rendo Hub) */}
      <div className="bg-card border-2 border-amber-500/30 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                <Scale size={18} />
              </div>
              <h3 className="font-black text-foreground text-base sm:text-lg tracking-tight">
                Gobernanza Fiscal Exclusiva (Superadmin)
              </h3>
              <span className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                <Lock size={10} /> Control Central
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Define el régimen tributario del negocio. Los usuarios locales del tenant NO pueden alterar estos parámetros.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <label className="relative inline-flex items-center cursor-pointer select-none">
              <input
                type="checkbox"
                checked={fiscalSettings.taxes_enabled}
                onChange={e => {
                  const enabled = e.target.checked;
                  setFiscalSettings(prev => ({
                    ...prev,
                    taxes_enabled: enabled,
                    tax_rate: enabled && prev.tax_rate === 0 ? 16 : prev.tax_rate,
                    region: enabled && prev.region === 'exento_salud' ? 've_seniat' : prev.region,
                    enable_igtf: enabled ? true : prev.enable_igtf,
                  }));
                }}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-amber-600"></div>
              <span className="ml-3 text-xs font-black text-foreground">
                {fiscalSettings.taxes_enabled ? 'Facturación Fiscal ACTIVADA' : 'Solo Gestión Interna (0% IVA)'}
              </span>
            </label>
          </div>
        </div>

        {fiscalSettings.taxes_enabled ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 animate-in fade-in duration-200">
            <div>
              <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                Jurisdicción / Localización Fiscal
              </label>
              <select
                value={fiscalSettings.region}
                onChange={e => {
                  const reg = e.target.value;
                  let rate = fiscalSettings.tax_rate;
                  let igtf = fiscalSettings.enable_igtf;
                  let igtfRate = fiscalSettings.igtf_rate;
                  if (reg === 've_seniat') { rate = 16; igtf = true; igtfRate = 3; }
                  else if (reg === 'co_dian') { rate = 19; igtf = false; }
                  else if (reg === 'mx_sat') { rate = 16; igtf = false; }
                  else if (reg === 'exento_salud') { rate = 0; igtf = false; }
                  setFiscalSettings(prev => ({
                    ...prev,
                    region: reg,
                    tax_rate: rate,
                    enable_igtf: igtf,
                    igtf_rate: igtfRate
                  }));
                }}
                className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-bold text-foreground focus:border-amber-500 focus:ring-1 focus:ring-amber-500 outline-none transition-all cursor-pointer"
              >
                <option value="ve_seniat">Venezuela (SENIAT - Prov. SNAT/2026/00093)</option>
                <option value="co_dian">Colombia (DIAN - IVA 19%)</option>
                <option value="mx_sat">México (SAT - IVA 16%)</option>
                <option value="exento_salud">Salud / Exento (Tasa 0% Art. 18)</option>
                <option value="personalizado">Personalizado</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                Alícuota IVA General (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={fiscalSettings.tax_rate}
                onChange={e => setFiscalSettings(prev => ({ ...prev, tax_rate: parseFloat(e.target.value) || 0 }))}
                className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-foreground focus:border-amber-500 focus:ring-1 focus:ring-amber-500 outline-none transition-all"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                Alícuota IGTF Moneda Extranjera (%)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="20"
                  step="0.5"
                  disabled={!fiscalSettings.enable_igtf}
                  value={fiscalSettings.igtf_rate}
                  onChange={e => setFiscalSettings(prev => ({ ...prev, igtf_rate: parseFloat(e.target.value) || 0 }))}
                  className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-foreground focus:border-amber-500 focus:ring-1 focus:ring-amber-500 outline-none transition-all disabled:opacity-40"
                />
                <button
                  type="button"
                  onClick={() => setFiscalSettings(prev => ({ ...prev, enable_igtf: !prev.enable_igtf }))}
                  className={`text-[10px] font-black uppercase px-2.5 py-2.5 rounded-xl border transition-all shrink-0 ${
                    fiscalSettings.enable_igtf
                      ? 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                      : 'bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {fiscalSettings.enable_igtf ? 'IGTF ON' : 'IGTF OFF'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-muted/40 border border-border/80 text-xs text-muted-foreground flex items-center gap-2.5">
            <ShieldCheck size={16} className="text-slate-400 shrink-0" />
            <span>
              <strong>Modo de Gestión Interna / Régimen Directo:</strong> Este negocio cobra el monto neto exacto (0% IVA). En Caja POS no se generará débito fiscal ni retenciones SENIAT hasta que el Superadministrador active este interruptor.
            </span>
          </div>
        )}

        <div className="text-[11px] text-amber-700/80 dark:text-amber-400/80 bg-amber-500/5 p-3 rounded-xl border border-amber-500/10 flex items-center gap-2">
          <Lock size={12} className="shrink-0" />
          <span>
            Los cambios guardados aquí se sincronizan inmediatamente con el motor POS, la generación de comprobantes digitales Prov. 00093 y el Libro de Ventas NIIF.
          </span>
        </div>

        {/* Control de Balances y Perfil Contable por Empresa */}
        <div className="pt-4 border-t border-border/60 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-foreground">Balances Contables Adaptables (Quitar / Poner)</h4>
              <p className="text-[11px] text-muted-foreground">
                Define qué balances existen para esta empresa y adapta el Plan Único de Cuentas a su rubro.
              </p>
            </div>
            <select
              value={accountingSettings.business_profile}
              onChange={(e) =>
                setAccountingSettings((prev) => ({
                  ...prev,
                  business_profile: e.target.value as AccountingBusinessProfile,
                }))
              }
              className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground"
            >
              {(Object.keys(ACCOUNTING_PROFILE_LABELS) as AccountingBusinessProfile[]).map((k) => (
                <option key={k} value={k}>
                  {ACCOUNTING_PROFILE_LABELS[k].label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                ['balances_visible', 'Mostrar Saldos / Balances'],
                ['enable_trial_balance', 'Balance de Comprobación'],
                ['enable_balance_sheet', 'Balance General NIIF'],
                ['enable_income_statement', 'Estado de Resultados'],
                ['enable_bank_feed', 'Tarjetas Bancarias Móvil'],
                ['hide_zero_accounts', 'Ocultar Cuentas en $0.00'],
              ] as const
            ).map(([k, label]) => {
              const on = Boolean(accountingSettings[k]);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAccountingSettings((prev) => ({ ...prev, [k]: !prev[k] }))}
                  className={`p-3 rounded-xl border text-left text-xs font-bold flex items-center justify-between transition-all ${
                    on
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-muted/40 border-border text-muted-foreground'
                  }`}
                >
                  <span>{label}</span>
                  <span>{on ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Usuarios y Accesos del Tenant */}
      <div className="bg-card border border-border rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/60 pb-4">
          <div>
            <h3 className="font-bold text-foreground flex items-center gap-2 text-lg">
              <Users size={20} className="text-primary" /> Miembros & Accesos del Tenant
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Cuentas de usuario registradas para este negocio. Puedes resetear contraseñas o crear nuevos colaboradores.
            </p>
          </div>
          <button
            onClick={() => setIsUserModalOpen(true)}
            className="bg-primary hover:bg-primary/90 text-primary-foreground px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 btn-haptic shadow-xs"
          >
            <UserPlus size={15} /> Crear Usuario
          </button>
        </div>

        {isLoadingUsers ? (
          <div className="text-center py-6 text-xs text-muted-foreground">Cargando colaboradores...</div>
        ) : users.length === 0 ? (
          <div className="text-center py-6 text-xs text-muted-foreground">
            No hay miembros explícitos en user_tenants para esta empresa.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[550px]">
                <thead className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold border-b border-border/60">
                  <tr>
                    <th className="pb-2">Usuario (Email / ID)</th>
                    <th className="pb-2">Rol Asignado</th>
                    <th className="pb-2">Fecha Vinculación</th>
                    <th className="pb-2 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {users.map(u => (
                    <tr key={u.id || u.user_email} className="hover:bg-muted/40 transition-colors">
                      <td className="py-2.5 font-medium text-foreground">
                        {u.user_email || u.user_id}
                      </td>
                      <td className="py-2.5">
                        <span className="bg-muted text-primary px-2 py-0.5 rounded font-mono text-[10px] uppercase font-bold border border-border">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-2.5 text-muted-foreground">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString() : 'N/A'}
                      </td>
                      <td className="py-2.5 text-right">
                        {u.user_email && (
                          <button
                            onClick={() => handleResetPassword(u.user_email)}
                            className="px-2.5 py-1 rounded bg-muted hover:bg-accent text-muted-foreground hover:text-foreground border border-border text-[11px] font-semibold transition-all inline-flex items-center gap-1 btn-haptic"
                            title="Resetear Contraseña"
                          >
                            <KeyRound size={12} /> Reset Clave
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Tarjetas Móviles de Usuarios */}
            <div className="md:hidden space-y-2">
              {users.map(u => (
                <div key={u.id || u.user_email} className="p-3 bg-muted/20 border border-border rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-foreground truncate min-w-0">{u.user_email || u.user_id}</span>
                    <span className="bg-primary/10 text-primary px-2 py-0.5 rounded font-mono text-[10px] uppercase font-bold border border-primary/20 shrink-0">
                      {u.role}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-border/50 text-[11px] text-muted-foreground">
                    <span>{u.created_at ? new Date(u.created_at).toLocaleDateString() : 'N/A'}</span>
                    {u.user_email && (
                      <button
                        onClick={() => handleResetPassword(u.user_email)}
                        className="px-2.5 py-1 rounded bg-muted hover:bg-accent text-foreground text-[11px] font-semibold border border-border inline-flex items-center gap-1 btn-haptic"
                      >
                        <KeyRound size={12} /> Reset Clave
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Arquitectura Modular */}
      <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-border/60 bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-foreground flex items-center gap-2 text-base sm:text-lg">
              <LayoutTemplate size={20} className="text-primary"/> Configuración de Módulos
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Enciende o apaga aplicaciones completas. Expande un módulo encendido para ajustar sus opciones finas.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="w-full sm:w-auto bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-xs btn-haptic shrink-0"
          >
            <Save size={15} />
            <span>{isSaving ? 'Guardando...' : 'Guardar Módulos'}</span>
          </button>
        </div>
        
        {/* Filtros de Categorías y Acciones Rápidas */}
        <div className="p-3 sm:p-4 bg-muted/10 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'comercial', label: 'Comercial' },
              { id: 'operaciones', label: 'Operaciones' },
              { id: 'salud', label: 'Salud' },
              { id: 'servicios', label: 'Servicios' }
            ].map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setModulesCategoryFilter(cat.id as any)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all btn-haptic ${
                  modulesCategoryFilter === cat.id
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveModules(ALL_MODULES.map(m => m.id))}
              className="text-xs font-bold text-primary hover:underline px-2 py-1 btn-haptic"
            >
              Activar Todos
            </button>
            <span className="text-muted-foreground text-xs">•</span>
            <button
              type="button"
              onClick={() => setActiveModules([])}
              className="text-xs font-bold text-muted-foreground hover:text-destructive hover:underline px-2 py-1 btn-haptic"
            >
              Desactivar Todos
            </button>
          </div>
        </div>

        <div className="divide-y divide-border/60">
          {ALL_MODULES
            .filter(mod => modulesCategoryFilter === 'all' || mod.category === modulesCategoryFilter)
            .map(mod => {
            const isActive = isModuleActiveInState(mod.id);
            const isExpanded = expandedModule === mod.id;
            const hasFeatures = mod.features.length > 0;

            return (
              <div key={mod.id} className={`transition-colors ${isExpanded ? 'bg-muted/30' : 'hover:bg-muted/10'}`}>
                {/* Cabecera del Módulo */}
                <div 
                  className={`flex items-center justify-between p-3.5 sm:p-5 cursor-pointer ${!isActive ? 'opacity-60' : ''}`}
                  onClick={() => {
                    if (isActive && hasFeatures) {
                      setExpandedModule(isExpanded ? null : mod.id);
                    }
                  }}
                >
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 pr-2">
                    {hasFeatures && isActive ? (
                      <div className="text-muted-foreground shrink-0">
                        {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </div>
                    ) : (
                      <div className="w-4 shrink-0" />
                    )}
                    <span className={`font-bold text-xs sm:text-base leading-snug break-words ${isActive ? 'text-foreground' : 'text-muted-foreground'}`}>
                      {mod.name}
                    </span>
                    {hasFeatures && (
                      <span className="hidden sm:inline-block bg-muted text-muted-foreground text-[10px] font-bold px-2 py-0.5 rounded-md ml-1 border border-border shrink-0">
                        {mod.features.length} Ajustes
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isActive && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenModuleInERP(mod.id);
                        }}
                        className="text-[10px] sm:text-[11px] font-bold text-primary hover:text-primary/90 bg-primary/10 hover:bg-primary/20 border border-primary/20 px-2 sm:px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 btn-haptic cursor-pointer shadow-2xs"
                        title={`Acceder directamente al módulo ${mod.name} en el ERP`}
                      >
                        <span>Abrir</span>
                        <span className="text-[9px]">↗</span>
                      </button>
                    )}
                    <button 
                      type="button"
                      onClick={(e) => toggleModule(mod.id, e)}
                      className="p-1 -m-1 btn-haptic"
                      title={isActive ? 'Desactivar módulo' : 'Activar módulo'}
                    >
                      {isActive 
                        ? <ToggleRight size={28} className="text-emerald-500 sm:w-8 sm:h-8" />
                        : <ToggleLeft size={28} className="text-muted-foreground/40 sm:w-8 sm:h-8" />
                      }
                    </button>
                  </div>
                </div>

                {/* Configuraciones Internas (Feature Flags) */}
                {isExpanded && isActive && hasFeatures && (
                  <div className="px-3 sm:px-12 pb-4 pt-1 bg-muted/20 border-t border-border/60">
                    <div className="flex items-center gap-2 text-xs font-bold text-primary mb-4 uppercase tracking-widest">
                      <Settings2 size={14} /> Opciones Internas
                    </div>
                    <div className="space-y-1">
                      {mod.features.map(feat => {
                        const isEnabled = featureFlags[feat.key] !== false; // true by default si es undefined
                        return (
                          <div key={feat.key} className="flex items-center justify-between p-3 sm:p-4 bg-card rounded-xl border border-border hover:border-primary/20 transition-colors">
                            <span className="text-xs sm:text-sm font-medium text-foreground leading-tight pr-4">
                              {feat.label}
                            </span>
                            <button 
                              onClick={() => toggleFeature(feat.key)} 
                              className="shrink-0 p-1 -m-1 btn-haptic"
                            >
                              {isEnabled 
                                ? <ToggleRight size={28} className="text-primary" />
                                : <ToggleLeft size={28} className="text-muted-foreground/40" />
                              }
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Footer de Configuración de Módulos */}
        <div className="p-4 sm:p-5 bg-muted/20 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs font-bold text-muted-foreground text-center sm:text-left">
            <span className="text-primary font-black">{activeModules.length}</span> de {ALL_MODULES.length} módulos habilitados
            {hasUnsavedChanges && (
              <span className="block sm:inline sm:ml-2 text-emerald-500 font-extrabold mt-1 sm:mt-0">
                • Cambios pendientes por guardar
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="w-full sm:w-auto bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs btn-haptic shrink-0"
          >
            <Save size={16} />
            <span>{isSaving ? 'Guardando...' : 'Confirmar y Guardar Módulos'}</span>
          </button>
        </div>
      </div>

      {/* Modal Crear Usuario */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <button
              onClick={() => setIsUserModalOpen(false)}
              className="absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors"
            >
              <X size={20} />
            </button>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                <UserPlus size={20} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-foreground">Nuevo Miembro / Acceso</h3>
                <p className="text-xs text-muted-foreground">Crear cuenta con acceso inmediato a este negocio</p>
              </div>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-foreground uppercase tracking-wider block mb-1.5">
                  Correo Electrónico *
                </label>
                <input
                  type="email"
                  required
                  placeholder="empleado@empresa.com"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-foreground text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all placeholder:text-muted-foreground"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground uppercase tracking-wider block mb-1.5">
                  Contraseña Temporal * (mínimo 6 caracteres)
                </label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-foreground text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all placeholder:text-muted-foreground"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground uppercase tracking-wider block mb-1.5">
                  Rol en el Sistema
                </label>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-foreground text-sm focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                >
                  <option value="seller">Ventas / Cajero</option>
                  <option value="technician">Técnico / Operativo</option>
                  <option value="manager">Gerente (Inventario, Ventas, Reportes)</option>
                  <option value="owner">Dueño / Administrador</option>
                </select>
              </div>

              <div className="flex gap-3 pt-4 border-t border-border justify-end">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingUser}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 shadow-xs disabled:opacity-50 btn-haptic"
                >
                  {isSubmittingUser ? 'Creando...' : 'Crear Acceso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Barra Flotante Sticky de Confirmación de Cambios */}
      {hasUnsavedChanges && (
        <aside 
          aria-label="Confirmación de cambios pendientes"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[94%] max-w-md bg-emerald-600/95 backdrop-blur-xl text-white p-3 rounded-2xl shadow-2xl flex items-center justify-between gap-3 animate-in slide-in-from-bottom-4 duration-200 border border-emerald-400/50"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse shrink-0" />
            <span className="text-xs font-bold truncate">Tienes cambios sin guardar</span>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="bg-white text-emerald-700 hover:bg-emerald-50 px-4 py-2 rounded-xl text-xs font-black shrink-0 shadow-sm flex items-center gap-1.5 btn-haptic cursor-pointer"
          >
            <Save size={14} />
            <span>{isSaving ? 'Guardando...' : 'Confirmar y Guardar'}</span>
          </button>
        </aside>
      )}
    </div>
  );
}
