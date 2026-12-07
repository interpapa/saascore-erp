// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/set-state-in-effect */
'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { 
  ArrowLeft, 
  ArrowRight,
  Clock, 
  Calendar, 
  User, 
  Users, 
  ChevronRight, 
  Briefcase, 
  Sparkles, 
  HeartPulse, 
  Baby, 
  Stethoscope, 
  Dog, 
  Scissors, 
  Tag,
  PhoneCall,
  CheckCircle2,
  MessageCircle,
  Copy,
  Check
} from 'lucide-react';
import { processBookingAction, getBookedTimesAction } from '@/app/actions/booking';
import { normalizeHexColor, getContrastTextColor } from '@/lib/theme/colorUtils';
import { matchesEmployeeService, detectClinicalDomain, getEmployeePrimaryDomain } from '@/lib/services/serviceMatching';

type Tenant = { id: string, name: string, metadata?: any };
type Employee = { id: string, name: string, role: string, is_active: boolean, metadata?: any };

const getDoctorScheduleSummary = (emp: Employee): string => {
  const wh = emp.metadata?.working_hours;
  if (!wh || typeof wh !== 'object' || Object.keys(wh).length === 0) {
    return 'Horarios regulares';
  }
  const dayAbbr: Record<string, string> = {
    monday: 'Lun',
    tuesday: 'Mar',
    wednesday: 'Mié',
    thursday: 'Jue',
    friday: 'Vie',
    saturday: 'Sáb',
    sunday: 'Dom'
  };
  const activeDays = Object.entries(wh)
    .filter(([_, shifts]: [string, any]) => Array.isArray(shifts) && shifts.length > 0)
    .map(([day]) => dayAbbr[day] || day);
  
  if (activeDays.length === 0) return 'Sin turnos asignados';
  if (activeDays.length >= 5 && !activeDays.includes('Dom') && !activeDays.includes('Sáb')) {
    return 'Lunes a Viernes';
  }
  return `Atiende: ${activeDays.join(', ')}`;
};

const getServiceIcon = (serviceName: string, customIcon?: string) => {
  if (customIcon) {
    return <span className="text-2xl select-none leading-none">{customIcon}</span>;
  }
  const norm = (serviceName || '').toLowerCase();
  if (norm.includes('cardio') || norm.includes('corazon') || norm.includes('ecg') || norm.includes('tension')) {
    return <span className="text-2xl select-none leading-none">❤️</span>;
  }
  if (norm.includes('gineco') || norm.includes('ginelco') || norm.includes('obstetr') || norm.includes('prenatal') || norm.includes('embarazo')) {
    return <span className="text-2xl select-none leading-none">👶</span>;
  }
  if (norm.includes('odont') || norm.includes('dent') || norm.includes('bracket') || norm.includes('muela')) {
    return <span className="text-2xl select-none leading-none">🦷</span>;
  }
  if (norm.includes('oftalmo') || norm.includes('optomet') || norm.includes('ojo')) {
    return <span className="text-2xl select-none leading-none">👁️</span>;
  }
  if (norm.includes('trauma') || norm.includes('fisioterap') || norm.includes('hueso') || norm.includes('rehabilitac')) {
    return <span className="text-2xl select-none leading-none">🦴</span>;
  }
  if (norm.includes('groom') || norm.includes('canin') || norm.includes('mascot') || norm.includes('perro') || norm.includes('gato')) {
    return <span className="text-2xl select-none leading-none">🐩</span>;
  }
  if (norm.includes('barber') || norm.includes('fade') || norm.includes('barba') || norm.includes('afeitado')) {
    return <span className="text-2xl select-none leading-none">💈</span>;
  }
  if (norm.includes('estil') || norm.includes('peluqu') || norm.includes('corte') || norm.includes('belleza')) {
    return <span className="text-2xl select-none leading-none">✂️</span>;
  }
  if (norm.includes('medic') || norm.includes('doctor') || norm.includes('salud') || norm.includes('clinica') || norm.includes('consulta') || norm.includes('evaluacion')) {
    return <span className="text-2xl select-none leading-none">🩺</span>;
  }
  return <ChevronRight size={20} className="text-[color:var(--theme-btn)] group-hover:translate-x-1 transition-transform" />;
};

const SPECIALTY_META: Record<string, { icon: string; description: string; badge: string }> = {
  'Ginecología y Obstetricia': {
    icon: '👶',
    description: 'Controles prenatales, ecografías obstétricas y pélvicas, citologías, colposcopia y salud integral femenina.',
    badge: 'Salud de la Mujer',
  },
  'Odontología': {
    icon: '🦷',
    description: 'Limpiezas dentales, ortodoncia, endodoncia, restauraciones, extracciones y estética dental.',
    badge: 'Salud Bucal',
  },
  'Cardiología': {
    icon: '❤️',
    description: 'Electrocardiogramas, evaluación cardiovascular, control de tensión arterial y riesgo coronario.',
    badge: 'Cardiovascular',
  },
  'Pediatría': {
    icon: '🧸',
    description: 'Control de niño sano, esquema de vacunas, crecimiento, desarrollo y consultas pediátricas.',
    badge: 'Atención Infantil',
  },
  'Dermatología': {
    icon: '🧴',
    description: 'Diagnóstico de piel, tratamiento de acné, revisión de lunares y procedimientos dermatológicos.',
    badge: 'Cuidado Cutáneo',
  },
  'Traumatología': {
    icon: '🦴',
    description: 'Dolores articulares y musculares, fracturas, esguinces y terapia física de rehabilitación.',
    badge: 'Aparato Locomotor',
  },
  'Oftalmología': {
    icon: '👁️',
    description: 'Examen de agudeza visual, fondo de ojo, tonometría intraocular y fórmula de lentes.',
    badge: 'Salud Visual',
  },
  'Barbería': {
    icon: '💈',
    description: 'Cortes clásicos, degradados fade, perfilado de barba, afeitado con toalla caliente y estilismo.',
    badge: 'Estilismo Masculino',
  },
  'Peluquería Canina': {
    icon: '🐩',
    description: 'Baño medicado, corte a tijera, desparasitación y cuidado integral para mascotas.',
    badge: 'Cuidado Animal',
  },
  'Medicina General': {
    icon: '🩺',
    description: 'Consultas preventivas, chequeos integrales, triaje y certificados médicos de salud.',
    badge: 'Atención Primaria',
  },
};

const getSpecialtyMeta = (catName: string) => {
  if (SPECIALTY_META[catName]) return SPECIALTY_META[catName];
  const norm = (catName || '').toLowerCase();
  for (const [key, val] of Object.entries(SPECIALTY_META)) {
    if (norm.includes(key.toLowerCase()) || key.toLowerCase().includes(norm)) {
      return val;
    }
  }
  return {
    icon: '🏥',
    description: `Servicios y procedimientos de atención en ${catName}.`,
    badge: 'Especialidad',
  };
};

const resolveCategoryName = (domain: string | null, customFallback?: string): string => {
  if (domain === 'ginecologia') return 'Ginecología y Obstetricia';
  if (domain === 'odontologia') return 'Odontología';
  if (domain === 'cardiologia') return 'Cardiología';
  if (domain === 'pediatria') return 'Pediatría';
  if (domain === 'dermatologia') return 'Dermatología';
  if (domain === 'traumatologia') return 'Traumatología';
  if (domain === 'oftalmologia') return 'Oftalmología';
  if (domain === 'barberia') return 'Barbería';
  if (domain === 'grooming') return 'Peluquería Canina';
  if (domain === 'med_general') return 'Medicina General';
  
  if (customFallback) {
    const fallbackDomain = detectClinicalDomain(customFallback);
    if (fallbackDomain) return resolveCategoryName(fallbackDomain);
    const trimmed = customFallback.trim();
    if (
      trimmed && 
      trimmed !== 'Especialista' && 
      trimmed !== 'Espacio / Recurso' && 
      trimmed !== 'Profesional' &&
      trimmed !== 'Colaborador' &&
      trimmed !== 'employee'
    ) {
      return trimmed;
    }
  }
  return 'Medicina General';
};

// Comparador resiliente de categorías a prueba de acentos, mayúsculas y alias
const isCategoryMatch = (serviceCat?: string | null, targetCat?: string | null): boolean => {
  if (!targetCat || targetCat === 'all') return true;
  if (!serviceCat) return false;
  if (serviceCat === targetCat) return true;

  const normS = serviceCat.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const normT = targetCat.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  if (normS === normT || normS.includes(normT) || normT.includes(normS)) return true;

  const d1 = detectClinicalDomain(serviceCat);
  const d2 = detectClinicalDomain(targetCat);
  if (d1 && d2 && d1 === d2) return true;

  return false;
};

const toLocalDateString = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const isSlotAvailable = (
  time24: string, 
  durationMinutes: number = 30, 
  booked: string[] = [],
  selectedDateStr?: string
): boolean => {
  if (!time24 || typeof time24 !== 'string' || !time24.includes(':')) {
    return false;
  }
  const safeBooked = Array.isArray(booked) ? booked : [];

  if (selectedDateStr) {
    const now = new Date();
    const todayStr = toLocalDateString(now);
    if (selectedDateStr < todayStr) {
      return false;
    }
    if (selectedDateStr === todayStr) {
      const [h, m] = time24.split(':').map(Number);
      const slotMins = (h || 0) * 60 + (m || 0);
      const currentMins = now.getHours() * 60 + now.getMinutes();
      if (slotMins <= currentMins + 5) {
        return false;
      }
    }
  }

  const [h, m] = time24.split(':').map(Number);
  const startMins = (h || 0) * 60 + (m || 0);
  const safeDuration = Number(durationMinutes) > 0 ? Number(durationMinutes) : 30;
  const segments = Math.max(1, Math.ceil(safeDuration / 15));
  for (let s = 0; s < segments; s++) {
    const currentMins = startMins + s * 15;
    const curH = Math.floor(currentMins / 60).toString().padStart(2, '0');
    const curM = (currentMins % 60).toString().padStart(2, '0');
    const key = `${curH}:${curM}`;
    if (safeBooked.includes(key)) {
      return false;
    }
  }
  return true;
};

const GENERATE_DATES = (allEmployees: Employee[], barber?: Employee | null, maxDays: number = 14, openDays: number[] = [1, 2, 3, 4, 5, 6]) => {
  const dates = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayNames = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'];
  const mappingDays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  
  let attempts = 0;
  
  while (dates.length < maxDays && attempts < 90) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + attempts);
    const dayKey = mappingDays[d.getDay()];
    const dayOfWeek = d.getDay();
    
    let isWorkingDay = false;
    
    if (barber && barber.id !== 'any') {
      const wh = barber.metadata?.working_hours;
      const hasCustomSchedule = wh && typeof wh === 'object' && Object.keys(wh).length > 0;
      if (hasCustomSchedule) {
        const shifts = wh[dayKey] || [];
        isWorkingDay = shifts.length > 0;
      } else {
        isWorkingDay = openDays.includes(dayOfWeek);
      }
    } else {
      const hasAnyEmpWithSchedule = allEmployees.some(emp => {
        const wh = emp.metadata?.working_hours;
        return wh && typeof wh === 'object' && Object.keys(wh).length > 0;
      });

      if (hasAnyEmpWithSchedule) {
        isWorkingDay = allEmployees.some(emp => {
          if (!emp.is_active) return false;
          const wh = emp.metadata?.working_hours;
          if (wh && typeof wh === 'object' && Object.keys(wh).length > 0) {
            const shifts = wh[dayKey] || [];
            return shifts.length > 0;
          }
          return openDays.includes(dayOfWeek);
        });
      } else {
        isWorkingDay = openDays.includes(dayOfWeek);
      }
    }
    
    if (isWorkingDay) {
      dates.push({
        dayName: dayNames[d.getDay()],
        dayNum: d.getDate(),
        fullDate: toLocalDateString(d)
      });
    }
    attempts++;
  }
  
  return dates;
};

