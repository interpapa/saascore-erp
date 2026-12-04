'use client';

import React from 'react';
import { useAuth } from '@/components/core/AuthProvider';
import { useERPStore } from '@/store/useERPStore';
import { 
  Coins, 
  Users, 
  Package, 
  TrendingUp, 
  ShoppingCart, 
  Scale, 
  Calendar, 
  MessageSquare, 
  Kanban, 
  Contact, 
  Store, 
  Webhook, 
  Grid, 
  Sliders, 
  ShieldCheck,
  Sparkles,
  Stethoscope,
  HeartPulse,
  Scissors,
  Dog,
  Baby,
  CreditCard,
  Factory,
  Heart,
  Eye,
  Bone
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useViewModeStore } from '@/store/useViewModeStore';
import { isSuperAdminEmail } from '@/lib/core/tenantSecurity';
import { hasPermission } from '@/lib/rbac';
import { TenantSwitcher } from '@/components/core/TenantSwitcher';

export default function LauncherPage() {
  const { signOut } = useAuth();
  const { currentTenant, session } = useERPStore();
  const router = useRouter();
  const globalViewMode = useViewModeStore((s) => s.viewMode);

  const apps = [
    { 
      id: 'caja', 
      name: 'Caja POS', 
      href: '/caja',
      gradient: 'from-emerald-400 to-emerald-600',
      icon: <Coins className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'clientes', 
      name: 'Clientes CRM', 
      href: '/clientes',
      gradient: 'from-blue-500 to-indigo-600',
      icon: <Users className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'inventario', 
      name: 'Inventario', 
      href: '/inventario',
      gradient: 'from-violet-500 to-purple-600',
      icon: <Package className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'estadisticas', 
      name: 'Estadísticas', 
      href: '/estadisticas',
      gradient: 'from-sky-400 to-blue-500',
      icon: <TrendingUp className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'compras', 
      name: 'Compras AP', 
      href: '/compras',
      gradient: 'from-amber-400 to-orange-500',
      icon: <ShoppingCart className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'contabilidad', 
      name: 'Contabilidad', 
      href: '/contabilidad',
      gradient: 'from-teal-400 to-emerald-600',
      icon: <Scale className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'calendario', 
      name: 'Citas y Turnos', 
      href: '/calendario',
      gradient: 'from-cyan-400 to-blue-500',
      icon: <Calendar className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'whatsapp', 
      name: 'WhatsApp Inbox', 
      href: '/whatsapp',
      gradient: 'from-green-400 to-emerald-500',
      icon: <MessageSquare className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'kanban', 
      name: 'Órdenes Trabajo', 
      href: '/kanban',
      gradient: 'from-orange-400 to-red-500',
      icon: <Kanban className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'equipo', 
      name: 'Personal HRMS', 
      href: '/equipo',
      gradient: 'from-indigo-400 to-purple-600',
      icon: <Contact className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'franquicias', 
      name: 'Franquicias', 
      href: '/franquicias',
      gradient: 'from-pink-500 to-rose-600',
      icon: <Store className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'barberia', 
      name: 'Barbería', 
      href: '/barberia',
      gradient: 'from-amber-600 to-stone-800',
      icon: <Scissors className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'grooming', 
      name: 'Peluquería Canina', 
      href: '/grooming',
      gradient: 'from-emerald-500 to-teal-700',
      icon: <Dog className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'odontologia', 
      name: 'Odontología', 
      href: '/odontologia',
      gradient: 'from-teal-400 to-cyan-600',
      icon: <Stethoscope className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'ginecologia', 
      name: 'Ginecología & Obstetricia', 
      href: '/ginecologia',
      gradient: 'from-pink-500 to-rose-600',
      icon: <Baby className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'clinica', 
      name: 'Clínica Médica', 
      href: '/clinica',
      gradient: 'from-rose-500 to-red-600',
      icon: <HeartPulse className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'cardiologia', 
      name: 'Cardiología', 
      href: '/clinica?spec=cardiologia',
      gradient: 'from-rose-600 to-red-700',
      icon: <Heart className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'pediatria', 
      name: 'Pediatría', 
      href: '/clinica?spec=pediatria',
      gradient: 'from-amber-400 to-orange-500',
      icon: <Baby className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'dermatologia', 
      name: 'Dermatología', 
      href: '/clinica?spec=dermatologia',
      gradient: 'from-purple-400 to-pink-500',
      icon: <Sparkles className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'traumatologia', 
      name: 'Traumatología', 
      href: '/clinica?spec=traumatologia',
      gradient: 'from-blue-600 to-indigo-700',
      icon: <Bone className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'oftalmologia', 
      name: 'Oftalmología', 
      href: '/clinica?spec=oftalmologia',
      gradient: 'from-teal-500 to-emerald-700',
      icon: <Eye className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'suscripciones', 
      name: 'Suscripciones', 
      href: '/suscripciones',
      gradient: 'from-violet-600 to-indigo-700',
      icon: <CreditCard className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'produccion', 
      name: 'Producción & Recetas', 
      href: '/produccion',
      gradient: 'from-amber-500 to-orange-600',
      icon: <Factory className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'config', 
      name: 'Ajustes', 
      href: '/configuracion',
      gradient: 'from-slate-400 to-slate-600',
      icon: <Sliders className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    },
    { 
      id: 'admin', 
      name: 'Rendo Hub', 
      href: '/admin',
      gradient: 'from-rose-400 to-pink-600',
      icon: <ShieldCheck className="w-9 h-9 text-white transition-transform duration-350 ease-out group-hover:scale-110" />
    }
  ];

  // Filtramos las aplicaciones según los módulos activos del negocio y los permisos del empleado
  const isSuper = session?.role === 'superadmin' && isSuperAdminEmail(session?.userEmail);
  const isOwner = session?.role === 'owner';

  const tenantModules = (currentTenant?.active_modules && currentTenant.active_modules.length > 0) 
    ? currentTenant.active_modules 
    : ((currentTenant?.metadata as any)?.active_modules && Array.isArray((currentTenant?.metadata as any).active_modules) && (currentTenant?.metadata as any).active_modules.length > 0)
      ? (currentTenant?.metadata as any).active_modules
      : ['caja', 'clientes', 'inventario', 'calendario', 'estadisticas', 'config'];

  const userAllowed = session?.allowed_modules && session.allowed_modules.length > 0 ? session.allowed_modules : null;

  const filteredApps = apps.filter((app) => {
    if (app.id === 'admin') return isSuper;
    if (app.id === 'config') return isSuper || isOwner || session?.role === 'manager';

    // 1. Debe estar activo en la empresa
    const SPECIALTY_ALIASES: Record<string, string> = {
      odontologia: 'med_odontologia',
      med_odontologia: 'odontologia',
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
    const companion = SPECIALTY_ALIASES[app.id];

    const isTenantActive = app.id === 'clinica'
      ? tenantModules.includes('clinica')
      : companion
        ? (tenantModules.includes(app.id) || tenantModules.includes(companion))

        : tenantModules.includes(app.id);





    if (!isTenantActive) return false;

    // 2. Si el usuario es Superadmin o Dueño (owner), tiene visibilidad total de los módulos activos de la empresa
    if (isSuper || isOwner) {
      return true;
    }

    // 3. Si el colaborador tiene lista manual de módulos permitidos (desde Rendo Hub / perfil), respetarla estrictamente
    if (userAllowed) {
      if (app.id === 'clinica') {
        return userAllowed.includes('clinica');
      }

      if (companion) {
        return userAllowed.includes(app.id) || userAllowed.includes(companion);
      }

      return userAllowed.includes(app.id);
    }

    // 4. Si no tiene lista manual, pero es empleado (manager, technician, seller), aplicar RBAC estándar
    if (session?.role) {
      return hasPermission(session.role, app.id);
    }

    return true;
  });

  // La precarga manual (prefetch) fue eliminada porque saturaba el CPU en modo desarrollo
  // al intentar compilar las 15 rutas simultáneamente. Next.js <Link> ya hace prefetch automático
  // al entrar en el viewport de forma mucho más optimizada.
    return (
        <div className="min-h-[calc(100vh-5rem)] flex flex-col pt-8 pb-20 px-4 sm:px-6 max-w-6xl mx-auto w-full space-y-12 animate-in fade-in duration-300 relative z-10">
      
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 border-b border-border/60 pb-8">
        <div>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-3 font-sans">
            <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center border border-primary/20 shadow-xs shrink-0">
              <Sparkles className="w-5 h-5 text-primary" />
            </div>
            <span className="text-3xl font-black text-foreground">Rendo OS</span>
          </h1>
          <div className="flex items-center gap-3 mt-1.5 flex-wrap">
            <p data-testid="dashboard-tenant-name" className="text-sm text-slate-500 font-medium font-sans">
              {currentTenant?.name || 'Configurando tu empresa...'}
            </p>
            <TenantSwitcher />
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <button 
            onClick={signOut} 
            className="btn-base btn-secondary btn-sm flex items-center gap-2"
          >
            Cerrar Sesión
          </button>
        </div>
      </div>

      {/* Grid de Aplicaciones */}
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-widest font-sans">Ecosistema de Módulos</h2>
          <span className="text-xs text-slate-400 font-semibold font-sans">{filteredApps.length} aplicaciones activas</span>
        </div>

        {/* 
          Grilla tipo Launchpad / iPhone optimizada.
          Squircles de tamaño 80px (w-20 h-20, rounded-[24px]) con bordes finos.
          Sin sombras pesadas en móvil (shadow-none) y brillo 3D en escritorio.
        */}
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-y-12 gap-x-8 justify-items-center">
          {filteredApps.map((app) => (
            <Link
              href={app.href}
              key={app.id}
              className="flex flex-col items-center group btn-haptic w-28"
            >
              {/* Contenedor Squircle Premium: Limpio sin sombra en móvil (shadow-none), 3D en escritorio */}
              <div 
                className={`
                  w-20 h-20 rounded-[24px] bg-gradient-to-br ${app.gradient}
                  flex items-center justify-center border border-white/15
                  shadow-none sm:shadow-[inset_0_1.5px_3px_rgba(255,255,255,0.4),_0_8px_20px_rgba(0,0,0,0.25)]
                  transition-all duration-350 ease-out
                  group-hover:scale-105 group-hover:-translate-y-1.5
                  group-hover:shadow-[0_12px_30px_rgba(0,0,0,0.45),_inset_0_2px_4px_rgba(255,255,255,0.6)]
                `}
              >
                {app.icon}
              </div>

              {/* Nombre de la Aplicación */}
              <span className="text-foreground font-semibold text-xs mt-3.5 text-center tracking-tight font-sans group-hover:text-primary transition-colors line-clamp-2 px-1">
                {app.name}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Footer */}
      <div className="mt-auto pt-16 text-center border-t border-border/40">
        <p className="text-slate-500 text-xs font-semibold tracking-widest uppercase font-sans">Rendo OS v3.0 · Modular Enterprise Engine</p>
      </div>

    </div>
  );
}
