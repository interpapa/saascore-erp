'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  Users, 
  Box, 
  Scale, 
  CalendarDays, 
  MessageCircle, 
  Settings, 
  Crown, 
  Wrench,
  ShoppingCart,
  KanbanSquare,
  Building2,
  PlugZap,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Stethoscope,
  Scissors,
  Dog,
  LayoutGrid,
  HeartPulse,
  Baby,
  CreditCard,
  Factory,
  Heart,
  Sparkles,
  Bone,
  Eye,
  ExternalLink
} from 'lucide-react';

function getModuleHref(id: string): string {
  if (id === 'config') return '/configuracion';
  if (id === 'ai_scribe') return '/ginecologia';
  if (id === 'med_general') return '/clinica?spec=med_general';
  if (['cardiologia', 'pediatria', 'dermatologia', 'traumatologia', 'oftalmologia'].includes(id)) {
    return '/clinica?spec=' + id;
  }
  return '/' + id;
}
import { useERPStore } from '@/store/useERPStore';
import { useTenantResolver } from '@/hooks/useTenantResolver';
import { updateTenantSettings } from '@/app/actions/tenant';
import { useToast } from '@/components/core/ToastProvider';
import { useActionActor } from '@/hooks/useActionActor';
import { resolveDependenciesForActivation, checkModuleDeactivationDependencies } from '@/lib/core/kernel/moduleRegistry';

interface AppModule {
  id: string;
  name: string;
  category: 'comercial' | 'operaciones' | 'salud' | 'finanzas' | 'administracion';
  icon: unknown;
  gradient: string;
  description: string;
  isCore?: boolean;
}

