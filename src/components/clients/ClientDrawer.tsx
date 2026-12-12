'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Phone,
  Mail,
  MapPin,
  DollarSign,
  Edit3,
  Trash2,
  Calendar,
  ShoppingBag,
  MessageSquare,
  Stethoscope,
  Image as ImageIcon,
  Receipt,
  User,
  Sparkles,
  FileText,
  ExternalLink,
  Printer,
  PlusCircle,
  CreditCard,
  Maximize2,
  Minimize2,
  Clock,
  ShieldAlert,
  HeartPulse,
  Baby,
} from 'lucide-react';
import { Entity } from '@/lib/api/entities';
import {
  adjustCustomerDebtAction,
  recordClientPaymentAction,
  toggleEntityHistoryAction,
} from '@/app/actions/entities';
import { getClinicalPatientRecordAction } from '@/app/actions/clinica';
import { UISlot } from '@/components/core/UISlot';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/core/ToastProvider';
import { ClientRecordsTab } from './ClientRecordsTab';
import { ClientHistoryTab } from './ClientHistoryTab';
import { CustomFieldDefinition } from '@/lib/core/industryTemplates';
import { useERPStore } from '@/store/useERPStore';
import { isModuleActive } from '@/lib/core/kernel/moduleRegistry';
import { UnifiedTimelineTab, UnifiedTimelineItem } from '@/components/clinica/UnifiedTimelineTab';
import { PatientMediaGalleryTab } from '@/components/clinica/PatientMediaGalleryTab';
import { MEDICAL_SPECIALTIES_MAP, MedicalSpecialtyId } from '@/lib/medical/specialtyRegistry';

export type DrawerTab = 'perfil' | 'compras' | 'medico';
export type LegacyDrawerTab = DrawerTab | 'registros' | 'archivos' | 'historial' | 'odontograma' | 'ginecologia';
type MedicalSubTab = 'timeline' | 'bitacora' | 'galeria' | 'ficha_medica';

interface ClientDrawerProps {
  client: Entity | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit?: (client: Entity) => void;
  onDelete?: (id: string) => void;
  onRefresh?: () => void;
  tenantId?: string;
  actor?: any;
  customSchema?: CustomFieldDefinition[];
  initialTab?: LegacyDrawerTab;
}

function normalizeInitialTab(tab?: LegacyDrawerTab): { tab: DrawerTab; sub: MedicalSubTab } {
  if (tab === 'compras' || tab === 'historial') {
    return { tab: 'compras', sub: 'timeline' };
  }
  if (tab === 'registros') {
    return { tab: 'medico', sub: 'bitacora' };
  }
  if (tab === 'archivos') {
    return { tab: 'medico', sub: 'galeria' };
  }
  if (tab === 'medico' || tab === 'odontograma' || tab === 'ginecologia') {
    return { tab: 'medico', sub: 'timeline' };
  }
  return { tab: 'perfil', sub: 'timeline' };
}