const normalizeWhatsAppPhone = (rawPhone?: string | null, defaultCountry = '58'): string => {
  if (!rawPhone) return '';
  let clean = rawPhone.replace(/[^0-9]/g, '');
  if (!clean) return '';

  if (clean.startsWith('00')) {
    clean = clean.substring(2);
  }

  if (clean.startsWith('0') && clean.length === 11) {
    clean = defaultCountry + clean.substring(1);
  }

  if (clean.length === 10 && !clean.startsWith('58')) {
    clean = defaultCountry + clean;
  }

  return clean;
};

const parseTime = (timeStr: string) => {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
};

const formatTime = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hr24 = h.toString().padStart(2, '0');
  const min = m.toString().padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  
  return {
    value24: `${hr24}:${min}`,
    label12: `${h12}:${min} ${ampm}`
  };
};

const GENERATE_TIMES = (
  globalStart: string, 
  globalEnd: string, 
  interval: number, 
  shifts?: {start: string, end: string}[],
  hasCustomSchedule: boolean = false
) => {
  const safeInterval = Math.max(5, Number(interval) || 30);
  const times = [];
  
  if (shifts && shifts.length > 0) {
    for (const shift of shifts) {
      if (!shift?.start || !shift?.end) continue;
      const startMins = parseTime(shift.start);
      const endMins = parseTime(shift.end);
      for (let m = startMins; m + safeInterval <= endMins; m += safeInterval) {
        times.push(formatTime(m));
      }
    }
  } else if (!hasCustomSchedule) {
    const startMins = parseTime(globalStart);
    const endMins = parseTime(globalEnd);
    for (let m = startMins; m + safeInterval <= endMins; m += safeInterval) {
      times.push(formatTime(m));
    }
  }
  
  return times;
};

