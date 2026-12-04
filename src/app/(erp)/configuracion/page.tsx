'use client';

import { useState, useEffect, useMemo } from 'react';
import { useERPStore } from '@/store/useERPStore';
import { updateTenantSettings, createTenantUserAction } from '@/app/actions/tenant';
import { useActionActor } from '@/hooks/useActionActor';
import { UserRole } from '@/lib/rbac';
import { 
  ArrowLeft, Save, Building2, Globe, Image as ImageIcon, 
  AlertTriangle, CheckCircle2, Smartphone, UserPlus, Shield,
  Sparkles, Landmark, Trash2, Plus, Phone, MapPin, Printer, Receipt, CreditCard, X, Scale, Lock, ShieldCheck
} from 'lucide-react';
import {
  getBankAccountsAction,
  createBankAccountAction,
  deleteBankAccountAction,
  BankAccount
} from '@/app/actions/bankAccounts';
import { saveTenantAccountingSettingsAction } from '@/app/actions/accounting';
import { DEFAULT_TENANT_ACCOUNTING_SETTINGS, ACCOUNTING_PROFILE_LABELS } from '@/lib/core/accounting/chartOfAccounts';
import { TenantAccountingSettings, AccountingBusinessProfile } from '@/types/accounting';
import Link from 'next/link';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

interface AvailableModuleItem {
  id: string;
  name: string;
}

const AVAILABLE_MODULES: AvailableModuleItem[] = [
  { id: 'caja', name: 'Caja POS' },
  { id: 'clientes', name: 'CRM (Clientes)' },
  { id: 'inventario', name: 'Inventario' },
  { id: 'calendario', name: 'Citas y Turnos' },
  { id: 'odontologia', name: 'Odontología' },
  { id: 'ginecologia', name: 'Ginecología & Obstetricia' },
  { id: 'clinica', name: 'Clínica Médica' },
  { id: 'barberia', name: 'Barbería' },
  { id: 'grooming', name: 'Peluquería Canina' },
  { id: 'whatsapp', name: 'WhatsApp CRM' },
  { id: 'kanban', name: 'Órdenes de Trabajo' },
  { id: 'equipo', name: 'Personal & Nómina' },
  { id: 'compras', name: 'Compras y Proveedores' },
  { id: 'contabilidad', name: 'Contabilidad' },
  { id: 'estadisticas', name: 'Estadísticas & Reportes' },
  { id: 'franquicias', name: 'Franquicias' },
  { id: 'config', name: 'Ajustes del Sistema' },
];