export function ClientDrawer({
  client,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onRefresh,
  tenantId,
  actor,
  customSchema = [],
  initialTab = 'perfil',
}: ClientDrawerProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [activeTab, setActiveTab] = useState<DrawerTab>(() => normalizeInitialTab(initialTab).tab);
  const [medicalSubTab, setMedicalSubTab] = useState<MedicalSubTab>(() => normalizeInitialTab(initialTab).sub);
  const [isExpanded, setIsExpanded] = useState(false);
  const [triggerNewRecord, setTriggerNewRecord] = useState<number>(0);

  const { currentTenant } = useERPStore();
  const activeModules =
    currentTenant?.active_modules ||
    (currentTenant?.metadata as { active_modules?: string[] })?.active_modules;

  const isCajaModuleActive = isModuleActive(activeModules, 'caja');
  const isCalendarModuleActive = isModuleActive(activeModules, 'calendario');
  const isDentalModuleActive = isModuleActive(activeModules, 'odontologia');
  const isGinecoModuleActive = isModuleActive(activeModules, 'ginecologia');
  const isCardioModuleActive = isModuleActive(activeModules, 'cardiologia');
  const isClinicaModuleActive = isModuleActive(activeModules, 'clinica');
  const isAnyMedicalModuleActive =
    isClinicaModuleActive ||
    isGinecoModuleActive ||
    isCardioModuleActive ||
    isDentalModuleActive ||
    isModuleActive(activeModules, 'pediatria') ||
    isModuleActive(activeModules, 'dermatologia') ||
    isModuleActive(activeModules, 'traumatologia') ||
    isModuleActive(activeModules, 'oftalmologia');

  // Datos unificados del historial médico
  const [isLoadingMedical, setIsLoadingMedical] = useState(false);
  const [medicalEncounters, setMedicalEncounters] = useState<any[]>([]);
  const [entityRecords, setEntityRecords] = useState<any[]>([]);
  const [medicalProfile, setMedicalProfile] = useState<Record<string, any>>({});

  // Historial a demanda para empresas sin módulos médicos (ej: solo historial / nutrición)
  const [isHistoryEnabled, setIsHistoryEnabled] = useState<boolean>(() => {
    const meta = (client?.metadata as any) || {};
    return Boolean(
      meta.has_history ||
        meta.has_clinical_history ||
        meta.clinical_history ||
        (Array.isArray(meta.clinical_encounters) && meta.clinical_encounters.length > 0) ||
        (Array.isArray(meta.gineco_encounters) && meta.gineco_encounters.length > 0) ||
        (Array.isArray(meta.cardio_encounters) && meta.cardio_encounters.length > 0) ||
        (Array.isArray(meta.records) && meta.records.length > 0) ||
        meta.gineco_profile ||
        meta.cardio_profile
    );
  });

  useEffect(() => {
    if (client) {
      const meta = (client.metadata as any) || {};
      setIsHistoryEnabled(
        Boolean(
          meta.has_history ||
            meta.has_clinical_history ||
            meta.clinical_history ||
            (Array.isArray(meta.clinical_encounters) && meta.clinical_encounters.length > 0) ||
            (Array.isArray(meta.gineco_encounters) && meta.gineco_encounters.length > 0) ||
            (Array.isArray(meta.cardio_encounters) && meta.cardio_encounters.length > 0) ||
            (Array.isArray(meta.records) && meta.records.length > 0) ||
            meta.gineco_profile ||
            meta.cardio_profile
        )
      );
    }
  }, [client]);

  const showMedicalTab = isAnyMedicalModuleActive || isHistoryEnabled;

  // Sincronizar pestaña inicial cuando abre el drawer
  useEffect(() => {
    if (isOpen) {
      const originalOverflow = document.body.style.overflow;
      const originalPaddingRight = document.body.style.paddingRight;
      const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth;
      if (scrollBarWidth > 0) {
        document.body.style.paddingRight = `${scrollBarWidth}px`;
      }
      document.body.style.overflow = 'hidden';

      const norm = normalizeInitialTab(initialTab);
      if (norm.tab === 'compras' && !isCajaModuleActive) {
        setActiveTab('perfil');
      } else if (norm.tab === 'medico' && !showMedicalTab) {
        setActiveTab('perfil');
      } else {
        setActiveTab(norm.tab);
      }

      if (norm.tab === 'medico') {
        setMedicalSubTab(
          norm.sub !== 'timeline'
            ? norm.sub
            : isAnyMedicalModuleActive
              ? 'timeline'
              : 'bitacora'
        );
      } else {
        setMedicalSubTab(isAnyMedicalModuleActive ? 'timeline' : 'bitacora');
      }

      return () => {
        document.body.style.overflow = originalOverflow;
        document.body.style.paddingRight = originalPaddingRight;
      };
    }
  }, [isOpen, initialTab, isCajaModuleActive, showMedicalTab, isAnyMedicalModuleActive]);

  // Cargar historial clínico unificado desde servidor cuando se abre la pestaña médica o al volver a línea de tiempo
  useEffect(() => {
    if (isOpen && activeTab === 'medico' && (medicalSubTab === 'timeline' || medicalSubTab === 'ficha_medica') && client?.id && tenantId && actor) {
      setIsLoadingMedical(true);
      getClinicalPatientRecordAction(tenantId, client.id, actor)
        .then((res) => {
          if (res.success) {
            setMedicalEncounters(Array.isArray(res.clinical_encounters) ? res.clinical_encounters : []);
            setEntityRecords(Array.isArray(res.entity_records) ? res.entity_records : []);
            setMedicalProfile(res.medical_profile || {});
          }
        })
        .catch(() => {})
        .finally(() => setIsLoadingMedical(false));
    }
  }, [isOpen, activeTab, medicalSubTab, client?.id, tenantId, actor]);

  const handleToggleHistory = async () => {
    const nextVal = !isHistoryEnabled;
    setIsHistoryEnabled(nextVal);
    if (!nextVal && activeTab === 'medico' && !isAnyMedicalModuleActive) {
      setActiveTab('perfil');
    } else if (nextVal) {
      setActiveTab('medico');
      setMedicalSubTab(isAnyMedicalModuleActive ? 'timeline' : 'bitacora');
    }
    if (client?.id && tenantId && actor) {
      try {
        const res = await toggleEntityHistoryAction(client.id, nextVal, tenantId, actor);
        if (res.success) {
          toast({
            variant: 'success',
            title: nextVal ? 'Historial Activado' : 'Historial Oculto',
            description: nextVal
              ? 'Bitácora, fotos y seguimiento activados para este paciente.'
              : 'Ficha simplificada a datos de contacto.',
          });
        }
      } catch (err: any) {
        toast({ variant: 'error', title: 'Error', description: err.message });
      }
    }
  };

  // Estado de deuda reactivo local
  const [localDebt, setLocalDebt] = useState<number>(0);
  const [isDebtModalOpen, setIsDebtModalOpen] = useState(false);
  const [debtActionType, setDebtActionType] = useState<'charge' | 'payment'>('charge');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [newDebtAmount, setNewDebtAmount] = useState('');
  const [newDebtConcept, setNewDebtConcept] = useState('');
  const [isSubmittingDebt, setIsSubmittingDebt] = useState(false);

  useEffect(() => {
    if (client) {
      setLocalDebt(Number((client.metadata as any)?.total_debt || 0));
    }
  }, [client]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmDelete(false);
      setIsDebtModalOpen(false);
      setNewDebtAmount('');
      setNewDebtConcept('');
    }
  }, [isOpen]);

  // Construir línea de tiempo unificada de TODOS los módulos + bitácora con etiqueta de módulo y doctor
  const unifiedMedicalItems: UnifiedTimelineItem[] = useMemo(() => {
    if (!client) return [];
    const pMeta = (client.metadata as any) || {};
    const items: UnifiedTimelineItem[] = [];
    const seenIds = new Set<string>();

    // 1. Consultas de Clínica Médica (/clinica)
    const clinEnc = medicalEncounters.length > 0
      ? medicalEncounters
      : Array.isArray(pMeta.clinical_encounters)
        ? pMeta.clinical_encounters
        : [];

    clinEnc.forEach((c: any) => {
      if (!c?.id || seenIds.has(c.id)) return;
      seenIds.add(c.id);
      const specCfg = MEDICAL_SPECIALTIES_MAP[c.specialtyId as MedicalSpecialtyId];
      const modLabel = c.specialtySnapshot?.name || specCfg?.shortName || 'Clínica Médica';
      items.push({
        id: c.id,
        dateIso: c.createdAt || new Date().toISOString(),
        category: 'encounter',
        categoryLabel: modLabel,
        specialtyId: c.specialtyId || 'med_general',
        specialtyLabel: modLabel,
        title: c.chiefComplaint || `Consulta · ${modLabel}`,
        doctorName: c.doctorName || 'Médico Tratante',
        summary: c.soap?.subjective || c.soap?.objective || '',
        diagnosis: c.soap?.assessment || '',
        cie10Code: c.soap?.cie10Code || '',
        vitalsSummary: c.vitals?.systolic
          ? `PA ${c.vitals.systolic}/${c.vitals.diastolic || '—'} · IMC ${c.vitals.bmi || '—'}`
          : c.vitals?.weightKg
            ? `Peso: ${c.vitals.weightKg} kg · Talla: ${c.vitals.heightCm || '—'} cm`
            : undefined,
        soap: c.soap,
        prescription: c.prescription,
        procedures: c.selectedProcedures,
        raw: c,
      });
    });

    // 2. Consultas de Cardiología (/cardiologia)
    (Array.isArray(pMeta.cardio_encounters) ? pMeta.cardio_encounters : []).forEach((c: any) => {
      if (!c?.id || seenIds.has(c.id)) return;
      seenIds.add(c.id);
      items.push({
        id: c.id,
        dateIso: c.createdAt || new Date().toISOString(),
        category: 'encounter',
        categoryLabel: '❤️ Cardiología',
        specialtyId: 'med_cardiologia',
        specialtyLabel: '❤️ Cardiología',
        title: c.chiefComplaint || 'Consulta Cardiovascular',
        doctorName: c.doctorName || 'Cardiólogo/a',
        summary: c.soap?.subjective || c.soap?.objective || '',
        diagnosis: c.soap?.assessment || '',
        cie10Code: c.soap?.cie10Code || '',
        vitalsSummary: c.vitals?.bloodPressure
          ? `PA: ${c.vitals.bloodPressure} · FC: ${c.vitals.heartRate || '—'} lpm`
          : undefined,
        soap: c.soap,
        prescription: c.prescription,
        procedures: c.selectedProcedures,
        raw: c,
      });
    });

    // 3. Estudios de Cardiología (ECG / Eco / Doppler / Holter / MAPA / Lab)
    (Array.isArray(pMeta.cardio_studies) ? pMeta.cardio_studies : []).forEach((s: any) => {
      if (!s?.id || seenIds.has(s.id)) return;
      seenIds.add(s.id);
      items.push({
        id: s.id,
        dateIso: s.createdAt || new Date().toISOString(),
        category: s.studyType === 'lab' ? 'lab' : 'exams',
        categoryLabel: `❤️ Cardiología · ${s.studyLabel || 'Estudio'}`,
        specialtyId: 'med_cardiologia',
        specialtyLabel: '❤️ Cardiología',
        title: s.title || s.studyLabel || 'Estudio Cardiovascular',
        doctorName: s.doctorName || 'Cardiólogo/a',
        summary: s.conclusion || s.summary || '',
        raw: s,
      });
    });

    // 4. Consultas de Ginecología (/ginecologia)
    (Array.isArray(pMeta.gineco_encounters) ? pMeta.gineco_encounters : []).forEach((g: any) => {
      if (!g?.id || seenIds.has(g.id)) return;
      seenIds.add(g.id);
      items.push({
        id: g.id,
        dateIso: g.createdAt || g.created_at || new Date().toISOString(),
        category: 'encounter',
        categoryLabel: '🌸 Ginecología',
        specialtyId: 'med_ginecologia',
        specialtyLabel: '🌸 Ginecología',
        title: g.chiefComplaint || 'Consulta Gineco-Obstétrica',
        doctorName: g.doctorName || 'Ginecólogo/a',
        summary: g.soap?.subjective || g.soap?.objective || '',
        diagnosis: g.soap?.assessment || '',
        cie10Code: g.soap?.cie10Code || '',
        soap: g.soap,
        prescription: g.prescription,
        raw: g,
      });
    });

    // 5. Notas de Bitácora & Evoluciones Dentales (entity_records / metadata.records)
    const rawRecords = entityRecords.length > 0
      ? entityRecords
      : Array.isArray(pMeta.records)
        ? pMeta.records
        : [];

    rawRecords.forEach((r: any) => {
      if (!r?.id || seenIds.has(r.id)) return;
      seenIds.add(r.id);
      const isDental = r.record_type === 'dental_evolution' || r.metadata?.is_dental;
      const specLabel = isDental
        ? '🦷 Odontología'
        : r.metadata?.specialtyLabel || '📝 Bitácora / Nota';
      const docName =
        r.metadata?.doctorName ||
        r.metadata?.specialist_name ||
        r.created_by ||
        'Profesional';
      items.push({
        id: r.id,
        dateIso: r.record_date || r.created_at || new Date().toISOString(),
        category: isDental ? 'surgery' : 'note',
        categoryLabel: specLabel,
        specialtyLabel: specLabel,
        title: r.title || (isDental ? 'Evolución Odontológica' : 'Nota de Seguimiento'),
        doctorName: docName,
        summary: r.body || r.metadata?.notes || '',
        raw: r,
      });
    });

    return items.sort((a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime());
  }, [client, medicalEncounters, entityRecords]);

  if (!client) return null;

  const metadata = (client.metadata as any) || {};
  const hasDebt = localDebt > 0;
  const birthDate = metadata.birth_date || medicalProfile.birthDate || metadata.medical_profile?.birthDate;
  const calculatedAge = birthDate
    ? Math.floor((Date.now() - new Date(birthDate).getTime()) / (365.25 * 24 * 60 * 60 * 1000))
    : null;
  const tags: string[] = Array.isArray(metadata.tags) ? metadata.tags : [];
  const customFields: Record<string, any> = metadata.custom_fields || {};
  const effectiveProfile = { ...(metadata.medical_profile || {}), ...medicalProfile };

  const handleOpenWhatsApp = () => {
    if (!client.phone || client.phone === 'Sin teléfono') {
      toast({ variant: 'warning', title: 'Sin teléfono', description: 'Este paciente no tiene teléfono registrado.' });
      return;
    }
    let cleanNumber = client.phone.replace(/[^0-9]/g, '');
    if (cleanNumber.startsWith('0')) {
      cleanNumber = '58' + cleanNumber.slice(1);
    } else if (
      cleanNumber.length === 10 &&
      (cleanNumber.startsWith('412') ||
        cleanNumber.startsWith('414') ||
        cleanNumber.startsWith('424') ||
        cleanNumber.startsWith('416') ||
        cleanNumber.startsWith('426'))
    ) {
      cleanNumber = '58' + cleanNumber;
    }
    const text = encodeURIComponent(`Hola ${client.name}, te escribimos de atención al paciente.`);
    window.open(`https://wa.me/${cleanNumber}?text=${text}`, '_blank');
  };

  const handleCreateDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(newDebtAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast({ variant: 'warning', title: 'Monto inválido', description: 'Ingresa un monto válido mayor a 0.' });
      return;
    }
    if (!tenantId || !actor) return;
    setIsSubmittingDebt(true);

    try {
      if (debtActionType === 'payment') {
        const res = await recordClientPaymentAction(
          tenantId,
          client.id,
          amountNum,
          actor,
          newDebtConcept.trim() || 'Abono manual a cuenta',
          paymentMethod
        );
        if (res.success && res.newDebt !== undefined) {
          setLocalDebt(res.newDebt);
          if (client.metadata) (client.metadata as any).total_debt = res.newDebt;
          onRefresh?.();
          toast({
            variant: 'success',
            title: 'Abono Registrado',
            description: `Se abonó $${amountNum.toFixed(2)} a ${client.name}. Nuevo saldo: $${res.newDebt.toFixed(2)}.`,
          });
          setIsDebtModalOpen(false);
          setNewDebtAmount('');
          setNewDebtConcept('');
        } else {
          toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo registrar el abono.' });
        }
      } else {
        const res = await adjustCustomerDebtAction(
          tenantId,
          client.id,
          amountNum,
          newDebtConcept.trim() || 'Cargo a cuenta / servicio a crédito',
          actor
        );
        if (res.success && res.newDebt !== undefined) {
          setLocalDebt(res.newDebt);
          if (client.metadata) (client.metadata as any).total_debt = res.newDebt;
          onRefresh?.();
          toast({
            variant: 'success',
            title: 'Deuda Registrada',
            description: `Se cargó $${amountNum.toFixed(2)} a ${client.name}. Nuevo saldo: $${res.newDebt.toFixed(2)}.`,
          });
          setIsDebtModalOpen(false);
          setNewDebtAmount('');
          setNewDebtConcept('');
        } else {
          toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo actualizar la deuda.' });
        }
      }
    } catch (err: any) {
      toast({ variant: 'error', title: 'Error', description: err.message });
    } finally {
      setIsSubmittingDebt(false);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/60 backdrop-blur-xs z-50 transition-opacity duration-300 touch-none ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
        onWheel={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onTouchMove={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      />

      {/* Drawer */}
      <div
        onWheel={(e) => e.stopPropagation()}
        className={`fixed ${
          isExpanded
            ? 'top-1.5 bottom-1.5 right-1.5 w-[calc(100%-0.75rem)] sm:w-[98vw] max-w-[98vw] rounded-2xl'
            : 'top-2 bottom-2 right-2 sm:top-3 sm:bottom-3 sm:right-3 w-[calc(100%-1rem)] sm:w-[94vw] md:max-w-4xl lg:max-w-5xl xl:max-w-6xl rounded-3xl'
        } bg-card border border-border shadow-2xl z-50 transition-all duration-300 ease-out flex flex-col overflow-hidden overscroll-contain ${
          isOpen ? 'translate-x-0' : 'translate-x-[120%]'
        }`}
      >
        {/* Botones Flotantes de Cabecera */}
        <div className="absolute top-4 right-4 flex items-center gap-2 z-20">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-2 bg-black/10 dark:bg-white/10 hover:bg-black/20 dark:hover:bg-white/20 text-foreground rounded-full backdrop-blur-md transition-colors btn-haptic hidden sm:flex items-center justify-center"
            title={isExpanded ? 'Restaurar tamaño' : 'Maximizar pantalla completa'}
          >
            {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="p-2 bg-black/10 dark:bg-white/10 hover:bg-black/20 dark:hover:bg-white/20 text-foreground rounded-full backdrop-blur-md transition-colors btn-haptic"
            title="Imprimir Ficha"
          >
            <Printer size={16} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-black/10 dark:bg-white/10 hover:bg-black/20 dark:hover:bg-white/20 text-foreground rounded-full backdrop-blur-md transition-colors btn-haptic"
            title="Cerrar Ficha"
          >
            <X size={18} />
          </button>
        </div>

        {/* Cabecera */}
        <div className="relative bg-gradient-to-r from-blue-600/20 via-indigo-600/20 to-purple-600/20 p-5 sm:p-6 pb-4 shrink-0 border-b border-border/50">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-md border-2 border-card text-2xl font-black shrink-0 overflow-hidden">
              {metadata.avatar_url ? (
                <img src={metadata.avatar_url} alt={client.name} className="w-full h-full object-cover" />
              ) : (
                client.name.charAt(0)
              )}
            </div>

            <div className="min-w-0 flex-1 pr-20">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {metadata.entity_subtype === 'juridica' ? '🏢 Empresa' : '👤 Paciente / Cliente'}
                </span>
                {client.tax_id && (
                  <span className="text-[11px] font-mono font-bold text-foreground">{client.tax_id}</span>
                )}
                {calculatedAge !== null && calculatedAge >= 0 && (
                  <span className="text-[10px] font-bold text-indigo-500">{calculatedAge} años</span>
                )}
                {!isAnyMedicalModuleActive && (
                  <button
                    type="button"
                    onClick={handleToggleHistory}
                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-black transition-all flex items-center gap-1 border btn-haptic ${
                      isHistoryEnabled
                        ? 'bg-primary/10 text-primary border-primary/30'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-foreground border-transparent'
                    }`}
                  >
                    <FileText size={11} />
                    <span>{isHistoryEnabled ? 'Historial Activo' : '+ Habilitar Historial'}</span>
                  </button>
                )}
              </div>

              <h3 className="text-lg sm:text-xl font-black text-foreground mt-1 truncate">{client.name}</h3>

              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {tags.map((t) => (
                    <span key={t} className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-bold">
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Acciones Rápidas Limpias y Contextuales */}
          <div className="flex flex-wrap gap-2 mt-4">
            {showMedicalTab ? (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('medico');
                  setMedicalSubTab('bitacora');
                  setTriggerNewRecord(Date.now());
                }}
                className="px-3 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-black transition-all flex items-center gap-1.5 shadow-xs btn-haptic"
              >
                <FileText size={14} />
                <span>+ Nueva Nota</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleToggleHistory}
                className="px-3 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-black transition-all flex items-center gap-1.5 shadow-xs btn-haptic"
              >
                <FileText size={14} />
                <span>+ Activar Historial</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenWhatsApp}
              className="px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold transition-all flex items-center gap-1.5 border border-emerald-500/20 btn-haptic"
            >
              <MessageSquare size={14} />
              <span>WhatsApp</span>
            </button>

            {isCalendarModuleActive && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push(`/calendario?client=${client.id}`);
                }}
                className="px-3 py-2 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-xs font-bold transition-all flex items-center gap-1.5 border border-indigo-500/20 btn-haptic"
              >
                <Calendar size={14} />
                <span>Agendar Cita</span>
              </button>
            )}

            {isCajaModuleActive && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push(`/caja?client=${client.id}`);
                }}
                className="px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold transition-all flex items-center gap-1.5 border border-amber-500/20 btn-haptic"
              >
                <ShoppingBag size={14} />
                <span>Cobrar en Caja</span>
              </button>
            )}
          </div>
        </div>

        {/* NAVEGACIÓN PRINCIPAL: 3 FICHAS CLARAS (SIN PESTAÑAS SUELTAS POR RAMA MÉDICA) */}
        <div className="flex border-b border-border bg-slate-50/50 dark:bg-slate-900/40 px-4 text-xs font-bold shrink-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('perfil')}
            className={`py-3 px-4 border-b-2 transition-all flex items-center gap-1.5 shrink-0 ${
              activeTab === 'perfil'
                ? 'border-primary text-primary font-black'
                : 'border-transparent text-slate-500 hover:text-foreground'
            }`}
          >
            <User size={14} />
            <span>Ficha del Cliente</span>
          </button>

          {isCajaModuleActive && (
            <button
              type="button"
              onClick={() => setActiveTab('compras')}
              className={`py-3 px-4 border-b-2 transition-all flex items-center gap-1.5 shrink-0 ${
                activeTab === 'compras'
                  ? 'border-primary text-primary font-black'
                  : 'border-transparent text-slate-500 hover:text-foreground'
              }`}
            >
              <Receipt size={14} />
              <span>Historial de Compras</span>
            </button>
          )}

          {showMedicalTab && (
            <button
              type="button"
              onClick={() => setActiveTab('medico')}
              className={`py-3 px-4 border-b-2 transition-all flex items-center gap-1.5 shrink-0 ${
                activeTab === 'medico'
                  ? 'border-sky-600 text-sky-600 dark:text-sky-400 font-black'
                  : 'border-transparent text-slate-500 hover:text-foreground'
              }`}
            >
              <Stethoscope size={14} />
              <span>{isAnyMedicalModuleActive ? 'Historial Médico' : 'Historial & Notas'}</span>
              {unifiedMedicalItems.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-sky-500/15 text-sky-600 text-[10px] font-black">
                  {unifiedMedicalItems.length}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Contenido Dinámico por Pestaña */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 print:p-0">
          {/* 1. FICHA DEL CLIENTE */}
          {activeTab === 'perfil' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              <div className="space-y-4">
                {isCajaModuleActive && (
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white shadow-md space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          Estado de Cuenta
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <DollarSign size={20} className={hasDebt ? 'text-rose-400' : 'text-emerald-400'} />
                          <span className="text-2xl font-black font-mono">${localDebt.toFixed(2)}</span>
                        </div>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-black ${
                          hasDebt ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {hasDebt ? 'Deuda Pendiente' : 'Al Día'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => setIsDebtModalOpen(!isDebtModalOpen)}
                        className="flex-1 py-1.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 btn-haptic"
                      >
                        <PlusCircle size={14} />
                        <span>Registrar Cargo / Deuda</span>
                      </button>

                      {hasDebt && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            router.push(
                              `/caja?client=${client.id}&amount=${localDebt}&desc=${encodeURIComponent('Abono a Cuenta - ' + client.name)}`
                            );
                          }}
                          className="py-1.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black transition-all flex items-center justify-center gap-1.5 btn-haptic shadow-xs"
                        >
                          <CreditCard size={14} />
                          <span>Liquidar en Caja</span>
                        </button>
                      )}
                    </div>

                    {isDebtModalOpen && (
                      <form onSubmit={handleCreateDebt} className="p-3 bg-white/5 border border-white/15 rounded-xl space-y-2 animate-in fade-in">
                        <div className="flex items-center gap-1 p-0.5 bg-black/30 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setDebtActionType('charge')}
                            className={`flex-1 py-1 text-[11px] font-bold rounded-md transition-all ${
                              debtActionType === 'charge' ? 'bg-rose-500 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            + Cargo a Deuda
                          </button>
                          <button
                            type="button"
                            onClick={() => setDebtActionType('payment')}
                            className={`flex-1 py-1 text-[11px] font-bold rounded-md transition-all ${
                              debtActionType === 'payment' ? 'bg-emerald-500 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            - Registrar Abono
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            placeholder="Monto $ USD"
                            value={newDebtAmount}
                            onChange={(e) => setNewDebtAmount(e.target.value)}
                            className="bg-slate-900 border border-white/20 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono font-bold focus:outline-hidden"
                          />
                          <input
                            type="text"
                            placeholder={debtActionType === 'charge' ? 'Concepto' : 'Concepto del abono'}
                            value={newDebtConcept}
                            onChange={(e) => setNewDebtConcept(e.target.value)}
                            className="bg-slate-900 border border-white/20 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-hidden"
                          />
                        </div>

                        {debtActionType === 'payment' && (
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-slate-400 font-bold">Método:</span>
                            <select
                              value={paymentMethod}
                              onChange={(e) => setPaymentMethod(e.target.value)}
                              className="bg-slate-900 border border-white/20 rounded-lg px-2 py-1 text-xs text-white focus:outline-hidden flex-1"
                            >
                              <option value="cash">Efectivo (Caja)</option>
                              <option value="transfer">Transferencia Bancaria</option>
                              <option value="pago_movil">Pago Móvil</option>
                              <option value="card">Tarjeta / POS</option>
                              <option value="zelle">Zelle</option>
                            </select>
                          </div>
                        )}

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setIsDebtModalOpen(false)}
                            className="px-2.5 py-1 rounded-lg text-slate-400 hover:text-white text-xs"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            disabled={isSubmittingDebt}
                            className={`px-3 py-1 rounded-lg text-white text-xs font-bold disabled:opacity-50 btn-haptic ${
                              debtActionType === 'charge' ? 'bg-rose-500 hover:bg-rose-600' : 'bg-emerald-500 hover:bg-emerald-600'
                            }`}
                          >
                            {isSubmittingDebt ? 'Guardando...' : debtActionType === 'charge' ? 'Cargar Saldo' : 'Registrar Abono'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* Datos de Contacto */}
                <div className="bg-slate-50 dark:bg-slate-900/40 rounded-2xl p-4 border border-border space-y-3">
                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Datos de Contacto</h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center gap-2.5">
                      <Phone size={14} className="text-slate-400 shrink-0" />
                      <span className="font-bold text-foreground">{client.phone || 'Sin teléfono registrado'}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Mail size={14} className="text-slate-400 shrink-0" />
                      <span className="text-foreground">{client.email || 'Sin correo registrado'}</span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <MapPin size={14} className="text-slate-400 shrink-0 mt-0.5" />
                      <span className="text-foreground">{client.address || 'Sin dirección registrada'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Columna Derecha: Alergias, Resumen Médico Básico & Campos Personalizados */}
              <div className="space-y-4">
                {(metadata.notes || effectiveProfile.allergies) && (
                  <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4 space-y-1.5">
                    <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400 tracking-wider block">
                      ⚠️ Notas Internas / Alergias
                    </span>
                    {effectiveProfile.allergies && (
                      <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                        Alergias: {effectiveProfile.allergies}
                      </p>
                    )}
                    {metadata.notes && (
                      <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed font-medium">
                        {metadata.notes}
                      </p>
                    )}
                  </div>
                )}

                {(effectiveProfile.primary_doctor_name || effectiveProfile.last_attended_by_name) && (
                  <div className="bg-sky-500/5 border border-sky-500/20 rounded-2xl p-4 text-xs space-y-1">
                    <span className="text-[10px] font-black uppercase text-sky-600 tracking-wider block">
                      Trazabilidad Clínica
                    </span>
                    {effectiveProfile.primary_doctor_name && (
                      <p className="font-bold text-foreground">
                        Médico de cabecera: Dr(a). {effectiveProfile.primary_doctor_name}
                      </p>
                    )}
                    {(effectiveProfile.last_attended_by_name || effectiveProfile.last_attended_doctor_name) && (
                      <p className="text-slate-500">
                        Última atención: Dr(a). {effectiveProfile.last_attended_by_name || effectiveProfile.last_attended_doctor_name}
                      </p>
                    )}
                  </div>
                )}

                {customSchema.length > 0 && Object.keys(customFields).length > 0 && (
                  <div className="bg-slate-50 dark:bg-slate-900/40 rounded-2xl p-4 border border-border space-y-2.5">
                    <h4 className="text-[10px] font-bold text-indigo-500 uppercase tracking-wider flex items-center gap-1">
                      <Sparkles size={12} />
                      <span>Datos Adicionales</span>
                    </h4>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {customSchema.map((field) => {
                        const val = customFields[field.field_key];
                        if (val === undefined || val === null || val === '') return null;
                        return (
                          <div key={field.field_key} className="p-2 rounded-xl bg-card border border-border/60">
                            <span className="text-[10px] text-slate-400 font-bold block">{field.field_label}</span>
                            <span className="text-xs font-black text-foreground block truncate">
                              {typeof val === 'boolean' ? (val ? 'Sí' : 'No') : String(val)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isCajaModuleActive && <UISlot name="crm.client_drawer.financial_stats" context={{ client }} />}
              </div>
            </div>
          )}

          {/* 2. HISTORIAL DE COMPRAS */}
          {activeTab === 'compras' && isCajaModuleActive && tenantId && actor && (
            <ClientHistoryTab
              entityId={client.id}
              tenantId={tenantId}
              actor={actor}
              clientName={client.name}
            />
          )}

          {/* 3. HISTORIAL MÉDICO UNIFICADO (SIN PESTAÑAS SEPARADAS POR RAMA) */}
          {activeTab === 'medico' && showMedicalTab && tenantId && actor && (
            <div className="space-y-4">
              {/* Sub-navegación limpia + accesos contextuales para iniciar consulta en estación dedicada */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMedicalSubTab('timeline')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all flex items-center gap-1.5 ${
                      medicalSubTab === 'timeline'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-background border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Clock size={13} />
                    <span>Historial Unificado ({unifiedMedicalItems.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMedicalSubTab('bitacora')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all flex items-center gap-1.5 ${
                      medicalSubTab === 'bitacora'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-background border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <FileText size={13} />
                    <span>Notas / Bitácora</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMedicalSubTab('galeria')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all flex items-center gap-1.5 ${
                      medicalSubTab === 'galeria'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-background border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <ImageIcon size={13} />
                    <span>Fotos & Estudios</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMedicalSubTab('ficha_medica')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all flex items-center gap-1.5 ${
                      medicalSubTab === 'ficha_medica'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-background border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <ShieldAlert size={13} />
                    <span>Resumen Base</span>
                  </button>
                </div>

                {/* Enlaces claros para atender consulta en módulo especializado con regreso automático */}
                {isAnyMedicalModuleActive && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isClinicaModuleActive && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push(`/clinica?client_id=${client.id}&from=clientes`);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 text-xs font-black border border-sky-500/20 flex items-center gap-1"
                      >
                        <Stethoscope size={13} />
                        <span>Atender en Clínica</span>
                        <ExternalLink size={11} />
                      </button>
                    )}
                    {isGinecoModuleActive && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push(`/ginecologia?client_id=${client.id}&from=clientes`);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-pink-500/10 hover:bg-pink-500/20 text-pink-600 text-xs font-bold border border-pink-500/20 flex items-center gap-1"
                      >
                        <Baby size={13} />
                        <span>Ginecología</span>
                      </button>
                    )}
                    {isCardioModuleActive && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push(`/cardiologia?client_id=${client.id}&from=clientes`);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 text-xs font-bold border border-rose-500/20 flex items-center gap-1"
                      >
                        <HeartPulse size={13} />
                        <span>Cardiología</span>
                      </button>
                    )}
                    {isDentalModuleActive && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push(`/odontologia?client_id=${client.id}&from=clientes`);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 text-teal-600 text-xs font-bold border border-teal-500/20 flex items-center gap-1"
                      >
                        <span>🦷</span>
                        <span>Odontología</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {medicalSubTab === 'timeline' && (
                <UnifiedTimelineTab
                  items={unifiedMedicalItems}
                  patientName={client.name}
                  patientTaxId={client.tax_id}
                  patientPhone={client.phone}
                  clinicName={currentTenant?.name || 'Rendo Salud'}
                  isLoading={isLoadingMedical}
                  accentColor="sky"
                  onStartNewConsultation={() => setMedicalSubTab('bitacora')}
                />
              )}

              {medicalSubTab === 'bitacora' && (
                <ClientRecordsTab
                  entityId={client.id}
                  tenantId={tenantId}
                  actor={actor}
                  clientName={client.name}
                  triggerNewRecord={triggerNewRecord}
                />
              )}

              {medicalSubTab === 'galeria' && (
                <PatientMediaGalleryTab
                  entityId={client.id}
                  tenantId={tenantId}
                  actor={actor}
                  patientName={client.name}
                  accentColor="sky"
                />
              )}

              {medicalSubTab === 'ficha_medica' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-2xl border border-border bg-background space-y-1">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Grupo Sanguíneo</span>
                    <p className="text-base font-black text-rose-600">{effectiveProfile.bloodType || 'O+'}</p>
                  </div>
                  <div className="p-4 rounded-2xl border border-border bg-background space-y-1">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Alergias</span>
                    <p className="font-bold">{effectiveProfile.allergies || 'Negadas'}</p>
                  </div>
                  <div className="p-4 rounded-2xl border border-border bg-background space-y-1 sm:col-span-2">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Antecedentes / Condiciones Crónicas</span>
                    <p className="font-medium">{effectiveProfile.chronicConditions || metadata.notes || 'Sin antecedentes crónicos reportados'}</p>
                  </div>
                  {effectiveProfile.primary_doctor_name && (
                    <div className="p-4 rounded-2xl border border-sky-500/20 bg-sky-500/5 space-y-1 sm:col-span-2">
                      <span className="text-[10px] font-bold uppercase text-sky-600">Médico Titular Asignado</span>
                      <p className="font-black">Dr(a). {effectiveProfile.primary_doctor_name}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pie: Editar / Eliminar */}
        <div className="p-4 border-t border-border bg-slate-50 dark:bg-slate-900/40 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onEdit?.(client)}
            className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90 py-2.5 rounded-xl font-bold text-xs transition-colors flex items-center justify-center gap-1.5 btn-haptic shadow-xs"
          >
            <Edit3 size={15} />
            <span>Editar Datos</span>
          </button>

          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onDelete?.(client.id);
                  onClose();
                  setConfirmDelete(false);
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white px-3 py-2.5 rounded-xl font-bold text-xs transition-colors btn-haptic"
              >
                Confirmar Borrar
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-2.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold text-xs btn-haptic"
              >
                ✕
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="p-2.5 rounded-xl border border-rose-500/20 text-rose-600 hover:bg-rose-500/10 transition-colors"
              title="Eliminar contacto"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