export default function BookingClient({ 
  tenant, 
  employees, 
  catalogServices = [],
  theme,
  initialBookedTimes = []
}: { 
  tenant: Tenant; 
  employees: Employee[]; 
  catalogServices?: any[];
  theme?: { bgColor: string; btnColor: string };
  initialBookedTimes?: string[];
}) {
  const defaultTheme = { bgColor: "#f8fafc", btnColor: "#0B3B24" };
  const appliedBg = normalizeHexColor(theme?.bgColor, defaultTheme.bgColor);
  const appliedBtn = normalizeHexColor(theme?.btnColor, defaultTheme.btnColor);
  const btnTextColor = getContrastTextColor(appliedBtn);
  const bgTextColor = getContrastTextColor(appliedBg);

  const rootStyle = {
    "--theme-bg": appliedBg,
    "--theme-bg-text": bgTextColor,
    "--theme-btn": appliedBtn,
    "--theme-btn-text": btnTextColor,
    backgroundColor: appliedBg,
  } as React.CSSProperties;

  const rawConfiguredPhone = tenant.metadata?.booking_settings?.whatsappNumber 
    || (tenant.metadata as any)?.phone 
    || (tenant as any)?.phone 
    || '';

  const hasCourts = Boolean(
    tenant?.metadata?.booking_settings?.enable_courts === true ||
    tenant?.metadata?.features?.use_sports_courts === true ||
    (tenant?.metadata?.sports_courts &&
      Array.isArray(tenant.metadata.sports_courts) &&
      tenant.metadata.sports_courts.length > 0)
  );

  const settings = useMemo(() => {
    const bs = tenant?.metadata?.booking_settings;
    return {
      openDays: Array.isArray(bs?.openDays) ? bs.openDays : [1, 2, 3, 4, 5, 6],
      startHour: bs?.startHour || '09:00',
      endHour: bs?.endHour || '18:00',
      intervalMinutes: Number(bs?.intervalMinutes) || 30,
      maxDaysInAdvance: Number(bs?.maxDaysInAdvance) || 14,
      whatsappNumber: rawConfiguredPhone,
      resourceName: bs?.resourceName || 'Profesional',
      whatsappMessageTemplate: bs?.whatsappMessageTemplate || '¡Hola! Quiero confirmar mi reserva con {{profesional}} para el día {{fecha}} a las {{hora}}. Mi nombre es {{cliente}}.',
      showPrices: bs?.showPricesOnBookingPage !== false,
      noPriceLabel: bs?.noPriceLabel || 'A convenir',
      logoUrl: bs?.logoUrl 
        || tenant?.metadata?.public_theme?.logoUrl
        || (tenant?.metadata as any)?.logo_url 
        || '',
      headerTitle: bs?.headerTitle || tenant?.name || 'Reservas Online',
      headerSubtitle: bs?.headerSubtitle || '¿Qué necesitas hoy? Selecciona el servicio.',
    };
  }, [tenant?.metadata, tenant?.name, rawConfiguredPhone]);

  const resourceName = settings.resourceName;

  const [step, setStep] = useState(1);
  const [selectedService, setSelectedService] = useState<{name: string, durationMinutes: number, priceText?: string, basePrice?: number, isCustomPrice?: boolean, icon?: string, category?: string, isGroupSession?: boolean, maxCapacity?: number} | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedBarber, setSelectedBarber] = useState<Employee | null>(null);
  const [selectedBarberPrice, setSelectedBarberPrice] = useState<number | undefined>(undefined);

  const configuredRolesMap = useMemo(() => {
    const map = new Map<string, string>();
    const rawRoles = (tenant?.metadata as any)?.company_roles;
    if (Array.isArray(rawRoles)) {
      rawRoles.forEach((item: any) => {
        if (!item) return;
        if (typeof item === 'string') {
          const trimmed = item.trim();
          const emojiMatch = trimmed.match(/^(\p{Extended_Pictographic}+)\s*(.+)$/u);
          if (emojiMatch) {
            map.set(emojiMatch[2].trim().toLowerCase(), emojiMatch[1]);
          }
        } else if (typeof item === 'object' && item.name) {
          if (item.icon) {
            map.set(item.name.trim().toLowerCase(), item.icon);
          }
        }
      });
    }
    return map;
  }, [tenant?.metadata]);

  // Extrae y normaliza los servicios del catálogo y de los médicos
  const uniqueServices = useMemo(() => {
    interface ServiceAgg {
      name: string;
      durationMinutes: number;
      prices: number[];
      hasFrom: boolean;
      hasHidden: boolean;
      basePrice?: number;
      category: string;
      isGroupSession?: boolean;
      maxCapacity?: number;
    }
    const allServices = new Map<string, ServiceAgg>();
    
    // 0. Servicios registrados en el Catálogo de Servicios del ERP (tabla items)
    if (Array.isArray(catalogServices) && catalogServices.length > 0) {
      catalogServices.forEach(item => {
        if (!item?.name || !item.name.trim()) return;
        const key = item.name.trim().toLowerCase();
        const detectedDomain = detectClinicalDomain(item.name) || detectClinicalDomain(item.category);
        const cat = resolveCategoryName(detectedDomain, item.category || 'Servicios Clínicos');
        const dur = Number(item.metadata?.duration_minutes || item.metadata?.durationMinutes) || 45;
        const price = Number(item.base_price) || 0;
        const isGrp = Boolean(item.metadata?.is_group_session || item.is_group_session);
        const maxCap = Number(item.metadata?.max_capacity || item.max_capacity || 1);

        if (!allServices.has(key)) {
          allServices.set(key, {
            name: item.name.trim(),
            durationMinutes: dur,
            prices: price > 0 ? [price] : [],
            hasFrom: false,
            hasHidden: false,
            basePrice: price > 0 ? price : undefined,
            category: cat,
            isGroupSession: isGrp,
            maxCapacity: maxCap > 1 ? maxCap : undefined,
          });
        }
      });
    }

    // 1. Procedimientos particulares y consultas de los especialistas
    employees.forEach(emp => {
      if (emp.is_active === false) return;
      const empDomain = getEmployeePrimaryDomain(emp);
      const empRole = (emp.metadata?.role_title || emp.metadata?.cargo || emp.metadata?.specialty || emp.role || '').trim();
      const empCategory = empDomain 
        ? resolveCategoryName(empDomain) 
        : resolveCategoryName(detectClinicalDomain(empRole), empRole);

      const svcs = emp.metadata?.services as any[];
      const defaultSlot = Number(emp.metadata?.default_slot_minutes || emp.metadata?.general_slot_minutes || 45);
      const isGeneralEnabled = emp.metadata?.general_service_enabled !== false;
      const generalPrice = emp.metadata?.general_service_price !== undefined ? Number(emp.metadata?.general_service_price) : undefined;

      // 1.1 Procedimientos particulares agregados al especialista
      if (svcs && Array.isArray(svcs) && svcs.length > 0) {
        svcs.forEach(s => {
          if (!s?.name || !s.name.trim()) return;
          const key = s.name.trim().toLowerCase();
          const detectedDomain = detectClinicalDomain(s.name) || empDomain;
          const cat = detectedDomain ? resolveCategoryName(detectedDomain) : empCategory;

          if (!allServices.has(key)) {
            allServices.set(key, {
              name: s.name.trim(),
              durationMinutes: Number(s.durationMinutes || s.duration) || defaultSlot,
              prices: [],
              hasFrom: false,
              hasHidden: false,
              basePrice: s.price !== undefined && Number(s.price) > 0 ? Number(s.price) : undefined,
              category: cat,
            });
          }
          const entry = allServices.get(key)!;
          if (s.price !== undefined && Number(s.price) > 0) {
            entry.prices.push(Number(s.price));
            if (!entry.basePrice) entry.basePrice = Number(s.price);
          }
          if (s.priceDisplay === 'from') entry.hasFrom = true;
          if (s.priceDisplay === 'hidden') entry.hasHidden = true;
        });
      }

      // 1.2 Consulta Médica / General de la Especialidad
      if (isGeneralEnabled || !svcs || svcs.length === 0) {
        const customGeneralName = emp.metadata?.general_service_name?.trim();
        const docRole = (emp.metadata?.doctor_config?.role || emp.metadata?.doctor_config?.specialty || emp.metadata?.specialty || '').trim();
        
        let branchName = '';
        if (customGeneralName) {
          branchName = customGeneralName;
        } else if (docRole) {
          branchName = docRole.toLowerCase().startsWith('consulta') ? docRole : `Consulta: ${docRole}`;
        } else if (empCategory && empCategory !== 'Medicina General' && empCategory !== 'General') {
          branchName = `Consulta: ${empCategory}`;
        } else {
          branchName = 'Consulta Médica General';
        }

        if (branchName) {
          const key = branchName.toLowerCase();
          if (!allServices.has(key)) {
            allServices.set(key, {
              name: branchName,
              durationMinutes: defaultSlot,
              prices: [],
              hasFrom: false,
              hasHidden: false,
              basePrice: generalPrice && generalPrice > 0 ? generalPrice : undefined,
              category: empCategory,
            });
          }
          const entry = allServices.get(key)!;
          if (generalPrice && generalPrice > 0) {
            entry.prices.push(generalPrice);
            if (!entry.basePrice) entry.basePrice = generalPrice;
          }
        }
      }
    });

    return Array.from(allServices.values()).map(s => {
      let priceText = '';
      if (settings.showPrices) {
        if (s.hasHidden || s.prices.length === 0) {
          priceText = settings.noPriceLabel;
        } else {
          const minP = Math.min(...s.prices);
          const maxP = Math.max(...s.prices);
          if (s.hasFrom || minP !== maxP) {
            priceText = `Desde $${minP}`;
          } else {
            priceText = `$${minP}`;
          }
        }
      }

      const nameLower = s.name.trim().toLowerCase();
      let icon = configuredRolesMap.get(nameLower);
      if (!icon) {
        const emojiMatch = s.name.trim().match(/^(\p{Extended_Pictographic}+)\s*(.+)$/u);
        if (emojiMatch) {
          icon = emojiMatch[1];
        }
      }

      return {
        name: s.name,
        durationMinutes: s.durationMinutes,
        basePrice: s.basePrice,
        priceText: priceText,
        isCustomPrice: s.hasHidden || s.prices.length === 0,
        icon,
        category: s.category || 'General',
        isGroupSession: s.isGroupSession,
        maxCapacity: s.maxCapacity,
      };
    });
  }, [employees, catalogServices, settings.showPrices, settings.noPriceLabel, configuredRolesMap]);

  // Categorías de especialidad detectadas y ordenadas canónicamente
  const availableCategories = useMemo(() => {
    const invalidCategories = new Set([
      'General',
      'Profesional',
      'Especialista',
      'Colaborador',
      'Espacio / Recurso',
      'software developer',
    ]);
    const cats = new Set<string>();

    uniqueServices.forEach((s: any) => {
      const cat = (s.category || '').trim();
      if (cat && !invalidCategories.has(cat)) {
        cats.add(cat);
      }
    });

    const canonicalOrder: Record<string, number> = {
      'Medicina General': 1,
      'Odontología': 2,
      'Ginecología y Obstetricia': 3,
      'Pediatría': 4,
      'Cardiología': 5,
      'Dermatología': 6,
      'Traumatología': 7,
      'Oftalmología': 8,
      'Barbería': 9,
      'Peluquería Canina': 10,
    };

    return Array.from(cats).sort((a, b) => {
      const orderA = canonicalOrder[a] ?? 99;
      const orderB = canonicalOrder[b] ?? 99;
      if (orderA !== orderB) return orderA - orderB;
      return a.localeCompare(b, 'es');
    });
  }, [uniqueServices]);

  // Auto-detectar especialidad desde URL (?especialidad=... o ?rama=...) o preseleccionar
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const spec = params.get('especialidad') || params.get('rama') || params.get('specialty') || params.get('cat');
      if (spec) {
        const match = availableCategories.find(c => isCategoryMatch(c, spec));
        if (match) {
          setSelectedCategory(match);
          return;
        }
      }
    }
    // Si la empresa solo tiene 1 especialidad, ir directo a sus servicios sin pantalla intermedia
    if (availableCategories.length === 1 && selectedCategory === null) {
      setSelectedCategory(availableCategories[0]);
    } else if (availableCategories.length === 0 && selectedCategory === null) {
      setSelectedCategory('all');
    }
  }, [availableCategories, selectedCategory]);

  const handleSelectSpecialty = (cat: string) => {
    setSelectedCategory(cat);
    if (typeof window !== 'undefined' && window.history) {
      const url = new URL(window.location.href);
      if (cat === 'all') {
        url.searchParams.delete('especialidad');
        url.searchParams.delete('rama');
      } else {
        url.searchParams.set('especialidad', cat.toLowerCase());
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  const handleBackToSpecialties = () => {
    setSelectedCategory(null);
    if (typeof window !== 'undefined' && window.history) {
      const url = new URL(window.location.href);
      url.searchParams.delete('especialidad');
      url.searchParams.delete('rama');
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Servicios filtrados por la categoría seleccionada de forma resiliente
  const displayedServices = useMemo(() => {
    if (!selectedCategory || selectedCategory === 'all') return uniqueServices;
    return uniqueServices.filter((s: any) => isCategoryMatch(s.category, selectedCategory));
  }, [uniqueServices, selectedCategory]);

  // Si solo existe 1 servicio en total, auto-avanza a la selección de doctor
  useEffect(() => {
    if (uniqueServices.length === 1 && !selectedService && step === 1) {
      setSelectedService(uniqueServices[0]);
      setStep(2);
    }
  }, [uniqueServices, selectedService, step]);

  // Filter employees based on selected service (Memoized)
  const filteredEmployees = useMemo(() => {
    const activeStaff = employees.filter(emp => emp.is_active !== false);
    if (!selectedService) return activeStaff;
    
    // 1. Médicos que ofrecen este procedimiento explícitamente en metadata.services
    const explicitMatches = activeStaff.filter(emp => {
      const svcs = emp.metadata?.services;
      if (Array.isArray(svcs)) {
        return svcs.some((s: any) => s?.name?.trim().toLowerCase() === selectedService.name.trim().toLowerCase());
      }
      return false;
    });
    if (explicitMatches.length > 0) return explicitMatches;

    // 2. Coincidencia por matchesEmployeeService
    const matched = activeStaff.filter(emp => matchesEmployeeService(emp, selectedService.name));
    if (matched.length > 0) return matched;

    // 3. Coincidencia por dominio clínico (ej. servicio de ginecología -> doctores de ginecología)
    const targetDomain = detectClinicalDomain(selectedService.name) || (selectedService.category ? detectClinicalDomain(selectedService.category) : null);
    if (targetDomain && targetDomain !== 'med_general') {
      const domainMatches = activeStaff.filter(emp => getEmployeePrimaryDomain(emp) === targetDomain);
      if (domainMatches.length > 0) return domainMatches;
    }

    // 4. Doctores compatibles o medicina general
    const compatibleStaff = activeStaff.filter(emp => {
      const empDomain = getEmployeePrimaryDomain(emp);
      if (!empDomain || empDomain === 'med_general') return true;
      if (targetDomain && empDomain === targetDomain) return true;
      return false;
    });

    if (compatibleStaff.length > 0) return compatibleStaff;

    return activeStaff;
  }, [employees, selectedService]);

  const dates = useMemo(() => {
    return GENERATE_DATES(employees, selectedBarber, settings.maxDaysInAdvance, settings.openDays);
  }, [employees, selectedBarber, settings.maxDaysInAdvance, settings.openDays]);
  
  const [selectedDate, setSelectedDate] = useState(dates.length > 0 ? dates[0].fullDate : '');
  const autoShiftedBarberRef = useRef<string | null>(null);
  
  useEffect(() => {
    if (dates.length > 0 && !dates.some(d => d.fullDate === selectedDate)) {
      setSelectedDate(dates[0].fullDate);
    }
  }, [dates, selectedDate]);

  // Si se selecciona un profesional y la fecha inicial es hoy pero sus horarios de hoy ya finalizaron,
  // avanzar UNA SOLA VEZ al primer día hábil siguiente con turnos (blindado con ref para evitar bucles de render)
  useEffect(() => {
    if (selectedBarber && dates.length > 0 && autoShiftedBarberRef.current !== selectedBarber.id) {
      autoShiftedBarberRef.current = selectedBarber.id;
      const todayStr = toLocalDateString(new Date());
      if (selectedDate === todayStr) {
        const d = new Date();
        const mappingDays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const todayDayKey = mappingDays[d.getDay()];
        const shiftsToday = (selectedBarber.metadata?.working_hours && todayDayKey) 
          ? selectedBarber.metadata.working_hours[todayDayKey] || []
          : [];
        const currentMins = d.getHours() * 60 + d.getMinutes();
        const hasFutureShifts = Array.isArray(shiftsToday) && shiftsToday.some((s: any) => {
          if (!s?.end) return false;
          const [endH, endM] = s.end.split(':').map(Number);
          return ((endH || 0) * 60 + (endM || 0)) > (currentMins + 15);
        });
        if (!hasFutureShifts) {
          const nextDay = dates.find(item => item.fullDate > todayStr);
          if (nextDay) {
            setSelectedDate(nextDay.fullDate);
          }
        }
      }
    }
  }, [selectedBarber, dates, selectedDate]);

  const dayOfWeekStr = useMemo(() => {
    if (!selectedDate) return '';
    const parts = selectedDate.split('-');
    if (parts.length === 3) {
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      return days[d.getDay()];
    }
    return '';
  }, [selectedDate]);

  const shifts = useMemo(() => {
    if (selectedBarber && selectedBarber.id !== 'any' && selectedBarber.metadata?.working_hours && dayOfWeekStr) {
      return selectedBarber.metadata.working_hours[dayOfWeekStr] || [];
    }
    if (selectedBarber?.id === 'any' && filteredEmployees.length > 0 && dayOfWeekStr) {
      const allShifts: { start: string; end: string }[] = [];
      filteredEmployees.forEach(emp => {
        const wh = emp.metadata?.working_hours;
        if (wh && wh[dayOfWeekStr] && Array.isArray(wh[dayOfWeekStr])) {
          wh[dayOfWeekStr].forEach((s: any) => {
            if (s?.start && s?.end) {
              allShifts.push({ start: s.start, end: s.end });
            }
          });
        }
      });
      if (allShifts.length > 0) {
        return allShifts;
      }
    }
    return undefined;
  }, [selectedBarber, filteredEmployees, dayOfWeekStr]);

  const hasDoctorCustomSchedule = Boolean(
    (selectedBarber && 
      selectedBarber.id !== 'any' && 
      selectedBarber.metadata?.working_hours &&
      typeof selectedBarber.metadata.working_hours === 'object' &&
      Object.keys(selectedBarber.metadata.working_hours).length > 0) ||
    (selectedBarber?.id === 'any' && shifts && shifts.length > 0)
  );

  const slotInterval = selectedService?.durationMinutes || settings.intervalMinutes;
  
  const allTimes = useMemo(() => {
    return GENERATE_TIMES(
      settings.startHour, 
      settings.endHour, 
      slotInterval,
      shifts,
      hasDoctorCustomSchedule
    );
  }, [settings.startHour, settings.endHour, slotInterval, shifts, hasDoctorCustomSchedule]);
  
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [bookedTimes, setBookedTimes] = useState<string[]>(Array.isArray(initialBookedTimes) ? initialBookedTimes : []);
  const [groupSlots, setGroupSlots] = useState<Record<string, { spotsTaken: number; maxCapacity: number; remainingSpots: number }>>({});
  const [isFullDayBlocked, setIsFullDayBlocked] = useState(false);
  const [fullDayBlockReason, setFullDayBlockReason] = useState('');
  const [isLoadingTimes, setIsLoadingTimes] = useState(false);
  const [timesRefreshKey, setTimesRefreshKey] = useState(0);
  
  const [customerFullName, setCustomerFullName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerTaxId, setCustomerTaxId] = useState('');

  const isMedicalTenant = Boolean(
    Array.isArray((tenant as any)?.active_modules || tenant?.metadata?.active_modules) &&
    ((tenant as any)?.active_modules || tenant?.metadata?.active_modules).some((m: string) =>
      ['clinica', 'ginecologia', 'odontologia', 'cardiologia', 'pediatria', 'dermatologia', 'traumatologia', 'oftalmologia'].includes(m) || m.startsWith('med_')
    )
  );
  
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedFull = localStorage.getItem('rendo_client_fullname');
      const savedFirst = localStorage.getItem('rendo_client_firstname');
      const savedLast = localStorage.getItem('rendo_client_lastname');
      const savedPhone = localStorage.getItem('rendo_client_phone');
      const savedTaxId = localStorage.getItem('rendo_client_taxid');
      if (savedFull) {
        setCustomerFullName(savedFull);
      } else if (savedFirst || savedLast) {
        setCustomerFullName([savedFirst, savedLast].filter(Boolean).join(' '));
      }
      if (savedPhone) setCustomerPhone(savedPhone);
      if (savedTaxId) setCustomerTaxId(savedTaxId);
    }
  }, []);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState<{
    patientName: string;
    doctorName: string;
    serviceName: string;
    date: string;
    timeLabel: string;
    priceText: string;
    whatsappUrl: string;
    whatsappText: string;
    hasTargetPhone: boolean;
    confirmationMsg: string;
  } | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [debugInfo, setDebugInfo] = useState<{
    timestamp: string;
    errorMessage: string;
    errorCode?: string;
    trace?: Array<{ step: string; label: string; status: 'ok' | 'error' | 'warning' | 'skipped'; details?: string; timestamp: string }>;
    inputSummary?: any;
    rawError?: any;
  } | null>(null);
  const [showDebugModal, setShowDebugModal] = useState(false);
  const [hasCopiedDebug, setHasCopiedDebug] = useState(false);

  const copyDebugToClipboard = () => {
    if (!debugInfo) return;
    const report = [
      `=== DIAGNÓSTICO DE RESERVAS RENDO ERP ===`,
      `Fecha/Hora: ${debugInfo.timestamp}`,
      `Error: ${debugInfo.errorMessage}`,
      debugInfo.errorCode ? `Código de Error: ${debugInfo.errorCode}` : '',
      `Tenant ID: ${tenant.id}`,
      `Organización: ${tenant.name}`,
      `Especialista: ${selectedBarber?.name || 'No seleccionado'} (${selectedBarber?.id || 'N/A'})`,
      `Servicio: ${selectedService?.name || 'No seleccionado'}`,
      `Fecha Cita: ${selectedDate} ${selectedTime || 'Sin hora'}`,
      `Cliente: ${customerFullName}`,
      `Teléfono: ${customerPhone}`,
      ``,
      `--- TRAZA DE EJECUCIÓN (PASO A PASO) ---`,
      ...(debugInfo.trace || []).map(t => `[${t.status.toUpperCase()}] ${t.step} - ${t.label}${t.details ? `: ${t.details}` : ''}`),
      ``,
      `--- PAYLOAD TÉCNICO ---`,
      JSON.stringify(debugInfo.inputSummary || {}, null, 2),
      debugInfo.rawError ? `\n--- ERROR BRUTO / STACK ---\n${typeof debugInfo.rawError === 'string' ? debugInfo.rawError : JSON.stringify(debugInfo.rawError, null, 2)}` : ''
    ].filter(Boolean).join('\n');

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(report);
      setHasCopiedDebug(true);
      setTimeout(() => setHasCopiedDebug(false), 3000);
    }
  };

  const clientTzOffset = useMemo(() => {
    if (tenant.metadata?.booking_settings?.timezone_offset && /^[+-]\d{2}:\d{2}$/.test(tenant.metadata.booking_settings.timezone_offset)) {
      return tenant.metadata.booking_settings.timezone_offset;
    }
    // Default garantizado a la zona horaria del consultorio / clínica (-04:00 para Venezuela)
    // Garantiza que la hora seleccionada por el paciente (ej. 10:00 AM) coincida con la hora local de la consulta médica
    return '-04:00';
  }, [tenant.metadata?.booking_settings?.timezone_offset]);

  useEffect(() => {
    let isCancelled = false;
    let timeoutTimer: NodeJS.Timeout | null = null;

    async function fetchTimes() {
      if (!selectedBarber || !selectedDate) {
        setIsLoadingTimes(false);
        return;
      }
      setIsLoadingTimes(true);
      
      // Timeout de seguridad a 10s para nunca congelar la interfaz si la red es lenta
      timeoutTimer = setTimeout(() => {
        if (!isCancelled) {
          setIsLoadingTimes(false);
          console.warn('[BookingClient] Fetch times timeout superado, desbloqueando interfaz.');
        }
      }, 10000);

      try {
        let result: any = null;

        // 1. Canal primario: Endpoint REST de alta fidelidad (evita bloqueos de Server Actions en useEffect)
        try {
          const qs = new URLSearchParams({
            tenantId: tenant.id,
            employeeId: selectedBarber.id,
            date: selectedDate,
            timezoneOffset: clientTzOffset,
            serviceName: selectedService?.name || '',
          });
          const restResp = await fetch(`/api/booking/times?${qs.toString()}`, {
            cache: 'no-store'
          });
          if (restResp.ok) {
            result = await restResp.json();
          }
        } catch (fetchErr) {
          console.warn('[BookingClient] REST /api/booking/times fetch falló, recurriendo a Server Action:', fetchErr);
        }

        // 2. Canal de contingencia: Server Action directa
        if (!result || !result.success) {
          result = await getBookedTimesAction(
            tenant.id, 
            selectedBarber.id, 
            selectedDate, 
            clientTzOffset, 
            selectedService?.name
          );
        }
        
        if (!isCancelled && result && result.success) {
          setBookedTimes(result.bookedTimes || []);
          setGroupSlots((result as any).groupSlots || {});
          setIsFullDayBlocked(Boolean((result as any).isFullDayBlocked));
          setFullDayBlockReason(String((result as any).blockReason || ''));
        }
      } catch (err) {
        console.warn('[BookingClient] Error fetching booked times:', err);
      } finally {
        if (timeoutTimer) clearTimeout(timeoutTimer);
        if (!isCancelled) {
          setIsLoadingTimes(false);
        }
      }
    }
    fetchTimes();
    return () => {
      isCancelled = true;
      if (timeoutTimer) clearTimeout(timeoutTimer);
    };
  }, [selectedBarber, selectedDate, tenant.id, clientTzOffset, selectedService?.name, timesRefreshKey]);

  // Si la hora seleccionada deja de estar disponible (por ejemplo al refrescar turnos ocupados), deseleccionarla
  useEffect(() => {
    if (selectedTime && !isSlotAvailable(selectedTime, slotInterval, bookedTimes, selectedDate)) {
      setSelectedTime(null);
    }
  }, [bookedTimes, selectedTime, slotInterval, selectedDate]);

  const handleServiceSelect = (service: { name: string, durationMinutes: number, priceText?: string, basePrice?: number, isCustomPrice?: boolean }) => {
    setSelectedService(service);
    setStep(2);
    setErrorMessage('');
    setSuccessMessage('');
  };

  const handleBarberSelect = (barber: Employee) => {
    setSelectedBarber(barber);
    setSelectedTime(null);
    setIsLoadingTimes(true);
    if (barber.id !== 'any' && selectedService) {
      const bSvcs = barber.metadata?.services as any[];
      const bSvc = bSvcs?.find(s => s.name?.trim().toLowerCase() === selectedService.name?.trim().toLowerCase());
      if (bSvc?.price !== undefined && Number(bSvc.price) > 0) {
        setSelectedBarberPrice(Number(bSvc.price));
      } else if (selectedService.basePrice !== undefined && Number(selectedService.basePrice) > 0) {
        setSelectedBarberPrice(Number(selectedService.basePrice));
      } else if (barber.metadata?.general_service_price !== undefined && Number(barber.metadata?.general_service_price) > 0) {
        setSelectedBarberPrice(Number(barber.metadata?.general_service_price));
      } else {
        setSelectedBarberPrice(undefined);
      }
    } else {
      setSelectedBarberPrice(selectedService?.basePrice);
    }
    setStep(3);
    setErrorMessage('');
    setSuccessMessage('');
  };

  const handleConfirm = async () => {
    const trimmedFull = customerFullName.trim();
    const trimmedTaxId = customerTaxId.trim();
    if (!selectedTime || !trimmedFull || !customerPhone || !selectedBarber || (isMedicalTenant && !trimmedTaxId)) {
      setErrorMessage(
        isMedicalTenant
          ? 'Por favor, completa todos los campos (Nombre, Cédula/Documento y Teléfono).'
          : 'Por favor, completa todos los campos (Nombre completo y Teléfono).'
      );
      return;
    }
    
    const parts = trimmedFull.split(/\s+/);
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';

    setIsSubmitting(true);
    setErrorMessage('');

    const svcNameLower = (selectedService?.name || '').toLowerCase();
    const isSportsSvc = svcNameLower.includes('padel') || svcNameLower.includes('pádel') || svcNameLower.includes('tenis') || hasCourts;
    const isGroupSvc = Boolean(
      selectedService?.isGroupSession ||
      (isSportsSvc && (svcNameLower.includes('grupal') || svcNameLower.includes('grupo'))) ||
      (selectedTime && groupSlots[selectedTime] && Number(groupSlots[selectedTime].maxCapacity || 0) > 1)
    );
    const slotMaxCapacity = (selectedTime && groupSlots[selectedTime]?.maxCapacity) || selectedService?.maxCapacity || (isGroupSvc ? 4 : 1);

    const bookingPayload = {
      tenantId: tenant.id,
      barberId: selectedBarber.id,
      barberName: selectedBarber.name,
      date: selectedDate,
      time: selectedTime,
      firstName: firstName,
      lastName: lastName,
      phone: customerPhone,
      taxId: customerTaxId.trim(),
      durationMinutes: selectedService?.durationMinutes || 60,
      timezoneOffset: clientTzOffset,
      price: selectedBarberPrice || selectedService?.basePrice || 0,
      serviceName: selectedService?.name,
      isGroupClass: isGroupSvc,
      maxCapacity: slotMaxCapacity,
    };

    try {
      // Invocación híbrida con doble canal: Server Action primario + Fallback REST inmediato
      let result: any = null;
      let lastErr: any = null;

      // 1. Intento primario con Server Action
      try {
        result = await processBookingAction(bookingPayload);
      } catch (callErr: any) {
        lastErr = callErr;
        console.warn('[BookingClient] Server Action interceptada o interrumpida:', callErr?.message);
      }

      // 2. Si la Server Action falló con digest de Next.js o no respondió, recurrimos al endpoint REST transparente
      if (!result || !result.success) {
        const shouldFallbackRest = !result || Boolean(lastErr) || (result && !result.success && result.debugDetails?.errorCode === 'UNHANDLED_SERVER_ERROR');
        if (shouldFallbackRest) {
          try {
            console.info('[BookingClient] Activando canal REST de contingencia /api/booking/process...');
            const restResponse = await fetch('/api/booking/process', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(bookingPayload),
            });
            const restJson = await restResponse.json();
            if (restJson) {
              result = restJson;
              lastErr = null;
            }
          } catch (restErr: any) {
            console.error('[BookingClient] Fallback REST falló:', restErr);
            if (!lastErr) lastErr = restErr;
          }
        }
      }

      setIsSubmitting(false);

      if (!result?.success) {
        const errorMsg = result?.error || lastErr?.message || 'No se pudo completar la reserva.';
        setErrorMessage(errorMsg);
        setDebugInfo({
          timestamp: new Date().toLocaleTimeString(),
          errorMessage: errorMsg,
          errorCode: result?.debugDetails?.errorCode || (lastErr?.digest ? `NEXTJS_DIGEST_${lastErr.digest}` : 'BOOKING_FAILED'),
          trace: result?.debugDetails?.executionTrace || (lastErr ? [
            {
              step: 'server_action_interrupted',
              label: 'Interrupción en llamada con el servidor',
              status: 'error',
              details: String(lastErr.message || (lastErr.digest ? `Digest: ${lastErr.digest}` : 'Error de comunicación')),
              timestamp: new Date().toISOString()
            }
          ] : undefined),
          inputSummary: bookingPayload,
          rawError: result?.debugDetails || (lastErr ? { message: lastErr.message, digest: lastErr.digest, stack: lastErr.stack } : undefined)
        });
        return;
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('rendo_client_fullname', trimmedFull);
        localStorage.setItem('rendo_client_firstname', firstName);
        localStorage.setItem('rendo_client_lastname', lastName);
        localStorage.setItem('rendo_client_phone', customerPhone);
        if (customerTaxId.trim()) {
          localStorage.setItem('rendo_client_taxid', customerTaxId.trim());
        }

        // Notificar en vivo e instantáneamente a cualquier pestaña abierta del calendario
        try {
          const bc = new BroadcastChannel('rendo_appointments_sync');
          bc.postMessage({ type: 'APPOINTMENT_CREATED', tenantId: tenant.id });
          bc.close();
        } catch {}
      }

      const confirmationMsg = (result as any).isGroupJoin 
        ? ((result as any).message || `¡Cupo reservado con éxito! (Cupo ${(result as any).spotNumber || 1} de ${(result as any).maxCapacity || 4})`)
        : '¡Reserva confirmada con éxito!';
      setSuccessMessage(confirmationMsg);
      setDebugInfo(null);
      
      const routingMode = tenant.metadata?.booking_settings?.whatsappRoutingMode || 'employee_first';
      
      const assignedEmp = result.assignedBarberId 
        ? employees.find(e => e.id === result.assignedBarberId) 
        : (selectedBarber && selectedBarber.id !== 'any' ? selectedBarber : null);

      const employeePhone = assignedEmp?.metadata?.whatsapp 
        || assignedEmp?.metadata?.phone 
        || assignedEmp?.metadata?.cellphone 
        || '';

      let targetPhone = settings.whatsappNumber;
      if (routingMode === 'employee_first' && employeePhone && assignedEmp?.metadata?.bookable_whatsapp !== false) {
        targetPhone = employeePhone;
      }

      const cleanPhone = normalizeWhatsAppPhone(targetPhone);
      const template = tenant.metadata?.booking_settings?.whatsappMessageTemplate || settings.whatsappMessageTemplate;
      const readableTime = allTimes.find(t => t.value24 === selectedTime)?.label12 || selectedTime;
      const assignedName = result.assignedBarberName || selectedBarber.name;
      
      const text = template
        .replace(/{{profesional}}/g, assignedName)
        .replace(/{{fecha}}/g, selectedDate)
        .replace(/{{hora}}/g, readableTime || '')
        .replace(/{{cliente}}/g, customerFullName.trim())
        .replace(/{{servicio}}/g, selectedService?.name || 'Servicio')
        .replace(/{{recurso}}/g, resourceName);

      const url = cleanPhone 
        ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
        : `https://wa.me/?text=${encodeURIComponent(text)}`;

      const finalPriceNum = selectedBarberPrice || selectedService?.basePrice || 0;
      const finalPriceText = settings.showPrices
        ? (finalPriceNum > 0 ? `$${finalPriceNum}` : (settings.noPriceLabel || 'A convenir'))
        : '';

      setConfirmedBooking({
        patientName: trimmedFull,
        doctorName: assignedName,
        serviceName: selectedService?.name || 'Consulta / Servicio',
        date: selectedDate,
        timeLabel: readableTime || selectedTime,
        priceText: finalPriceText,
        whatsappUrl: url,
        whatsappText: text,
        hasTargetPhone: Boolean(cleanPhone),
        confirmationMsg,
      });
      setCopiedSummary(false);
      setStep(4);

    } catch (err: any) {
      console.error('[BookingClient] Error Inesperado:', err);
      setIsSubmitting(false);
      const rawMsg = String(err?.message || '');
      const digest = (err as any)?.digest ? ` (Código: ${(err as any).digest})` : '';

      const errText = rawMsg.includes('Server Components render') || rawMsg.includes('digest')
        ? `Interrupción en la conexión con el servidor${digest}. Por favor consulta el Registro Detallado abajo.`
        : (rawMsg || 'Error inesperado al enviar la reserva.');

      setErrorMessage(errText);
      setDebugInfo({
        timestamp: new Date().toLocaleTimeString(),
        errorMessage: errText,
        errorCode: (err as any)?.digest ? `DIGEST_${(err as any).digest}` : 'UNCAUGHT_ERROR',
        trace: [
          {
            step: 'client_exception',
            label: 'Excepción en cliente / Conexión interrumpida',
            status: 'error',
            details: rawMsg || 'Error de comunicación',
            timestamp: new Date().toISOString()
          }
        ],
        inputSummary: bookingPayload,
        rawError: {
          message: err?.message,
          digest: (err as any)?.digest,
          stack: err?.stack
        }
      });
      return;
    }
  };

  const renderDiagnosticPanel = () => {
    if (!errorMessage) return null;

    const isSlotOccupied = debugInfo?.errorCode === 'SLOT_OCCUPIED' || errorMessage.toLowerCase().includes('ya está reservado') || errorMessage.toLowerCase().includes('ocupado');

    return (
      <div className="mb-4 text-left w-full animate-in fade-in duration-200">
        {/* Tarjeta Amigable para el Público General */}
        <div className={`p-4 rounded-2xl shadow-xs border ${
          isSlotOccupied
            ? 'bg-amber-50/90 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/40 text-amber-900 dark:text-amber-200'
            : 'bg-rose-50/90 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/40 text-rose-900 dark:text-rose-200'
        }`}>
          <div className="flex items-start gap-3">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 font-bold text-base shadow-2xs ${
              isSlotOccupied
                ? 'bg-amber-500 text-white'
                : 'bg-rose-500 text-white'
            }`}>
              {isSlotOccupied ? '⏰' : '⚠️'}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-black tracking-tight mb-0.5">
                {isSlotOccupied ? 'Horario no disponible' : 'No pudimos confirmar tu turno'}
              </h4>
              <p className="text-xs opacity-90 leading-relaxed">
                {isSlotOccupied
                  ? 'Lo sentimos, este turno ya ha sido reservado. Por favor, selecciona otro horario o fecha disponible para tu atención.'
                  : errorMessage}
              </p>

              {isSlotOccupied && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTime(null);
                      setErrorMessage('');
                      setIsLoadingTimes(true);
                      setTimesRefreshKey(k => k + 1);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white shadow-xs transition-all active:scale-95 cursor-pointer"
                    style={{ backgroundColor: appliedBtn }}
                  >
                    <span>Elegir otro horario disponible</span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Enlace Discreto para Soporte Técnico / Administradores */}
          {debugInfo && (
            <div className="mt-3 pt-2.5 border-t border-black/5 dark:border-white/5 flex items-center justify-between flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowDebugModal(prev => !prev)}
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline underline-offset-2 transition-colors cursor-pointer"
              >
                {showDebugModal ? 'Ocultar detalles técnicos' : '¿Eres del equipo? Ver detalles técnicos del error'}
              </button>

              {showDebugModal && (
                <button
                  type="button"
                  onClick={copyDebugToClipboard}
                  className="text-[11px] font-bold px-2.5 py-1 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <span>{hasCopiedDebug ? '✓ Copiado' : '📋 Copiar Reporte Técnico'}</span>
                </button>
              )}
            </div>
          )}

          {/* Sección Técnica Desplegable */}
          {showDebugModal && debugInfo && (
            <div className="mt-3 p-3 bg-slate-900 text-slate-100 rounded-xl text-[11px] font-mono shadow-inner border border-slate-800 space-y-2.5 animate-in fade-in duration-150">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="font-bold text-slate-300">Diagnóstico Interno de Reserva</span>
                <span className="text-[10px] text-slate-400">{debugInfo.timestamp}</span>
              </div>

              {debugInfo.errorCode && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">Código:</span>
                  <span className="px-1.5 py-0.5 bg-red-950 text-red-300 border border-red-800 rounded font-bold">
                    {debugInfo.errorCode}
                  </span>
                </div>
              )}

              <div>
                <span className="text-slate-400 font-bold block mb-1">Traza de ejecución:</span>
                <div className="space-y-1 bg-slate-950/60 p-2 rounded-lg border border-slate-800/80 max-h-36 overflow-y-auto">
                  {debugInfo.trace && debugInfo.trace.length > 0 ? (
                    debugInfo.trace.map((t, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 text-[10px] leading-tight">
                        <span className={`shrink-0 font-bold px-1 rounded text-[9px] ${
                          t.status === 'ok' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                          t.status === 'error' ? 'bg-red-950 text-red-400 border border-red-800' :
                          'bg-amber-950 text-amber-400 border border-amber-800'
                        }`}>
                          {t.status === 'ok' ? '✓' : t.status === 'error' ? '✗' : '!'}
                        </span>
                        <div className="flex-1">
                          <span className="text-slate-200 font-medium">{t.label}</span>
                          {t.details && <span className="text-slate-400 ml-1">({t.details})</span>}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-slate-400 italic text-[10px]">Sin traza disponible.</div>
                  )}
                </div>
              </div>

              <div>
                <span className="text-slate-400 font-bold block mb-1">Payload:</span>
                <pre className="bg-slate-950/60 p-1.5 rounded-lg text-[9px] text-slate-300 overflow-x-auto border border-slate-800/80 max-h-24">
                  {JSON.stringify(debugInfo.inputSummary || {}, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen font-sans text-slate-800 transition-colors" style={rootStyle}>
      
      {/* ===== STEP 1: Seleccionar Servicio o Especialidad ===== */}
      {step === 1 && (
        <div className="min-h-screen flex flex-col">
          {/* Hero Banner */}
          <div 
            className="px-6 py-10 md:px-12 md:py-14 lg:py-16 transition-colors shadow-xs"
            style={{ backgroundColor: appliedBtn, color: btnTextColor }}
          >
            <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-center gap-5 md:gap-7">
              {settings.logoUrl && (
                <div className="w-20 h-20 md:w-24 md:h-24 rounded-2xl bg-white p-2.5 shadow-md flex items-center justify-center shrink-0 border border-white/20">
                  <img 
                    src={settings.logoUrl} 
                    alt={settings.headerTitle} 
                    className="max-w-full max-h-full object-contain rounded-xl"
                    onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }}
                  />
                </div>
              )}
              <div>
                {availableCategories.length > 1 && selectedCategory && selectedCategory !== 'all' ? (
                  <>
                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest opacity-85 mb-1.5" style={{ color: btnTextColor }}>
                      <span>{settings.headerTitle}</span>
                      <span>›</span>
                      <span>Especialidad Médica</span>
                    </div>
                    <h1 className="text-3xl md:text-5xl font-black mb-2 tracking-tight flex items-center gap-3" style={{ color: btnTextColor }}>
                      <span className="text-3xl md:text-4xl">{getSpecialtyMeta(selectedCategory).icon}</span>
                      <span>{selectedCategory}</span>
                    </h1>
                    <p className="text-sm md:text-base max-w-xl font-medium leading-relaxed opacity-90" style={{ color: btnTextColor }}>
                      {getSpecialtyMeta(selectedCategory).description}
                    </p>
                  </>
                ) : availableCategories.length > 1 && !selectedCategory ? (
                  <>
                    <div className="inline-block px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider mb-2 border border-white/25" style={{ backgroundColor: 'rgba(255,255,255,0.15)', color: btnTextColor }}>
                      Paso 1 de 3 · Directorio de Especialidades
                    </div>
                    <h1 className="text-3xl md:text-5xl font-black mb-2 tracking-tight" style={{ color: btnTextColor }}>
                      {settings.headerTitle}
                    </h1>
                    <p className="text-sm md:text-lg max-w-xl font-medium leading-relaxed opacity-90" style={{ color: btnTextColor }}>
                      Selecciona una especialidad médica o departamento para ver sus consultas y procedimientos disponibles.
                    </p>
                  </>
                ) : (
                  <>
                    <h1 className="text-3xl md:text-5xl font-black mb-2 tracking-tight" style={{ color: btnTextColor }}>
                      {settings.headerTitle}
                    </h1>
                    <p className="text-sm md:text-lg max-w-xl font-medium leading-relaxed opacity-90" style={{ color: btnTextColor }}>
                      {settings.headerSubtitle}
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
          
          {/* Main Content Area */}
          <div className="flex-1 px-6 md:px-12 py-8 md:py-12">
            <div className="max-w-5xl mx-auto">
              
              {/* VISTA A: DIRECTORIO DE ESPECIALIDADES MÉDICAS */}
              {availableCategories.length > 1 && !selectedCategory ? (
                <div className="space-y-6 animate-in fade-in duration-300">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200/80">
                    <div>
                      <h2 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
                        Especialidades Médicas Disponibles
                      </h2>
                      <p className="text-xs md:text-sm text-slate-500 mt-0.5">
                        Toca una especialidad para ver sus médicos, estudios y procedimientos:
                      </p>
                    </div>
                    <span className="text-xs font-bold text-slate-400 bg-slate-100 px-3 py-1.5 rounded-full self-start sm:self-auto">
                      {availableCategories.length} departamentos activos
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {availableCategories.map((cat) => {
                      const meta = getSpecialtyMeta(cat);
                      const catServices = uniqueServices.filter((s: any) => isCategoryMatch(s.category, cat));
                      
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleSelectSpecialty(cat)}
                          className="group bg-white rounded-3xl p-6 border border-slate-200/80 hover:border-slate-400 hover:shadow-xl text-left transition-all active:scale-[0.98] flex flex-col justify-between relative overflow-hidden"
                        >
                          <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-slate-100/50 to-transparent rounded-bl-full pointer-events-none" />

                          <div>
                            <div className="flex items-center justify-between mb-4">
                              <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center text-3xl shadow-2xs group-hover:scale-110 transition-transform">
                                {meta.icon}
                              </div>
                              <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200/80">
                                {meta.badge}
                              </span>
                            </div>

                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                              Especialidad
                            </span>

                            <h3 className="text-xl font-black text-slate-900 group-hover:text-[color:var(--theme-btn)] transition-colors leading-snug">
                              {cat}
                            </h3>

                            <p className="text-xs text-slate-500 mt-2 font-medium leading-relaxed line-clamp-2">
                              {meta.description}
                            </p>
                          </div>

                          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-400">
                              {catServices.length} {catServices.length === 1 ? 'procedimiento' : 'procedimientos'}
                            </span>
                            <div className="flex items-center gap-1.5 text-xs font-black text-[color:var(--theme-btn)] group-hover:translate-x-1 transition-transform">
                              <span>Ver Servicios</span>
                              <ChevronRight size={16} />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="text-center pt-8 border-t border-slate-200/60">
                    <button
                      type="button"
                      onClick={() => handleSelectSpecialty('all')}
                      className="text-xs font-bold text-slate-500 hover:text-slate-900 underline underline-offset-4 transition-colors p-2"
                    >
                      O ver el catálogo general con todos los servicios ({uniqueServices.length})
                    </button>
                  </div>
                </div>
              ) : (
                /* VISTA B: LISTA DE PROCEDIMIENTOS DE LA ESPECIALIDAD */
                <div className="space-y-6 animate-in fade-in duration-300">
                  
                  {/* Barra de Navegación y Retorno a Especialidades */}
                  {availableCategories.length > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
                      <button
                        type="button"
                        onClick={handleBackToSpecialties}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-black text-slate-700 transition-all shadow-xs active:scale-95"
                      >
                        <ArrowLeft size={15} />
                        <span>← Volver a Todas las Especialidades</span>
                      </button>

                      {selectedCategory && selectedCategory !== 'all' && (
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[color:var(--theme-btn)]/10 text-[color:var(--theme-btn)] text-xs font-black">
                          <span>{getSpecialtyMeta(selectedCategory).icon}</span>
                          <span>Especialidad: {selectedCategory}</span>
                        </div>
                      )}

                      {selectedCategory === 'all' && (
                        <span className="text-xs font-bold text-slate-400">
                          Catálogo General ({uniqueServices.length} servicios)
                        </span>
                      )}
                    </div>
                  )}

                  {/* Selector de Pestañas Rápidas cuando se visualizan todos los servicios */}
                  {selectedCategory === 'all' && availableCategories.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
                      <button
                        type="button"
                        onClick={() => setSelectedCategory('all')}
                        className="px-4 py-2 rounded-2xl text-xs font-black transition-all whitespace-nowrap shadow-xs bg-slate-900 text-white"
                      >
                        🌟 Todos ({uniqueServices.length})
                      </button>
                      {availableCategories.map((cat) => {
                        const count = uniqueServices.filter((s: any) => isCategoryMatch(s.category, cat)).length;
                        const catMeta = getSpecialtyMeta(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => handleSelectSpecialty(cat)}
                            className="px-4 py-2 rounded-2xl text-xs font-black transition-all whitespace-nowrap shadow-xs flex items-center gap-1.5 bg-white text-slate-600 hover:bg-slate-50 border border-slate-200"
                          >
                            <span>{catMeta.icon}</span>
                            <span>{cat}</span>
                            <span className="opacity-75 text-[11px] ml-0.5">({count})</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {displayedServices.length === 0 ? (
                    <div className="text-center py-16 bg-white rounded-3xl border border-slate-200 p-8">
                      <p className="text-slate-400 text-base font-medium">No hay servicios o procedimientos registrados para esta especialidad.</p>
                      {availableCategories.length > 1 && (
                        <button
                          type="button"
                          onClick={handleBackToSpecialties}
                          className="mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-black"
                        >
                          Ver Otras Especialidades
                        </button>
                      )}
                    </div>
                  ) : (
                    <div>
                      <div className="mb-4">
                        <h2 className="text-lg md:text-xl font-black text-slate-900">
                          {selectedCategory && selectedCategory !== 'all' ? `Procedimientos de ${selectedCategory}` : 'Procedimientos y Servicios Disponibles'}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Selecciona el servicio o estudio que deseas agendar con nuestros especialistas:
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {displayedServices.map((service, idx) => (
                          <button
                            key={idx}
                            onClick={() => handleServiceSelect(service)}
                            className="group bg-white rounded-2xl overflow-hidden shadow-xs border border-slate-200 hover:border-slate-400 hover:shadow-lg text-left transition-all active:scale-[0.98] flex flex-col relative"
                          >
                            <div className="bg-slate-50 p-6 relative w-full flex items-center justify-between border-b border-slate-100">
                              <div className="pr-3">
                                <h3 className="text-lg md:text-xl font-black leading-snug" style={{ color: appliedBtn }}>
                                  {service.name}
                                </h3>
                                {service.category && service.category !== 'General' && (
                                  <span className="text-[10px] font-bold text-slate-400 block mt-1">
                                    {service.category}
                                  </span>
                                )}
                              </div>
                              <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center border-4 border-slate-50 shadow-xs shrink-0">
                                {getServiceIcon(service.name, service.icon)}
                              </div>
                            </div>
                            <div className="p-4 flex items-center justify-between w-full bg-white">
                              <div className="flex items-center gap-2.5 text-slate-500">
                                <div className="flex items-center gap-1.5 text-xs font-semibold">
                                  <Clock size={14} className="text-slate-400" />
                                  <span>{service.durationMinutes} min</span>
                                </div>
                                {settings.showPrices && service.priceText && (
                                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                                    service.isCustomPrice 
                                      ? 'bg-slate-100 text-slate-600 border border-slate-200' 
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  }`}>
                                    {service.priceText}
                                  </span>
                                )}
                              </div>
                              <ChevronRight size={18} className="text-[color:var(--theme-btn)] group-hover:translate-x-1 transition-transform" />
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===== STEP 2: Seleccionar Profesional ===== */}
      {step === 2 && (
        <div className="min-h-screen flex flex-col">
          {/* Hero Banner */}
          <div 
            className="px-6 py-10 md:px-12 md:py-14 lg:py-16 relative transition-colors shadow-xs"
            style={{ backgroundColor: appliedBtn, color: btnTextColor }}
          >
            {uniqueServices.length > 1 && (
              <button 
                onClick={() => {
                  setSelectedService(null);
                  setStep(1);
                }} 
                className="absolute top-6 left-6 p-2.5 rounded-full transition-colors border border-white/20"
                style={{ backgroundColor: 'rgba(255,255,255,0.15)', color: btnTextColor }}
                title="Volver a los procedimientos"
              >
                <ArrowLeft size={20} />
              </button>
            )}

            <div className="max-w-5xl mx-auto mt-4 flex items-center gap-4">
              {settings.logoUrl && (
                <div className="w-12 h-12 rounded-xl bg-white p-1.5 shadow-sm hidden sm:flex items-center justify-center shrink-0">
                  <img 
                    src={settings.logoUrl} 
                    alt="Logo" 
                    className="max-w-full max-h-full object-contain rounded-lg"
                    onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }}
                  />
                </div>
              )}
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest block mb-0.5 opacity-80" style={{ color: btnTextColor }}>
                  {settings.headerTitle}
                </span>
                <h1 className="text-2xl md:text-4xl font-black mb-1 tracking-tight flex items-center gap-2.5" style={{ color: btnTextColor }}>
                  {selectedService?.icon && <span className="text-2xl md:text-3xl select-none leading-none">{selectedService.icon}</span>}
                  <span>{selectedService?.name || 'Profesional'}</span>
                </h1>
                <p className="text-xs md:text-sm max-w-lg opacity-85" style={{ color: btnTextColor }}>
                  ¿Con qué especialista te gustaría agendar tu cita?
                </p>
              </div>
            </div>
          </div>
          
          {/* Employee Cards */}
          <div className="flex-1 px-6 md:px-12 py-8 md:py-12">
            <div className="max-w-5xl mx-auto">
              {filteredEmployees.length === 0 && (
                <p className="text-center text-slate-400 mt-10 text-lg">No hay profesionales disponibles para este servicio.</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredEmployees.length > 1 && (
                  <button
                    onClick={() => {
                      handleBarberSelect({ id: 'any', name: 'Cualquier Profesional', role: 'El que esté libre', is_active: true });
                    }}
                    className="group bg-gradient-to-br from-slate-800 to-slate-900 rounded-3xl overflow-hidden shadow-sm border border-slate-700 hover:shadow-xl text-left transition-all active:scale-[0.98] flex flex-col relative"
                  >
                    <div className="p-6 relative w-full flex flex-col sm:flex-row items-center gap-5 border-b border-slate-700/60">
                      <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-slate-700/70 text-slate-200 flex items-center justify-center border-4 border-slate-800 shadow-md group-hover:scale-105 transition-transform shrink-0">
                        <Users className="text-slate-300 w-12 h-12" />
                      </div>
                      <div className="text-center sm:text-left flex-1 min-w-0">
                        <span className="inline-block text-[11px] font-black uppercase tracking-wider text-indigo-400 bg-indigo-500/10 px-2.5 py-0.5 rounded-full mb-1.5 border border-indigo-500/20">
                          Sin preferencia
                        </span>
                        <h2 className="text-xl sm:text-2xl font-black text-white group-hover:text-indigo-200 transition-colors">
                          Cualquiera disponible
                        </h2>
                        <p className="text-xs text-slate-400 font-medium mt-0.5">
                          Asignación automática del especialista libre
                        </p>
                      </div>
                    </div>
                    <div className="p-4 flex items-center justify-between w-full bg-slate-800/50 mt-auto">
                      <div className="flex items-center gap-2 text-slate-400">
                        <Clock size={16} />
                        <span className="text-sm font-medium">Horarios más flexibles</span>
                      </div>
                      <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center group-hover:bg-slate-600 transition-colors">
                        <ChevronRight size={16} className="text-slate-300" />
                      </div>
                    </div>
                  </button>
                )}
                {filteredEmployees.map(barber => (
                  <button
                    key={barber.id}
                    onClick={() => handleBarberSelect(barber)}
                    className="group bg-white rounded-3xl overflow-hidden shadow-sm border border-slate-200 hover:border-[color:var(--theme-btn)]/50 hover:shadow-xl text-left transition-all active:scale-[0.98] flex flex-col relative"
                  >
                    <div className="bg-gradient-to-b from-slate-50 to-white p-6 relative w-full flex flex-col sm:flex-row items-center gap-5 border-b border-slate-100">
                      {barber.metadata?.avatar_url ? (
                        <div className="relative shrink-0">
                          <img 
                            src={barber.metadata.avatar_url} 
                            alt={barber.name} 
                            className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover border-4 border-white shadow-md group-hover:scale-105 transition-transform" 
                          />
                          <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 border-2 border-white shadow-xs" title="Disponible" />
                        </div>
                      ) : (
                        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-indigo-50 text-[color:var(--theme-btn)] flex items-center justify-center font-black text-2xl border-4 border-white shadow-md group-hover:scale-105 transition-transform shrink-0">
                          {barber.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="text-center sm:text-left flex-1 min-w-0">
                        {(() => {
                          const empRoleTitle = (barber.metadata?.role_title || barber.role || 'Especialista').trim();
                          const empRoleIcon = configuredRolesMap.get(empRoleTitle.toLowerCase());
                          return (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full mb-1.5">
                              {empRoleIcon && <span className="select-none">{empRoleIcon}</span>}
                              <span>{barber.role || 'Especialista'}</span>
                            </span>
                          );
                        })()}
                        <h2 className="text-xl sm:text-2xl font-black text-slate-900 group-hover:text-[color:var(--theme-btn)] transition-colors truncate">
                          {barber.name}
                        </h2>
                        {barber.metadata?.specialty && (
                          <p className="text-xs text-slate-500 font-medium mt-0.5 truncate">
                            {barber.metadata.specialty}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="p-4 flex items-center justify-between w-full bg-slate-50/60 mt-auto">
                      <div className="flex items-center gap-2.5 text-slate-500">
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <Briefcase size={14} className="text-slate-400" />
                          <span>{barber.role || 'Profesional'}</span>
                        </div>
                        {(() => {
                          if (!settings.showPrices) return null;
                          const bSvcs = barber.metadata?.services as any[];
                          const bSvc = bSvcs?.find(s => s.name?.trim().toLowerCase() === selectedService?.name?.toLowerCase());
                          if (bSvc?.priceDisplay === 'hidden') {
                            return (
                              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                                {settings.noPriceLabel}
                              </span>
                            );
                          }
                          const priceToDisplay = (bSvc?.price !== undefined && Number(bSvc.price) > 0)
                            ? Number(bSvc.price)
                            : (barber.metadata?.general_service_price !== undefined && Number(barber.metadata?.general_service_price) > 0)
                              ? Number(barber.metadata?.general_service_price)
                              : null;

                          if (priceToDisplay !== null) {
                            return (
                              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {bSvc?.priceDisplay === 'from' ? `Desde $${priceToDisplay}` : `$${priceToDisplay}`}
                              </span>
                            );
                          }
                          return null;
                        })()}
                      </div>
                      <ChevronRight size={18} className="text-[color:var(--theme-btn)] transition-colors" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== STEP 3: Seleccionar Fecha, Hora y Datos ===== */}
      {step === 3 && (
        <div className="min-h-screen flex flex-col lg:flex-row">
          {/* Sidebar / Top Bar */}
          <div 
            className="px-6 py-8 lg:w-80 lg:min-h-screen lg:py-12 lg:px-8 shrink-0 transition-colors shadow-sm"
            style={{ backgroundColor: appliedBtn, color: btnTextColor }}
          >
            <div className="flex items-center gap-4 lg:flex-col lg:items-start lg:gap-6">
              <button 
                onClick={() => setStep(2)} 
                className="p-2.5 rounded-full transition-colors border border-white/20"
                style={{ backgroundColor: 'rgba(255,255,255,0.15)', color: btnTextColor }}
                title="Volver a los especialistas"
              >
                <ArrowLeft size={20} />
              </button>
              
              <div className="flex items-center gap-4 w-full">
                {selectedBarber?.metadata?.avatar_url ? (
                  <img 
                    src={selectedBarber.metadata.avatar_url} 
                    alt={selectedBarber.name} 
                    className="w-16 h-16 lg:w-20 lg:h-20 rounded-2xl object-cover border-2 border-white/30 shadow-md shrink-0" 
                  />
                ) : (
                  <div className="w-16 h-16 lg:w-20 lg:h-20 rounded-2xl bg-white/20 flex items-center justify-center font-black text-xl border-2 border-white/30 shadow-md shrink-0" style={{ color: btnTextColor }}>
                    {selectedBarber?.name ? selectedBarber.name.slice(0, 2).toUpperCase() : <Users size={24} />}
                  </div>
                )}
                <div className="min-w-0 flex-1" style={{ color: btnTextColor }}>
                  <span className="text-[10px] font-bold uppercase tracking-wider block mb-0.5 opacity-80">
                    {settings.headerTitle}
                  </span>
                  <h2 className="text-xl lg:text-2xl font-black leading-tight truncate">{selectedBarber?.name}</h2>
                  {(() => {
                    const empRoleTitle = (selectedBarber?.metadata?.role_title || selectedBarber?.role || 'Profesional').trim();
                    const empRoleIcon = configuredRolesMap.get(empRoleTitle.toLowerCase());
                    return (
                      <p className="text-xs lg:text-sm font-medium truncate opacity-85 flex items-center gap-1.5">
                        {empRoleIcon && <span className="select-none">{empRoleIcon}</span>}
                        <span>{selectedBarber?.role || 'Profesional'}</span>
                      </p>
                    );
                  })()}
                  <div className="mt-2 inline-flex items-center gap-1.5 bg-black/15 dark:bg-white/15 px-3 py-1 rounded-full text-xs font-bold">
                    {selectedService?.icon ? <span className="select-none">{selectedService.icon}</span> : <Sparkles size={12} />} 
                    <span>{selectedService?.name}</span>
                  </div>
                </div>
              </div>
            </div>
            
            {/* Summary panel — visible only on desktop sidebar */}
            <div className="hidden lg:block mt-10 space-y-4">
              <div className="bg-black/10 dark:bg-white/10 rounded-xl p-4 border border-white/10">
                <p className="text-xs font-bold uppercase tracking-wider mb-1 opacity-75">Fecha seleccionada</p>
                <p className="font-bold">{selectedDate || '—'}</p>
              </div>
              {selectedTime && (
                <div className="bg-black/10 dark:bg-white/10 rounded-xl p-4 border border-white/10">
                  <p className="text-xs font-bold uppercase tracking-wider mb-1 opacity-75">Hora seleccionada</p>
                  <p className="font-bold">
                    {allTimes.find(t => t.value24 === selectedTime)?.label12 || selectedTime}
                  </p>
                </div>
              )}
              {settings.showPrices && selectedBarberPrice !== undefined && selectedBarberPrice > 0 && (
                <div className="bg-black/10 dark:bg-white/10 rounded-xl p-4 border border-white/10">
                  <p className="text-xs font-bold uppercase tracking-wider mb-1 opacity-75">Tarifa estimada</p>
                  <p className="font-bold text-lg">${selectedBarberPrice}</p>
                </div>
              )}
              {settings.showPrices && (!selectedBarberPrice || selectedBarberPrice <= 0) && (
                <div className="bg-black/10 dark:bg-white/10 rounded-xl p-4 border border-white/10">
                  <p className="text-xs font-bold uppercase tracking-wider mb-1 opacity-75">Tarifa</p>
                  <p className="text-sm font-medium opacity-90">{settings.noPriceLabel || 'A convenir'}</p>
                </div>
              )}
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1 flex flex-col">
            <div className="flex-1 overflow-y-auto px-6 md:px-10 py-8 md:py-10 pb-40 lg:pb-10">
              <div className="max-w-3xl mx-auto space-y-8">
                
                {/* Dates */}
                <section>
                  <h3 className="text-xs font-bold text-slate-400 tracking-widest uppercase mb-4 flex items-center gap-2">
                    <Calendar size={14} /> 1. Fecha
                  </h3>
                  <div className="flex flex-wrap gap-3">
                    {dates.map((d, i) => {
                      const isSelected = selectedDate === d.fullDate;
                      return (
                        <button
                          key={i}
                          onClick={() => { 
                            setSelectedDate(d.fullDate); 
                            setSelectedTime(null); 
                            setIsLoadingTimes(true);
                          }}
                          className={`shrink-0 w-[4.5rem] h-20 rounded-2xl flex flex-col items-center justify-center transition-all border-2 ${
                            isSelected 
                              ? 'shadow-md scale-105' 
                              : 'bg-white border-slate-100 text-slate-500 hover:border-slate-300'
                          }`}
                          style={isSelected ? { backgroundColor: appliedBtn, borderColor: appliedBtn, color: btnTextColor } : {}}
                        >
                          <span className={`text-[10px] font-bold ${isSelected ? 'opacity-90' : 'text-slate-400'}`} style={isSelected ? { color: btnTextColor } : {}}>{d.dayName}</span>
                          <span className="text-2xl font-black" style={isSelected ? { color: btnTextColor } : { color: appliedBtn }}>{d.dayNum}</span>
                        </button>
                      )
                    })}
                  </div>
                </section>

                {/* Time slots */}
                <section>
                  <h3 className="text-xs font-bold text-slate-400 tracking-widest uppercase mb-4 flex items-center gap-2">
                    <Clock size={14}/> 2. Horario {isLoadingTimes && <span className="text-emerald-500 animate-pulse text-[10px]">(Verificando turnos...)</span>}
                  </h3>
                  {allTimes.length === 0 ? (
                    <div className="bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-2xl p-5 text-center">
                      <p className="text-amber-800 dark:text-amber-300 text-sm font-bold mb-1">
                        El especialista no atiende en el día seleccionado
                      </p>
                      <p className="text-amber-700/80 dark:text-amber-400/80 text-xs mb-3">
                        Por favor selecciona otra fecha disponible en el selector de días superior.
                      </p>
                      {(() => {
                        const todayStr = toLocalDateString(new Date());
                        const nextDay = Array.isArray(dates) ? dates.find(d => d?.fullDate && (d.fullDate > selectedDate || d.fullDate > todayStr)) : null;
                        if (!nextDay) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDate(nextDay.fullDate);
                              setSelectedTime(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 transition-all shadow-sm"
                          >
                            <span>Ir al {nextDay.dayName} {nextDay.dayNum}</span>
                            <ArrowRight size={13} />
                          </button>
                        );
                      })()}
                    </div>
                  ) : isFullDayBlocked || allTimes.filter(t => isSlotAvailable(t.value24, slotInterval, bookedTimes, selectedDate)).length === 0 ? (
                    <div className={`rounded-2xl p-5 text-center border ${
                      isFullDayBlocked
                        ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60'
                        : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/50'
                    }`}>
                      <p className={`text-sm font-bold mb-1 ${isFullDayBlocked ? 'text-rose-800 dark:text-rose-200' : 'text-slate-800 dark:text-slate-200'}`}>
                        {isFullDayBlocked
                          ? `🔒 Día cerrado / sin atención${fullDayBlockReason ? ` (${fullDayBlockReason})` : ''}`
                          : selectedDate === toLocalDateString(new Date())
                            ? 'La jornada de atención para hoy ya ha finalizado o no hay turnos disponibles'
                            : 'No quedan turnos libres disponibles para este día'}
                      </p>
                      <p className="text-slate-500 text-xs mb-3">
                        Puedes reservar para el siguiente día disponible:
                      </p>
                      {(() => {
                        const todayStr = toLocalDateString(new Date());
                        const nextDay = Array.isArray(dates) ? dates.find(d => d?.fullDate && (d.fullDate > selectedDate || d.fullDate > todayStr)) : null;
                        if (!nextDay) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDate(nextDay.fullDate);
                              setSelectedTime(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white transition-all shadow-sm"
                            style={{ backgroundColor: appliedBtn }}
                          >
                            <span>Ver turnos del {nextDay.dayName} {nextDay.dayNum}</span>
                            <ArrowRight size={14} />
                          </button>
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                      {allTimes.map((time, i) => {
                        const isSelected = selectedTime === time.value24;
                        const isAvailable = isSlotAvailable(time.value24, slotInterval, bookedTimes, selectedDate);
                        const groupSlot = groupSlots[time.value24];
                        
                        return (
                          <button
                            key={i}
                            disabled={isLoadingTimes || !isAvailable}
                            onClick={() => setSelectedTime(time.value24)}
                            title={!isAvailable ? 'Horario no disponible / turno ya ocupado' : undefined}
                            className={`py-2.5 sm:py-3 px-2 rounded-xl text-sm font-bold border-2 transition-all flex flex-col items-center justify-center relative ${
                              isLoadingTimes
                                ? 'bg-slate-50 border-slate-100 text-slate-300 animate-pulse cursor-wait'
                                : !isAvailable 
                                  ? 'bg-slate-100/90 border-slate-200 text-slate-400 cursor-not-allowed opacity-60' 
                                  : isSelected 
                                    ? 'shadow-md scale-105'
                                    : 'bg-white border-slate-100 text-slate-700 hover:border-slate-300 shadow-sm'
                            }`}
                            style={isSelected ? { backgroundColor: appliedBtn, borderColor: appliedBtn, color: btnTextColor } : {}}
                          >
                            <span className={!isAvailable ? 'line-through text-slate-400' : ''}>{time.label12}</span>
                            {!isAvailable && (
                              <span className="text-[9px] font-black uppercase tracking-tighter text-red-500 mt-0.5">
                                Ocupado
                              </span>
                            )}
                            {isAvailable && groupSlot && Number(groupSlot.maxCapacity || 0) > 1 && groupSlot.remainingSpots > 0 && (
                              <span className={`text-[9px] font-black uppercase mt-0.5 tracking-tighter ${isSelected ? 'opacity-90 text-white' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                {(hasCourts || (selectedService?.name?.toLowerCase().includes('padel') || selectedService?.name?.toLowerCase().includes('tenis'))) ? '🎾 ' : '👥 '}
                                {groupSlot.remainingSpots} cupo{groupSlot.remainingSpots > 1 ? 's' : ''}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Customer Data */}
                <section>
                  <h3 className="text-xs font-bold text-slate-400 tracking-widest uppercase mb-4 flex items-center gap-2">
                    <User size={14} /> 3. Tus Datos
                  </h3>
                  <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        Nombre y Apellido *
                      </label>
                      <input 
                        type="text" 
                        required
                        placeholder="Ej: María Gómez" 
                        value={customerFullName}
                        onChange={(e) => setCustomerFullName(e.target.value)}
                        className="w-full bg-slate-50 rounded-xl px-4 py-3.5 text-base font-semibold text-slate-900 border border-slate-200 outline-none placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:ring-2 focus:ring-slate-300 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        Cédula / Documento de Identidad {isMedicalTenant ? '*' : '(Opcional)'}
                      </label>
                      <input 
                        type="text" 
                        required={isMedicalTenant}
                        placeholder="Ej: V-18452123" 
                        value={customerTaxId}
                        onChange={(e) => setCustomerTaxId(e.target.value)}
                        className="w-full bg-slate-50 rounded-xl px-4 py-3.5 text-base font-semibold text-slate-900 border border-slate-200 outline-none placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:ring-2 focus:ring-slate-300 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                        Teléfono / WhatsApp *
                      </label>
                      <input 
                        type="tel" 
                        required
                        placeholder="Ej: 04141234567 o +584141234567" 
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="w-full bg-slate-50 rounded-xl px-4 py-3.5 text-base font-semibold text-slate-900 border border-slate-200 outline-none placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:ring-2 focus:ring-slate-300 transition-all"
                      />
                    </div>
                  </div>

                  {settings.showPrices && (
                    <div className="lg:hidden mt-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Tarifa estimada</span>
                      <span className="text-base font-black text-emerald-700">
                        {selectedBarberPrice !== undefined && selectedBarberPrice > 0
                          ? `$${selectedBarberPrice}`
                          : (settings.noPriceLabel || 'A convenir')}
                      </span>
                    </div>
                  )}

                </section>

                {/* Confirmation — Desktop inline */}
                <section className="hidden lg:block">
                  {renderDiagnosticPanel()}
                  {successMessage && (
                    <div className="mb-4 p-3 bg-emerald-50 text-emerald-600 text-sm font-bold rounded-xl border border-emerald-100 text-center">
                      {successMessage} Redirigiendo a WhatsApp...
                    </div>
                  )}
                  <button
                    disabled={!selectedTime || !customerFullName || !customerPhone || (isMedicalTenant && !customerTaxId.trim()) || isSubmitting || !!successMessage}
                    onClick={handleConfirm}
                    className="w-full sm:w-auto sm:min-w-[280px] disabled:bg-slate-200 disabled:text-slate-400 disabled:opacity-70 py-4 px-8 rounded-2xl font-black text-lg transition-all flex justify-center items-center gap-2 shadow-md hover:scale-[1.01] active:scale-[0.99]"
                    style={selectedTime && customerFullName && customerPhone && (!isMedicalTenant || customerTaxId.trim()) ? { backgroundColor: appliedBtn, color: btnTextColor } : {}}
                  >
                    {isSubmitting ? 'Procesando...' : !selectedTime ? 'Selecciona una hora' : (!customerFullName || !customerPhone || (isMedicalTenant && !customerTaxId.trim())) ? 'Ingresa tus datos' : 'Confirmar Reserva'}
                  </button>
                </section>
              </div>
            </div>

            {/* Sticky bottom bar — Mobile only */}
            <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-100 p-5 shadow-[0_-10px_40px_rgba(0,0,0,0.08)] z-20 max-h-[85vh] overflow-y-auto">
              {renderDiagnosticPanel()}
              {successMessage && (
                <div className="mb-3 p-3 bg-emerald-50 text-emerald-600 text-xs font-bold rounded-xl border border-emerald-100 text-center">
                  {successMessage}
                </div>
              )}
              <button
                disabled={!selectedTime || !customerFullName || !customerPhone || (isMedicalTenant && !customerTaxId.trim()) || isSubmitting || !!successMessage}
                onClick={handleConfirm}
                className="w-full disabled:bg-slate-200 disabled:text-slate-400 disabled:opacity-70 py-4 rounded-2xl font-black text-lg transition-all flex justify-center items-center gap-2 shadow-md active:scale-[0.99]"
                style={selectedTime && customerFullName && customerPhone && (!isMedicalTenant || customerTaxId.trim()) ? { backgroundColor: appliedBtn, color: btnTextColor } : {}}
              >
                {isSubmitting ? 'Procesando...' : !selectedTime ? 'Selecciona una hora' : (!customerFullName || !customerPhone || (isMedicalTenant && !customerTaxId.trim())) ? 'Ingresa tus datos' : 'Confirmar Reserva'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== STEP 4: Cita Confirmada + Botón Directo a WhatsApp (Anti-PopUp Blocker Móvil) ===== */}
      {step === 4 && confirmedBooking && (
        <div className="min-h-screen flex flex-col items-center justify-center px-5 py-10">
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div
              className="p-7 text-center space-y-3"
              style={{ backgroundColor: appliedBtn, color: btnTextColor }}
            >
              <div className="w-16 h-16 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center mx-auto shadow-md">
                <CheckCircle2 size={34} />
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                {confirmedBooking.confirmationMsg}
              </h1>
              <p className="text-xs sm:text-sm opacity-90 max-w-sm mx-auto leading-relaxed">
                Tu turno ya quedó agendado en el sistema de <strong>{settings.headerTitle}</strong>. Ahora toca el botón verde para enviar tu confirmación por WhatsApp.
              </p>
            </div>

            <div className="p-6 sm:p-7 space-y-5">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-400 uppercase">Paciente</span>
                  <span className="font-black text-slate-900 text-right">{confirmedBooking.patientName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-400 uppercase">Servicio</span>
                  <span className="font-bold text-slate-800 text-right">{confirmedBooking.serviceName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-400 uppercase">{resourceName}</span>
                  <span className="font-bold text-slate-800 text-right">{confirmedBooking.doctorName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-400 uppercase">Fecha y Hora</span>
                  <span className="font-black text-slate-900 text-right">
                    {confirmedBooking.date} · {confirmedBooking.timeLabel}
                  </span>
                </div>
                {confirmedBooking.priceText && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                    <span className="text-xs font-bold text-slate-400 uppercase">Tarifa</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black text-xs">
                      {confirmedBooking.priceText}
                    </span>
                  </div>
                )}
              </div>

              <a
                href={confirmedBooking.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-4 px-6 rounded-2xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-black text-base shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2.5 transition-all active:scale-[0.98]"
              >
                <MessageCircle size={22} />
                <span>Enviar Confirmación por WhatsApp</span>
              </a>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(confirmedBooking.whatsappText);
                      setCopiedSummary(true);
                      setTimeout(() => setCopiedSummary(false), 2500);
                    } catch {}
                  }}
                  className="py-3 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  {copiedSummary ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  <span>{copiedSummary ? '¡Copiado!' : 'Copiar Comprobante'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setConfirmedBooking(null);
                    setSuccessMessage('');
                    setSelectedTime(null);
                    setStep(1);
                  }}
                  className="py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
                >
                  Agendar otra cita
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      
      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}} />
    </div>
  );
}
