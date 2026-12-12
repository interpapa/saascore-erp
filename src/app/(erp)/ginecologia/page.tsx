'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { formatAppointmentTime, getLocalDateStringCaracas } from '@/lib/calendario/calendarDateUtils';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  Baby, 
  Search, 
  UserPlus, 
  Save, 
  Send, 
  Printer, 
  FileText, 
  Activity, 
  Calendar, 
  Stethoscope, 
  DollarSign, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  Trash2, 
  Plus, 
  Minus, 
  Heart, 
  Layers, 
  ChevronRight, 
  Sparkles, 
  Shield, 
  HelpCircle, 
  FolderOpen, 
  X, 
  BookOpen,
  Microscope,
  FlaskConical,
  Scissors,
  User,
  Users,
  ShieldAlert,
  ArrowRight,
  ArrowLeft,
  Copy,
  RotateCcw,
  Phone,
  QrCode,
  Share2,
  Download,
  ChevronDown,
  ChevronUp,
  Eye,
  Image as ImageIcon,
  CreditCard,
  UserCheck
} from 'lucide-react';
import { useERPStore } from '@/store/useERPStore';
import { supabase } from '@/lib/supabase';
import { useActionActor } from '@/hooks/useActionActor';
import { useToast } from '@/components/core/ToastProvider';
import { useViewModeStore } from '@/store/useViewModeStore';
import { getEntitiesAction, createEntityAction, updateEntityAction } from '@/app/actions/entities';
import { getItemsAction } from '@/app/actions/items';
import { getAppointmentsAction, updateAppointmentMetadataAction } from '@/app/actions/appointments';
import { 
  getGinecoPatientRecordAction, 
  saveGinecoEncounterAction, 
  sendGinecoOrderToCashierAction, 
  getPatientGinecoWorkOrdersAction, 
  updateGinecoWorkOrderStepAction,
  saveGinecoUltrasoundReportAction,
  saveGinecoExamsRecordAction,
  saveGinecoLabRecordAction,
  saveGinecoSurgeryRecordAction,
  GinecoObstetricProfile,
  PatientGinecoWorkOrder
} from '@/app/actions/ginecologia';
import { 
  GINECO_PROCEDURES_MASTER, 
  GINECO_CIE10_CATALOG, 
  GINECO_PRESCRIPTION_TEMPLATES, 
  mergeTenantGinecoServices,
  GinecoProcedureDefinition,
  BLOOD_TYPES,
  ALLERGY_PRESETS,
  MEDICATION_PRESETS,
  SURGERY_PRESETS,
  FAMILY_ANTECEDENT_PRESETS,
  MENSTRUAL_RHYTHM_PRESETS,
  CONTRACEPTIVE_PRESETS,
  CESAREAN_REASON_PRESETS,
  ABORTION_TYPE_PRESETS,
  ABORTION_RESOLUTION_PRESETS,
  BETHESDA_PRESETS,
} from '@/lib/ginecologia/proceduresCatalog';
import { VENEZUELA_STATES, getCitiesForState } from '@/lib/medical/venezuelaGeo';
import { GestationalWheelWidget } from '@/components/ginecologia/GestationalWheelWidget';
import { GinecoPrescriptionPrintModal } from '@/components/ginecologia/GinecoPrescriptionPrintModal';
import { GinecoClinicalGuideModal } from '@/components/ginecologia/GinecoClinicalGuideModal';
import { UltrasoundGinecoModal, GinecoUltrasoundReport } from '@/components/ginecologia/UltrasoundGinecoModal';
import { UltrasoundObstetricModal, ObstetricUltrasoundReport } from '@/components/ginecologia/UltrasoundObstetricModal';
import { GinecoExamsModal, GinecoExamsData } from '@/components/ginecologia/GinecoExamsModal';
import { GinecoLabPanelModal, GinecoLabRecord } from '@/components/ginecologia/GinecoLabPanelModal';
import { GinecoSurgeriesModal, SurgicalInterventionRecord } from '@/components/ginecologia/GinecoSurgeriesModal';
import { GinecoDocumentsModal } from '@/components/ginecologia/GinecoDocumentsModal';
import { GinecoEncounterDetailModal } from '@/components/ginecologia/GinecoEncounterDetailModal';
import { GinecoVoiceScribeBar } from '@/components/ginecologia/GinecoVoiceScribeBar';
import { isModuleActive } from '@/lib/core/kernel/moduleRegistry';
import type { GinecoScribeDraftResult } from '@/lib/ai/ginecoScribeSchema';
import { UnifiedTimelineTab, UnifiedTimelineItem } from '@/components/clinica/UnifiedTimelineTab';
import { PatientMediaGalleryTab } from '@/components/clinica/PatientMediaGalleryTab';
import { PatientLinkConfirmModal, UnlinkedAppointmentContext } from '@/components/clinica/PatientLinkConfirmModal';
import { calculateBMI, calculateObstetricWheel } from '@/lib/medical/clinicalCalculators';

export interface ObstetricDeliveryItem {
  id: string;
  gestationNumber: number;
  deliveryType: 'Parto Vaginal' | 'Parto Distócico' | 'Cesárea' | 'Aborto' | 'Ectópico';
  year?: string;
  sex?: 'Varón' | 'Hembra' | 'No especificado';
  weightGrams?: number;
  indicationOrNotes?: string;
}

type PatientChartTab = 'paciente' | 'conyugue' | 'antecedentes_fp' | 'ant_gin' | 'ant_obs';