export default function ConfiguracionPage() {
  const currentTenant = useERPStore(s => s.currentTenant);
  const setCurrentTenant = useERPStore(s => s.setCurrentTenant);
  const session = useERPStore(s => s.session);
  const actor = useActionActor();

  const isOwnerOrAdmin = session?.role === 'owner' || session?.role === 'manager' || session?.role === 'superadmin';
  
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [formData, setFormData] = useState({
    name: '',
    tax_id: '',
    phone: '',
    address: '',
    printer_paper_width: '80mm',
    currency: 'USD',
    language: 'es',
    logo_url: '',
    mobile_dock_modules: [] as string[]
  });

  // Estado para Régimen Fiscal & Desglose de Impuestos (Opt-In por Región / Desactivado por defecto)
  const [fiscalSettings, setFiscalSettings] = useState({
    taxes_enabled: false,
    region: 'exento_salud',
    tax_rate: 0,
    enable_igtf: false,
    igtf_rate: 3,
  });

  // Estado para Cuentas Bancarias & Pago Móvil
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [newAccount, setNewAccount] = useState({
    bank_name: '',
    account_type: 'pago_movil',
    account_number: '',
    holder_name: '',
    tax_id: '',
    phone: '',
    email: '',
    notes: ''
  });

  // Estado para Creación de Cuentas por el Administrador (Solo Dueño)
  const [newUserData, setNewUserData] = useState<{ email: string; password: string; role: UserRole }>({
    email: '',
    password: '',
    role: 'seller'
  });
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [createUserSuccess, setCreateUserSuccess] = useState<string | null>(null);
  const [createUserError, setCreateUserError] = useState<string | null>(null);

  // Módulos activos reales del tenant (purgando estrictamente 'catalogo')
  const fallbackModules = useMemo(() => [
    'caja', 'clientes', 'inventario', 'compras', 'contabilidad', 'calendario', 
    'odontologia', 'clinica', 'med_general', 'med_pediatria', 'med_ginecologia', 
    'med_dermatologia', 'med_traumatologia', 'med_oftalmologia', 'barberia', 
    'grooming', 'whatsapp', 'kanban', 'equipo', 'estadisticas', 'franquicias', 
    'config', 'apps'
  ], []);

  const tenantActiveModules = useMemo(() => {
    const raw = (currentTenant?.active_modules && Array.isArray(currentTenant.active_modules) && currentTenant.active_modules.length > 0)
      ? currentTenant.active_modules
      : ((currentTenant?.metadata as any)?.active_modules && Array.isArray((currentTenant?.metadata as any).active_modules))
        ? (currentTenant?.metadata as any).active_modules
        : fallbackModules;
    return raw.filter((m: string) => m !== 'catalogo');
  }, [currentTenant?.active_modules, currentTenant?.metadata, fallbackModules]);

  const availableDockModules = useMemo(() => {
    return AVAILABLE_MODULES.filter(m => {
      if (m.id === 'clinica') {
        return tenantActiveModules.includes('clinica') || tenantActiveModules.some((t: string) => t.startsWith('med_'));
      }
      if (m.id === 'ginecologia') {
        return tenantActiveModules.includes('ginecologia') || tenantActiveModules.includes('med_ginecologia');
      }
      return tenantActiveModules.includes(m.id);
    });
  }, [tenantActiveModules]);

  const maxAllowedDock = Math.min(3, availableDockModules.length);

  useEffect(() => {
    if (currentTenant) {
      // Filtrar estrictamente cualquier módulo guardado para que pertenezca a los módulos disponibles activos
      const savedModules = ((currentTenant.metadata as any)?.mobile_dock_modules as string[]) || [];
      const sanitizedSaved = savedModules
        .map((m: string) => m === 'catalogo' ? 'inventario' : m)
        .filter((m: string) => availableDockModules.some(adm => adm.id === m));

      // Si no hay ninguno guardado válido, inicializar con los primeros módulos disponibles hasta maxAllowedDock
      const initialDockModules = sanitizedSaved.length > 0
        ? sanitizedSaved.slice(0, 3)
        : availableDockModules.slice(0, maxAllowedDock).map(m => m.id);

      setFormData({
        name: currentTenant.name || '',
        tax_id: (currentTenant.metadata as any)?.tax_id || (currentTenant.metadata as any)?.rif || '',
        phone: (currentTenant.metadata as any)?.phone || '',
        address: (currentTenant.metadata as any)?.address || '',
        printer_paper_width: (currentTenant.metadata as any)?.printer_paper_width || '80mm',
        currency: (currentTenant.metadata as any)?.currency || 'USD',
        language: (currentTenant.metadata as any)?.language || 'es',
        logo_url: (currentTenant.metadata as any)?.logo_url || '',
        mobile_dock_modules: initialDockModules
      });

      const tenantFiscal = (currentTenant.metadata as any)?.fiscal_settings || {};
      setFiscalSettings({
        taxes_enabled: Boolean(tenantFiscal.taxes_enabled),
        region: tenantFiscal.region || 'exento_salud',
        tax_rate: typeof tenantFiscal.tax_rate === 'number' ? tenantFiscal.tax_rate : ((currentTenant.metadata as any)?.tax_rate || 0),
        enable_igtf: Boolean(tenantFiscal.enable_igtf),
        igtf_rate: typeof tenantFiscal.igtf_rate === 'number' ? tenantFiscal.igtf_rate : 3,
      });

      if (actor) {
        setIsLoadingAccounts(true);
        getBankAccountsAction(currentTenant.id, actor).then(res => {
          if (res.success && res.accounts) {
            setBankAccounts(res.accounts);
          }
        }).finally(() => setIsLoadingAccounts(false));
      }
    }
  }, [currentTenant, actor, availableDockModules, maxAllowedDock]);

  const [isSavingDock, setIsSavingDock] = useState(false);
  const [dockSaveFeedback, setDockSaveFeedback] = useState<string | null>(null);

  const toggleDockModule = (moduleId: string) => {
    // Solo permitir interactuar con módulos válidos y activos en el tenant
    if (!availableDockModules.some((m: AvailableModuleItem) => m.id === moduleId)) return;

    setFormData(prev => {
      // Purgar cualquier módulo inactivo previo para no arrastrar módulos fantasma
      const cleanCurrent = prev.mobile_dock_modules.filter((m: string) => 
        availableDockModules.some((adm: AvailableModuleItem) => adm.id === m)
      );
      const isSelected = cleanCurrent.includes(moduleId);
      if (isSelected) {
        return { ...prev, mobile_dock_modules: cleanCurrent.filter((m: string) => m !== moduleId) };
      } else {
        if (cleanCurrent.length >= 3) {
          return { ...prev, mobile_dock_modules: cleanCurrent }; // MÁXIMO 3 módulos adicionales
        }
        return { ...prev, mobile_dock_modules: [...cleanCurrent, moduleId] };
      }
    });
  };

  const handleSaveMobileDock = async (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (!currentTenant || !actor) return;
    setIsSavingDock(true);
    setDockSaveFeedback(null);
    try {
      const cleanDockModules = formData.mobile_dock_modules
        .filter((m: string) => availableDockModules.some((adm: AvailableModuleItem) => adm.id === m))
        .slice(0, 3);

      const updatedMetadata = {
        ...currentTenant.metadata,
        mobile_dock_modules: cleanDockModules
      };
      const result = await updateTenantSettings(currentTenant.id, currentTenant.name, updatedMetadata, undefined, actor);
      if (!result.success) throw new Error(result.error);

      setCurrentTenant({
        ...currentTenant,
        metadata: updatedMetadata
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem(`rendo_mobile_dock:${currentTenant.id}`, JSON.stringify(cleanDockModules));
      }
      setDockSaveFeedback('¡Accesos rápidos guardados con éxito!');
      setTimeout(() => setDockSaveFeedback(null), 3500);
    } catch (err: unknown) {
      setDockSaveFeedback('Error al guardar: ' + ((err as Error).message || 'Error desconocido'));
    } finally {
      setIsSavingDock(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTenant) return;

    setIsLoading(true);
    setError(null);
    setIsSuccess(false);

    try {
      const cleanDockModules = formData.mobile_dock_modules
        .filter((m: string) => availableDockModules.some((adm: AvailableModuleItem) => adm.id === m))
        .slice(0, 3);

      const metadata = {
        ...currentTenant.metadata,
        tax_id: formData.tax_id,
        rif: formData.tax_id,
        phone: formData.phone,
        address: formData.address,
        printer_paper_width: formData.printer_paper_width,
        currency: formData.currency,
        language: formData.language,
        logo_url: formData.logo_url,
        mobile_dock_modules: cleanDockModules,
      };

      if (!actor) {
        throw new Error('No se detectó una sesión activa con token de seguridad.');
      }

      const result = await updateTenantSettings(currentTenant.id, formData.name, metadata, undefined, actor);
      
      if (!result.success) throw new Error(result.error);

      // Actualizar estado local inmediatamente para reflejar cambios en toda la app
      setCurrentTenant({
        ...currentTenant,
        name: formData.name,
        metadata
      });

      setIsSuccess(true);
      setTimeout(() => setIsSuccess(false), 3000);
    } catch (err: unknown) {
      setError((err as Error).message || 'Error al guardar la configuración');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTenant || !actor) return;
    setAccountSaving(true);
    setAccountError(null);
    setAccountSuccess(null);
    try {
      const res = await createBankAccountAction(newAccount, currentTenant.id, actor);
      if (!res.success || !res.account) throw new Error(res.error || 'No se pudo guardar la cuenta');
      setBankAccounts([res.account, ...bankAccounts]);
      setAccountSuccess('Cuenta bancaria registrada correctamente.');
      setIsAccountModalOpen(false);
      setNewAccount({
        bank_name: '',
        account_type: 'pago_movil',
        account_number: '',
        holder_name: '',
        tax_id: '',
        phone: '',
        email: '',
        notes: ''
      });
      setTimeout(() => setAccountSuccess(null), 4000);
    } catch (err: any) {
      setAccountError(err.message || 'Error al guardar');
    } finally {
      setAccountSaving(false);
    }
  };

  const handleDeleteAccount = async (accId: string) => {
    if (!currentTenant || !actor) return;
    if (!confirm('¿Estás seguro de eliminar esta cuenta bancaria?')) return;
    try {
      const res = await deleteBankAccountAction(accId, currentTenant.id, actor);
      if (res.success) {
        setBankAccounts(prev => prev.filter(a => a.id !== accId));
      } else {
        alert(res.error || 'No se pudo eliminar la cuenta');
      }
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTenant?.id || !actor) return;
    setCreateUserError(null);
    setCreateUserSuccess(null);

    if (!newUserData.email || !newUserData.password) {
      setCreateUserError('Correo y contraseña son obligatorios.');
      return;
    }
    if (newUserData.password.length < 6) {
      setCreateUserError('La contraseña temporal debe tener al menos 6 caracteres.');
      return;
    }

    setIsCreatingUser(true);
    try {
      const res = await createTenantUserAction(
        currentTenant.id,
        newUserData.email,
        newUserData.password,
        newUserData.role,
        actor
      );
      if (!res.success) throw new Error(res.error);
      setCreateUserSuccess(`¡Cuenta creada con éxito para ${newUserData.email}! El usuario ya puede iniciar sesión con la contraseña indicada.`);
      setNewUserData({ email: '', password: '', role: 'seller' });
      setTimeout(() => setCreateUserSuccess(null), 6000);
    } catch (err: any) {
      setCreateUserError(err.message || 'Error al crear la cuenta de usuario');
    } finally {
      setIsCreatingUser(false);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-foreground tracking-tight">Ajustes del Sistema</h1>
          <p className="text-slate-500 font-medium mt-1 mb-8">Personaliza la configuración de tu instancia de negocio</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Alertas */}
        {error && (
          <div className="p-4 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-sm font-medium rounded-2xl flex items-center gap-3">
            <AlertTriangle size={18} />
            {error}
          </div>
        )}
        {isSuccess && (
          <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-sm font-medium rounded-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
            <CheckCircle2 size={18} />
            Configuración guardada exitosamente
          </div>
        )}

        {/* Sección: Perfil de Empresa */}
        <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm">
          <h2 className="text-lg font-bold text-foreground mb-6 flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Building2 size={16} />
            </div>
            Perfil de Empresa
          </h2>
          
          <div className="space-y-5">
            <Input
              label="Nombre del Negocio"
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
              icon={<Building2 size={18} />}
              required
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="RIF / Identificación Fiscal"
                placeholder="Ej: J-12345678-9"
                value={formData.tax_id}
                onChange={e => setFormData({ ...formData, tax_id: e.target.value })}
                icon={<Building2 size={18} />}
              />

              <Input
                label="Teléfono Principal del Negocio"
                placeholder="Ej: +58 412 1234567"
                value={formData.phone}
                onChange={e => setFormData({ ...formData, phone: e.target.value })}
                icon={<Phone size={18} />}
              />
            </div>

            <Input
              label="Dirección Fiscal o Ubicación Física"
              placeholder="Ej: Av. Principal, Edificio Central, Caracas"
              value={formData.address}
              onChange={e => setFormData({ ...formData, address: e.target.value })}
              icon={<MapPin size={18} />}
            />

            <Input
              label="URL del Logo (Opcional)"
              placeholder="https://ejemplo.com/logo.png"
              value={formData.logo_url}
              onChange={e => setFormData({ ...formData, logo_url: e.target.value })}
              icon={<ImageIcon size={18} />}
            />
            {formData.logo_url && (
              <div className="mt-2 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-border flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-900 border border-border flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={formData.logo_url} alt="Logo Preview" className="max-w-full max-h-full object-contain" onError={(e) => (e.currentTarget.style.display = 'none')} />
                </div>
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Vista Previa</span>
              </div>
            )}
          </div>
        </div>

        {/* Sección: Preferencias Regionales y POS */}
        <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm">
          <h2 className="text-lg font-bold text-foreground mb-6 flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-100 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Globe size={16} />
            </div>
            Preferencias Regionales y de Impresión POS
          </h2>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">Moneda Principal</label>
              <select
                value={formData.currency}
                onChange={e => setFormData({ ...formData, currency: e.target.value })}
                className="w-full bg-background border border-input rounded-xl px-4 py-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all appearance-none"
              >
                <option value="USD">Dólar Estadounidense (USD)</option>
                <option value="EUR">Euro (EUR)</option>
                <option value="MXN">Peso Mexicano (MXN)</option>
                <option value="COP">Peso Colombiano (COP)</option>
                <option value="VES">Bolívar (VES)</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">Idioma del Sistema</label>
              <select
                value={formData.language}
                onChange={e => setFormData({ ...formData, language: e.target.value })}
                className="w-full bg-background border border-input rounded-xl px-4 py-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all appearance-none"
              >
                <option value="es">Español</option>
                <option value="en">Inglés</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
                <Printer size={15} className="text-slate-400" />
                <span>Ancho de Ticket POS</span>
              </label>
              <select
                value={formData.printer_paper_width}
                onChange={e => setFormData({ ...formData, printer_paper_width: e.target.value })}
                className="w-full bg-background border border-input rounded-xl px-4 py-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all appearance-none"
              >
                <option value="80mm">80 mm (Estándar Térmico POS / TM-T20)</option>
                <option value="58mm">58 mm (Portátil Bluetooth / Reducido)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Sección: Régimen Fiscal & Certificación (Gobernanza Central Exclusiva Rendo Hub) */}
        <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 border-b border-border/60 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                  <Scale size={16} />
                </div>
                <h2 className="text-lg font-bold text-foreground">
                  Régimen Fiscal & Desglose Tributario
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                  <Lock size={10} /> Solo Lectura
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Estado fiscal certificado de la empresa. Este módulo rige la emisión de facturas y el libro de ventas contable.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black ${
                fiscalSettings.taxes_enabled
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-border'
              }`}>
                {fiscalSettings.taxes_enabled ? (
                  <>
                    <ShieldCheck size={14} className="text-emerald-500" />
                    Contribuyente Formal Activo
                  </>
                ) : (
                  <>
                    <Lock size={14} className="text-slate-400" />
                    Solo Gestión Interna (0% IVA)
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
            <div className="p-4 rounded-2xl bg-muted/30 border border-border/80">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                Localización / Jurisdicción
              </span>
              <div className="text-sm font-black text-foreground capitalize">
                {fiscalSettings.region === 've_seniat' ? 'Venezuela (SENIAT - Prov. 00093)' :
                 fiscalSettings.region === 'co_dian' ? 'Colombia (DIAN)' :
                 fiscalSettings.region === 'mx_sat' ? 'México (SAT)' :
                 fiscalSettings.region === 'exento_salud' ? 'Sector Salud (Exento Art. 18)' :
                 fiscalSettings.region}
              </div>
              <span className="text-[11px] text-muted-foreground mt-0.5 block">
                {fiscalSettings.taxes_enabled ? 'Facturación digital con validez fiscal' : 'Comprobantes y recibos internos'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-muted/30 border border-border/80">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                Alícuota IVA General
              </span>
              <div className="text-sm font-black text-foreground font-mono">
                {fiscalSettings.taxes_enabled ? `${fiscalSettings.tax_rate}%` : '0.00% (Exento)'}
              </div>
              <span className="text-[11px] text-muted-foreground mt-0.5 block">
                {fiscalSettings.taxes_enabled ? 'Aplicado en facturas y POS' : 'Sin recargo tributario al cliente'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-muted/30 border border-border/80">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                IGTF (Divisas / Moneda Extranjera)
              </span>
              <div className="text-sm font-black text-foreground font-mono">
                {fiscalSettings.taxes_enabled && fiscalSettings.enable_igtf ? `${fiscalSettings.igtf_rate}%` : 'No Aplica'}
              </div>
              <span className="text-[11px] text-muted-foreground mt-0.5 block">
                {fiscalSettings.taxes_enabled && fiscalSettings.enable_igtf ? 'Pagos en USD / Efectivo' : 'Desactivado por política'}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 flex items-start gap-3">
            <Lock size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-800 dark:text-amber-300/90 leading-relaxed space-y-1">
              <p className="font-bold">
                🔒 Parámetro administrativo bajo gobernanza central exclusiva (Rendo Hub)
              </p>
              <p>
                Para garantizar la inalterabilidad de los libros contables y prevenir discrepancias impositivas ante las autoridades tributarias, la activación o modificación de este régimen sólo puede ser realizada por el Administrador de Rendo Hub. Si requieres habilitar la facturación formal con Providencia SNAT/2026/00093 o modificar tus tasas, por favor contacta a tu asesor de cuenta.
              </p>
            </div>
          </div>
        </div>

        {/* Sección: Cuentas Bancarias & Pago Móvil */}
        <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Landmark size={16} />
                </div>
                Cuentas Bancarias & Pago Móvil
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Datos para transferencias que se sincronizan con Caja POS y los comandos automáticos de WhatsApp (/pago).
              </p>
            </div>
            <Button
              type="button"
              onClick={() => setIsAccountModalOpen(true)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 flex items-center gap-1.5 text-xs font-bold"
            >
              <Plus size={16} />
              Agregar Cuenta
            </Button>
          </div>

          {accountSuccess && (
            <div className="mb-4 p-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs rounded-xl flex items-center gap-2">
              <CheckCircle2 size={16} />
              {accountSuccess}
            </div>
          )}

          {bankAccounts.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-border rounded-2xl text-slate-400 text-xs space-y-2">
              <Landmark size={28} className="mx-auto opacity-30" />
              <p className="font-bold">No has registrado cuentas bancarias aún</p>
              <p className="text-[11px]">Agrega tu Pago Móvil, Zelle o cuentas de banco nacional.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {bankAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="p-4 bg-slate-50 dark:bg-slate-900/40 border border-border rounded-2xl flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 text-xs min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-foreground text-sm">{acc.bank_name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-black uppercase">
                        {acc.account_type.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 font-medium">Titular: {acc.holder_name}</p>
                    {acc.account_number && (
                      <p className="font-mono text-slate-500 text-[11px]">N°: {acc.account_number}</p>
                    )}
                    {acc.phone && (
                      <p className="font-mono text-blue-600 dark:text-blue-400 text-[11px]">📱 Pago Móvil: {acc.phone} {acc.tax_id ? `(${acc.tax_id})` : ''}</p>
                    )}
                    {acc.email && (
                      <p className="font-mono text-purple-600 dark:text-purple-400 text-[11px]">✉️ Zelle/Email: {acc.email}</p>
                    )}
                    {acc.account_type === 'binance' && (
                      <p className="font-mono text-yellow-600 dark:text-yellow-400 text-[11px]">🟡 Binance Pay ID: {acc.account_number || acc.email || acc.holder_name}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAccount(acc.id)}
                    className="p-2 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                    title="Eliminar cuenta bancaria"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sección: Navegación Móvil */}
        <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm">
          <h2 className="text-lg font-bold text-foreground mb-2 flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Smartphone size={16} />
            </div>
            Navegación Móvil (Acceso Rápido)
          </h2>
          <p className="text-xs font-medium text-slate-500 mb-6 max-w-2xl">
            Selecciona hasta 3 módulos para que aparezcan en la barra de navegación inferior en tu teléfono. El botón de Inicio siempre estará incluido por defecto (total 4 accesos rápidos óptimos).
          </p>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {availableDockModules.map((module: AvailableModuleItem) => {
              const isSelected = formData.mobile_dock_modules.includes(module.id);
              return (
                <div 
                  key={module.id}
                  onClick={() => toggleDockModule(module.id)}
                  className={`cursor-pointer p-4 rounded-2xl border-2 transition-all flex flex-col items-center gap-2 ${
                    isSelected 
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300' 
                      : 'border-border bg-background text-slate-600 dark:text-slate-400 hover:border-indigo-300'
                  }`}
                >
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mb-1 ${isSelected ? 'border-indigo-500 bg-indigo-500' : 'border-slate-300 dark:border-slate-700'}`}>
                    {isSelected && <CheckCircle2 size={12} className="text-white" />}
                  </div>
                  <span className="text-xs font-bold text-center">{module.name}</span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mt-6 pt-4 border-t border-border">
            {(() => {
              const activeSelectedCount = formData.mobile_dock_modules.filter((m: string) => 
                availableDockModules.some((adm: AvailableModuleItem) => adm.id === m)
              ).length;
              return (
                <p className="text-xs text-indigo-500 font-bold">
                  Seleccionados: {activeSelectedCount} de {maxAllowedDock} {maxAllowedDock < 3 ? '(máx. disponible en tu negocio)' : '(máx. 3)'} — Total con Inicio: {activeSelectedCount + 1} accesos
                </p>
              );
            })()}
            <div className="flex items-center gap-3 w-full sm:w-auto">
              {dockSaveFeedback && (
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 animate-in fade-in">
                  {dockSaveFeedback}
                </span>
              )}
              <Button
                type="button"
                onClick={handleSaveMobileDock}
                isLoading={isSavingDock}
                className="w-full sm:w-auto px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs btn-haptic"
              >
                <Save size={14} className="mr-1.5" />
                Guardar Accesos Rápidos
              </Button>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-4">
          <Button type="submit" isLoading={isLoading} className="w-full md:w-auto px-8 bg-primary hover:bg-primary/90 text-primary-foreground btn-haptic">
            <Save size={18} className="mr-2" />
            Guardar Cambios de Empresa
          </Button>
        </div>
      </form>

      {/* SECCIÓN: BALANCES Y CONTABILIDAD ADAPTABLE DE LA EMPRESA */}
      {isOwnerOrAdmin && currentTenant && (
        <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Scale size={16} />
                </div>
                Control de Balances y Contabilidad NIIF
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                Activa o quita los balances financieros que aplican a {currentTenant.name} y adapta el catálogo contable a tu giro.
              </p>
            </div>
            <select
              value={((currentTenant.metadata as any)?.accounting_settings?.business_profile || DEFAULT_TENANT_ACCOUNTING_SETTINGS.business_profile)}
              onChange={async (e) => {
                if (!actor) return;
                const res = await saveTenantAccountingSettingsAction(
                  currentTenant.id,
                  { business_profile: e.target.value as AccountingBusinessProfile },
                  actor
                );
                if (res.success && res.settings) {
                  setCurrentTenant({
                    ...currentTenant,
                    metadata: { ...(currentTenant.metadata || {}), accounting_settings: res.settings },
                  });
                }
              }}
              className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold text-foreground"
            >
              {(Object.keys(ACCOUNTING_PROFILE_LABELS) as AccountingBusinessProfile[]).map((k) => (
                <option key={k} value={k}>
                  {ACCOUNTING_PROFILE_LABELS[k].label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(
              [
                ['balances_visible', 'Mostrar Saldos / Balances'],
                ['enable_trial_balance', 'Balance de Comprobación'],
                ['enable_balance_sheet', 'Balance General (Situación)'],
                ['enable_income_statement', 'Estado de Resultados'],
                ['enable_bank_feed', 'Tarjetas Bancarias en Móvil'],
                ['hide_zero_accounts', 'Ocultar Cuentas en $0.00'],
              ] as Array<[keyof TenantAccountingSettings, string]>
            ).map(([field, label]) => {
              const curSettings: TenantAccountingSettings = {
                ...DEFAULT_TENANT_ACCOUNTING_SETTINGS,
                ...((currentTenant.metadata as any)?.accounting_settings || {}),
              };
              const isOn = Boolean(curSettings[field]);
              return (
                <button
                  key={field}
                  type="button"
                  onClick={async () => {
                    if (!actor) return;
                    const res = await saveTenantAccountingSettingsAction(
                      currentTenant.id,
                      { [field]: !isOn },
                      actor
                    );
                    if (res.success && res.settings) {
                      setCurrentTenant({
                        ...currentTenant,
                        metadata: { ...(currentTenant.metadata || {}), accounting_settings: res.settings },
                      });
                    }
                  }}
                  className={`p-3.5 rounded-2xl border text-left text-xs font-bold flex items-center justify-between transition-all btn-haptic ${
                    isOn
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-muted/40 border-border text-muted-foreground'
                  }`}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[11px]">{isOn ? 'ACTIVO' : 'OCULTO'}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SECCIÓN: CREAR Y GESTIONAR CUENTAS DE USUARIOS (SOLO ADMINISTRADORES) */}
      {isOwnerOrAdmin && (
        <div className="bg-card border border-border rounded-3xl p-6 md:p-8 shadow-sm space-y-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <UserPlus size={16} />
                </div>
                Creación de Cuentas de Acceso (Solo Administrador)
              </h2>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
                Exclusivo Dueño / Admin
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Crea y administra aquí las credenciales para los miembros de tu equipo. Por políticas de seguridad, las contraseñas quedan bajo el control exclusivo del Dueño de la empresa para evitar accesos no autorizados.
            </p>
          </div>

          {createUserError && (
            <div className="p-4 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-sm font-medium rounded-2xl flex items-center gap-3">
              <AlertTriangle size={18} />
              {createUserError}
            </div>
          )}

          {createUserSuccess && (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-sm font-medium rounded-2xl flex items-center gap-3 animate-in fade-in">
              <CheckCircle2 size={18} />
              {createUserSuccess}
            </div>
          )}

          <form onSubmit={handleCreateUser} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                type="email"
                label="Correo del Empleado *"
                placeholder="empleado@empresa.com"
                value={newUserData.email}
                onChange={e => setNewUserData({ ...newUserData, email: e.target.value })}
                required
              />
              <Input
                type="password"
                label="Contraseña Temporal *"
                placeholder="Clave inicial (mín. 6)"
                value={newUserData.password}
                onChange={e => setNewUserData({ ...newUserData, password: e.target.value })}
                required
              />
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">Rol de Permisos</label>
                <select
                  value={newUserData.role}
                  onChange={e => setNewUserData({ ...newUserData, role: e.target.value as UserRole })}
                  className="w-full bg-background border border-input rounded-xl px-4 py-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all appearance-none"
                >
                  <option value="seller">Ventas / Caja / Citas (seller)</option>
                  <option value="technician">Técnico / Operativo (technician)</option>
                  <option value="manager">Gerente / Administrador (manager)</option>
                  <option value="owner">Dueño / Acceso Total (owner)</option>
                </select>
              </div>
            </div>

            <Button type="submit" isLoading={isCreatingUser} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-6 py-2.5 rounded-xl transition-all">
              <UserPlus size={15} className="mr-2" />
              Crear Cuenta y Asignar Acceso
            </Button>
          </form>
        </div>
      )}

      {/* Modal para Agregar Cuenta Bancaria */}
      {isAccountModalOpen && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-3xl w-full max-w-md shadow-2xl p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-bold text-foreground text-base flex items-center gap-2">
                <Landmark size={18} className="text-emerald-600" />
                Nueva Cuenta Bancaria / Pago Móvil
              </h3>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-foreground rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            {accountError && (
              <div className="p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 text-red-600 text-xs rounded-xl">
                {accountError}
              </div>
            )}

            <form onSubmit={handleCreateAccount} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-foreground mb-1">Tipo de Cuenta *</label>
                <select
                  value={newAccount.account_type}
                  onChange={e => setNewAccount({ ...newAccount, account_type: e.target.value })}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 font-medium"
                >
                  <option value="pago_movil">📱 Pago Móvil</option>
                  <option value="zelle">📱 Zelle ($)</option>
                  <option value="binance">🟡 Binance Pay (USDT / Crypto)</option>
                  <option value="corriente">🏦 Cuenta Corriente</option>
                  <option value="ahorro">🏦 Cuenta de Ahorro</option>
                  <option value="otro">💳 Otro Método</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-foreground mb-1">Banco / Entidad *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Banesco, Banco de Venezuela, Mercantil, Wells Fargo"
                  value={newAccount.bank_name}
                  onChange={e => setNewAccount({ ...newAccount, bank_name: e.target.value })}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-foreground"
                />
              </div>

              <div>
                <label className="block font-bold text-foreground mb-1">Nombre del Titular *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Mi Empresa C.A. o Nombre Personal"
                  value={newAccount.holder_name}
                  onChange={e => setNewAccount({ ...newAccount, holder_name: e.target.value })}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-foreground"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-foreground mb-1">Cédula / RIF</label>
                  <input
                    type="text"
                    placeholder="V-12345678 o J-..."
                    value={newAccount.tax_id}
                    onChange={e => setNewAccount({ ...newAccount, tax_id: e.target.value })}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="block font-bold text-foreground mb-1">Teléfono (Pago Móvil)</label>
                  <input
                    type="text"
                    placeholder="04121234567"
                    value={newAccount.phone}
                    onChange={e => setNewAccount({ ...newAccount, phone: e.target.value })}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-foreground"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-foreground mb-1">Número de Cuenta (o Binance Pay ID)</label>
                <input
                  type="text"
                  placeholder="01340000000000000000 o Pay ID 12345678"
                  value={newAccount.account_number}
                  onChange={e => setNewAccount({ ...newAccount, account_number: e.target.value })}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-foreground font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-foreground mb-1">Correo Electrónico (Zelle / Binance / PayPal)</label>
                <input
                  type="email"
                  placeholder="pagos@empresa.com"
                  value={newAccount.email}
                  onChange={e => setNewAccount({ ...newAccount, email: e.target.value })}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-foreground"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAccountModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={accountSaving}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {accountSaving ? 'Guardando...' : 'Guardar Cuenta'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