export default function AppsManagerPage() {
  const { currentTenant, setCurrentTenant, session } = useERPStore();
  const tenant = useTenantResolver();
  const actor = useActionActor();
  const { toast } = useToast();

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [activeModules, setActiveModules] = useState<string[]>([
    'caja', 'clientes', 'catalogo', 'compras', 'contabilidad', 'estadisticas', 'calendario', 'whatsapp', 'kanban', 'odontologia', 'equipo', 'franquicias', 'config'
  ]);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const modules = currentTenant?.active_modules || (currentTenant?.metadata as { active_modules?: string[] })?.active_modules;
    if (modules && Array.isArray(modules) && modules.length > 0) {
      setActiveModules(modules);
    }
  }, [currentTenant]);

  const modulesList: AppModule[] = [
    { id: 'caja', name: 'Caja POS', category: 'comercial', icon: Wrench, gradient: 'from-emerald-500 to-teal-600', description: 'Registro de ventas en mostrador, emisión de tickets y cobros rápidos.' },
    { id: 'clientes', name: 'Directorio CRM', category: 'comercial', icon: Users, gradient: 'from-blue-500 to-indigo-600', description: 'Fichas de clientes, historial de compras y saldos por cobrar.' },
    { id: 'inventario', name: 'Inventario de Mercancías', category: 'operaciones', icon: Box, gradient: 'from-violet-500 to-purple-600', description: 'Control de existencias, costos de adquisición, valuación de activos, stock mínimo y reposición.' },
    { id: 'compras', name: 'Compras y Proveedores', category: 'operaciones', icon: ShoppingCart, gradient: 'from-orange-500 to-amber-600', description: 'Órdenes de compra, recepción de mercadería y validación 3-Way Match.' },
    { id: 'contabilidad', name: 'Contabilidad NIIF', category: 'finanzas', icon: Scale, gradient: 'from-slate-800 to-slate-900', description: 'Libro mayor de partida doble, balance de comprobación y diario general.' },
    { id: 'estadisticas', name: 'Reportes & Estadísticas', category: 'finanzas', icon: ShieldCheck, gradient: 'from-sky-400 to-blue-500', description: 'Métricas gerenciales, análisis de rendimiento y reportes ejecutivos.' }, // FIX A1
    { id: 'calendario', name: 'Citas y Turnos', category: 'operaciones', icon: CalendarDays, gradient: 'from-blue-400 to-blue-600', description: 'Agenda de atención a clientes, asignación de técnicos y programación de servicios.' },
    { id: 'whatsapp', name: 'WhatsApp CRM', category: 'comercial', icon: MessageCircle, gradient: 'from-green-400 to-emerald-600', description: 'Bandeja omnicanal de soporte con chat en tiempo real y vinculación a clientes.' },
    { id: 'kanban', name: 'Órdenes de Trabajo', category: 'operaciones', icon: KanbanSquare, gradient: 'from-yellow-400 to-orange-500', description: 'Tablero visual de seguimiento de servicios, diagnósticos y reparaciones.' },
    { id: 'odontologia', name: 'Odontología & Salud Dental', category: 'salud', icon: Stethoscope, gradient: 'from-teal-400 to-cyan-600', description: 'Odontograma digital FDI interactivo, ortodoncia con brackets, endodoncia, periodoncia y planes de tratamiento.' },
    { id: 'ginecologia', name: 'Ginecología & Obstetricia', category: 'salud', icon: Baby, gradient: 'from-pink-500 to-rose-600', description: 'Fórmula obstétrica G-P-C-A, gestograma interactivo por FUM, control prenatal, citología Bethesda y colposcopia.' },
    { id: 'cardiologia', name: 'Cardiología & Cardiovascular', category: 'salud', icon: Heart, gradient: 'from-rose-600 to-red-700', description: 'Evaluación cardiológica, ECG de 12 derivaciones, hipertensión arterial, MAPA y Holter de arritmia.' },
    { id: 'pediatria', name: 'Pediatría & Puericultura', category: 'salud', icon: Baby, gradient: 'from-amber-400 to-orange-500', description: 'Control de niño sano, percentiles antropométricos OMS, esquema de inmunización y dosis por kg.' },
    { id: 'dermatologia', name: 'Dermatología & Estética', category: 'salud', icon: Sparkles, gradient: 'from-purple-400 to-pink-500', description: 'Fototipo de Fitzpatrick, regla dermatoscópica ABCDE, mapeo de lesiones cutáneas y dermoestética.' },
    { id: 'traumatologia', name: 'Traumatología & Fisioterapia', category: 'salud', icon: Bone, gradient: 'from-blue-600 to-indigo-700', description: 'Goniometría articular (ROM), fuerza muscular de Daniels, maniobras ortopédicas y rehabilitación.' },
    { id: 'oftalmologia', name: 'Oftalmología & Optometría', category: 'salud', icon: Eye, gradient: 'from-teal-500 to-emerald-700', description: 'Agudeza visual Snellen, refracción subjetiva OD/OI (Esfera, Cilindro, Eje) y tonometría ocular.' },
    { id: 'med_general', name: 'Medicina General e Interna', category: 'salud', icon: Stethoscope, gradient: 'from-cyan-500 to-blue-600', description: 'Consulta integral de medicina interna, evaluación por sistemas, riesgo cardiovascular y PAM.' },
    { id: 'clinica', name: 'Clínica Médica Multi-Especialidad', category: 'salud', icon: HeartPulse, gradient: 'from-rose-500 to-red-600', description: 'Historia médica unificada, triaje de signos vitales, evolución SOAP, récipe digital y estación médica.' },
    { id: 'ai_scribe', name: 'Escriba Clínico IA por Voz (MVP)', category: 'salud', icon: Sparkles, gradient: 'from-pink-500 to-purple-600', description: 'Escucha la consulta gineco-obstétrica y pre-llena automáticamente SOAP, CIE-10, récipe y servicios hacia Caja POS.' },
    { id: 'barberia', name: 'Barbería & Estilo Masculino', category: 'operaciones', icon: Scissors, gradient: 'from-amber-600 to-stone-800', description: 'Estación de silla de barbero, turnos walk-in en sala, ritual de toalla caliente, cortes fade y comisiones de estilistas.' },
    { id: 'grooming', name: 'Peluquería & Spa Canino', category: 'operaciones', icon: Dog, gradient: 'from-emerald-500 to-teal-700', description: 'Ficha de mascotas, razas, tipos de manto, control de temperamento, inspección de nudos/parásitos y pipeline de baño/corte.' },
    { id: 'suscripciones', name: 'Suscripciones & Membresías', category: 'comercial', icon: CreditCard, gradient: 'from-indigo-500 to-purple-600', description: 'Planes recurrentes, academias, cortes de cobro, extensiones de ciclo, semáforo de mora y WhatsApp.' },
    { id: 'produccion', name: 'Producción & Recetas (MRP)', category: 'operaciones', icon: Factory, gradient: 'from-amber-500 to-orange-600', description: 'Formulación y listas de materiales (BOM), escandallos, cálculo de costo unitario y transformación de materias primas.' },
    { id: 'equipo', name: 'Personal & Nómina', category: 'administracion', icon: Users, gradient: 'from-indigo-400 to-indigo-600', description: 'Registro de empleados, marcaje de asistencia y liquidación de sueldos.' },
    { id: 'franquicias', name: 'Franquicias & Sedes', category: 'administracion', icon: Building2, gradient: 'from-cyan-500 to-blue-600', description: 'Control de múltiples locales, sucursales y consolidación de ingresos.' },
    { id: 'config', name: 'Ajustes del Sistema', category: 'administracion', icon: Settings, gradient: 'from-slate-500 to-slate-700', description: 'Datos del negocio, logotipo y moneda principal.', isCore: true },
  ];

  const handleToggleModule = async (moduleId: string) => {
    if (!currentTenant) return;

    if (session?.role !== 'owner' && session?.role !== 'manager' && session?.role !== 'superadmin') {
      toast({
        variant: 'error',
        title: 'Sin permisos',
        description: 'Solo el propietario o administrador puede activar o desactivar módulos.',
      });
      return;
    }

    const isTargetInventory = moduleId === 'inventario' || moduleId === 'catalogo';
    const isInstalled = isTargetInventory
      ? (activeModules.includes('inventario') || activeModules.includes('catalogo'))
      : activeModules.includes(moduleId);

    let updatedModules: string[];
    let autoActivatedNames: string[] = [];

    if (isInstalled) {
      // Validación de Dependencias Bloqueantes al Desactivar
      const check = checkModuleDeactivationDependencies(moduleId, activeModules);
      if (!check.canDeactivate) {
        const blockingNames = check.blockingModules.map(m => m.name).join(', ');
        toast({
          variant: 'error',
          title: 'Dependencia Requerida',
          description: `No puedes desactivar "${modulesList.find(m => m.id === moduleId)?.name || moduleId}" porque los siguientes módulos activos dependen de él: ${blockingNames}.`,
        });
        return;
      }

      if (isTargetInventory) {
        updatedModules = activeModules.filter(m => m !== 'inventario' && m !== 'catalogo');
      } else {
        const aliasMap: Record<string, string> = {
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
        const companion = aliasMap[moduleId];
        updatedModules = activeModules.filter(m => m !== moduleId && m !== companion);
      }
    } else {
      // Activación en Cascada de Dependencias Requeridas
      const resolved = resolveDependenciesForActivation(moduleId, activeModules);
      updatedModules = resolved.allResultingModules;

      if (isTargetInventory && !updatedModules.includes('catalogo')) {
        updatedModules.push('catalogo');
      }

      if (resolved.requiredModulesToAdd.length > 0) {
        autoActivatedNames = resolved.requiredModulesToAdd
          .filter(id => !id.startsWith('med_') && id !== 'catalogo')
          .map(id => modulesList.find(m => m.id === id)?.name || id);
      }
    }

    setActiveModules(updatedModules);

    try {
      setIsSaving(true);
      const newMetadata = {
        ...(currentTenant.metadata || {}),
        active_modules: updatedModules,
      };

      if (!actor) {
        toast({
          variant: 'error',
          title: 'Error de autenticación',
          description: 'No se detectó una sesión activa con token de seguridad.',
        });
        return;
      }

      // FIX C5: pasar updatedModules como 4to arg para escribir en columna directa active_modules
      const result = await updateTenantSettings(currentTenant.id, currentTenant.name, newMetadata, updatedModules, actor);
      if (result.success) {
        setCurrentTenant({
          ...currentTenant,
          metadata: newMetadata,
          active_modules: updatedModules,   // FIX C5: sincronizar store a nivel raíz
        });
        const modName = modulesList.find(m => m.id === moduleId)?.name || moduleId;
        let desc = isInstalled
          ? `El módulo "${modName}" ha sido desactivado correctamente.`
          : `El módulo "${modName}" ha sido activado correctamente.`;
        if (autoActivatedNames.length > 0) {
          desc += ` Se incluyeron automáticamente sus dependencias requeridas: ${autoActivatedNames.join(', ')}.`;
        }

        toast({
          variant: 'success',
          title: isInstalled ? 'Módulo Desactivado' : 'Módulo Activado',
          description: desc,
        });
      }
    } catch (err) {
      console.error('Error guardando módulos:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const filteredModules = modulesList.filter(m => {
    if (activeCategory === 'all') return true;
    return m.category === activeCategory;
  });

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-8 animate-in fade-in zoom-in-95 duration-300">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <h1 className="text-3xl font-black text-foreground tracking-tight flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center border border-purple-500/20">
              <LayoutGrid size={22} />
            </div>
            Mercado de Aplicaciones
          </h1>
          <p className="text-slate-500 font-medium text-sm mt-1">
            Activa o desactiva módulos al estilo Odoo según las necesidades operativas de tu empresa
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800/60 px-4 py-2 rounded-2xl border border-border">
          <ShieldCheck size={16} className="text-emerald-500" />
          <span className="text-xs font-bold text-foreground">
            {activeModules.length} de {modulesList.length} Módulos Activos
          </span>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        {[
          { id: 'all', label: 'Todos los Módulos' },
          { id: 'salud', label: 'Salud & Especialidades' },
          { id: 'comercial', label: 'Comercial & Ventas' },
          { id: 'operaciones', label: 'Operaciones & Logística' },
          { id: 'finanzas', label: 'Finanzas & NIIF' },
          { id: 'administracion', label: 'Administración' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveCategory(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all btn-haptic ${
              activeCategory === tab.id
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'bg-card border border-border text-slate-600 dark:text-slate-400 hover:text-foreground'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Grid de Cards Estilo Odoo Market */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredModules.map(mod => {
          const isActive = activeModules.includes(mod.id);
          const IconComp = (mod.icon as any); /* eslint-disable-line */

          return (
            <div 
              key={mod.id}
              className={`bg-card border rounded-3xl p-6 transition-all relative flex flex-col justify-between ${
                isActive 
                  ? 'border-border shadow-xs' 
                  : 'border-dashed border-slate-300 dark:border-slate-800 opacity-60 hover:opacity-100'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${mod.gradient} flex items-center justify-center shadow-md text-white shrink-0`}>
                    <IconComp size={26} strokeWidth={1.5} />
                  </div>
                  
                  {mod.isCore ? (
                    <span className="bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider">
                      Núcleo Base
                    </span>
                  ) : (
                    <button
                      onClick={() => handleToggleModule(mod.id)}
                      disabled={isSaving}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 btn-haptic ${
                        isActive
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 hover:bg-red-500/10 hover:text-red-600 hover:border-red-500/20'
                          : 'bg-primary text-primary-foreground hover:bg-primary/90'
                      }`}
                    >
                      {isActive ? (
                        <>
                          <CheckCircle2 size={14} /> Activo
                        </>
                      ) : (
                        <>
                          + Activar
                        </>
                      )}
                    </button>
                  )}
                </div>

                <h3 className="font-bold text-foreground text-base tracking-tight mb-1">{mod.name}</h3>
                <p className="text-slate-500 dark:text-slate-400 text-xs leading-relaxed">
                  {mod.description}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-border flex items-center justify-between text-[11px] font-semibold text-slate-400">
                <span className="capitalize">{mod.category}</span>
                {isActive ? (
                  <Link
                    href={getModuleHref(mod.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground font-bold text-xs transition-all btn-haptic"
                  >
                    <span>Abrir Módulo</span>
                    <ExternalLink size={13} />
                  </Link>
                ) : (
                  <span>Disponible</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

    </div>
  );
}