export default function GinecologiaPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentTenant, session } = useERPStore();
  const { viewMode, toggleViewMode } = useViewModeStore();
  const tenantMeta = (currentTenant?.metadata as Record<string, any>) || {};
  const exchangeRate = Number(tenantMeta.exchange_rate?.rate || tenantMeta.exchange_rate || 850.0);
  const actor = useActionActor();
  const { toast } = useToast();

  // Guía y modales de gabinetes Himego
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isEcoGinecoOpen, setIsEcoGinecoOpen] = useState(false);
  const [isEcoObsOpen, setIsEcoObsOpen] = useState(false);
  const [isExamsOpen, setIsExamsOpen] = useState(false);
  const [isLabPanelOpen, setIsLabPanelOpen] = useState(false);
  const [isSurgeriesOpen, setIsSurgeriesOpen] = useState(false);
  const [isDocumentsOpen, setIsDocumentsOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Pacientes, Citas y Médicos
  const [patients, setPatients] = useState<any[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [doctors, setDoctors] = useState<any[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [isLoadingPatients, setIsLoadingPatients] = useState(true);
  const [todayAppointments, setTodayAppointments] = useState<any[]>([]);

  // Estado del Centro de Mando
  const [isConsulting, setIsConsulting] = useState(false);
  const [showLastVisitDetail, setShowLastVisitDetail] = useState(false);
  const fromParam = searchParams.get('from');
  const [activePatientTab, setActivePatientTab] = useState<'historial' | 'ficha' | 'galeria' | 'ordenes'>('historial');
  const [activeAppointmentId, setActiveAppointmentId] = useState<string | null>(null);
  const [pendingApptToLink, setPendingApptToLink] = useState<UnlinkedAppointmentContext | null>(null);
  const [procedureSearch, setProcedureSearch] = useState('');
  const [isChartExpanded, setIsChartExpanded] = useState(true);
  const [patientChartTab, setPatientChartTab] = useState<PatientChartTab>('paciente');

  // Detalle de consulta previa en historial
  const [selectedHistoryEncounter, setSelectedHistoryEncounter] = useState<any>(null);
  const [isHistoryDetailOpen, setIsHistoryDetailOpen] = useState(false);

  // Modal para nueva paciente rápida
  const [isNewPatientModalOpen, setIsNewPatientModalOpen] = useState(false);
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientTaxId, setNewPatientTaxId] = useState('');
  const [newPatientPhone, setNewPatientPhone] = useState('');
  const [newPatientBirthDate, setNewPatientBirthDate] = useState('');
  const [newPatientAllergies, setNewPatientAllergies] = useState('');
  const [newPatientBloodType, setNewPatientBloodType] = useState('O+');
  const [newPatientState, setNewPatientState] = useState('Distrito Capital');
  const [newPatientCity, setNewPatientCity] = useState('Caracas');
  const [isSubmittingPatient, setIsSubmittingPatient] = useState(false);

  // Búsqueda interactiva
  const [patientSearchQuery, setPatientSearchQuery] = useState('');

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // FICHA BIOLÓGICA PERMANENTE (HIMEGO V9+ 5 PESTAÑAS)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const [demographics, setDemographics] = useState({
    address: '',
    city: 'Caracas',
    state: 'Distrito Capital',
    phoneHome: '',
    phoneCell: '',
    email: '',
    civilStatus: 'Casada',
    occupation: 'Profesional',
    education: 'Universitario',
    referredBy: 'Iniciativa propia',
    birthPlace: '',
    bloodTypeRh: 'O+',
  });
  const [isCustomCity, setIsCustomCity] = useState(false);

  const [spouseData, setSpouseData] = useState({
    name: '',
    age: '',
    taxId: '',
    phone: '',
    occupation: '',
    education: 'Universitario',
    bloodTypeRh: 'O+',
    medicalNotes: 'Aparentemente sano.',
  });

  const [medicalAntecedents, setMedicalAntecedents] = useState({
    familyHypertension: false,
    familyDiabetes: false,
    familyCancer: false,
    familyTwinPregnancy: false,
    familyNotes: '',
    personalAsthma: false,
    personalHypertension: false,
    personalDiabetes: false,
    personalSurgeries: '',
    personalAllergies: '',
    personalMedications: '',
  });

  // Ant Gin
  const [profile, setProfile] = useState<GinecoObstetricProfile>({
    gestas: 0,
    partos: 0,
    cesareas: 0,
    abortos: 0,
    ectopicos: 0,
    hijosVivos: 0,
    fum: '',
    menarquia: 12,
    ritmoMenstrual: '28 x 4',
    dismenorrea: false,
    ciclosRegulares: true,
    metodoAnticonceptivo: 'Ninguno',
    tiempoUsoAnticonceptivo: 'N/A',
    inicioVidaSexual: 18,
    parejasSexuales: 1,
    ultimaCitologiaFecha: '',
    ultimaCitologiaResultado: 'NILM',
    alergias: '',
    patologiasCronicas: '',
  });

  // Ant Obs ampliados Himego
  const [extendedObstetrics, setExtendedObstetrics] = useState<{
    partosEutocicos: number;
    partosDistocicos: number;
    cesareaReason: string;
    cesareaNotes: string;
    abortoType: string;
    abortoResolution: string;
    abortoNotes: string;
    hijosVarones: number;
    hijosHembras: number;
    pesoMaxFetalGrams: number;
    pesoMinFetalGrams: number;
    firstDeliveryDate: string;
    lastDeliveryDate: string;
    isPregnant: boolean;
    fppNaegele: string;
    plannedDeliveryPlace: string;
    complicationsPrev: string;
    deliveries: ObstetricDeliveryItem[];
  }>({
    partosEutocicos: 0,
    partosDistocicos: 0,
    cesareaReason: 'ESTRECHA',
    cesareaNotes: '',
    abortoType: 'ESPONTANEO',
    abortoResolution: 'AMEU',
    abortoNotes: '',
    hijosVarones: 0,
    hijosHembras: 0,
    pesoMaxFetalGrams: 0,
    pesoMinFetalGrams: 0,
    firstDeliveryDate: '',
    lastDeliveryDate: '',
    isPregnant: false,
    fppNaegele: '',
    plannedDeliveryPlace: '',
    complicationsPrev: '',
    deliveries: [],
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // CONSULTA DE HOY (ENCOUNTER ACTIVO)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const [encounterType, setEncounterType] = useState<'prenatal' | 'ginecologia' | 'ecografia'>('ginecologia');
  const [chiefComplaint, setChiefComplaint] = useState('');
  
  // Signos vitales maternos de hoy (en blanco por defecto — sin datos inventados)
  const [vitals, setVitals] = useState<{
    bloodPressure: string;
    heartRate: number | '';
    weightKg: number | '';
    heightCm: number | '';
    temperature: number | '';
  }>({
    bloodPressure: '',
    heartRate: '',
    weightKg: '',
    heightCm: '',
    temperature: '',
  });

  // Examen Obstétrico de hoy
  const [obstetricExam, setObstetricExam] = useState({
    uterineHeightCm: 0,
    fetalHeartRateBpm: 0,
    fetalMovements: 'presentes' as 'presentes' | 'disminuidos' | 'ausentes',
    presentation: 'cefalica' as 'cefalica' | 'podalica' | 'transversa',
    situation: 'Longitudinal',
    fetalDorsum: 'Dorso Izquierdo',
    edema: 'ausente' as 'ausente' | 'leve' | 'moderado' | 'severo',
    ultrasoundFindings: '',
  });

  // Examen Ginecológico de hoy
  const [gynecologicExam, setGynecologicExam] = useState({
    inspectionVulva: '',
    speculoscopyVagina: '',
    speculoscopyCervix: '',
    aceticAcidTest: 'normal' as 'normal' | 'acetoblanco_tenue' | 'acetoblanco_denso' | 'mosaico' | 'punteado',
    schillerTest: 'no_realizado' as 'positivo_caoba' | 'negativo_yodonegativo' | 'no_realizado',
    bethesdaPapClassification: 'Negativo para lesión intraepitelial o malignidad (NILM)',
    biopsyTaken: false,
    biopsyLocation: '',
  });

  // SOAP & CIE-10
  const [soapSubjective, setSoapSubjective] = useState('');
  const [soapObjective, setSoapObjective] = useState('');
  const [soapAssessment, setSoapAssessment] = useState('');
  const [soapPlan, setSoapPlan] = useState('');
  const [selectedCie10, setSelectedCie10] = useState<{ code: string; description: string } | null>(null);
  const [cie10Search, setCie10Search] = useState('');

  // Récipe Médico
  const [prescriptionMedications, setPrescriptionMedications] = useState('');
  const [prescriptionInstructions, setPrescriptionInstructions] = useState('');
  const [prescriptionLabOrders, setPrescriptionLabOrders] = useState<string[]>([]);
  const [newLabOrderInput, setNewLabOrderInput] = useState('');

  // Procedimientos en Sesión
  const [catalogProcedures, setCatalogProcedures] = useState<GinecoProcedureDefinition[]>(GINECO_PROCEDURES_MASTER);
  const [sessionProcedures, setSessionProcedures] = useState<Array<{
    id: string;
    code: string;
    name: string;
    price: number;
    category: string;
    stages?: any[];
  }>>([]);
  const [isSendingToCashier, setIsSendingToCashier] = useState(false);
  const [isSavingEncounter, setIsSavingEncounter] = useState(false);
  const [isSavingChart, setIsSavingChart] = useState(false);

  // Historial de Consultas
  const [encountersHistory, setEncountersHistory] = useState<any[]>([]);
  const [patientWorkOrders, setPatientWorkOrders] = useState<PatientGinecoWorkOrder[]>([]);

  const activePatient = useMemo(() => {
    return patients.find((p) => p.id === selectedPatientId) || null;
  }, [patients, selectedPatientId]);

  const activeDoctor = useMemo(() => {
    return doctors.find((d) => d.id === selectedDoctorId) || null;
  }, [doctors, selectedDoctorId]);

  const filteredPatients = useMemo(() => {
    if (!patientSearchQuery.trim()) return patients.slice(0, 30);
    const q = patientSearchQuery.toLowerCase().trim();
    const cleanDigits = (s: string) => (s || '').replace(/\D/g, '');
    const qDigits = cleanDigits(q);

    return patients.filter((p) => {
      const pTaxDigits = cleanDigits(
        p.tax_id ||
        (p.metadata as any)?.cedula ||
        (p.metadata as any)?.dni ||
        (p.metadata as any)?.ci ||
        ''
      );

      const nameMatch = p.name?.toLowerCase().includes(q);
      const taxMatch =
        p.tax_id?.toLowerCase().includes(q) ||
        Boolean((p.metadata as any)?.cedula && String((p.metadata as any).cedula).toLowerCase().includes(q)) ||
        Boolean((p.metadata as any)?.dni && String((p.metadata as any).dni).toLowerCase().includes(q)) ||
        Boolean((p.metadata as any)?.ci && String((p.metadata as any).ci).toLowerCase().includes(q));
      const digitMatch = qDigits.length >= 3 && pTaxDigits.includes(qDigits);
      const phoneMatch = p.phone?.toLowerCase().includes(q);

      return nameMatch || taxMatch || digitMatch || phoneMatch;
    });
  }, [patients, patientSearchQuery]);

  const bmiInfo = useMemo(() => {
    const w = Number(vitals.weightKg);
    const h = Number(vitals.heightCm);
    if (!w || !h || w <= 0 || h <= 0) {
      return { bmi: 0, category: 'Pendiente de registrar peso/talla', color: '#94a3b8' };
    }
    return calculateBMI(w, h);
  }, [vitals.weightKg, vitals.heightCm]);

  const obstetricWheel = useMemo(() => {
    return calculateObstetricWheel(profile.fum || '');
  }, [profile.fum]);

  const resetConsultationDraft = useCallback(() => {
    setChiefComplaint('');
    setVitals({
      bloodPressure: '',
      heartRate: '',
      weightKg: '',
      heightCm: '',
      temperature: '',
    });
    setObstetricExam({
      uterineHeightCm: 0,
      fetalHeartRateBpm: 0,
      fetalMovements: 'presentes',
      presentation: 'cefalica',
      situation: 'Longitudinal',
      fetalDorsum: 'Dorso Izquierdo',
      edema: 'ausente',
      ultrasoundFindings: '',
    });
    setGynecologicExam({
      inspectionVulva: '',
      speculoscopyVagina: '',
      speculoscopyCervix: '',
      aceticAcidTest: 'normal',
      schillerTest: 'no_realizado',
      bethesdaPapClassification: 'Negativo para lesión intraepitelial o malignidad (NILM)',
      biopsyTaken: false,
      biopsyLocation: '',
    });
    setSoapSubjective('');
    setSoapObjective('');
    setSoapAssessment('');
    setSoapPlan('');
    setSelectedCie10(null);
    setCie10Search('');
    setPrescriptionMedications('');
    setPrescriptionInstructions('');
    setPrescriptionLabOrders([]);
    setNewLabOrderInput('');
    setSessionProcedures([]);
    setProcedureSearch('');
  }, []);

  // Carga inicial
  const loadInitialData = useCallback(async () => {
    const currentSession = useERPStore.getState().session;
    const activeActor = actor || (currentSession?.userEmail ? {
      email: currentSession.userEmail,
      role: currentSession.role || 'owner',
      token: currentSession.token,
    } : null);

    if (!currentTenant?.id || !activeActor) return;
    setIsLoadingPatients(true);
    try {
      const [patientsRes, employeesRes, itemsRes, apptRes] = await Promise.allSettled([
        getEntitiesAction(currentTenant.id, 'customer', 200, activeActor),
        getEntitiesAction(currentTenant.id, 'employee', 100, activeActor),
        getItemsAction(currentTenant.id, undefined, 200, activeActor),
        getAppointmentsAction(currentTenant.id, undefined, activeActor),
      ]);

      let loadedPatients: any[] = [];
      if (patientsRes.status === 'fulfilled' && patientsRes.value.success && Array.isArray(patientsRes.value.entities) && patientsRes.value.entities.length > 0) {
        loadedPatients = patientsRes.value.entities;
      } else {
        // Fallback directo a Supabase de alta resiliencia
        try {
          const { data: directEntities } = await supabase
            .from('entities')
            .select('id, tenant_id, type, name, email, phone, tax_id, address, status, metadata, created_at, updated_at')
            .eq('tenant_id', currentTenant.id)
            .in('type', ['customer', 'patient'])
            .is('deleted_at', null)
            .order('name', { ascending: true })
            .limit(300);

          if (directEntities && directEntities.length > 0) {
            loadedPatients = directEntities;
          }
        } catch (e) {
          console.warn('[Ginecologia] Fallback directo de entidades:', e);
        }
      }
      setPatients(loadedPatients);
      if (typeof window !== 'undefined') {
        const urlClientId = new URLSearchParams(window.location.search).get('client_id');
        if (urlClientId && loadedPatients.some((p) => p.id === urlClientId)) {
          setSelectedPatientId((prev) => prev || urlClientId);
        }
      }

      let fetchedEmployees: any[] = [];
      if (employeesRes.status === 'fulfilled' && employeesRes.value.success && employeesRes.value.entities) {
        fetchedEmployees = employeesRes.value.entities;
      } else {
        // Fallback REST para colaboradores
        try {
          const restResp = await fetch(`/api/employees?tenantId=${currentTenant.id}&actorEmail=${encodeURIComponent(activeActor.email)}&limit=100`, { cache: 'no-store' });
          const restData = await restResp.json().catch(() => ({}));
          if (restData.success && Array.isArray(restData.employees)) {
            fetchedEmployees = restData.employees;
          }
        } catch {}
      }

      let employeeServices: any[] = [];
      if (fetchedEmployees.length > 0) {
        const medicalDocs = fetchedEmployees.filter((e: any) => {
          const m = e.metadata || {};
          return (
            m.is_doctor ||
            m.is_gineco ||
            m.doctor_config?.is_active ||
            (Array.isArray(m.modules) && (m.modules.includes('ginecologia') || m.modules.includes('clinica')))
          );
        });
        const finalDocs = medicalDocs.length > 0 ? medicalDocs : fetchedEmployees;
        setDoctors(finalDocs);
        if (finalDocs.length > 0 && !selectedDoctorId) {
          setSelectedDoctorId(finalDocs[0].id);
        }

        // Extraer servicios configurados en los colaboradores/médicos en Citas/Equipo
        fetchedEmployees.forEach((emp: any) => {
          const svcs = emp.metadata?.services;
          if (Array.isArray(svcs)) {
            svcs.forEach((s: any) => {
              if (s && s.name && s.name.trim()) {
                employeeServices.push({
                  id: s.id || `emp-svc-${s.name.toLowerCase().replace(/\s+/g, '-')}`,
                  name: s.name.trim(),
                  base_price: s.price !== undefined && s.price !== null ? Number(s.price) : 50,
                  metadata: {
                    price_display: s.priceDisplay || 'visible',
                    duration_minutes: s.durationMinutes || 45,
                    module: 'ginecologia',
                  },
                });
              }
            });
          }
        });
      }

      const rawItems = itemsRes.status === 'fulfilled' && itemsRes.value.success && itemsRes.value.items ? itemsRes.value.items : [];
      const allItems = [
        ...rawItems,
        ...employeeServices,
      ];
      const merged = mergeTenantGinecoServices(allItems as any[]);
      setCatalogProcedures(merged);

      if (apptRes.status === 'fulfilled' && apptRes.value.success && apptRes.value.appointments) {
        const todayCaracas = getLocalDateStringCaracas();
        const todayList = apptRes.value.appointments.filter((a: any) => {
          if (!a.start_time || a.status === 'cancelled' || a.metadata?.is_block) return false;
          const apptDate = new Date(a.start_time).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
          return apptDate === todayCaracas;
        });
        setTodayAppointments(todayList);
      }
    } catch (err) {
      console.error('Error cargando datos de Ginecología:', err);
    } finally {
      setIsLoadingPatients(false);
    }
  }, [currentTenant?.id, actor, selectedDoctorId]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // Búsqueda reactiva en el servidor si se escribe en el buscador
  useEffect(() => {
    const q = patientSearchQuery.trim();
    if (q.length >= 2 && currentTenant?.id) {
      const timer = setTimeout(async () => {
        try {
          const { data: serverMatches } = await supabase
            .from('entities')
            .select('id, tenant_id, type, name, email, phone, tax_id, address, status, metadata, created_at, updated_at')
            .eq('tenant_id', currentTenant.id)
            .in('type', ['customer', 'patient'])
            .is('deleted_at', null)
            .or(`name.ilike.%${q}%,tax_id.ilike.%${q}%,phone.ilike.%${q}%`)
            .limit(30);

          if (serverMatches && serverMatches.length > 0) {
            setPatients(prev => {
              const existingIds = new Set(prev.map(p => p.id));
              const newItems = serverMatches.filter(m => !existingIds.has(m.id));
              if (newItems.length === 0) return prev;
              return [...prev, ...newItems];
            });
          }
        } catch (err) {
          console.warn('[Ginecologia] Error en búsqueda reactiva:', err);
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [patientSearchQuery, currentTenant?.id]);

  // Selección automática por URL
  useEffect(() => {
    const urlPatientId = searchParams.get('patient') || searchParams.get('client_id');
    if (urlPatientId && patients.length > 0) {
      const found = patients.find((p) => p.id === urlPatientId);
      if (found) {
        setSelectedPatientId(found.id);
      }
    }
  }, [searchParams, patients]);

  // Carga de expediente al seleccionar paciente
  useEffect(() => {
    resetConsultationDraft();
    if (!selectedPatientId || !currentTenant?.id || !actor) {
      setEncountersHistory([]);
      setPatientWorkOrders([]);
      setActiveAppointmentId(null);
      return;
    }

    getGinecoPatientRecordAction(selectedPatientId, currentTenant.id, actor).then((res) => {
      if (res.success && res.profile) {
        setProfile(res.profile);
      }
      if (res.success && res.encounters) {
        setEncountersHistory(res.encounters);
      }
    });

    getPatientGinecoWorkOrdersAction(selectedPatientId, currentTenant.id, actor).then((res) => {
      if (res.success && res.workOrders) {
        setPatientWorkOrders(res.workOrders);
      }
    });

    // Cargar metadatos extendidos si existen en la entidad
    const p = patients.find((pat) => pat.id === selectedPatientId);
    if (p && p.metadata) {
      const meta = p.metadata;
      if (meta.demographics) {
        setDemographics((prev) => ({
          ...prev,
          ...meta.demographics,
          bloodTypeRh: meta.demographics.bloodTypeRh || meta.blood_type || prev.bloodTypeRh || 'O+',
        }));
      } else if (meta.blood_type) {
        setDemographics((prev) => ({ ...prev, bloodTypeRh: meta.blood_type }));
      }
      if (meta.spouse_data) setSpouseData((prev) => ({ ...prev, ...meta.spouse_data }));
      if (meta.medical_antecedents) setMedicalAntecedents((prev) => ({ ...prev, ...meta.medical_antecedents }));
      if (meta.extended_obstetrics) {
        setExtendedObstetrics((prev) => ({
          ...prev,
          ...meta.extended_obstetrics,
          deliveries: Array.isArray(meta.extended_obstetrics.deliveries) ? meta.extended_obstetrics.deliveries : [],
        }));
      }
    }
  }, [selectedPatientId, currentTenant?.id, actor, patients]);

  // Guardar ficha biológica permanente
  const handleSaveBiologicalChart = async () => {
    if (!selectedPatientId || !currentTenant?.id || !actor) return;
    setIsSavingChart(true);
    try {
      const existingMeta = (activePatient?.metadata || {}) as Record<string, any>;
      const updatedMeta = {
        ...existingMeta,
        gineco_profile: profile,
        demographics,
        spouse_data: spouseData,
        medical_antecedents: medicalAntecedents,
        extended_obstetrics: extendedObstetrics,
        blood_type: demographics.bloodTypeRh,
        allergies: medicalAntecedents.personalAllergies || profile.alergias,
        fum: profile.fum,
      };

      const res = await updateEntityAction(
        selectedPatientId,
        { metadata: updatedMeta },
        currentTenant.id,
        actor
      );

      if (res.success) {
        toast({ variant: 'success', title: 'Ficha Guardada', description: 'Expediente clínico actualizado exitosamente.' });
      } else {
        toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo guardar la ficha.' });
      }
    } catch (e: any) {
      toast({ variant: 'error', title: 'Error', description: e.message });
    } finally {
      setIsSavingChart(false);
    }
  };

  // Crear paciente rápida
  const handleCreateFastPatient = async () => {
    const activeActor = actor || (session?.userEmail ? {
      email: session.userEmail,
      role: session.role || 'owner',
      token: session.token,
    } : null);

    if (!newPatientName.trim() || !currentTenant?.id || !activeActor) {
      toast({ variant: 'error', title: 'Error', description: 'El nombre es obligatorio y la sesión debe estar activa.' });
      return;
    }
    setIsSubmittingPatient(true);
    try {
      const res = await createEntityAction(
        {
          name: newPatientName.trim(),
          type: 'customer',
          tax_id: newPatientTaxId.trim() || undefined,
          phone: newPatientPhone.trim() || undefined,
          metadata: {
            birth_date: newPatientBirthDate || undefined,
            allergies: newPatientAllergies.trim() || undefined,
            blood_type: newPatientBloodType,
            demographics: {
              state: newPatientState,
              city: newPatientCity,
              bloodTypeRh: newPatientBloodType,
            },
            has_clinical_history: true,
            has_history: true,
          },
        },
        currentTenant.id,
        activeActor
      );

      if (res.success && res.entity) {
        setPatients((prev) => [res.entity, ...prev]);
        setSelectedPatientId(res.entity.id);
        setIsNewPatientModalOpen(false);
        setNewPatientName('');
        setNewPatientTaxId('');
        setNewPatientPhone('');
        setNewPatientBirthDate('');
        setNewPatientAllergies('');
        setNewPatientBloodType('O+');
        toast({ variant: 'success', title: 'Paciente Creada', description: 'Expediente ginecológico iniciado.' });
      } else {
        toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo crear.' });
      }
    } catch (err: any) {
      toast({ variant: 'error', title: 'Error', description: err.message });
    } finally {
      setIsSubmittingPatient(false);
    }
  };

  // Guardar consulta
  const handleSaveEncounter = async () => {
    if (!selectedPatientId || !currentTenant?.id || !actor) {
      toast({ variant: 'error', title: 'Paciente Requerida', description: 'Selecciona una paciente para continuar.' });
      return;
    }
    setIsSavingEncounter(true);
    try {
      const res = await saveGinecoEncounterAction(
        currentTenant.id,
        {
          patientId: selectedPatientId,
          appointmentId: activeAppointmentId || undefined,
          doctorId: selectedDoctorId || undefined,
          doctorName: activeDoctor?.name || session?.userEmail || 'Ginecólogo/a',
          encounterType: encounterType === 'prenatal' ? 'prenatal' : 'ginecologia',
          chiefComplaint: chiefComplaint.trim() || (encounterType === 'prenatal' ? 'Control prenatal' : 'Consulta ginecológica'),
          profileUpdates: profile,
          vitals: {
            bloodPressure: vitals.bloodPressure || undefined,
            heartRate: vitals.heartRate === '' ? undefined : Number(vitals.heartRate),
            weightKg: vitals.weightKg === '' ? undefined : Number(vitals.weightKg),
            heightCm: vitals.heightCm === '' ? undefined : Number(vitals.heightCm),
            temperature: vitals.temperature === '' ? undefined : Number(vitals.temperature),
          },
          obstetricExam: {
            ...obstetricExam,
            fumUsed: profile.fum || '',
            gestationalWeeks: obstetricWheel.gestationalWeeks,
            gestationalDays: obstetricWheel.gestationalDays,
            fppDate: obstetricWheel.fppDateStr || extendedObstetrics.fppNaegele || '',
          },
          gynecologicExam: encounterType === 'ginecologia' ? gynecologicExam : undefined,
          soap: {
            subjective: soapSubjective,
            objective: soapObjective,
            assessment: soapAssessment,
            cie10Code: selectedCie10?.code,
            cie10Description: selectedCie10?.description,
            plan: soapPlan,
          },
          prescription: {
            medications: prescriptionMedications,
            instructions: prescriptionInstructions,
            labOrders: prescriptionLabOrders,
          },
          selectedProcedures: sessionProcedures,
        },
        actor
      );

      if (res.success) {
        toast({
          variant: 'success',
          title: 'Consulta Registrada',
          description: 'Evolución clínica guardada exitosamente en el historial.',
        });
        if (activeAppointmentId) {
          setTodayAppointments((prev) =>
            prev.map((a) => (a.id === activeAppointmentId ? { ...a, status: 'completed' } : a))
          );
        }
        resetConsultationDraft();
        setIsConsulting(false);
        setActivePatientTab('historial');
        getGinecoPatientRecordAction(selectedPatientId, currentTenant.id, actor).then((hist) => {
          if (hist.success && hist.encounters) setEncountersHistory(hist.encounters);
        });
      } else {
        toast({ variant: 'error', title: 'Error al Guardar', description: res.error || 'Ocurrió un error.' });
      }
    } catch (err: any) {
      toast({ variant: 'error', title: 'Error', description: err.message });
    } finally {
      setIsSavingEncounter(false);
    }
  };

  // Despacho a Caja POS
  const totalUSD = useMemo(() => {
    return sessionProcedures.reduce((acc, p) => acc + (Number(p.price) || 0), 0);
  }, [sessionProcedures]);

  const totalVES = totalUSD * (exchangeRate || 1);

  const handleSendToCashier = async () => {
    if (!selectedPatientId || !currentTenant?.id || !actor) return;
    if (sessionProcedures.length === 0) {
      toast({ variant: 'warning', title: 'Sin Procedimientos', description: 'Agrega al menos una consulta o estudio para cobrar.' });
      return;
    }
    setIsSendingToCashier(true);
    try {
      const itemsToCharge = sessionProcedures.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        cost: p.price,
        category: p.category,
        stages: p.stages,
      }));

      const docMeta = (activeDoctor?.metadata || {}) as Record<string, any>;
      const doctorCommission = Number(docMeta.commission_percent || docMeta.doctor_config?.commission_percent || 0);

      const res = await sendGinecoOrderToCashierAction(
        selectedPatientId,
        activePatient?.name || 'Paciente',
        itemsToCharge,
        totalUSD,
        currentTenant.id,
        actor,
        {
          doctorId: selectedDoctorId,
          doctorName: activeDoctor?.name || 'Ginecólogo/a',
          doctorCommissionPercent: doctorCommission,
        }
      );

      if (res.success) {
        toast({
          variant: 'success',
          title: 'Orden en Caja POS',
          description: `Orden ${res.documentNumber || ''} enviada para cobro en recepción ($${totalUSD.toFixed(2)} USD ≈ Bs ${totalVES.toFixed(2)}).`,
        });
        setSessionProcedures([]);
        getPatientGinecoWorkOrdersAction(selectedPatientId, currentTenant.id, actor).then((wo) => {
          if (wo.success && wo.workOrders) setPatientWorkOrders(wo.workOrders);
        });
      } else {
        toast({
          variant: 'error',
          title: 'Error al Enviar a Caja',
          description: res.error || 'No se pudo generar la orden en Caja POS.',
        });
      }
    } catch (e: any) {
      toast({ variant: 'error', title: 'Error', description: e.message });
    } finally {
      setIsSendingToCashier(false);
    }
  };

  const refreshPatientHistoryAndOrders = useCallback(async () => {
    if (!currentTenant?.id || !actor || !selectedPatientId) return;
    const [hist, wo] = await Promise.all([
      getGinecoPatientRecordAction(selectedPatientId, currentTenant.id, actor),
      getPatientGinecoWorkOrdersAction(selectedPatientId, currentTenant.id, actor),
    ]);
    if (hist.success && hist.encounters) setEncountersHistory(hist.encounters);
    if (wo.success && wo.workOrders) setPatientWorkOrders(wo.workOrders);
  }, [currentTenant?.id, actor, selectedPatientId]);

  // Handlers de estudios Himego
  const handleSaveEcoGinecoReport = async (rep: GinecoUltrasoundReport) => {
    if (!currentTenant?.id || !actor || !selectedPatientId) return;
    const res = await saveGinecoUltrasoundReportAction(
      currentTenant.id,
      {
        patientId: selectedPatientId,
        patientName: activePatient?.name || 'Paciente',
        doctorName: activeDoctor?.name || 'Ginecólogo/a',
        reportType: 'ginecologico',
        title: 'Ecografía Ginecológica Pélvica / Transvaginal',
        reportData: rep,
      },
      actor
    );
    if (res.success) {
      toast({ variant: 'success', title: 'Eco Guardado', description: 'Reporte ecográfico archivado en la línea de tiempo.' });
      refreshPatientHistoryAndOrders();
    }
  };

  const handleSaveEcoObsReport = async (rep: ObstetricUltrasoundReport) => {
    if (!currentTenant?.id || !actor || !selectedPatientId) return;
    const res = await saveGinecoUltrasoundReportAction(
      currentTenant.id,
      {
        patientId: selectedPatientId,
        patientName: activePatient?.name || 'Paciente',
        doctorName: activeDoctor?.name || 'Ginecólogo/a',
        reportType: rep.trimestre === 'I' ? 'obstetrico_i' : 'obstetrico_ii_iii',
        title: `Ecografía Obstétrica ${rep.trimestre} Trimestre`,
        reportData: rep,
      },
      actor
    );
    if (res.success) {
      toast({ variant: 'success', title: 'Eco Obstétrico Guardado', description: 'Biometría Hadlock archivada.' });
      refreshPatientHistoryAndOrders();
    }
  };

  const handleSaveExamsData = async (data: GinecoExamsData) => {
    if (!currentTenant?.id || !actor || !selectedPatientId) return;
    const res = await saveGinecoExamsRecordAction(
      currentTenant.id,
      {
        patientId: selectedPatientId,
        patientName: activePatient?.name || 'Paciente',
        doctorName: activeDoctor?.name || 'Ginecólogo/a',
        examsData: data,
      },
      actor
    );
    if (res.success) {
      toast({ variant: 'success', title: 'Exámenes Guardados', description: 'Registro Bethesda actualizado.' });
      refreshPatientHistoryAndOrders();
    }
  };

  const handleSaveLabRecord = async (record: GinecoLabRecord) => {
    if (!currentTenant?.id || !actor || !selectedPatientId) return;
    const res = await saveGinecoLabRecordAction(
      currentTenant.id,
      {
        patientId: selectedPatientId,
        patientName: activePatient?.name || 'Paciente',
        doctorName: activeDoctor?.name || 'Ginecólogo/a',
        labData: record,
      },
      actor
    );
    if (res.success) {
      toast({ variant: 'success', title: 'Laboratorio Guardado', description: 'Parámetros registrados.' });
      refreshPatientHistoryAndOrders();
    }
  };

  const handleSaveSurgeryRecord = async (record: SurgicalInterventionRecord, dispatchToPOS: boolean = false) => {
    if (!currentTenant?.id || !actor || !selectedPatientId) return;
    const docMeta = (activeDoctor?.metadata || {}) as Record<string, any>;
    const doctorCommission = Number(docMeta.commission_percent || docMeta.doctor_config?.commission_percent || 0);
    const res = await saveGinecoSurgeryRecordAction(
      currentTenant.id,
      {
        patientId: selectedPatientId,
        patientName: activePatient?.name || 'Paciente',
        doctorId: selectedDoctorId || undefined,
        doctorName: activeDoctor?.name || 'Ginecólogo/a',
        doctorCommissionPercent: doctorCommission,
        surgeryData: record,
        dispatchToPOS,
      },
      actor
    );
    if (res.success) {
      toast({
        variant: 'success',
        title: dispatchToPOS ? 'Cirugía Guardada y Enviada a Caja POS' : 'Cirugía Registrada',
        description: dispatchToPOS
          ? 'Orden quirúrgica lista en Caja POS para cobro.'
          : 'Honorarios y protocolo guardados en el historial.',
      });
      refreshPatientHistoryAndOrders();
    } else {
      toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo registrar la cirugía.' });
    }
  };

  // Timeline unificado para UnifiedTimelineTab
  const unifiedTimelineItems: UnifiedTimelineItem[] = useMemo(() => {
    return (encountersHistory || []).map((enc: any) => {
      const rType = enc.recordType || enc.metadata?.recordType || '';
      const cat: UnifiedTimelineItem['category'] =
        rType === 'gineco_ultrasound'
          ? 'ultrasound'
          : rType === 'gineco_exams'
          ? 'exams'
          : rType === 'gineco_lab'
          ? 'lab'
          : rType === 'gineco_surgery'
          ? 'surgery'
          : 'encounter';
      const label =
        cat === 'ultrasound'
          ? 'Ecografía'
          : cat === 'exams'
          ? 'Citología / Biopsia'
          : cat === 'lab'
          ? 'Laboratorio'
          : cat === 'surgery'
          ? 'Quirófano'
          : enc.metadata?.encounterType === 'prenatal'
          ? 'Control Prenatal'
          : 'Ginecología';
      const v = enc.metadata?.vitals || {};
      const vParts: string[] = [];
      if (v.bloodPressure) vParts.push(`TA: ${v.bloodPressure}`);
      if (v.weightKg) vParts.push(`Peso: ${v.weightKg} kg`);
      if (enc.metadata?.obstetricExam?.gestationalWeeks) {
        vParts.push(`EG: ${enc.metadata.obstetricExam.gestationalWeeks}+${enc.metadata.obstetricExam.gestationalDays || 0} sem`);
      }

      return {
        id: enc.id,
        dateIso: enc.createdAt || new Date().toISOString(),
        category: cat,
        categoryLabel: label,
        specialtyLabel: label,
        title: enc.title || 'Consulta Gineco-Obstétrica',
        doctorName: enc.metadata?.doctorName || enc.metadata?.doctor_name,
        summary: enc.content || enc.metadata?.soap?.subjective || enc.metadata?.conclusions || '',
        diagnosis: enc.metadata?.soap?.assessment || '',
        cie10Code: enc.metadata?.soap?.cie10Code || '',
        vitalsSummary: vParts.join(' · '),
        soap: enc.metadata?.soap,
        prescription: enc.metadata?.prescription,
        procedures: enc.metadata?.selectedProcedures,
        raw: enc,
      };
    });
  }, [encountersHistory]);

  const filteredCie10 = useMemo(() => {
    const q = cie10Search.trim().toLowerCase();
    if (!q) return GINECO_CIE10_CATALOG;
    return GINECO_CIE10_CATALOG.filter(
      (c) => c.code.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
    );
  }, [cie10Search]);

  const filteredCatalogProcedures = useMemo(() => {
    const q = procedureSearch.trim().toLowerCase();
    if (!q) return catalogProcedures;
    return catalogProcedures.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [catalogProcedures, procedureSearch]);

  const handleAddSessionProcedure = (proc: GinecoProcedureDefinition) => {
    setSessionProcedures((prev) => {
      if (prev.some((p) => p.id === proc.id)) return prev;
      return [
        ...prev,
        {
          id: proc.id,
          code: proc.code,
          name: proc.name,
          price: proc.defaultPriceUSD,
          category: proc.category,
          stages: proc.stages,
        },
      ];
    });
  };

  const handleRemoveSessionProcedure = (id: string) => {
    setSessionProcedures((prev) => prev.filter((p) => p.id !== id));
  };

  const handleAttendAppointment = (appt: any) => {
    const directId = appt.client_id || appt.entity_id;
    const found = directId ? patients.find((p) => p.id === directId) : null;
    if (found) {
      setSelectedPatientId(found.id);
      setActiveAppointmentId(appt.id);
      setIsConsulting(true);
      return;
    }
    setPendingApptToLink({
      id: appt.id,
      title: appt.title,
      client_id: appt.client_id,
      client_name: appt.client_name || appt.metadata?.client_name || appt.title,
      client_phone: appt.client_phone || appt.metadata?.client_phone,
      service_name: appt.service_name || appt.metadata?.service_name,
      start_time: appt.start_time,
      metadata: appt.metadata,
    });
  };

  const handleConfirmLinkAndAttend = async (patientId: string) => {
    if (!pendingApptToLink || !currentTenant?.id || !actor) return;
    const found = patients.find((p) => p.id === patientId);
    if (!found) return;
    await updateAppointmentMetadataAction(
      pendingApptToLink.id,
      { client_id: found.id, entity_id: found.id, client_name: found.name },
      currentTenant.id,
      actor
    ).catch(() => {});
    setTodayAppointments((prev) =>
      prev.map((a) => (a.id === pendingApptToLink.id ? { ...a, client_id: found.id, client_name: found.name } : a))
    );
    setSelectedPatientId(found.id);
    setActiveAppointmentId(pendingApptToLink.id);
    setIsConsulting(true);
    setPendingApptToLink(null);
  };

  const handleCreateAndLinkAttend = async (initialData: { name: string; phone?: string; tax_id?: string }) => {
    if (!pendingApptToLink || !currentTenant?.id || !actor) return;
    const res = await createEntityAction(
      {
        name: initialData.name,
        type: 'customer',
        tax_id: initialData.tax_id || undefined,
        phone: initialData.phone || undefined,
        metadata: { has_clinical_history: true, has_history: true },
      },
      currentTenant.id,
      actor
    );
    if (res.success && res.entity) {
      setPatients((prev) => [res.entity, ...prev.filter((p) => p.id !== res.entity.id)]);
      await updateAppointmentMetadataAction(
        pendingApptToLink.id,
        { client_id: res.entity.id, entity_id: res.entity.id, client_name: res.entity.name },
        currentTenant.id,
        actor
      ).catch(() => {});
      setSelectedPatientId(res.entity.id);
      setActiveAppointmentId(pendingApptToLink.id);
      setIsConsulting(true);
      setPendingApptToLink(null);
    }
  };

  // URL del portal público para el QR
  const bookingSlugOrId = (currentTenant?.metadata as any)?.slug || currentTenant?.id || '';
  const bookingPublicUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://saascore-erp.vercel.app'}/reservas/${bookingSlugOrId}`;

  return (
    <div className="min-h-screen pb-24 text-foreground max-w-7xl mx-auto px-4 sm:px-6 pt-4 space-y-5 animate-in fade-in duration-300">
      {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
          ESTADO 1: SIN PACIENTE SELECCIONADO (RECEPCIÓN & SALA DE ESPERA)
          ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
      {!selectedPatientId ? (
        <div className="space-y-6">
          {/* Cabecera Principal */}
          <div className="bg-card border border-border/80 rounded-3xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-3xl bg-gradient-to-tr from-pink-500 to-rose-600 text-white flex items-center justify-center font-black shadow-lg shadow-pink-500/20 shrink-0">
                <Baby size={30} />
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-2xl font-black text-foreground">Ginecología & Obstetricia</h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20">
                    Centro de Mando
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Recepción de pacientes, citas del día y expedientes clínicos gineco-obstétricos
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const ginecoUrl = `${bookingPublicUrl}?especialidad=ginecologia`;
                  navigator.clipboard.writeText(ginecoUrl);
                  toast({
                    variant: 'success',
                    title: '¡Enlace de Reservas Copiado!',
                    description: 'Tus pacientes ingresarán directamente a agendar citas de Ginecología y Obstetricia.'
                  });
                }}
                className="px-3.5 py-2.5 rounded-2xl bg-pink-500/10 hover:bg-pink-500/20 text-pink-600 dark:text-pink-400 border border-pink-500/20 text-xs font-bold transition-all flex items-center gap-2 btn-haptic"
                title="Copiar enlace directo de citas online de Ginecología"
              >
                <Share2 size={15} />
                <span className="hidden sm:inline">Link Reservas</span>
              </button>

              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="px-3.5 py-2.5 rounded-2xl bg-card border border-border hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 transition-all flex items-center gap-2 btn-haptic"
              >
                <BookOpen size={15} />
                <span>Guía</span>
              </button>

              <button
                type="button"
                onClick={() => setIsNewPatientModalOpen(true)}
                className="px-4 py-2.5 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-black shadow-md shadow-pink-500/20 transition-all flex items-center gap-2 btn-haptic"
              >
                <UserPlus size={16} />
                <span>+ Nueva Paciente</span>
              </button>
            </div>
          </div>

          {/* Buscador Universal Prominente */}
          <div className="bg-card border border-border/80 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <Search size={16} className="text-pink-500" /> Buscar Paciente para Iniciar Atención
              </h2>
              {!isLoadingPatients && patients.length > 0 && (
                <span className="text-xs font-bold text-slate-400">
                  {patientSearchQuery.trim() ? `${filteredPatients.length} coincidencia(s)` : `${patients.length} pacientes en directorio`}
                </span>
              )}
            </div>

            <div className="relative">
              <input
                type="text"
                value={patientSearchQuery}
                onChange={(e) => setPatientSearchQuery(e.target.value)}
                placeholder="Escribe el nombre, cédula o teléfono de la paciente..."
                className="w-full text-base font-bold p-4 pl-12 pr-10 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-border outline-none focus:border-pink-500 focus:ring-4 focus:ring-pink-500/10 transition-all placeholder:font-normal placeholder:text-slate-400"
              />
              <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              {patientSearchQuery && (
                <button
                  type="button"
                  onClick={() => setPatientSearchQuery('')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  title="Limpiar búsqueda"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Resultados de Búsqueda o Pacientes Recientes */}
            {isLoadingPatients ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                <div className="w-6 h-6 border-2 border-pink-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-xs font-bold">Cargando directorio de pacientes...</p>
              </div>
            ) : filteredPatients.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-dashed border-border flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-pink-500/10 text-pink-500 flex items-center justify-center">
                  <UserPlus size={22} />
                </div>
                <div className="space-y-1 max-w-sm">
                  <p className="text-sm font-black text-foreground">
                    {patientSearchQuery.trim()
                      ? `No se encontró a "${patientSearchQuery}"`
                      : 'No hay pacientes registradas en el directorio'}
                  </p>
                  <p className="text-xs text-slate-400">
                    {patientSearchQuery.trim()
                      ? 'Verifica que la cédula o nombre estén bien escritos o registra a la paciente de inmediato.'
                      : 'Puedes crear una ficha rápida para tu primera paciente y comenzar su historia gineco-obstétrica.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (patientSearchQuery.trim()) {
                      setNewPatientName(patientSearchQuery.trim());
                    }
                    setIsNewPatientModalOpen(true);
                  }}
                  className="mt-1 px-4 py-2 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-black shadow-md shadow-pink-500/20 transition-all flex items-center gap-2 btn-haptic cursor-pointer"
                >
                  <UserPlus size={15} />
                  <span>
                    {patientSearchQuery.trim() ? `+ Registrar a "${patientSearchQuery.trim()}"` : '+ Nueva Paciente Rápida'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="max-h-[500px] overflow-y-auto pr-1">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                  {filteredPatients.slice(0, 30).map((p) => {
                    const isGestante = p.metadata?.extended_obstetrics?.isPregnant ?? p.metadata?.gineco_profile?.gestas > 0;
                    return (
                      <div
                        key={p.id}
                        onClick={() => setSelectedPatientId(p.id)}
                        className="p-4 rounded-2xl bg-card border border-border/80 hover:border-pink-500/50 hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-foreground group-hover:text-pink-600 transition-colors truncate">
                              {p.name}
                            </span>
                            {isGestante ? (
                              <span className="px-2 py-0.5 rounded-full bg-pink-500/10 text-pink-600 text-[10px] font-black uppercase shrink-0">
                                🤰 Gestante
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px] font-black uppercase shrink-0">
                                Ginecología
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 font-mono mt-1">
                            C.I: {p.tax_id || (p.metadata as any)?.cedula || 'S/C'} {p.phone ? `· Tel: ${p.phone}` : ''}
                          </p>
                          {p.metadata?.allergies && (
                            <p className="text-[10px] font-bold text-red-500 mt-1 truncate">
                              Alergia: {p.metadata.allergies}
                            </p>
                          )}
                        </div>
                        <div className="mt-3 pt-2 border-t border-border/50 flex items-center justify-between text-xs font-bold text-pink-600">
                          <span>Abrir Expediente</span>
                          <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Citas del Día / Sala de Espera */}
          <div className="bg-card border border-border/80 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <Clock size={16} className="text-pink-500" /> Agenda Médica & Sala de Espera de Hoy
              </h2>
              <span className="text-xs font-bold text-slate-400">
                {todayAppointments.length} citas registradas
              </span>
            </div>

            {todayAppointments.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                No hay citas agendadas para hoy en el calendario.
              </p>
            ) : (
              <div className="divide-y divide-border/60">
                {todayAppointments.map((appt) => (
                  <div key={appt.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-10 rounded-xl bg-pink-50 dark:bg-pink-950/40 text-pink-600 flex items-center justify-center font-black text-[11px] shrink-0">
                        {appt.start_time ? formatAppointmentTime(appt.start_time) : '09:00'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-black text-foreground truncate">
                            {appt.client_name || appt.metadata?.client_name || appt.title || 'Paciente'}
                          </p>
                          {appt.status === 'completed' && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[10px] font-bold">
                              Atendida
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {appt.service_name || appt.metadata?.service_name || 'Ginecología'}
                          {appt.employee_name ? ` · ${appt.employee_name}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAttendAppointment(appt)}
                      className="px-3 py-1.5 rounded-xl bg-pink-500/10 hover:bg-pink-500 text-pink-600 hover:text-white text-xs font-bold transition-all btn-haptic shrink-0"
                    >
                      Atender →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
           ESTADO 2: CON PACIENTE SELECCIONADO (CENTRO DE MANDO / COCKPIT)
           ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
        <div className="space-y-4">
          {/* BARRA DE UBICACIÓN Y BOTÓN VOLVER SIEMPRE VISIBLE */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-2xl border border-border bg-card text-xs">
            <div className="flex items-center gap-1.5 flex-wrap font-bold text-slate-500">
              {fromParam === 'clientes' && (
                <button
                  type="button"
                  onClick={() => router.push('/clientes')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:text-foreground border border-border mr-1"
                >
                  <ArrowLeft size={13} /> Clientes
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedPatientId('');
                  setIsConsulting(false);
                }}
                className="hover:text-pink-600 transition-colors"
              >
                Ginecología
              </button>
              <ChevronRight size={13} className="opacity-50" />
              <button
                type="button"
                onClick={() => setIsConsulting(false)}
                className="text-foreground hover:text-pink-600 transition-colors"
              >
                {activePatient?.name}
              </button>
              <ChevronRight size={13} className="opacity-50" />
              <span className="text-pink-600 font-black">
                {isConsulting ? 'Consulta Activa' : 'Expediente'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (isConsulting) {
                  setIsConsulting(false);
                } else if (fromParam === 'clientes') {
                  router.push('/clientes');
                } else {
                  setSelectedPatientId('');
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-pink-500/10 hover:text-pink-600 font-bold border border-border"
            >
              <ArrowLeft size={13} />
              <span>{isConsulting ? 'Volver al Expediente' : fromParam === 'clientes' ? 'Volver a Clientes' : 'Volver a Pacientes'}</span>
            </button>
          </div>

          {/* CINTILLO PERMANENTE DE LA PACIENTE (PATIENT BANNER) */}
          <div className="bg-card border border-border/80 rounded-3xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 sticky top-2 z-30 backdrop-blur-md bg-card/95">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-pink-500 to-rose-600 text-white font-black text-sm flex items-center justify-center shadow-md shrink-0">
                {activePatient?.name?.slice(0, 2).toUpperCase() || 'PA'}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black text-foreground">{activePatient?.name}</h2>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[11px] font-bold">
                    C.I: {activePatient?.tax_id || 'S/C'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 font-black text-[11px] flex items-center gap-1 border border-rose-500/20">
                    <Heart size={11} className="fill-rose-500 text-rose-500" /> {demographics.bloodTypeRh || 'O+'}
                  </span>
                  {extendedObstetrics.isPregnant && (
                    <span className="px-2.5 py-0.5 rounded-full bg-pink-500/20 text-pink-600 dark:text-pink-300 text-[11px] font-black uppercase tracking-wider animate-pulse">
                      🤰 En Gestante
                    </span>
                  )}
                  {medicalAntecedents.personalAllergies && (
                    <span className="px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 text-[10px] font-black uppercase">
                      ⚠️ Alergia: {medicalAntecedents.personalAllergies}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  FUM: {profile.fum || 'Sin FUM'} | Médico: {activeDoctor?.name || 'Ginecólogo/a'} | Tel: {activePatient?.phone || 'Sin teléfono'}{demographics.city ? ` · ${demographics.city}, ${demographics.state}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {doctors.length > 0 && (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-border text-xs">
                  <UserCheck size={14} className="text-pink-500 shrink-0" />
                  <select
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                    className="bg-transparent font-bold text-foreground outline-none text-xs"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        Dr(a). {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!isConsulting ? (
                <button
                  type="button"
                  onClick={() => {
                    resetConsultationDraft();
                    setIsConsulting(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-black shadow-md shadow-pink-500/20 transition-all flex items-center gap-1.5 btn-haptic"
                >
                  <Plus size={15} />
                  <span>+ Nueva Consulta de Hoy</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsConsulting(false)}
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-bold text-slate-600 dark:text-slate-300 transition-all"
                >
                  ← Ver Expediente (4 Tabs)
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSelectedPatientId('');
                  setIsConsulting(false);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                title="Cambiar o Salir de la Paciente"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* BARRA DE 4 PESTAÑAS DEL EXPEDIENTE UNIFICADO CUANDO NO ESTÁ EN CONSULTA */}
          {!isConsulting && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {[
                  { id: 'historial', label: `Consultas e Historial (${unifiedTimelineItems.length})`, icon: Clock },
                  { id: 'ficha', label: 'Ficha Permanente (5 Pestañas)', icon: User },
                  { id: 'galeria', label: 'Imágenes y Estudios', icon: ImageIcon },
                  { id: 'ordenes', label: `Órdenes Kanban (${patientWorkOrders.length})`, icon: CreditCard },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activePatientTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActivePatientTab(tab.id as any)}
                      className={`px-4 py-2.5 rounded-2xl text-xs font-black border shrink-0 flex items-center gap-1.5 transition-all btn-haptic ${
                        active
                          ? 'bg-pink-500 text-white border-pink-500 shadow-sm'
                          : 'bg-card border-border text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                      }`}
                    >
                      <Icon size={14} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {activePatientTab === 'historial' && (
                <UnifiedTimelineTab
                  items={unifiedTimelineItems}
                  patientName={activePatient?.name || 'Paciente'}
                  patientTaxId={activePatient?.tax_id}
                  patientPhone={activePatient?.phone}
                  clinicName={currentTenant?.name || 'Centro Ginecológico'}
                  accentColor="pink"
                  onStartNewConsultation={() => {
                    resetConsultationDraft();
                    setIsConsulting(true);
                  }}
                  onInspectCustomItem={(item) => {
                    if (item.category === 'encounter') {
                      setSelectedHistoryEncounter(item.raw);
                      setIsHistoryDetailOpen(true);
                      return true;
                    }
                    return false;
                  }}
                  onDuplicatePrescription={(rx) => {
                    setPrescriptionMedications(rx.medications);
                    setPrescriptionInstructions(rx.instructions);
                    setIsConsulting(true);
                  }}
                />
              )}

              {activePatientTab === 'galeria' && (
                <PatientMediaGalleryTab
                  entityId={selectedPatientId}
                  tenantId={currentTenant?.id || ''}
                  actor={actor}
                  patientName={activePatient?.name || 'Paciente'}
                  accentColor="pink"
                />
              )}

              {activePatientTab === 'ordenes' && (
                <div className="bg-card border border-border/80 rounded-3xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                        Órdenes Clínicas, Paquetes Multisesión & Caja POS
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Marca etapas completadas o lanza estudios directos del gabinete
                      </p>
                    </div>
                  </div>
                  {patientWorkOrders.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      Esta paciente aún no tiene órdenes enviadas a Caja o Kanban.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {patientWorkOrders.map((wo) => (
                        <div key={wo.id} className="p-4 rounded-2xl border border-border bg-slate-50/60 dark:bg-slate-900/40 space-y-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-mono font-black text-pink-600">{wo.documentNumber}</span>{' '}
                              <span className="font-bold text-foreground">· {wo.title}</span>
                            </div>
                            <span className="font-mono font-black text-emerald-600">
                              ${wo.totalAmount.toFixed(2)} USD
                            </span>
                          </div>
                          {Array.isArray(wo.steps) && wo.steps.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {wo.steps.map((step) => (
                                <label key={step.id} className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={step.completed}
                                    onChange={async (e) => {
                                      if (!currentTenant?.id || !actor) return;
                                      const res = await updateGinecoWorkOrderStepAction(
                                        wo.id,
                                        step.id,
                                        e.target.checked,
                                        currentTenant.id,
                                        actor
                                      );
                                      if (res.success) refreshPatientHistoryAndOrders();
                                    }}
                                    className="rounded accent-pink-500"
                                  />
                                  <span className={step.completed ? 'line-through text-slate-400' : 'font-medium text-foreground'}>
                                    {step.title}
                                  </span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* EL COCKPIT: FICHA PERMANENTE EN TAB 'ficha' O CONSULTA ACTIVA */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                PANEL FICHA BIOLÓGICA PERMANENTE (5 PESTAÑAS HIMEGO)
                ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            {!isConsulting && activePatientTab === 'ficha' && (
              <div className="lg:col-span-12 bg-card border border-border/80 rounded-3xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <User size={15} className="text-pink-500" /> Ficha Médica Permanente (5 Pestañas)
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveBiologicalChart}
                      disabled={isSavingChart}
                      className="px-3.5 py-1.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-black transition-all disabled:opacity-50 btn-haptic"
                    >
                      {isSavingChart ? 'Guardando...' : 'Guardar Ficha Permanente'}
                    </button>
                  </div>
                </div>

              {/* Selector de Pestaña de Ficha */}
              <div className="flex bg-slate-100 dark:bg-slate-900 p-1 rounded-2xl gap-1 text-[11px] font-bold overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setPatientChartTab('paciente')}
                  className={`px-2.5 py-1.5 rounded-xl transition-all whitespace-nowrap ${
                    patientChartTab === 'paciente' ? 'bg-card text-pink-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  1. Paciente
                </button>
                <button
                  type="button"
                  onClick={() => setPatientChartTab('conyugue')}
                  className={`px-2.5 py-1.5 rounded-xl transition-all whitespace-nowrap ${
                    patientChartTab === 'conyugue' ? 'bg-card text-pink-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  2. Cónyuge
                </button>
                <button
                  type="button"
                  onClick={() => setPatientChartTab('antecedentes_fp')}
                  className={`px-2.5 py-1.5 rounded-xl transition-all whitespace-nowrap ${
                    patientChartTab === 'antecedentes_fp' ? 'bg-card text-pink-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  3. Ant F/P
                </button>
                <button
                  type="button"
                  onClick={() => setPatientChartTab('ant_gin')}
                  className={`px-2.5 py-1.5 rounded-xl transition-all whitespace-nowrap ${
                    patientChartTab === 'ant_gin' ? 'bg-card text-pink-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  4. Ant Gin
                </button>
                <button
                  type="button"
                  onClick={() => setPatientChartTab('ant_obs')}
                  className={`px-2.5 py-1.5 rounded-xl transition-all whitespace-nowrap ${
                    patientChartTab === 'ant_obs' ? 'bg-card text-pink-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  5. Ant Obs
                </button>
              </div>

              {/* CONTENIDO DE LA PESTAÑA DE FICHA SELECCIONADA */}
              <div className="space-y-3 text-xs">
                {/* 1. PACIENTE */}
                {patientChartTab === 'paciente' && (
                  <div className="space-y-3">
                    {/* Dirección */}
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 block mb-1">Dirección de Habitación</label>
                      <input
                        type="text"
                        value={demographics.address}
                        onChange={(e) => setDemographics({ ...demographics, address: e.target.value })}
                        placeholder="Calle, Residencia, Edificio, Apto..."
                        className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs"
                      />
                    </div>

                    {/* Geografía de Venezuela: Estado y Ciudad en Cascada */}
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider text-pink-600 dark:text-pink-400 flex items-center gap-1">
                          🇻🇪 Ubicación (Venezuela)
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsCustomCity(!isCustomCity)}
                          className="text-[10px] font-bold text-slate-400 hover:text-pink-500 underline"
                        >
                          {isCustomCity ? '← Usar lista desplegable' : '✏️ Escribir ciudad manual'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 block mb-1">Estado</label>
                          <select
                            value={demographics.state || 'Distrito Capital'}
                            onChange={(e) => {
                              const newState = e.target.value;
                              const cities = getCitiesForState(newState);
                              setDemographics({
                                ...demographics,
                                state: newState,
                                city: cities[0] || '',
                              });
                            }}
                            className="w-full p-2 rounded-xl bg-card border border-border text-xs font-semibold"
                          >
                            {VENEZUELA_STATES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                            <option value="Otro">Otro / Fuera del país</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-slate-400 block mb-1">Ciudad / Municipio</label>
                          {isCustomCity ? (
                            <input
                              type="text"
                              value={demographics.city}
                              onChange={(e) => setDemographics({ ...demographics, city: e.target.value })}
                              placeholder="Escribe la ciudad o sector..."
                              className="w-full p-2 rounded-xl bg-card border border-border text-xs font-semibold"
                            />
                          ) : (
                            <select
                              value={demographics.city}
                              onChange={(e) => {
                                if (e.target.value === '__custom__') {
                                  setIsCustomCity(true);
                                  setDemographics({ ...demographics, city: '' });
                                } else {
                                  setDemographics({ ...demographics, city: e.target.value });
                                }
                              }}
                              className="w-full p-2 rounded-xl bg-card border border-border text-xs font-semibold"
                            >
                              {getCitiesForState(demographics.state || 'Distrito Capital').map((ct) => (
                                <option key={ct} value={ct}>
                                  {ct}
                                </option>
                              ))}
                              <option value="__custom__">✏️ Otra / No listada...</option>
                            </select>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Grupo Sanguíneo & Rh */}
                    <div className="p-3 rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-500/20 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400 flex items-center gap-1">
                          <Heart size={12} className="fill-rose-500 text-rose-500" /> Grupo Sanguíneo & Factor Rh
                        </label>
                        <span className="text-[11px] font-black font-mono text-rose-600">
                          {demographics.bloodTypeRh || 'O+'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {BLOOD_TYPES.map((bt) => (
                          <button
                            key={bt}
                            type="button"
                            onClick={() => setDemographics({ ...demographics, bloodTypeRh: bt })}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                              demographics.bloodTypeRh === bt
                                ? 'bg-rose-500 text-white shadow-xs'
                                : 'bg-card border border-border hover:border-rose-400 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {bt}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Estado Civil y Ocupación */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-1">Estado Civil</label>
                        <select
                          value={demographics.civilStatus}
                          onChange={(e) => setDemographics({ ...demographics, civilStatus: e.target.value })}
                          className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs"
                        >
                          <option value="Soltera">Soltera</option>
                          <option value="Casada">Casada</option>
                          <option value="Conviviente / Unión Estable">Unión Estable</option>
                          <option value="Divorciada">Divorciada</option>
                          <option value="Viuda">Viuda</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-1">Ocupación</label>
                        <input
                          type="text"
                          value={demographics.occupation}
                          onChange={(e) => setDemographics({ ...demographics, occupation: e.target.value })}
                          placeholder="Profesión u ocupación..."
                          className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. CÓNYUGE / PAREJA */}
                {patientChartTab === 'conyugue' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 block mb-1">Nombre de la Pareja</label>
                      <input
                        type="text"
                        value={spouseData.name}
                        onChange={(e) => setSpouseData({ ...spouseData, name: e.target.value })}
                        placeholder="Nombre y apellido del cónyuge..."
                        className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-1">Cédula</label>
                        <input
                          type="text"
                          value={spouseData.taxId}
                          onChange={(e) => setSpouseData({ ...spouseData, taxId: e.target.value })}
                          placeholder="V-..."
                          className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-1">Teléfono</label>
                        <input
                          type="text"
                          value={spouseData.phone}
                          onChange={(e) => setSpouseData({ ...spouseData, phone: e.target.value })}
                          placeholder="0412 / 0414..."
                          className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs"
                        />
                      </div>
                    </div>

                    {/* Grupo Sanguíneo Pareja */}
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <Heart size={12} className="text-pink-500" /> Grupo Sanguíneo Pareja
                        </label>
                        <span className="text-[11px] font-black font-mono text-pink-600">
                          {spouseData.bloodTypeRh || 'O+'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {BLOOD_TYPES.map((bt) => (
                          <button
                            key={bt}
                            type="button"
                            onClick={() => setSpouseData({ ...spouseData, bloodTypeRh: bt })}
                            className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${
                              spouseData.bloodTypeRh === bt
                                ? 'bg-pink-500 text-white shadow-xs'
                                : 'bg-card border border-border hover:border-pink-400 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {bt}
                          </button>
                        ))}
                      </div>

                      {/* Alerta de Incompatibilidad Rh */}
                      {demographics.bloodTypeRh?.includes('-') && spouseData.bloodTypeRh?.includes('+') && (
                        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[10px] font-bold text-amber-700 dark:text-amber-400 flex items-start gap-1.5 mt-2">
                          <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-500" />
                          <span>
                            <strong>Incompatibilidad Rh Posible:</strong> Madre Rh (-) y Pareja Rh (+). Se sugiere solicitar Test de Coombs Indirecto seriado e indicación de Inmunoglobulina Anti-D (RhoGAM) en semana 28 de gestación.
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Antecedentes de la Pareja con Chips */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] font-bold text-slate-400">Antecedentes Clínicos de la Pareja</label>
                        <span className="text-[9px] text-slate-400">Toca para agregar</span>
                      </div>
                      <div className="flex flex-wrap gap-1 mb-2">
                        {['Aparentemente sano', 'Hipertensión', 'Diabetes', 'Fumador activo', 'Asma'].map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => {
                              const cur = spouseData.medicalNotes.trim();
                              if (!cur || cur === 'Aparentemente sano.') {
                                setSpouseData({ ...spouseData, medicalNotes: chip });
                              } else if (!cur.includes(chip)) {
                                setSpouseData({ ...spouseData, medicalNotes: `${cur}, ${chip}` });
                              }
                            }}
                            className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-pink-500 hover:text-white transition-all"
                          >
                            + {chip}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={spouseData.medicalNotes}
                        onChange={(e) => setSpouseData({ ...spouseData, medicalNotes: e.target.value })}
                        placeholder="Notas médicas o hábitos psicobiológicos de la pareja..."
                        className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* 3. ANTECEDENTES F/P */}
                {patientChartTab === 'antecedentes_fp' && (
                  <div className="space-y-3">
                    {/* Alergias con Chips */}
                    <div className="p-3 rounded-2xl bg-red-50/60 dark:bg-red-950/20 border border-red-500/20 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-red-600 uppercase flex items-center gap-1">
                          <AlertCircle size={12} /> Alergias Medicamentosas (Crítico)
                        </label>
                        <span className="text-[9px] text-red-500">Toca chips o escribe</span>
                      </div>
                      <input
                        type="text"
                        value={medicalAntecedents.personalAllergies}
                        onChange={(e) => setMedicalAntecedents({ ...medicalAntecedents, personalAllergies: e.target.value })}
                        placeholder="Penicilina, AINEs, Yodo..."
                        className="w-full p-2 rounded-xl bg-card border border-red-500/30 text-red-600 font-bold text-xs"
                      />
                      <div className="flex flex-wrap gap-1 pt-1">
                        {ALLERGY_PRESETS.map((allergy) => {
                          const isSelected = medicalAntecedents.personalAllergies?.toLowerCase().includes(allergy.toLowerCase());
                          return (
                            <button
                              key={allergy}
                              type="button"
                              onClick={() => {
                                const cur = medicalAntecedents.personalAllergies.trim();
                                if (allergy === 'Ninguna conocida (NKDA)') {
                                  setMedicalAntecedents({ ...medicalAntecedents, personalAllergies: 'Ninguna conocida (NKDA)' });
                                  return;
                                }
                                if (isSelected) {
                                  const updated = cur.replace(new RegExp(`(^|,\\s*)${allergy}`, 'i'), '').replace(/^,\s*/, '').trim();
                                  setMedicalAntecedents({ ...medicalAntecedents, personalAllergies: updated });
                                } else {
                                  const cleanCur = cur === 'Ninguna conocida (NKDA)' ? '' : cur;
                                  setMedicalAntecedents({
                                    ...medicalAntecedents,
                                    personalAllergies: cleanCur ? `${cleanCur}, ${allergy}` : allergy,
                                  });
                                }
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all ${
                                isSelected
                                  ? 'bg-red-600 text-white shadow-xs'
                                  : 'bg-card border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-500 hover:text-white'
                              }`}
                            >
                              {isSelected ? '✓ ' : '+ '}{allergy}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Medicamentos Habituales */}
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase">
                          Medicamentos Habituales / Prenatales
                        </label>
                        <span className="text-[9px] text-slate-400">Toca chips o escribe</span>
                      </div>
                      <input
                        type="text"
                        value={medicalAntecedents.personalMedications}
                        onChange={(e) => setMedicalAntecedents({ ...medicalAntecedents, personalMedications: e.target.value })}
                        placeholder="Ácido fólico, Hierro, Calcio, Levotiroxina..."
                        className="w-full p-2 rounded-xl bg-card border border-border text-xs"
                      />
                      <div className="flex flex-wrap gap-1">
                        {MEDICATION_PRESETS.map((med) => {
                          const isSelected = medicalAntecedents.personalMedications?.toLowerCase().includes(med.toLowerCase());
                          return (
                            <button
                              key={med}
                              type="button"
                              onClick={() => {
                                const cur = medicalAntecedents.personalMedications.trim();
                                if (med === 'Ninguno') {
                                  setMedicalAntecedents({ ...medicalAntecedents, personalMedications: 'Ninguno' });
                                  return;
                                }
                                if (isSelected) {
                                  const updated = cur.replace(new RegExp(`(^|,\\s*)${med}`, 'i'), '').replace(/^,\s*/, '').trim();
                                  setMedicalAntecedents({ ...medicalAntecedents, personalMedications: updated });
                                } else {
                                  const cleanCur = cur === 'Ninguno' ? '' : cur;
                                  setMedicalAntecedents({
                                    ...medicalAntecedents,
                                    personalMedications: cleanCur ? `${cleanCur}, ${med}` : med,
                                  });
                                }
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold transition-all ${
                                isSelected
                                  ? 'bg-pink-600 text-white'
                                  : 'bg-card border border-border hover:border-pink-400 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {isSelected ? '✓ ' : '+ '}{med}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Cirugías Previas */}
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase">
                          Cirugías Previas (Quirúrgicos)
                        </label>
                        <span className="text-[9px] text-slate-400">Toca chips o escribe</span>
                      </div>
                      <input
                        type="text"
                        value={medicalAntecedents.personalSurgeries}
                        onChange={(e) => setMedicalAntecedents({ ...medicalAntecedents, personalSurgeries: e.target.value })}
                        placeholder="Cesárea, Apendicectomía, Miomectomía..."
                        className="w-full p-2 rounded-xl bg-card border border-border text-xs"
                      />
                      <div className="flex flex-wrap gap-1">
                        {SURGERY_PRESETS.map((surg) => {
                          const isSelected = medicalAntecedents.personalSurgeries?.toLowerCase().includes(surg.toLowerCase());
                          return (
                            <button
                              key={surg}
                              type="button"
                              onClick={() => {
                                const cur = medicalAntecedents.personalSurgeries.trim();
                                if (surg === 'Ninguna previa') {
                                  setMedicalAntecedents({ ...medicalAntecedents, personalSurgeries: 'Ninguna previa' });
                                  return;
                                }
                                if (isSelected) {
                                  const updated = cur.replace(new RegExp(`(^|,\\s*)${surg}`, 'i'), '').replace(/^,\s*/, '').trim();
                                  setMedicalAntecedents({ ...medicalAntecedents, personalSurgeries: updated });
                                } else {
                                  const cleanCur = cur === 'Ninguna previa' ? '' : cur;
                                  setMedicalAntecedents({
                                    ...medicalAntecedents,
                                    personalSurgeries: cleanCur ? `${cleanCur}, ${surg}` : surg,
                                  });
                                }
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold transition-all ${
                                isSelected
                                  ? 'bg-purple-600 text-white'
                                  : 'bg-card border border-border hover:border-purple-400 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {isSelected ? '✓ ' : '+ '}{surg}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Antecedentes Familiares */}
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase">
                          Antecedentes Familiares
                        </label>
                        <span className="text-[9px] text-slate-400">Toca chips o escribe</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {FAMILY_ANTECEDENT_PRESETS.map((fam) => {
                          const isSelected = medicalAntecedents.familyNotes?.toLowerCase().includes(fam.toLowerCase());
                          return (
                            <button
                              key={fam}
                              type="button"
                              onClick={() => {
                                const cur = medicalAntecedents.familyNotes.trim();
                                if (fam === 'Sin antecedentes relevantes') {
                                  setMedicalAntecedents({ ...medicalAntecedents, familyNotes: 'Sin antecedentes relevantes' });
                                  return;
                                }
                                if (isSelected) {
                                  const updated = cur.replace(new RegExp(`(^|,\\s*)${fam}`, 'i'), '').replace(/^,\s*/, '').trim();
                                  setMedicalAntecedents({ ...medicalAntecedents, familyNotes: updated });
                                } else {
                                  const cleanCur = cur === 'Sin antecedentes relevantes' ? '' : cur;
                                  setMedicalAntecedents({
                                    ...medicalAntecedents,
                                    familyNotes: cleanCur ? `${cleanCur}, ${fam}` : fam,
                                  });
                                }
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold transition-all ${
                                isSelected
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-card border border-border hover:border-indigo-400 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {isSelected ? '✓ ' : '+ '}{fam}
                            </button>
                          );
                        })}
                      </div>
                      <textarea
                        rows={2}
                        value={medicalAntecedents.familyNotes}
                        onChange={(e) => setMedicalAntecedents({ ...medicalAntecedents, familyNotes: e.target.value })}
                        placeholder="Detalles de antecedentes familiares..."
                        className="w-full p-2 rounded-xl bg-card border border-border text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* 4. ANT GIN */}
                {patientChartTab === 'ant_gin' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-1">Menarquia (edad 1ª regla)</label>
                        <select
                          value={profile.menarquia || 12}
                          onChange={(e) => setProfile({ ...profile, menarquia: Number(e.target.value) })}
                          className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs font-mono font-bold"
                        >
                          {[9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map((age) => (
                            <option key={age} value={age}>
                              {age} años
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-1">Sexarquia (Inicio sexual)</label>
                        <select
                          value={profile.inicioVidaSexual || 18}
                          onChange={(e) => setProfile({ ...profile, inicioVidaSexual: Number(e.target.value) })}
                          className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs font-mono font-bold"
                        >
                          {[14, 15, 16, 17, 18, 19, 20, 21, 22, 25].map((age) => (
                            <option key={age} value={age}>
                              {age} años
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Ritmo Menstrual con Dropdown y Fallback */}
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase">
                          Ritmo Menstrual (Intervalo x Días)
                        </label>
                        <span className="text-[11px] font-mono font-black text-pink-600">
                          {profile.ritmoMenstrual || '28 x 4'}
                        </span>
                      </div>
                      <select
                        value={
                          MENSTRUAL_RHYTHM_PRESETS.some((p) => p.startsWith(profile.ritmoMenstrual || ''))
                            ? MENSTRUAL_RHYTHM_PRESETS.find((p) => p.startsWith(profile.ritmoMenstrual || ''))
                            : '__custom__'
                        }
                        onChange={(e) => {
                          if (e.target.value !== '__custom__') {
                            const clean = e.target.value.split(' ')[0] + ' x ' + e.target.value.split(' ')[2];
                            setProfile({ ...profile, ritmoMenstrual: clean });
                          }
                        }}
                        className="w-full p-2 rounded-xl bg-card border border-border text-xs font-semibold"
                      >
                        {MENSTRUAL_RHYTHM_PRESETS.map((rhy) => (
                          <option key={rhy} value={rhy}>
                            {rhy}
                          </option>
                        ))}
                        <option value="__custom__">✏️ Personalizado (Escribir abajo)...</option>
                      </select>
                      <input
                        type="text"
                        value={profile.ritmoMenstrual || ''}
                        onChange={(e) => setProfile({ ...profile, ritmoMenstrual: e.target.value })}
                        placeholder="Ej: 28 x 4 o 30 x 3-5..."
                        className="w-full p-2 rounded-xl bg-card border border-border font-mono font-bold text-xs"
                      />
                    </div>

                    {/* Método Anticonceptivo (MAC) */}
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase block">
                        Método Anticonceptivo (MAC)
                      </label>
                      <select
                        value={profile.metodoAnticonceptivo || 'Ninguno'}
                        onChange={(e) => setProfile({ ...profile, metodoAnticonceptivo: e.target.value })}
                        className="w-full p-2 rounded-xl bg-card border border-border text-xs font-semibold"
                      >
                        {CONTRACEPTIVE_PRESETS.map((mac) => (
                          <option key={mac} value={mac}>
                            {mac}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={profile.tiempoUsoAnticonceptivo && profile.tiempoUsoAnticonceptivo !== 'N/A' ? profile.tiempoUsoAnticonceptivo : ''}
                        onChange={(e) => setProfile({ ...profile, tiempoUsoAnticonceptivo: e.target.value })}
                        placeholder="Tiempo de uso, marca o notas (Ej: Hace 2 años, Mesigyna)..."
                        className="w-full p-2 rounded-xl bg-card border border-border text-xs"
                      />
                    </div>

                    {/* Última Citología (PAP) */}
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2">
                      <label className="text-[10px] font-black text-slate-500 uppercase block">
                        Última Citología Vaginal (PAP / Bethesda)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[9px] font-bold text-slate-400 block mb-1">Fecha de Toma</label>
                          <input
                            type="date"
                            value={profile.ultimaCitologiaFecha || ''}
                            onChange={(e) => setProfile({ ...profile, ultimaCitologiaFecha: e.target.value })}
                            className="w-full p-2 rounded-xl bg-card border border-border text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] font-bold text-slate-400 block mb-1">Resultado Bethesda</label>
                          <select
                            value={profile.ultimaCitologiaResultado || 'NILM'}
                            onChange={(e) => setProfile({ ...profile, ultimaCitologiaResultado: e.target.value })}
                            className="w-full p-2 rounded-xl bg-card border border-border text-xs font-semibold"
                          >
                            {BETHESDA_PRESETS.map((b) => (
                              <option key={b} value={b.split(' ')[0]}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 5. ANT OBS */}
                {patientChartTab === 'ant_obs' && (
                  <div className="space-y-3">
                    {/* Banner Educativo & Clínico */}
                    <div className="p-3 rounded-2xl bg-pink-500/10 border border-pink-500/20 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black text-pink-700 dark:text-pink-300 flex items-center gap-1.5">
                          <Baby size={14} className="text-pink-600" /> Historial Obstétrico (Embarazos y Partos)
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-pink-600">¿Gestando?</span>
                          <input
                            type="checkbox"
                            checked={extendedObstetrics.isPregnant}
                            onChange={(e) => setExtendedObstetrics({ ...extendedObstetrics, isPregnant: e.target.checked })}
                            className="w-4 h-4 rounded text-pink-600"
                          />
                        </div>
                      </div>
                      <p className="text-[10px] text-pink-600/80 leading-tight">
                        Fórmula GPCAE: <strong>G</strong> (Gestas totales) · <strong>P</strong> (Partos vaginales) · <strong>C</strong> (Cesáreas) · <strong>A</strong> (Abortos) · <strong>E</strong> (Ectópicos).
                      </p>
                    </div>

                    {/* Fórmula Obstétrica GPCAE con Steppers Táctiles */}
                    <div className="grid grid-cols-5 gap-1.5 text-center">
                      {[
                        { key: 'gestas', label: 'G', full: 'Gestas', val: profile.gestas },
                        { key: 'partos', label: 'P', full: 'Partos', val: profile.partos },
                        { key: 'cesareas', label: 'C', full: 'Cesáreas', val: profile.cesareas },
                        { key: 'abortos', label: 'A', full: 'Abortos', val: profile.abortos },
                        { key: 'ectopicos', label: 'E', full: 'Ectópicos', val: profile.ectopicos },
                      ].map((item) => (
                        <div key={item.key} className="p-2 bg-slate-50 dark:bg-slate-900/70 border border-border/80 rounded-2xl flex flex-col justify-between">
                          <div>
                            <span className="text-[10px] font-black text-pink-600 block">{item.label}</span>
                            <span className="text-[8px] text-slate-400 block leading-tight">{item.full}</span>
                          </div>
                          <span className="text-base font-black font-mono my-1 text-foreground">{item.val}</span>
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const cur = Number(profile[item.key as keyof GinecoObstetricProfile] || 0);
                                if (cur > 0) {
                                  setProfile({ ...profile, [item.key]: cur - 1 });
                                }
                              }}
                              className="w-5 h-5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black text-xs flex items-center justify-center hover:bg-slate-300"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const cur = Number(profile[item.key as keyof GinecoObstetricProfile] || 0);
                                setProfile({ ...profile, [item.key]: cur + 1 });
                              }}
                              className="w-5 h-5 rounded-md bg-pink-500 text-white font-black text-xs flex items-center justify-center hover:bg-pink-600"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Hijos Vivos */}
                    <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-black text-foreground block">Hijos Vivos Actuales</span>
                        <span className="text-[10px] text-slate-400">Total de hijos que conviven / vivos</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (profile.hijosVivos > 0) setProfile({ ...profile, hijosVivos: profile.hijosVivos - 1 });
                          }}
                          className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black flex items-center justify-center hover:bg-slate-300"
                        >
                          -
                        </button>
                        <span className="text-sm font-black font-mono w-6 text-center">{profile.hijosVivos}</span>
                        <button
                          type="button"
                          onClick={() => setProfile({ ...profile, hijosVivos: (profile.hijosVivos || 0) + 1 })}
                          className="w-7 h-7 rounded-lg bg-pink-500 text-white font-black flex items-center justify-center hover:bg-pink-600"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Historial Individual de Gestaciones / Partos */}
                    <div className="pt-2 border-t border-border/60 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase flex items-center gap-1">
                          <Baby size={13} className="text-pink-500" />
                          Historial por Cada Parto / Gestación
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const currentList = extendedObstetrics.deliveries || [];
                            const nextNum = currentList.length + 1;
                            const newDelivery: ObstetricDeliveryItem = {
                              id: `del-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                              gestationNumber: nextNum,
                              deliveryType: 'Parto Vaginal',
                              year: new Date().getFullYear().toString(),
                              sex: 'No especificado',
                              weightGrams: 3200,
                              indicationOrNotes: '',
                            };
                            setExtendedObstetrics({
                              ...extendedObstetrics,
                              deliveries: [...currentList, newDelivery],
                            });
                          }}
                          className="px-2 py-0.5 rounded-lg bg-pink-500/10 hover:bg-pink-500 text-pink-600 hover:text-white text-[10px] font-bold transition-all flex items-center gap-1"
                        >
                          <Plus size={11} /> Agregar Gestación
                        </button>
                      </div>

                      {(!extendedObstetrics.deliveries || extendedObstetrics.deliveries.length === 0) ? (
                        <p className="text-[10px] text-slate-400 italic bg-slate-50 dark:bg-slate-900/40 p-2.5 rounded-xl border border-dashed border-border/80 text-center">
                          No se han registrado gestaciones separadas. Haz clic en &quot;+ Agregar Gestación&quot; para detallar cada parto, cesárea o aborto de forma individual.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                          {extendedObstetrics.deliveries.map((del, idx) => (
                            <div key={del.id || idx} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black text-pink-600">
                                  Gestación #{del.gestationNumber || idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updated = (extendedObstetrics.deliveries || []).filter((_, i) => i !== idx);
                                    setExtendedObstetrics({ ...extendedObstetrics, deliveries: updated });
                                  }}
                                  className="p-1 text-slate-400 hover:text-rose-500 transition-colors"
                                  title="Eliminar este parto"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="text-[9px] font-bold text-slate-400 block mb-0.5">Tipo de Evento</label>
                                  <select
                                    value={del.deliveryType || 'Parto Vaginal'}
                                    onChange={(e) => {
                                      const updated = [...(extendedObstetrics.deliveries || [])];
                                      updated[idx] = { ...updated[idx], deliveryType: e.target.value as any };
                                      setExtendedObstetrics({ ...extendedObstetrics, deliveries: updated });
                                    }}
                                    className="w-full p-1.5 rounded-lg bg-card border border-border text-[11px] font-semibold"
                                  >
                                    <option value="Parto Vaginal">Parto Vaginal Eutócico</option>
                                    <option value="Parto Distócico">Parto Vaginal Distócico</option>
                                    <option value="Cesárea">Cesárea</option>
                                    <option value="Aborto">Aborto</option>
                                    <option value="Ectópico">Embarazo Ectópico</option>
                                  </select>
                                </div>

                                <div>
                                  <label className="text-[9px] font-bold text-slate-400 block mb-0.5">Año / Fecha</label>
                                  <input
                                    type="text"
                                    value={del.year || ''}
                                    onChange={(e) => {
                                      const updated = [...(extendedObstetrics.deliveries || [])];
                                      updated[idx] = { ...updated[idx], year: e.target.value };
                                      setExtendedObstetrics({ ...extendedObstetrics, deliveries: updated });
                                    }}
                                    placeholder="Ej: 2021"
                                    className="w-full p-1.5 rounded-lg bg-card border border-border text-[11px] font-mono"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="text-[9px] font-bold text-slate-400 block mb-0.5">Sexo del Recién Nacido</label>
                                  <select
                                    value={del.sex || 'No especificado'}
                                    onChange={(e) => {
                                      const updated = [...(extendedObstetrics.deliveries || [])];
                                      updated[idx] = { ...updated[idx], sex: e.target.value as any };
                                      setExtendedObstetrics({ ...extendedObstetrics, deliveries: updated });
                                    }}
                                    className="w-full p-1.5 rounded-lg bg-card border border-border text-[11px]"
                                  >
                                    <option value="No especificado">No especificado</option>
                                    <option value="Varón">Varón</option>
                                    <option value="Hembra">Hembra</option>
                                  </select>
                                </div>

                                <div>
                                  <label className="text-[9px] font-bold text-slate-400 block mb-0.5">Peso al Nacer (g)</label>
                                  <input
                                    type="number"
                                    value={del.weightGrams || ''}
                                    onChange={(e) => {
                                      const updated = [...(extendedObstetrics.deliveries || [])];
                                      updated[idx] = { ...updated[idx], weightGrams: Number(e.target.value) };
                                      setExtendedObstetrics({ ...extendedObstetrics, deliveries: updated });
                                    }}
                                    placeholder="Ej: 3200"
                                    className="w-full p-1.5 rounded-lg bg-card border border-border text-[11px] font-mono"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="text-[9px] font-bold text-slate-400 block mb-0.5">Indicación / Causa / Complicaciones</label>
                                <input
                                  type="text"
                                  value={del.indicationOrNotes || ''}
                                  onChange={(e) => {
                                    const updated = [...(extendedObstetrics.deliveries || [])];
                                    updated[idx] = { ...updated[idx], indicationOrNotes: e.target.value };
                                    setExtendedObstetrics({ ...extendedObstetrics, deliveries: updated });
                                  }}
                                  placeholder={del.deliveryType === 'Cesárea' ? 'Causa de cesárea (ej: Desproporción feto-pélvica)...' : 'Evolución, complicaciones o detalles...'}
                                  className="w-full p-1.5 rounded-lg bg-card border border-border text-[11px]"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Causa de Cesárea: solo si profile.cesareas > 0 o si hay cesáreas registradas */}
                    {(Number(profile.cesareas) > 0 || extendedObstetrics.deliveries?.some((d) => d.deliveryType === 'Cesárea')) && (
                      <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-1.5">
                        <label className="text-[10px] font-black text-amber-700 dark:text-amber-400 uppercase block">
                          Causa Principal de Cesárea Previa
                        </label>
                        <select
                          value={extendedObstetrics.cesareaReason}
                          onChange={(e) => setExtendedObstetrics({ ...extendedObstetrics, cesareaReason: e.target.value })}
                          className="w-full p-2 rounded-xl bg-card border border-border text-[11px] font-semibold"
                        >
                          {CESAREAN_REASON_PRESETS.map((reason) => (
                            <option key={reason} value={reason}>
                              {reason}
                            </option>
                          ))}
                          <option value="OTRA">OTRA (No listada)</option>
                        </select>
                        <input
                          type="text"
                          value={extendedObstetrics.cesareaNotes || ''}
                          onChange={(e) => setExtendedObstetrics({ ...extendedObstetrics, cesareaNotes: e.target.value })}
                          placeholder="Notas adicionales sobre cesárea..."
                          className="w-full p-2 rounded-xl bg-card border border-border text-[11px]"
                        />
                      </div>
                    )}

                    {/* Tipo de Aborto y Resolución: solo si profile.abortos > 0 o si hay abortos registrados */}
                    {(Number(profile.abortos) > 0 || extendedObstetrics.deliveries?.some((d) => d.deliveryType === 'Aborto')) && (
                      <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 space-y-2">
                        <label className="text-[10px] font-black text-rose-700 dark:text-rose-400 uppercase block">
                          Detalles de Aborto Previo
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[9px] font-bold text-slate-400 block mb-1">Tipo de Aborto</label>
                            <select
                              value={extendedObstetrics.abortoType}
                              onChange={(e) => setExtendedObstetrics({ ...extendedObstetrics, abortoType: e.target.value })}
                              className="w-full p-2 rounded-xl bg-card border border-border text-[11px] font-semibold"
                            >
                              {ABORTION_TYPE_PRESETS.map((ab) => (
                                <option key={ab} value={ab}>
                                  {ab}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-[9px] font-bold text-slate-400 block mb-1">Resolución de Aborto</label>
                            <select
                              value={extendedObstetrics.abortoResolution || 'AMEU'}
                              onChange={(e) => setExtendedObstetrics({ ...extendedObstetrics, abortoResolution: e.target.value })}
                              className="w-full p-2 rounded-xl bg-card border border-border text-[11px] font-semibold"
                            >
                              {ABORTION_RESOLUTION_PRESETS.map((res) => (
                                <option key={res} value={res}>
                                  {res}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Peso Fetal Mayor */}
                    <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border/80 flex items-center justify-between">
                      <div>
                        <label className="text-[10px] font-black text-slate-500 uppercase block">Peso Fetal Mayor Previo</label>
                        <span className="text-[9px] text-slate-400">Peso en gramos del hijo más grande</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          value={extendedObstetrics.pesoMaxFetalGrams || 3500}
                          onChange={(e) => setExtendedObstetrics({ ...extendedObstetrics, pesoMaxFetalGrams: Number(e.target.value) })}
                          className="w-24 p-1.5 rounded-xl bg-card border border-border text-xs font-mono font-bold text-right"
                        />
                        <span className="text-xs font-bold text-slate-400">g</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            )}

            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                PANEL CENTRAL DE CONSULTA ACTIVA (SOLO CUANDO isConsulting === true)
                ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            {isConsulting && (
            <>
            {/* Chip rápido de Última Consulta en Ginecología */}
            {encountersHistory.length > 0 && (
              <div className="lg:col-span-12 rounded-2xl border border-pink-500/25 bg-pink-500/5 px-4 py-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Clock size={14} className="text-pink-600 shrink-0" />
                    <span className="font-black text-pink-600">
                      Última visita ({new Date(encountersHistory[0].createdAt || encountersHistory[0].created_at).toLocaleDateString('es-VE', { timeZone: 'America/Caracas' })}):
                    </span>
                    <span className="font-semibold text-foreground">
                      {encountersHistory[0].soap?.assessment || encountersHistory[0].chiefComplaint || 'Control gineco-obstétrico'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {(encountersHistory[0].prescription?.medications || encountersHistory[0].prescription?.instructions) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (encountersHistory[0].prescription?.medications) setPrescriptionMedications(encountersHistory[0].prescription.medications);
                          if (encountersHistory[0].prescription?.instructions) setPrescriptionInstructions(encountersHistory[0].prescription.instructions);
                          toast({ variant: 'success', title: 'Indicaciones copiadas', description: 'Récipe anterior cargado en la consulta actual.' });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-600 text-white font-bold"
                      >
                        <Copy size={12} /> Copiar indicaciones
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowLastVisitDetail((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-card font-bold"
                    >
                      {showLastVisitDetail ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      {showLastVisitDetail ? 'Ocultar' : 'Ver detalle'}
                    </button>
                  </div>
                </div>
                {showLastVisitDetail && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-pink-500/20 text-[11px]">
                    <div><strong>Plan previo:</strong> {encountersHistory[0].soap?.plan || '—'}</div>
                    <div><strong>Récipe previo:</strong> {encountersHistory[0].prescription?.medications || encountersHistory[0].prescription?.instructions || '—'}</div>
                  </div>
                )}
              </div>
            )}

            <div className="lg:col-span-8 space-y-4">
                {/* VISTA ACTIVA: CONSULTA DE HOY EN CURSO */}
                <div className="bg-card border border-pink-500/40 rounded-3xl p-5 shadow-md space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                    <div>
                      <span className="text-[10px] font-black text-pink-600 uppercase tracking-wider block">
                        Estación de Consulta Activa
                      </span>
                      <h3 className="text-sm font-black text-foreground">Evolución Médica & Récipe de Hoy</h3>
                    </div>
                    {/* Selector de Tipo de Consulta */}
                    <div className="flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-xl text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setEncounterType('prenatal')}
                        className={`px-3 py-1.5 rounded-lg transition-all ${
                          encounterType === 'prenatal' ? 'bg-card text-pink-600 shadow-xs' : 'text-slate-500'
                        }`}
                      >
                        Prenatal
                      </button>
                      <button
                        type="button"
                        onClick={() => setEncounterType('ginecologia')}
                        className={`px-3 py-1.5 rounded-lg transition-all ${
                          encounterType === 'ginecologia' ? 'bg-card text-pink-600 shadow-xs' : 'text-slate-500'
                        }`}
                      >
                        Ginecológica
                      </button>
                    </div>
                  </div>

                  {/* Escriba Clínico IA por Voz (controlado por permiso ai_scribe) */}
                  {isModuleActive(currentTenant?.active_modules || tenantMeta?.active_modules, 'ai_scribe') ? (
                    <GinecoVoiceScribeBar
                      tenantId={currentTenant?.id || ''}
                      actor={actor}
                      patientName={activePatient?.name || 'Paciente'}
                      catalogProcedures={catalogProcedures}
                      onApplyDraft={(draft: GinecoScribeDraftResult) => {
                        setEncounterType(draft.encounterType);
                        if (draft.chiefComplaint) setChiefComplaint(draft.chiefComplaint);
                        if (draft.vitals) {
                          setVitals((prev) => ({
                            bloodPressure: draft.vitals.bloodPressure || prev.bloodPressure,
                            heartRate: draft.vitals.heartRate ?? prev.heartRate,
                            weightKg: draft.vitals.weightKg ?? prev.weightKg,
                            heightCm: draft.vitals.heightCm ?? prev.heightCm,
                            temperature: draft.vitals.temperature ?? prev.temperature,
                          }));
                        }
                        if (draft.obstetricFindings) {
                          if (draft.obstetricFindings.fumMentioned) {
                            setProfile((p) => ({ ...p, fum: draft.obstetricFindings!.fumMentioned! }));
                          }
                          setObstetricExam((prev) => ({
                            ...prev,
                            uterineHeightCm: draft.obstetricFindings!.uterineHeightCm ?? prev.uterineHeightCm,
                            fetalHeartRateBpm: draft.obstetricFindings!.fetalHeartRateBpm ?? prev.fetalHeartRateBpm,
                            fetalMovements: draft.obstetricFindings!.fetalMovements || prev.fetalMovements,
                            presentation: draft.obstetricFindings!.presentation || prev.presentation,
                            ultrasoundFindings: draft.obstetricFindings!.notes || prev.ultrasoundFindings,
                          }));
                        }
                        if (draft.gynecologicFindings) {
                          setGynecologicExam((prev) => ({
                            ...prev,
                            inspectionVulva: draft.gynecologicFindings!.inspectionVulva || prev.inspectionVulva,
                            speculoscopyVagina: draft.gynecologicFindings!.speculoscopyVagina || prev.speculoscopyVagina,
                            speculoscopyCervix: draft.gynecologicFindings!.speculoscopyCervix || prev.speculoscopyCervix,
                            aceticAcidTest: draft.gynecologicFindings!.aceticAcidTest || prev.aceticAcidTest,
                            schillerTest: draft.gynecologicFindings!.schillerTest || prev.schillerTest,
                            bethesdaPapClassification:
                              draft.gynecologicFindings!.bethesdaPapClassification || prev.bethesdaPapClassification,
                          }));
                        }
                        setSoapSubjective(draft.soap.subjective || '');
                        setSoapObjective(draft.soap.objective || '');
                        setSoapAssessment(draft.soap.assessment || '');
                        setSoapPlan(draft.soap.plan || '');
                        if (draft.matchedCie10) setSelectedCie10(draft.matchedCie10);
                        if (draft.prescription.medications) setPrescriptionMedications(draft.prescription.medications);
                        if (draft.prescription.instructions) setPrescriptionInstructions(draft.prescription.instructions);
                        if (draft.prescription.labOrders?.length > 0) {
                          setPrescriptionLabOrders(draft.prescription.labOrders);
                        }
                        if (draft.matchedProcedures?.length > 0) {
                          setSessionProcedures((prev) => {
                            const next = [...prev];
                            for (const mp of draft.matchedProcedures) {
                              if (!next.some((x) => x.id === mp.id)) {
                                next.push(mp);
                              }
                            }
                            return next;
                          });
                        }
                        toast({
                          variant: 'success',
                          title: 'Borrador Aplicado',
                          description: 'Verifica todos los campos antes de guardar la historia o enviar a Caja.',
                        });
                      }}
                    />
                  ) : (
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-dashed border-border flex items-center justify-between text-[11px] text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <Sparkles size={13} className="text-purple-500" /> Escriba Clínico IA por Voz disponible activando el módulo <strong>ai_scribe</strong> en Apps.
                      </span>
                    </div>
                  )}

                  {/* Triaje de Hoy */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-border/70 text-xs">
                    <div>
                      <span className="text-[10px] font-black text-slate-400 block mb-0.5">Tensión Arterial</span>
                      <input
                        type="text"
                        placeholder="120/80"
                        value={vitals.bloodPressure}
                        onChange={(e) => setVitals({ ...vitals, bloodPressure: e.target.value })}
                        className="w-full p-1.5 rounded-lg bg-card border border-border font-mono font-bold"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-black text-slate-400 block mb-0.5">FC (lpm)</span>
                      <input
                        type="number"
                        placeholder="75"
                        value={vitals.heartRate}
                        onChange={(e) => setVitals({ ...vitals, heartRate: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="w-full p-1.5 rounded-lg bg-card border border-border font-mono font-bold"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-black text-slate-400 block mb-0.5">Peso (kg)</span>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="65.0"
                        value={vitals.weightKg}
                        onChange={(e) => setVitals({ ...vitals, weightKg: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="w-full p-1.5 rounded-lg bg-card border border-border font-mono font-bold"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-black text-slate-400 block mb-0.5">Talla (cm)</span>
                      <input
                        type="number"
                        placeholder="165"
                        value={vitals.heightCm}
                        onChange={(e) => setVitals({ ...vitals, heightCm: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="w-full p-1.5 rounded-lg bg-card border border-border font-mono font-bold"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-black text-slate-400 block mb-0.5">IMC / Temp</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.1"
                          placeholder="36.5"
                          value={vitals.temperature}
                          onChange={(e) => setVitals({ ...vitals, temperature: e.target.value === '' ? '' : Number(e.target.value) })}
                          className="w-16 p-1.5 rounded-lg bg-card border border-border font-mono font-bold"
                        />
                        <span className="font-mono font-black text-[11px]" style={{ color: bmiInfo.color }}>
                          {bmiInfo.bmi > 0 ? bmiInfo.bmi : '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Examen Obstétrico + Rueda Gestacional si es Prenatal */}
                  {encounterType === 'prenatal' && (
                    <div className="space-y-3">
                      <GestationalWheelWidget
                        fum={profile.fum || ''}
                        onFumChange={(nextFum) => setProfile((p) => ({ ...p, fum: nextFum }))}
                        uterineHeightCm={obstetricExam.uterineHeightCm || undefined}
                        fetalHeartRateBpm={obstetricExam.fetalHeartRateBpm || undefined}
                      />
                      <div className="p-3.5 bg-pink-500/5 rounded-2xl border border-pink-500/20 space-y-3 text-xs">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Altura Uterina (cm)</label>
                            <input
                              type="number"
                              value={obstetricExam.uterineHeightCm || ''}
                              onChange={(e) => setObstetricExam({ ...obstetricExam, uterineHeightCm: Number(e.target.value) || 0 })}
                              placeholder="Ej: 28"
                              className="w-full p-2 rounded-xl bg-card border border-border font-mono font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">FCF Fetal (lpm)</label>
                            <input
                              type="number"
                              value={obstetricExam.fetalHeartRateBpm || ''}
                              onChange={(e) => setObstetricExam({ ...obstetricExam, fetalHeartRateBpm: Number(e.target.value) || 0 })}
                              placeholder="Ej: 142"
                              className="w-full p-2 rounded-xl bg-card border border-border font-mono font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Presentación</label>
                            <select
                              value={obstetricExam.presentation}
                              onChange={(e) => setObstetricExam({ ...obstetricExam, presentation: e.target.value as any })}
                              className="w-full p-2 rounded-xl bg-card border border-border font-semibold"
                            >
                              <option value="cefalica">Cefálica</option>
                              <option value="podalica">Podálica</option>
                              <option value="transversa">Transversa</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Mov. Fetales</label>
                            <select
                              value={obstetricExam.fetalMovements}
                              onChange={(e) => setObstetricExam({ ...obstetricExam, fetalMovements: e.target.value as any })}
                              className="w-full p-2 rounded-xl bg-card border border-border font-semibold"
                            >
                              <option value="presentes">Presentes</option>
                              <option value="disminuidos">Disminuidos</option>
                              <option value="ausentes">Ausentes</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Examen Ginecológico & Colposcopía cuando es Consulta Ginecológica */}
                  {encounterType === 'ginecologia' && (
                    <div className="p-3.5 bg-purple-500/5 rounded-2xl border border-purple-500/20 space-y-2.5 text-xs">
                      <span className="text-[10px] font-black uppercase tracking-wider text-purple-600 block">
                        Examen Físico Ginecológico & Colposcopía
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Vulva / Genitales Externos</label>
                          <input
                            type="text"
                            value={gynecologicExam.inspectionVulva}
                            onChange={(e) => setGynecologicExam({ ...gynecologicExam, inspectionVulva: e.target.value })}
                            placeholder="Ej: Normoconfigurados sin lesiones"
                            className="w-full p-2 rounded-xl bg-card border border-border"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Especuloscopía Vagina</label>
                          <input
                            type="text"
                            value={gynecologicExam.speculoscopyVagina}
                            onChange={(e) => setGynecologicExam({ ...gynecologicExam, speculoscopyVagina: e.target.value })}
                            placeholder="Ej: Mucosa elástica, sin flujo"
                            className="w-full p-2 rounded-xl bg-card border border-border"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Cérvix / OCE</label>
                          <input
                            type="text"
                            value={gynecologicExam.speculoscopyCervix}
                            onChange={(e) => setGynecologicExam({ ...gynecologicExam, speculoscopyCervix: e.target.value })}
                            placeholder="Ej: Eutrófico, OCE cerrado"
                            className="w-full p-2 rounded-xl bg-card border border-border"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Ácido Acético</label>
                          <select
                            value={gynecologicExam.aceticAcidTest}
                            onChange={(e) => setGynecologicExam({ ...gynecologicExam, aceticAcidTest: e.target.value as any })}
                            className="w-full p-2 rounded-xl bg-card border border-border font-semibold"
                          >
                            <option value="normal">Normal / Negativo</option>
                            <option value="acetoblanco_tenue">Epitelio Acetoblanco Tenue</option>
                            <option value="acetoblanco_denso">Epitelio Acetoblanco Denso</option>
                            <option value="mosaico">Mosaico</option>
                            <option value="punteado">Punteado</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Test de Schiller (Lugol)</label>
                          <select
                            value={gynecologicExam.schillerTest}
                            onChange={(e) => setGynecologicExam({ ...gynecologicExam, schillerTest: e.target.value as any })}
                            className="w-full p-2 rounded-xl bg-card border border-border font-semibold"
                          >
                            <option value="no_realizado">No realizado</option>
                            <option value="positivo_caoba">Positivo (Caoba homogéneo)</option>
                            <option value="negativo_yodonegativo">Negativo (Área Yodonegativa)</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Bethesda PAP</label>
                          <input
                            type="text"
                            value={gynecologicExam.bethesdaPapClassification}
                            onChange={(e) => setGynecologicExam({ ...gynecologicExam, bethesdaPapClassification: e.target.value })}
                            className="w-full p-2 rounded-xl bg-card border border-border"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Motivo, SOAP Completo & CIE-10 */}
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Motivo de Consulta</label>
                        <input
                          type="text"
                          value={chiefComplaint}
                          onChange={(e) => setChiefComplaint(e.target.value)}
                          placeholder="Ej: Control prenatal / Dolor pélvico..."
                          className="w-full p-2 rounded-xl bg-card border border-border font-semibold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Diagnóstico CIE-10</label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={cie10Search}
                            onChange={(e) => setCie10Search(e.target.value)}
                            placeholder="Filtrar..."
                            className="w-1/3 p-2 rounded-xl bg-card border border-border"
                          />
                          <select
                            value={selectedCie10?.code || ''}
                            onChange={(e) => {
                              const found = GINECO_CIE10_CATALOG.find((c) => c.code === e.target.value) || null;
                              setSelectedCie10(found ? { code: found.code, description: found.description } : null);
                              if (found && !soapAssessment) setSoapAssessment(`${found.code} — ${found.description}`);
                            }}
                            className="flex-1 p-2 rounded-xl bg-card border border-border font-semibold"
                          >
                            <option value="">Seleccionar CIE-10...</option>
                            {filteredCie10.map((c) => (
                              <option key={c.code} value={c.code}>
                                [{c.code}] {c.description}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">S · Subjetivo</label>
                        <textarea
                          rows={2}
                          value={soapSubjective}
                          onChange={(e) => setSoapSubjective(e.target.value)}
                          placeholder="Relato de la paciente..."
                          className="w-full p-2 rounded-xl bg-card border border-border"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">O · Objetivo (Examen Físico)</label>
                        <textarea
                          rows={2}
                          value={soapObjective}
                          onChange={(e) => setSoapObjective(e.target.value)}
                          placeholder="Hallazgos clínicos objetivos..."
                          className="w-full p-2 rounded-xl bg-card border border-border"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">A · Impresión Diagnóstica</label>
                        <input
                          type="text"
                          value={soapAssessment}
                          onChange={(e) => setSoapAssessment(e.target.value)}
                          placeholder="Diagnóstico médico..."
                          className="w-full p-2 rounded-xl bg-card border border-border font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">P · Plan / Conducta</label>
                        <input
                          type="text"
                          value={soapPlan}
                          onChange={(e) => setSoapPlan(e.target.value)}
                          placeholder="Conducta, próxima cita o estudios..."
                          className="w-full p-2 rounded-xl bg-card border border-border"
                        />
                      </div>
                    </div>

                    {/* Plantillas de Récipe + Medicamentos + Indicaciones */}
                    <div className="pt-2 border-t border-border/50 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-black uppercase text-pink-600 mr-1">Plantillas Récipe:</span>
                        {GINECO_PRESCRIPTION_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              setPrescriptionMedications(tpl.medications);
                              setPrescriptionInstructions(tpl.instructions);
                              if (tpl.labOrders) setPrescriptionLabOrders(tpl.labOrders);
                            }}
                            className="px-2 py-1 rounded-lg bg-pink-500/10 hover:bg-pink-500/20 text-pink-600 text-[10px] font-bold"
                          >
                            + {tpl.title}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Rp · Medicamentos</label>
                          <textarea
                            rows={2}
                            value={prescriptionMedications}
                            onChange={(e) => setPrescriptionMedications(e.target.value)}
                            placeholder="1. Hierro + Ácido Fólico..."
                            className="w-full p-2 rounded-xl bg-card border border-border"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Indicaciones al Paciente</label>
                          <textarea
                            rows={2}
                            value={prescriptionInstructions}
                            onChange={(e) => setPrescriptionInstructions(e.target.value)}
                            placeholder="Posología y signos de alarma..."
                            className="w-full p-2 rounded-xl bg-card border border-border"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Acciones de la Consulta */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                    <button
                      type="button"
                      onClick={() => setIsPrintModalOpen(true)}
                      className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
                    >
                      <Printer size={14} /> Imprimir Récipe (Carta)
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEncounter}
                      disabled={isSavingEncounter}
                      className="px-4 py-2 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-black shadow-md shadow-pink-500/20 transition-all flex items-center gap-1.5 btn-haptic disabled:opacity-50"
                    >
                      <Save size={14} /> {isSavingEncounter ? 'Guardando...' : 'Guardar Consulta'}
                    </button>
                  </div>
                </div>
            </div>

            {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
                PANEL DERECHO: SERVICIOS, CAJA POS & GABINETE DE ESTUDIOS
                ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
            <div className="lg:col-span-4 space-y-4">
              {/* Módulo de Cobranza y Caja POS CON SELECTOR REAL DE SERVICIOS */}
              <div className="bg-card border border-border/80 rounded-3xl p-5 shadow-sm space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <DollarSign size={15} className="text-emerald-500" /> Servicios & Cobro en Caja POS
                </h3>

                <input
                  type="text"
                  value={procedureSearch}
                  onChange={(e) => setProcedureSearch(e.target.value)}
                  placeholder="Buscar consulta, eco, citología..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs"
                />

                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {filteredCatalogProcedures.slice(0, 20).map((proc) => (
                    <div
                      key={proc.id}
                      className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-border flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{proc.name}</p>
                        <p className="text-[10px] font-mono text-emerald-600 font-bold">
                          ${Number(proc.defaultPriceUSD || 0).toFixed(2)} USD
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddSessionProcedure(proc)}
                        className="px-2.5 py-1 rounded-lg bg-pink-500 hover:bg-pink-600 text-white text-[11px] font-black shrink-0"
                      >
                        + Agregar
                      </button>
                    </div>
                  ))}
                </div>

                {sessionProcedures.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-border/60">
                    {sessionProcedures.map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-xs bg-emerald-500/5 border border-emerald-500/20 rounded-xl px-2.5 py-1.5">
                        <span className="font-semibold truncate pr-2">{p.name}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-black text-emerald-600">${p.price.toFixed(2)}</span>
                          <button type="button" onClick={() => handleRemoveSessionProcedure(p.id)} className="text-rose-500">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-border text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>Monto Sesión:</span>
                    <span className="font-mono">${totalUSD.toFixed(2)} USD</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                    <span>Tasa BCV:</span>
                    <span>Bs {exchangeRate} (≈ Bs {totalVES.toFixed(2)})</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSendToCashier}
                  disabled={isSendingToCashier || sessionProcedures.length === 0}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-1.5 btn-haptic disabled:opacity-50"
                >
                  <Send size={14} /> {isSendingToCashier ? 'Enviando...' : 'Enviar Orden a Caja'}
                </button>
              </div>

              {/* Suite de Estudios Himego */}
              <div className="bg-card border border-border/80 rounded-3xl p-5 shadow-sm space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Stethoscope size={15} className="text-pink-500" /> Gabinete de Estudios
                </h3>
                <p className="text-[11px] text-slate-400">Lanzadores directos pre-cargados con la paciente</p>

                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setIsEcoGinecoOpen(true)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-pink-500/10 hover:border-pink-500/30 border border-border text-left text-xs font-bold transition-all flex items-center gap-2 group"
                  >
                    <Activity size={15} className="text-pink-500" />
                    <span className="truncate group-hover:text-pink-600">Eco Ginecológico 3D</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsEcoObsOpen(true)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-blue-500/10 hover:border-blue-500/30 border border-border text-left text-xs font-bold transition-all flex items-center gap-2 group"
                  >
                    <Baby size={15} className="text-blue-500" />
                    <span className="truncate group-hover:text-blue-600">Eco Obstétrico (Hadlock)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsExamsOpen(true)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-purple-500/10 hover:border-purple-500/30 border border-border text-left text-xs font-bold transition-all flex items-center gap-2 group"
                  >
                    <Microscope size={15} className="text-purple-500" />
                    <span className="truncate group-hover:text-purple-600">Citología & Bethesda</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsLabPanelOpen(true)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-emerald-500/10 hover:border-emerald-500/30 border border-border text-left text-xs font-bold transition-all flex items-center gap-2 group"
                  >
                    <FlaskConical size={15} className="text-emerald-500" />
                    <span className="truncate group-hover:text-emerald-600">Laboratorio Paramétrico</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsSurgeriesOpen(true)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-amber-500/10 hover:border-amber-500/30 border border-border text-left text-xs font-bold transition-all flex items-center gap-2 group"
                  >
                    <Scissors size={15} className="text-amber-500" />
                    <span className="truncate group-hover:text-amber-600">Quirófano & Honorarios</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsDocumentsOpen(true)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-indigo-500/10 hover:border-indigo-500/30 border border-border text-left text-xs font-bold transition-all flex items-center gap-2 group"
                  >
                    <FileText size={15} className="text-indigo-500" />
                    <span className="truncate group-hover:text-indigo-600">Reposos LOTTT & Cartas</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Barra Fija Inferior de Guardado */}
            <div className="lg:col-span-12 sticky bottom-3 z-30 rounded-2xl border border-border bg-card/95 backdrop-blur-md p-3 shadow-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setIsConsulting(false)}
                className="px-3 py-2 rounded-xl border border-border font-bold text-slate-600 dark:text-slate-300 hover:text-foreground"
              >
                Cancelar
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 font-bold border border-sky-500/20"
                >
                  <Printer size={14} /> Récipe Carta
                </button>
                <button
                  type="button"
                  onClick={handleSaveEncounter}
                  disabled={isSavingEncounter}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-pink-500 hover:bg-pink-600 text-white font-black shadow-sm disabled:opacity-50"
                >
                  <Save size={14} /> {isSavingEncounter ? 'Guardando...' : 'Guardar Consulta'}
                </button>
              </div>
            </div>
            </>
            )}
          </div>
        </div>
      )}

      {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
          MODAL: NUEVA PACIENTE RÁPIDA
          ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
      {isNewPatientModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="bg-card border border-border rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-base font-black text-foreground flex items-center gap-2">
                <UserPlus size={18} className="text-pink-500" /> Crear Nueva Paciente
              </h3>
              <button
                type="button"
                onClick={() => setIsNewPatientModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-foreground"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[10px] font-bold text-slate-400 block mb-1">Nombre Completo *</label>
                <input
                  type="text"
                  value={newPatientName}
                  onChange={(e) => setNewPatientName(e.target.value)}
                  placeholder="Nombres y Apellidos de la paciente..."
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">Cédula</label>
                  <input
                    type="text"
                    value={newPatientTaxId}
                    onChange={(e) => setNewPatientTaxId(e.target.value)}
                    placeholder="V-..."
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={newPatientPhone}
                    onChange={(e) => setNewPatientPhone(e.target.value)}
                    placeholder="0412 / 0414..."
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border"
                  />
                </div>
              </div>

              {/* Grupo Sanguíneo */}
              <div>
                <label className="text-[10px] font-bold text-slate-400 block mb-1">Grupo Sanguíneo & Factor Rh</label>
                <div className="flex flex-wrap gap-1">
                  {BLOOD_TYPES.map((bt) => (
                    <button
                      key={bt}
                      type="button"
                      onClick={() => setNewPatientBloodType(bt)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all ${
                        newPatientBloodType === bt
                          ? 'bg-rose-500 text-white shadow-xs'
                          : 'bg-card border border-border text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {bt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ubicación: Estado y Ciudad */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">Estado (Venezuela)</label>
                  <select
                    value={newPatientState}
                    onChange={(e) => {
                      const st = e.target.value;
                      setNewPatientState(st);
                      const cities = getCitiesForState(st);
                      setNewPatientCity(cities[0] || '');
                    }}
                    className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs font-semibold"
                  >
                    {VENEZUELA_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">Ciudad</label>
                  <select
                    value={newPatientCity}
                    onChange={(e) => setNewPatientCity(e.target.value)}
                    className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs font-semibold"
                  >
                    {getCitiesForState(newPatientState).map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Alergias con chips */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-red-500">Alergias Conocidas</label>
                  <span className="text-[9px] text-slate-400">Toca para agregar</span>
                </div>
                <input
                  type="text"
                  value={newPatientAllergies}
                  onChange={(e) => setNewPatientAllergies(e.target.value)}
                  placeholder="Ninguna o Penicilina, AINEs..."
                  className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border mb-1.5"
                />
                <div className="flex flex-wrap gap-1">
                  {['Ninguna conocida', 'Penicilina', 'AINEs / Ibuprofeno', 'Sulfas', 'Dipirona', 'Látex'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        if (chip === 'Ninguna conocida') {
                          setNewPatientAllergies('Ninguna conocida (NKDA)');
                        } else {
                          const cur = newPatientAllergies === 'Ninguna conocida (NKDA)' ? '' : newPatientAllergies.trim();
                          setNewPatientAllergies(cur ? `${cur}, ${chip}` : chip);
                        }
                      }}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-pink-500 hover:text-white transition-all"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setIsNewPatientModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-foreground"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreateFastPatient}
                disabled={isSubmittingPatient}
                className="px-5 py-2.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-black shadow-md shadow-pink-500/20 disabled:opacity-50"
              >
                {isSubmittingPatient ? 'Creando...' : 'Crear Paciente'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modales Especializados Himego */}
      <UltrasoundGinecoModal
        isOpen={isEcoGinecoOpen}
        onClose={() => setIsEcoGinecoOpen(false)}
        patientId={selectedPatientId}
        patientName={activePatient?.name || 'Paciente'}
        doctorName={activeDoctor?.name || 'Ginecólogo/a'}
        onSaveReport={handleSaveEcoGinecoReport}
      />

      <UltrasoundObstetricModal
        isOpen={isEcoObsOpen}
        onClose={() => setIsEcoObsOpen(false)}
        patientId={selectedPatientId}
        patientName={activePatient?.name || 'Paciente'}
        doctorName={activeDoctor?.name || 'Ginecólogo/a'}
        onSaveReport={handleSaveEcoObsReport}
      />

      <GinecoExamsModal
        isOpen={isExamsOpen}
        onClose={() => setIsExamsOpen(false)}
        patientId={selectedPatientId}
        patientName={activePatient?.name || 'Paciente'}
        doctorName={activeDoctor?.name || 'Ginecólogo/a'}
        onSaveExams={handleSaveExamsData}
      />

      <GinecoLabPanelModal
        isOpen={isLabPanelOpen}
        onClose={() => setIsLabPanelOpen(false)}
        patientId={selectedPatientId}
        patientName={activePatient?.name || 'Paciente'}
        doctorName={activeDoctor?.name || 'Ginecólogo/a'}
        onSaveLab={handleSaveLabRecord}
      />

      <GinecoSurgeriesModal
        isOpen={isSurgeriesOpen}
        onClose={() => setIsSurgeriesOpen(false)}
        patientId={selectedPatientId}
        patientName={activePatient?.name || 'Paciente'}
        doctorName={activeDoctor?.name || 'Ginecólogo/a'}
        exchangeRate={exchangeRate}
        onSaveRecord={(rec) => handleSaveSurgeryRecord(rec, false)}
        onDispatchToPOS={(rec) => handleSaveSurgeryRecord(rec, true)}
      />

      <GinecoDocumentsModal
        isOpen={isDocumentsOpen}
        onClose={() => setIsDocumentsOpen(false)}
        patientId={selectedPatientId}
        patientName={activePatient?.name || 'Paciente'}
        patientTaxId={activePatient?.tax_id}
        doctorName={activeDoctor?.name || 'Ginecólogo/a'}
        doctorLicense={activeDoctor?.metadata?.license_number || activeDoctor?.metadata?.mpps}
        fumDate={profile.fum}
      />

      <GinecoPrescriptionPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        patientName={activePatient?.name || 'Paciente'}
        patientTaxId={activePatient?.tax_id}
        patientPhone={activePatient?.phone}
        doctorName={activeDoctor?.name || 'Ginecólogo/a Tratante'}
        doctorLicense={activeDoctor?.metadata?.license_number || activeDoctor?.metadata?.mpps}
        gestationalWeeks={obstetricWheel.gestationalWeeks}
        gestationalDays={obstetricWheel.gestationalDays}
        cie10={selectedCie10 || undefined}
        prescription={{
          medications: prescriptionMedications,
          instructions: prescriptionInstructions,
          labOrders: prescriptionLabOrders,
        }}
        clinicName={currentTenant?.name || 'CENTRO GINECOLÓGICO & OBSTÉTRICO'}
      />

      <PatientLinkConfirmModal
        isOpen={Boolean(pendingApptToLink)}
        onClose={() => setPendingApptToLink(null)}
        appointment={pendingApptToLink}
        patients={patients}
        accentColor="pink"
        onConfirmLink={handleConfirmLinkAndAttend}
        onCreateAndLink={handleCreateAndLinkAttend}
      />

      <GinecoEncounterDetailModal
        isOpen={isHistoryDetailOpen}
        onClose={() => {
          setIsHistoryDetailOpen(false);
          setSelectedHistoryEncounter(null);
        }}
        encounter={selectedHistoryEncounter}
        patientName={activePatient?.name || 'Paciente'}
        patientTaxId={activePatient?.tax_id}
        patientPhone={activePatient?.phone}
        doctorName={selectedHistoryEncounter?.metadata?.doctor_name || activeDoctor?.name || 'Ginecólogo/a Tratante'}
        doctorLicense={activeDoctor?.metadata?.license_number || activeDoctor?.metadata?.mpps}
        clinicName={currentTenant?.name || 'CENTRO GINECOLÓGICO & OBSTÉTRICO'}
      />

      <GinecoClinicalGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />
    </div>
  );
}
