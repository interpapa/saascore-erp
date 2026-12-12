'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Heart,
  HeartPulse,
  Activity,
  Search,
  UserPlus,
  Save,
  Send,
  Printer,
  FileText,
  Clock,
  Plus,
  X,
  FlaskConical,
  ShieldCheck,
  Calculator,
  Calendar,
  User,
  Image as ImageIcon,
  CreditCard,
  UserCheck,
  Sparkles,
  Stethoscope,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Pill,
} from 'lucide-react';
import { useERPStore } from '@/store/useERPStore';
import { useActionActor } from '@/hooks/useActionActor';
import { useTenantResolver } from '@/hooks/useTenantResolver';
import { useToast } from '@/components/core/ToastProvider';
import { Entity } from '@/lib/api/entities';
import { getEntitiesAction, createEntityAction, updateEntityAction, ActionActor } from '@/app/actions/entities';
import { getItemsAction } from '@/app/actions/items';
import { getAppointmentsAction, updateAppointmentMetadataAction } from '@/app/actions/appointments';
import {
  getCardioPatientRecordAction,
  saveCardioEncounterAction,
  saveCardioStudyRecordAction,
  sendCardioOrderToCashierAction,
  getPatientCardioWorkOrdersAction,
  updateCardioWorkOrderStepAction,
  CardioPatientProfile,
  CardioStudyRecord,
  PatientCardioWorkOrder,
} from '@/app/actions/cardiologia';
import {
  CardioProcedureDefinition,
  CARDIO_CIE10_CATALOG,
  CARDIO_PRESCRIPTION_TEMPLATES,
  CARDIO_FAMILY_ANTECEDENT_PRESETS,
  CARDIO_PERSONAL_ANTECEDENT_PRESETS,
  CARDIO_AUTOTEXT_PHYSICAL_PRESETS,
  mergeTenantCardioServices,
} from '@/lib/cardiologia/proceduresCatalog';
import { calculateBMI, calculateMAP } from '@/lib/medical/clinicalCalculators';
import { calculateBSA_Mosteller, calculateIdealBodyWeight_Devine } from '@/lib/medical/cardioCalculators';
import { VENEZUELA_STATES, getCitiesForState } from '@/lib/medical/venezuelaGeo';
import { isModuleActive } from '@/lib/core/kernel/moduleRegistry';
import { formatAppointmentTime, getLocalDateStringCaracas } from '@/lib/calendario/calendarDateUtils';
import { normalizePersonName, normalizePhoneLast10, normalizeTaxId } from '@/lib/core/patientIdentity';
import { UnifiedTimelineTab, UnifiedTimelineItem } from '@/components/clinica/UnifiedTimelineTab';
import { PatientMediaGalleryTab } from '@/components/clinica/PatientMediaGalleryTab';
import { PatientLinkConfirmModal, UnlinkedAppointmentContext } from '@/components/clinica/PatientLinkConfirmModal';
import { CardioEcgModal } from '@/components/cardiologia/CardioEcgModal';
import { CardioEchoModal } from '@/components/cardiologia/CardioEchoModal';
import { CardioDopplerModal } from '@/components/cardiologia/CardioDopplerModal';
import { CardioHolterMapaModal } from '@/components/cardiologia/CardioHolterMapaModal';
import { CardioPreopModal } from '@/components/cardiologia/CardioPreopModal';
import { CardioStressTestModal } from '@/components/cardiologia/CardioStressTestModal';
import { CardioLabPanelModal } from '@/components/cardiologia/CardioLabPanelModal';
import { CardioPrescriptionPrintModal } from '@/components/cardiologia/CardioPrescriptionPrintModal';
import { CardioEncounterDetailModal } from '@/components/cardiologia/CardioEncounterDetailModal';
import { CardioCalculatorsModal } from '@/components/cardiologia/CardioCalculatorsModal';
import { CardioDocumentsModal } from '@/components/cardiologia/CardioDocumentsModal';
import { CardioVitalsTrendChart } from '@/components/cardiologia/CardioVitalsTrendChart';
import { CardioVoiceScribeBar } from '@/components/cardiologia/CardioVoiceScribeBar';
import type { CardioScribeDraftResult } from '@/lib/ai/cardioScribeSchema';

interface SessionOrderItem {
  id: string;
  code: string;
  name: string;
  price: number;
  sessionsRequired: number;
  stages?: any[];
}

export default function CardiologiaPage() {
  const router = useRouter();
  const currentTenant = useTenantResolver();
  const session = useERPStore((s) => s.session);
  const actor = useActionActor();
  const { toast } = useToast();
  const [fromClients, setFromClients] = useState(false);
  const [showLastVisitDetail, setShowLastVisitDetail] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('from') === 'clientes') setFromClients(true);
    }
  }, []);

  const effectiveActor: ActionActor = useMemo(
    () =>
      actor || {
        email: session?.userEmail || 'cardiologia@rendorp.com',
        role: (session?.role as any) || 'owner',
        token: session?.token,
      },
    [actor, session?.userEmail, session?.role, session?.token]
  );

  const tenantId = currentTenant?.id || session?.tenantId || '';
  const tenantMeta = (currentTenant?.metadata as Record<string, any>) || {};
  const activeModulesList = (currentTenant?.active_modules && currentTenant.active_modules.length > 0 ? currentTenant.active_modules : tenantMeta?.active_modules) as string[] | undefined;
  const isCajaActive = isModuleActive(activeModulesList, 'caja');
  const exchangeRate = Number(tenantMeta.exchange_rate?.rate || tenantMeta.exchange_rate || 0);
  const isManagerRole = ['owner', 'manager', 'superadmin', 'admin'].includes(String(session?.role || '').toLowerCase());

  const [patients, setPatients] = useState<Entity[]>([]);
  const [doctors, setDoctors] = useState<Entity[]>([]);
  const [tenantItems, setTenantItems] = useState<any[]>([]);
  const [todayAppointments, setTodayAppointments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedPatient, setSelectedPatient] = useState<Entity | null>(null);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [patientSearch, setPatientSearch] = useState('');
  const [activeAppointmentId, setActiveAppointmentId] = useState<string | null>(null);
  const [pendingApptToLink, setPendingApptToLink] = useState<UnlinkedAppointmentContext | null>(null);

  // Flujo 4-Tabs vs Consulta Activa
  const [activePatientTab, setActivePatientTab] = useState<'historial' | 'ficha' | 'galeria' | 'ordenes'>('historial');
  const [fichaSubTab, setFichaSubTab] = useState<'paciente' | 'antecedentes' | 'metas' | 'medicacion' | 'curvas'>('paciente');
  const [isConsulting, setIsConsulting] = useState(false);

  // Expediente Cardiológico
  const [isLoadingRecord, setIsLoadingRecord] = useState(false);
  const [isSavingChart, setIsSavingChart] = useState(false);
  const [cardioProfile, setCardioProfile] = useState<CardioPatientProfile>({
    biologicalSex: 'M',
    bloodType: 'O+',
    allergies: 'Negadas',
    familiar: {},
  });
  const [encounters, setEncounters] = useState<any[]>([]);
  const [studies, setStudies] = useState<CardioStudyRecord[]>([]);
  const [vitalsHistory, setVitalsHistory] = useState<any[]>([]);
  const [workOrders, setWorkOrders] = useState<PatientCardioWorkOrder[]>([]);

  // Nuevo paciente
  const [isNewPatientModalOpen, setIsNewPatientModalOpen] = useState(false);
  const [isCreatingPatient, setIsCreatingPatient] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTaxId, setNewTaxId] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newBirthDate, setNewBirthDate] = useState('');
  const [newSex, setNewSex] = useState<'M' | 'F' | 'Otro'>('M');
  const [newAllergies, setNewAllergies] = useState('');

  // Consulta Activa
  const [encounterType, setEncounterType] = useState<'primera' | 'sucesiva' | 'preoperatorio' | 'urgencia_cv'>('primera');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [vitals, setVitals] = useState({
    systolic: 0,
    diastolic: 0,
    heartRate: 0,
    temperature: 0,
    spo2: 0,
    weightKg: 0,
    heightCm: 0,
  });
  const [nyhaClass, setNyhaClass] = useState('Clase I (Sin limitación física habitual)');
  const [cvRisk, setCvRisk] = useState('Bajo (<5%)');
  const [soapSubjective, setSoapSubjective] = useState('');
  const [soapObjective, setSoapObjective] = useState('');
  const [soapAssessment, setSoapAssessment] = useState('');
  const [soapCie10, setSoapCie10] = useState('');
  const [soapPlan, setSoapPlan] = useState('');
  const [cie10Search, setCie10Search] = useState('');
  const [rxMedications, setRxMedications] = useState('');
  const [rxInstructions, setRxInstructions] = useState('');
  const [rxLabOrders, setRxLabOrders] = useState<string[]>([]);
  const [newLabOrderText, setNewLabOrderText] = useState('');
  const [sessionOrderItems, setSessionOrderItems] = useState<SessionOrderItem[]>([]);
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
  const [isSavingAndDispatching, setIsSavingAndDispatching] = useState(false);

  // Modales Especializados
  const [isEcgOpen, setIsEcgOpen] = useState(false);
  const [isEchoOpen, setIsEchoOpen] = useState(false);
  const [isDopplerOpen, setIsDopplerOpen] = useState(false);
  const [isHolterOpen, setIsHolterOpen] = useState(false);
  const [isPreopOpen, setIsPreopOpen] = useState(false);
  const [isStressOpen, setIsStressOpen] = useState(false);
  const [isLabOpen, setIsLabOpen] = useState(false);
  const [isCalcOpen, setIsCalcOpen] = useState(false);
  const [isDocsOpen, setIsDocsOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [detailRecord, setDetailRecord] = useState<any | null>(null);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) || null,
    [doctors, selectedDoctorId]
  );

  // Cálculos Hemodinámicos Himego en Vivo
  const mapCalc = useMemo(() => calculateMAP(vitals.systolic, vitals.diastolic), [vitals.systolic, vitals.diastolic]);
  const bmiCalc = useMemo(() => calculateBMI(vitals.weightKg, vitals.heightCm), [vitals.weightKg, vitals.heightCm]);
  const bsaCalc = useMemo(() => calculateBSA_Mosteller(vitals.weightKg, vitals.heightCm), [vitals.weightKg, vitals.heightCm]);
  const ptiCalc = useMemo(
    () => calculateIdealBodyWeight_Devine(vitals.heightCm, cardioProfile.biologicalSex || 'M', vitals.weightKg),
    [vitals.heightCm, cardioProfile.biologicalSex, vitals.weightKg]
  );

  const patientAgeYears = useMemo(() => {
    const bd = cardioProfile.birthDate || (selectedPatient as any)?.metadata?.birth_date;
    if (!bd) return 55;
    const diff = Date.now() - new Date(bd).getTime();
    if (Number.isNaN(diff) || diff <= 0) return 55;
    return Math.max(1, Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000)));
  }, [cardioProfile.birthDate, selectedPatient]);

  const loadInitialData = useCallback(async () => {
    if (!tenantId) return;
    setIsLoading(true);
    try {
      const [patRes, empRes, itemsRes, apptRes] = await Promise.allSettled([
        getEntitiesAction(tenantId, 'customer', 1000, effectiveActor),
        getEntitiesAction(tenantId, 'employee', 100, effectiveActor),
        getItemsAction(tenantId, undefined, 200, effectiveActor),
        getAppointmentsAction(tenantId, undefined, effectiveActor),
      ]);

      if (patRes.status === 'fulfilled' && patRes.value?.success && Array.isArray(patRes.value.entities)) {
        const list = patRes.value.entities;
        setPatients(list);
        if (typeof window !== 'undefined') {
          const urlClientId = new URLSearchParams(window.location.search).get('client_id');
          if (urlClientId) {
            const matched = list.find((p) => p.id === urlClientId);
            if (matched) setSelectedPatient(matched);
          }
        }
      }

      let empList: Entity[] = [];
      if (empRes.status === 'fulfilled' && empRes.value?.success && Array.isArray(empRes.value.entities)) {
        empList = empRes.value.entities;
      } else {
        try {
          const rest = await fetch(`/api/employees?tenantId=${tenantId}&actorEmail=${encodeURIComponent(effectiveActor.email)}&limit=100`, { cache: 'no-store' });
          const j = await rest.json().catch(() => ({}));
          if (j.success && Array.isArray(j.employees)) empList = j.employees;
        } catch {}
      }

      if (empList.length > 0) {
        const cardioDocs = empList.filter((e: any) => {
          const m = e.metadata || {};
          const specs: string[] = Array.isArray(m.doctor_config?.allowed_specialties) ? m.doctor_config.allowed_specialties : [];
          return (
            m.doctor_config?.specialty === 'med_cardiologia' ||
            m.specialty === 'med_cardiologia' ||
            m.specialty === 'cardiologia' ||
            specs.includes('med_cardiologia') ||
            m.module === 'cardiologia' ||
            (Array.isArray(m.modules) && m.modules.includes('cardiologia')) ||
            m.is_doctor ||
            m.doctor_config?.is_active
          );
        });
        const finalDocs = cardioDocs.length > 0 ? cardioDocs : empList;
        setDoctors(finalDocs);
        setSelectedDoctorId((prev) => {
          if (prev && finalDocs.some((d) => d.id === prev)) return prev;
          const byEmail = finalDocs.find(
            (d: any) => d.email && session?.userEmail && d.email.toLowerCase() === session.userEmail.toLowerCase()
          );
          return byEmail?.id || finalDocs[0].id;
        });
      }

      if (itemsRes.status === 'fulfilled' && itemsRes.value?.success && Array.isArray(itemsRes.value.items)) {
        setTenantItems(itemsRes.value.items);
      }

      if (apptRes.status === 'fulfilled' && apptRes.value?.success && Array.isArray(apptRes.value.appointments)) {
        const todayCaracas = getLocalDateStringCaracas();
        setTodayAppointments(
          apptRes.value.appointments.filter((a: any) => {
            if (!a.start_time || a.status === 'cancelled' || a.metadata?.is_block) return false;
            const d = new Date(a.start_time).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
            return d === todayCaracas;
          })
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [tenantId, effectiveActor, session?.userEmail]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const loadPatientRecord = useCallback(
    async (patId: string) => {
      if (!tenantId || !patId) return;
      setIsLoadingRecord(true);
      try {
        const [recRes, ordRes] = await Promise.all([
          getCardioPatientRecordAction(patId, tenantId, effectiveActor),
          getPatientCardioWorkOrdersAction(patId, tenantId, effectiveActor),
        ]);
        if (recRes.success) {
          if (recRes.profile) {
            setCardioProfile((prev) => ({ ...prev, ...recRes.profile }));
            if (recRes.profile.nyhaClass) setNyhaClass(recRes.profile.nyhaClass);
            if (recRes.profile.cvRiskCategory) setCvRisk(recRes.profile.cvRiskCategory);
          }
          setEncounters(recRes.encounters || []);
          setStudies(recRes.studies || []);
          setVitalsHistory(recRes.vitalsHistory || []);
        }
        if (ordRes.success && ordRes.workOrders) {
          setWorkOrders(ordRes.workOrders);
        }
      } finally {
        setIsLoadingRecord(false);
      }
    },
    [tenantId, effectiveActor]
  );

  const resetConsultationDraft = useCallback(() => {
    setChiefComplaint('');
    setVitals({ systolic: 0, diastolic: 0, heartRate: 0, temperature: 0, spo2: 0, weightKg: 0, heightCm: 0 });
    setSoapSubjective('');
    setSoapObjective('');
    setSoapAssessment('');
    setSoapCie10('');
    setSoapPlan('');
    setRxMedications('');
    setRxInstructions('');
    setRxLabOrders([]);
    setSessionOrderItems([]);
  }, []);

  useEffect(() => {
    if (selectedPatient?.id) {
      resetConsultationDraft();
      loadPatientRecord(selectedPatient.id);
    } else {
      setEncounters([]);
      setStudies([]);
      setWorkOrders([]);
      setIsConsulting(false);
    }
  }, [selectedPatient?.id, loadPatientRecord, resetConsultationDraft]);

  // Catálogo filtrado por matriz de procedimientos permitidos del médico activo
  const catalogProcedures: CardioProcedureDefinition[] = useMemo(() => {
    const docCfg = (selectedDoctor as any)?.metadata?.doctor_config || {};
    const list = mergeTenantCardioServices(tenantItems, {
      allowed_procedure_codes: Array.isArray(docCfg.allowed_procedure_codes) ? docCfg.allowed_procedure_codes : undefined,
      custom_procedure_prices: docCfg.custom_procedure_prices,
    });
    return list.map((p) => ({
      ...p,
      defaultPriceUSD: customPrices[p.id] !== undefined ? customPrices[p.id] : p.defaultPriceUSD,
    }));
  }, [tenantItems, selectedDoctor, customPrices]);

  // Pacientes filtrados (respetando visibilidad del médico si no es gerencia)
  const filteredPatients = useMemo(() => {
    const docCfg = (selectedDoctor as any)?.metadata?.doctor_config || {};
    const restrict = !isManagerRole && docCfg.patient_scope === 'assigned_only' && selectedDoctor?.id;
    const base = restrict
      ? patients.filter((p: any) => {
          const prof = p.metadata?.medical_profile || {};
          if (prof.primary_doctor_id === selectedDoctor?.id || prof.last_attended_by_id === selectedDoctor?.id) return true;
          const cardEnc = Array.isArray(p.metadata?.cardio_encounters) ? p.metadata.cardio_encounters : [];
          return cardEnc.some((e: any) => e?.doctorId === selectedDoctor?.id);
        })
      : patients;

    const q = patientSearch.trim().toLowerCase();
    if (!q) return base.slice(0, 30);
    return base
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.tax_id || '').toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [patients, patientSearch, isManagerRole, selectedDoctor]);

  // Línea de tiempo unificada (Cardiología + Estudios + Clínica General)
  const unifiedTimelineItems: UnifiedTimelineItem[] = useMemo(() => {
    const encItems: UnifiedTimelineItem[] = (encounters || []).map((e: any) => {
      const vParts: string[] = [];
      if (e.vitals?.bloodPressure) vParts.push(`PA: ${e.vitals.bloodPressure}`);
      if (e.vitals?.heartRate) vParts.push(`FC: ${e.vitals.heartRate} lpm`);
      if (e.vitals?.bsaMosteller) vParts.push(`SC: ${e.vitals.bsaMosteller} m²`);
      return {
        id: e.id,
        dateIso: e.createdAt || new Date().toISOString(),
        category: 'encounter',
        categoryLabel: e.encounterType === 'preoperatorio' ? 'Preoperatorio' : e.encounterType === 'sucesiva' ? 'Control Sucesivo' : 'Consulta Cardio',
        specialtyId: 'med_cardiologia',
        specialtyLabel: 'Cardiología',
        title: e.chiefComplaint || 'Consulta Cardiológica',
        doctorName: e.doctorName,
        summary: e.soap?.subjective || e.soap?.objective || e.soap?.plan || '',
        diagnosis: e.soap?.assessment || '',
        cie10Code: e.soap?.cie10Code || '',
        vitalsSummary: vParts.join(' · '),
        soap: e.soap,
        prescription: e.prescription,
        procedures: e.selectedProcedures,
        raw: e,
      };
    });

    const studyItems: UnifiedTimelineItem[] = (studies || []).map((s) => ({
      id: s.id,
      dateIso: s.createdAt,
      category: s.studyType === 'lab' ? 'lab' : 'ultrasound',
      categoryLabel: s.studyLabel,
      specialtyId: 'med_cardiologia',
      specialtyLabel: 'Estudio CV',
      title: s.title,
      doctorName: s.doctorName,
      summary: s.conclusion,
      raw: s,
    }));

    const pMeta = ((selectedPatient as any)?.metadata || {}) as Record<string, any>;
    const clinItems: UnifiedTimelineItem[] = (Array.isArray(pMeta.clinical_encounters) ? pMeta.clinical_encounters : [])
      .filter((c: any) => c?.id && c.specialtyId !== 'med_cardiologia' && !encItems.some((e) => e.id === c.id))
      .map((c: any) => ({
        id: c.id,
        dateIso: c.createdAt || new Date().toISOString(),
        category: 'encounter',
        categoryLabel: 'Clínica Médica',
        specialtyId: c.specialtyId,
        specialtyLabel: String(c.specialtyId || 'Clínica').replace('med_', ''),
        title: c.chiefComplaint || 'Consulta Externa',
        doctorName: c.doctorName,
        summary: c.soap?.subjective || c.soap?.objective || '',
        diagnosis: c.soap?.assessment || '',
        cie10Code: c.soap?.cie10Code || '',
        soap: c.soap,
        prescription: c.prescription,
        raw: c,
      }));

    return [...encItems, ...studyItems, ...clinItems].sort(
      (a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime()
    );
  }, [encounters, studies, selectedPatient]);

  const handleSavePermanentChart = async () => {
    if (!selectedPatient) return;
    setIsSavingChart(true);
    try {
      const meta = ((selectedPatient as any).metadata || {}) as Record<string, any>;
      const res = await updateEntityAction(
        selectedPatient.id,
        {
          metadata: {
            ...meta,
            cardio_profile: { ...cardioProfile, updatedAt: new Date().toISOString() },
            medical_profile: {
              ...(meta.medical_profile || {}),
              birthDate: cardioProfile.birthDate || meta.medical_profile?.birthDate,
              biologicalSex: cardioProfile.biologicalSex || meta.medical_profile?.biologicalSex,
              allergies: cardioProfile.allergies || meta.medical_profile?.allergies,
              bloodType: cardioProfile.bloodType || meta.medical_profile?.bloodType,
              chronicConditions: cardioProfile.personalHistory || meta.medical_profile?.chronicConditions,
              currentMedications: cardioProfile.chronicMedications || meta.medical_profile?.currentMedications,
            },
          },
        },
        tenantId,
        effectiveActor
      );
      if (res.success) {
        toast({ title: 'Ficha Cardiovascular guardada', variant: 'success' });
      } else {
        toast({ title: 'Error', description: res.error, variant: 'error' });
      }
    } finally {
      setIsSavingChart(false);
    }
  };

  const handleCreateNewPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !tenantId) return;
    const dup = patients.find(
      (p) =>
        (newTaxId.trim() && normalizeTaxId(p.tax_id) === normalizeTaxId(newTaxId)) ||
        (newPhone.trim() && normalizePhoneLast10(p.phone) === normalizePhoneLast10(newPhone)) ||
        normalizePersonName(p.name) === normalizePersonName(newName)
    );
    if (dup) {
      toast({
        title: 'Paciente ya registrado',
        description: `Se abrió el expediente existente de ${dup.name}.`,
        variant: 'info',
      });
      setSelectedPatient(dup);
      setIsNewPatientModalOpen(false);
      return;
    }

    setIsCreatingPatient(true);
    try {
      const res = await createEntityAction(
        {
          type: 'customer',
          name: newName.trim(),
          tax_id: newTaxId.trim() || null,
          phone: newPhone.trim() || null,
          metadata: {
            cardio_profile: {
              birthDate: newBirthDate || undefined,
              biologicalSex: newSex,
              allergies: newAllergies.trim() || 'Negadas',
              bloodType: 'O+',
              admissionDate: new Date().toISOString().slice(0, 10),
            },
            medical_profile: {
              birthDate: newBirthDate || undefined,
              biologicalSex: newSex,
              allergies: newAllergies.trim() || 'Negadas',
              bloodType: 'O+',
              primary_doctor_id: selectedDoctor?.id,
              primary_doctor_name: selectedDoctor?.name,
            },
          },
        },
        tenantId,
        effectiveActor
      );
      if (res.success && res.entity) {
        setPatients((prev) => [res.entity!, ...prev]);
        setSelectedPatient(res.entity);
        setIsNewPatientModalOpen(false);
        setNewName('');
        setNewTaxId('');
        setNewPhone('');
        setNewAllergies('');
      }
    } finally {
      setIsCreatingPatient(false);
    }
  };

  const handleSaveEncounterAndPOS = async (sendToPos: boolean) => {
    if (!selectedPatient) return;
    if (sendToPos && sessionOrderItems.length === 0) {
      toast({ title: 'Orden vacía', description: 'Agrega al menos un procedimiento para enviar a Caja POS.', variant: 'warning' });
      return;
    }
    setIsSavingAndDispatching(true);
    try {
      const docName = selectedDoctor?.name || effectiveActor.email;
      const docMeta = ((selectedDoctor as any)?.metadata || {}) as Record<string, any>;
      const docLicense = docMeta.doctor_config?.license_number || docMeta.license_number || '';
      const docComm = Number(docMeta.doctor_config?.commission_percent ?? docMeta.commission_percent ?? 50);

      const saveRes = await saveCardioEncounterAction(
        tenantId,
        {
          patientId: selectedPatient.id,
          appointmentId: activeAppointmentId || undefined,
          doctorId: selectedDoctor?.id,
          doctorName: docName,
          doctorLicense: docLicense,
          doctorCommissionPercent: docComm,
          encounterType,
          chiefComplaint: chiefComplaint.trim() || 'Consulta Cardiológica',
          vitals: {
            systolic: vitals.systolic || undefined,
            diastolic: vitals.diastolic || undefined,
            map: mapCalc.map || undefined,
            heartRate: vitals.heartRate || undefined,
            temperature: vitals.temperature || undefined,
            spo2: vitals.spo2 || undefined,
            weightKg: vitals.weightKg || undefined,
            heightCm: vitals.heightCm || undefined,
            bmi: bmiCalc.bmi || undefined,
            bsaMosteller: bsaCalc.bsaM2 || undefined,
            idealWeightDevine: ptiCalc.idealWeightKg || undefined,
          },
          profileUpdates: cardioProfile,
          nyhaClass,
          cvRiskCategory: cvRisk,
          soap: {
            subjective: soapSubjective,
            objective: soapObjective,
            assessment: soapAssessment,
            cie10Code: soapCie10,
            plan: soapPlan,
          },
          prescription: {
            medications: rxMedications,
            instructions: rxInstructions,
            labOrders: rxLabOrders,
          },
          selectedProcedures: sessionOrderItems,
        },
        effectiveActor
      );

      if (!saveRes.success) {
        toast({ title: 'Error al guardar', description: saveRes.error, variant: 'error' });
        return;
      }

      if (saveRes.encounters) setEncounters(saveRes.encounters);
      if (saveRes.vitalsHistory) setVitalsHistory(saveRes.vitalsHistory);

      if (sendToPos && sessionOrderItems.length > 0) {
        const posRes = await sendCardioOrderToCashierAction(
          tenantId,
          selectedPatient.id,
          selectedPatient.name,
          sessionOrderItems,
          effectiveActor,
          { doctorId: selectedDoctor?.id, doctorName: docName, doctorCommissionPercent: docComm },
          activeAppointmentId || undefined
        );
        if (posRes.success) {
          toast({
            title: 'Consulta guardada y enviada a Caja POS',
            description: `Orden ${posRes.documentNumber} despachada correctamente.`,
            variant: 'success',
          });
        }
      } else {
        toast({ title: 'Historia cardiológica guardada', variant: 'success' });
      }

      if (activeAppointmentId) {
        setTodayAppointments((prev) => prev.map((a) => (a.id === activeAppointmentId ? { ...a, status: 'completed' } : a)));
      }
      loadPatientRecord(selectedPatient.id);
      setIsConsulting(false);
    } finally {
      setIsSavingAndDispatching(false);
    }
  };

  const handleSaveStudyFromModal = async (payload: {
    studyType: any;
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  }) => {
    if (!selectedPatient) return;
    const res = await saveCardioStudyRecordAction(
      tenantId,
      {
        patientId: selectedPatient.id,
        doctorId: selectedDoctor?.id,
        doctorName: selectedDoctor?.name || effectiveActor.email,
        ...payload,
      },
      effectiveActor
    );
    if (res.success) {
      if (res.studies) setStudies(res.studies);
      toast({ title: `${payload.studyLabel} guardado`, variant: 'success' });
    } else {
      toast({ title: 'Error guardando estudio', description: res.error, variant: 'error' });
    }
  };

  const handleApplyAiDraft = (draft: CardioScribeDraftResult) => {
    setEncounterType(draft.encounterType);
    if (draft.chiefComplaint) setChiefComplaint(draft.chiefComplaint);
    setVitals((v) => ({
      ...v,
      systolic: draft.vitals.systolic ?? v.systolic,
      diastolic: draft.vitals.diastolic ?? v.diastolic,
      heartRate: draft.vitals.heartRate ?? v.heartRate,
      weightKg: draft.vitals.weightKg ?? v.weightKg,
      heightCm: draft.vitals.heightCm ?? v.heightCm,
      spo2: draft.vitals.spo2 ?? v.spo2,
    }));
    setSoapSubjective(draft.soap.subjective);
    setSoapObjective(draft.soap.objective);
    setSoapAssessment(draft.soap.assessment);
    setSoapPlan(draft.soap.plan);
    if (draft.matchedCie10) setSoapCie10(draft.matchedCie10.code);
    if (draft.prescription.medications) setRxMedications(draft.prescription.medications);
    if (draft.prescription.instructions) setRxInstructions(draft.prescription.instructions);
    if (draft.prescription.labOrders?.length) setRxLabOrders(draft.prescription.labOrders);
    if (draft.matchedProcedures?.length) {
      setSessionOrderItems((prev) => {
        const next = [...prev];
        for (const p of draft.matchedProcedures) {
          if (!next.some((x) => x.code === p.code)) {
            next.push({ id: p.id, code: p.code, name: p.name, price: p.price, sessionsRequired: 1 });
          }
        }
        return next;
      });
    }
    toast({ title: 'Borrador IA aplicado', description: 'Revisa los campos clínicos antes de guardar.', variant: 'success' });
  };

  const handleAttendAppointment = (appt: any) => {
    const directId = appt.client_id || appt.entity_id;
    const found = directId ? patients.find((p) => p.id === directId) : null;
    if (found) {
      setSelectedPatient(found);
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
      metadata: {
        ...(appt.metadata || {}),
        client_tax_id: appt.metadata?.client_tax_id || appt.client_tax_id,
      },
    });
  };

  const handleConfirmLinkAndAttend = async (patientId: string) => {
    const found = patients.find((p) => p.id === patientId);
    if (!found || !pendingApptToLink) return;
    await updateAppointmentMetadataAction(
      pendingApptToLink.id,
      { client_id: found.id, entity_id: found.id, client_name: found.name },
      tenantId,
      effectiveActor
    ).catch(() => {});
    setTodayAppointments((prev) =>
      prev.map((a) => (a.id === pendingApptToLink.id ? { ...a, client_id: found.id, client_name: found.name } : a))
    );
    setSelectedPatient(found);
    setActiveAppointmentId(pendingApptToLink.id);
    setIsConsulting(true);
    setPendingApptToLink(null);
  };

  const handleCreateAndLinkAttend = async (initialData: { name: string; phone?: string; tax_id?: string }) => {
    if (!pendingApptToLink) return;
    const res = await createEntityAction(
      {
        type: 'customer',
        name: initialData.name,
        phone: initialData.phone || null,
        tax_id: initialData.tax_id || null,
        metadata: {
          cardio_profile: { biologicalSex: 'M', bloodType: 'O+', allergies: 'Negadas', admissionDate: new Date().toISOString().slice(0, 10) },
          medical_profile: { bloodType: 'O+', allergies: 'Negadas', primary_doctor_id: selectedDoctor?.id, primary_doctor_name: selectedDoctor?.name },
        },
      },
      tenantId,
      effectiveActor
    );
    if (res.success && res.entity) {
      setPatients((prev) => [res.entity!, ...prev.filter((p) => p.id !== res.entity!.id)]);
      await updateAppointmentMetadataAction(
        pendingApptToLink.id,
        { client_id: res.entity.id, entity_id: res.entity.id, client_name: res.entity.name },
        tenantId,
        effectiveActor
      ).catch(() => {});
      setSelectedPatient(res.entity);
      setActiveAppointmentId(pendingApptToLink.id);
      setIsConsulting(true);
      setPendingApptToLink(null);
    }
  };

  const filteredCie10 = useMemo(() => {
    const q = cie10Search.trim().toLowerCase();
    if (!q) return CARDIO_CIE10_CATALOG;
    return CARDIO_CIE10_CATALOG.filter((c) => c.code.toLowerCase().includes(q) || c.description.toLowerCase().includes(q));
  }, [cie10Search]);

  const activeDocMeta = ((selectedDoctor as any)?.metadata || {}) as Record<string, any>;
  const doctorLicense = activeDocMeta.doctor_config?.license_number || activeDocMeta.license_number || '';
  const totalOrderUSD = useMemo(() => sessionOrderItems.reduce((s, it) => s + Number(it.price || 0), 0), [sessionOrderItems]);

  return (
    <div className="min-h-screen bg-background text-foreground p-3 sm:p-6 space-y-5 pb-24 sm:pb-8">
      {!selectedPatient ? (
        /* COCKPIT INICIAL CARDIOLOGÍA */
        <div className="max-w-6xl mx-auto space-y-5">
          <div className="rounded-3xl border border-rose-500/20 bg-gradient-to-br from-rose-500/10 via-card to-red-500/5 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-600 to-red-700 text-white flex items-center justify-center shadow-md shrink-0">
                <HeartPulse className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2">
                  Cardiología & Estudio Vascular
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600">
                    Base Himego
                  </span>
                </h1>
                <p className="text-xs text-muted-foreground">
                  ECG 12D, Ecocardiograma, Eco-Doppler Vascular/Carotídeo, Holter/MAPA 24h y Preoperatorio Lee/Goldman.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/clinica"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-background text-xs font-bold hover:border-sky-500"
              >
                <Stethoscope className="w-3.5 h-3.5 text-sky-500" /> Torre de Control
              </Link>
              <button
                type="button"
                onClick={() => setIsNewPatientModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm btn-haptic"
              >
                <UserPlus className="w-4 h-4" /> Nuevo Paciente
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Buscador de Pacientes con Badges Cardiovasculares */}
            <div className="lg:col-span-7 rounded-3xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Search className="w-4 h-4 text-rose-500" /> Directorio Cardiovascular ({filteredPatients.length})
                </h2>
                {doctors.length > 0 && (
                  <select
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                    className="text-xs font-bold px-2.5 py-1 rounded-xl border border-border bg-background max-w-[200px]"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>Dr(a). {d.name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Buscar paciente por nombre, cédula o teléfono..."
                  className="w-full pl-10 pr-4 py-3 text-sm font-semibold bg-background border border-border rounded-xl focus:outline-none focus:border-rose-500"
                />
              </div>

              {isLoading ? (
                <div className="py-10 text-center text-xs text-muted-foreground">Cargando pacientes...</div>
              ) : filteredPatients.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted-foreground space-y-2">
                  <p>No se encontraron pacientes en tu vista cardiológica.</p>
                  <button type="button" onClick={() => setIsNewPatientModalOpen(true)} className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold">
                    + Registrar Paciente
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[430px] overflow-y-auto pr-1">
                  {filteredPatients.map((p: any) => {
                    const cp = p.metadata?.cardio_profile || {};
                    const mp = p.metadata?.medical_profile || {};
                    const lastVital = Array.isArray(p.metadata?.vitals_history) ? p.metadata.vitals_history[0] : null;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedPatient(p);
                          setIsConsulting(false);
                          setActivePatientTab('historial');
                        }}
                        className="text-left p-3.5 rounded-2xl border border-border bg-background hover:border-rose-500/50 hover:bg-rose-500/5 transition-all group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-xs group-hover:text-rose-600 truncate">{p.name}</span>
                          {cp.lastFevi && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 shrink-0">
                              FEVI {cp.lastFevi}%
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono mt-0.5 truncate">
                          C.I: {p.tax_id || 'S/C'} {p.phone ? `· ${p.phone}` : ''}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {lastVital?.systolicBP && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted">
                              PA {lastVital.systolicBP}/{lastVital.diastolicBP}
                            </span>
                          )}
                          {cp.atrialFibrillation && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600">FA</span>
                          )}
                          {mp.primary_doctor_name && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-600 truncate max-w-[140px]">
                              {mp.primary_doctor_name}
                            </span>
                          )}
                        </div>
                        <div className="mt-2 text-[11px] font-bold text-rose-600 flex items-center justify-between">
                          <span>Abrir Expediente</span>
                          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Agenda Cardiológica del Día */}
            <div className="lg:col-span-5 rounded-3xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-rose-500" /> Agenda Cardiológica de Hoy
                </h2>
                <span className="text-xs font-bold text-muted-foreground">{todayAppointments.length} cita(s)</span>
              </div>

              {todayAppointments.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground border border-dashed border-border rounded-2xl">
                  No hay citas agendadas para hoy.
                </div>
              ) : (
                <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
                  {todayAppointments.map((appt) => (
                    <div key={appt.id} className="p-3 rounded-2xl border border-border bg-background flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-lg bg-rose-500/10 text-rose-600 text-[10px] font-black font-mono">
                            {appt.start_time ? formatAppointmentTime(appt.start_time) : 'Hoy'}
                          </span>
                          {appt.status === 'completed' && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[10px] font-bold">Atendido</span>
                          )}
                        </div>
                        <p className="text-xs font-black truncate mt-1">{appt.client_name || appt.metadata?.client_name || appt.title}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {appt.service_name || appt.metadata?.service_name || 'Consulta Cardiológica'}
                          {appt.employee_name ? ` · ${appt.employee_name}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAttendAppointment(appt)}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shrink-0 btn-haptic"
                      >
                        Atender →
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* EXPEDIENTE DEL PACIENTE SELECCIONADO */
        <div className="max-w-7xl mx-auto space-y-5">
          {/* Barra de Ubicación y Regreso */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-border bg-card text-xs">
            <div className="flex items-center gap-1.5 flex-wrap font-bold text-muted-foreground">
              {fromClients && (
                <button
                  type="button"
                  onClick={() => router.push('/clientes')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-background hover:text-foreground border border-border mr-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Clientes
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedPatient(null);
                  setIsConsulting(false);
                }}
                className="hover:text-rose-600 transition-colors"
              >
                Cardiología
              </button>
              <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              <button
                type="button"
                onClick={() => setIsConsulting(false)}
                className="text-foreground hover:text-rose-600 transition-colors"
              >
                {selectedPatient.name}
              </button>
              <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              <span className="text-rose-600 font-black">
                {isConsulting ? 'Consulta Activa' : 'Expediente'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (isConsulting) {
                  setIsConsulting(false);
                } else if (fromClients) {
                  router.push('/clientes');
                } else {
                  setSelectedPatient(null);
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-background hover:bg-rose-500/10 hover:text-rose-600 font-bold border border-border"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isConsulting ? 'Volver al Expediente' : fromClients ? 'Volver a Clientes' : 'Volver a Directorio'}</span>
            </button>
          </div>

          {/* Cabecera del Paciente */}
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-600 to-red-700 text-white flex items-center justify-center shrink-0">
                <HeartPulse className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg font-black">{selectedPatient.name}</h1>
                  <span className="text-xs font-mono text-muted-foreground">
                    {selectedPatient.tax_id || 'S/C'} · {patientAgeYears} años
                  </span>
                  {cardioProfile.lastFevi && (
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600">
                      FEVI {cardioProfile.lastFevi}%
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Alergias: <strong className={cardioProfile.allergies && cardioProfile.allergies !== 'Negadas' ? 'text-rose-600' : ''}>{cardioProfile.allergies || 'Negadas'}</strong> · Grupo: <strong>{cardioProfile.bloodType || 'O+'}</strong>
                  {(selectedPatient as any).metadata?.medical_profile?.primary_doctor_name && ` · Titular: ${(selectedPatient as any).metadata.medical_profile.primary_doctor_name}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isConsulting ? (
                <button
                  type="button"
                  onClick={() => {
                    resetConsultationDraft();
                    setIsConsulting(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm btn-haptic"
                >
                  <Plus className="w-4 h-4" /> + Nueva Consulta de Hoy
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsConsulting(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-background text-xs font-bold"
                >
                  ← Ver Expediente (4 Tabs)
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-border text-xs font-bold"
              >
                <X className="w-3.5 h-3.5" /> Cambiar Paciente
              </button>
              {doctors.length > 0 && (
                <div className="flex items-center gap-1.5 bg-background border border-border rounded-xl px-2.5 py-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-rose-500" />
                  <select
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                    className="text-xs font-bold bg-transparent focus:outline-none"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>Dr(a). {d.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {!isConsulting ? (
            /* 4 PESTAÑAS DEL EXPEDIENTE UNIFICADO */
            <div className="space-y-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {[
                  { id: 'historial' as const, label: `Consultas e Historial (${unifiedTimelineItems.length})`, icon: Clock },
                  { id: 'ficha' as const, label: 'Ficha Permanente Cardiovascular (5 Pestañas)', icon: User },
                  { id: 'galeria' as const, label: 'Imágenes y Estudios', icon: ImageIcon },
                  { id: 'ordenes' as const, label: `Órdenes Kanban y POS (${workOrders.length})`, icon: CreditCard },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activePatientTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActivePatientTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl text-xs font-black border shrink-0 transition-all btn-haptic ${
                        active ? 'bg-rose-600 text-white border-rose-600 shadow-sm' : 'bg-card border-border text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {activePatientTab === 'historial' && (
                <UnifiedTimelineTab
                  items={unifiedTimelineItems}
                  patientName={selectedPatient.name}
                  patientTaxId={selectedPatient.tax_id}
                  patientPhone={selectedPatient.phone}
                  clinicName={currentTenant?.name || 'Cardiología'}
                  isLoading={isLoadingRecord}
                  accentColor="pink"
                  onInspectCustomItem={(item: UnifiedTimelineItem) => {
                    if (item.raw) {
                      setDetailRecord(item.raw);
                      return true;
                    }
                    return false;
                  }}
                  onStartNewConsultation={() => {
                    resetConsultationDraft();
                    setIsConsulting(true);
                  }}
                  onDuplicatePrescription={(rx) => {
                    setRxMedications(rx.medications);
                    setRxInstructions(rx.instructions);
                    setIsConsulting(true);
                  }}
                />
              )}

              {activePatientTab === 'ficha' && (
                <div className="rounded-3xl border border-border bg-card p-5 shadow-sm space-y-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'paciente' as const, label: '1. Paciente & Familiar' },
                        { id: 'antecedentes' as const, label: '2. Antecedentes F/P' },
                        { id: 'metas' as const, label: '3. Estratificación & Metas' },
                        { id: 'medicacion' as const, label: '4. Medicación Crónica' },
                        { id: 'curvas' as const, label: '5. Curvas PA / FC' },
                      ].map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setFichaSubTab(st.id)}
                          className={`px-3 py-1.5 rounded-xl font-bold border ${
                            fichaSubTab === st.id ? 'bg-rose-600 text-white border-rose-600' : 'bg-background border-border text-muted-foreground'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={isSavingChart}
                      onClick={handleSavePermanentChart}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white font-black disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" /> {isSavingChart ? 'Guardando...' : 'Guardar Ficha'}
                    </button>
                  </div>

                  {fichaSubTab === 'paciente' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div className="space-y-3">
                        <h4 className="font-black text-rose-600 uppercase text-[11px]">Datos Demográficos (Himego)</h4>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div><label className="block text-[10px] font-bold text-muted-foreground mb-1">N° Historia</label><input type="text" value={cardioProfile.historyNumber || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, historyNumber: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                          <div><label className="block text-[10px] font-bold text-muted-foreground mb-1">Fecha Nacimiento</label><input type="date" value={cardioProfile.birthDate || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, birthDate: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                          <div><label className="block text-[10px] font-bold text-muted-foreground mb-1">Sexo</label><select value={cardioProfile.biologicalSex || 'M'} onChange={(e) => setCardioProfile({ ...cardioProfile, biologicalSex: e.target.value as any })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background"><option value="M">Masculino</option><option value="F">Femenino</option></select></div>
                          <div><label className="block text-[10px] font-bold text-muted-foreground mb-1">Grupo Sanguíneo</label><input type="text" value={cardioProfile.bloodType || 'O+'} onChange={(e) => setCardioProfile({ ...cardioProfile, bloodType: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                          <div>
                            <label className="block text-[10px] font-bold text-muted-foreground mb-1">Estado</label>
                            <select value={cardioProfile.state || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, state: e.target.value, city: '' })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background">
                              <option value="">Seleccionar</option>
                              {VENEZUELA_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-muted-foreground mb-1">Ciudad</label>
                            <select value={cardioProfile.city || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, city: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background">
                              <option value="">Seleccionar</option>
                              {getCitiesForState(cardioProfile.state || '').map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </div>
                          <div><label className="block text-[10px] font-bold text-muted-foreground mb-1">Ocupación</label><input type="text" value={cardioProfile.occupation || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, occupation: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                          <div><label className="block text-[10px] font-bold text-muted-foreground mb-1">Referido por</label><input type="text" value={cardioProfile.referredBy || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, referredBy: e.target.value })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <h4 className="font-black text-rose-600 uppercase text-[11px]">Familiar Responsable / Acompañante</h4>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="col-span-2"><label className="block text-[10px] font-bold text-muted-foreground mb-1">Nombre del Familiar</label><input type="text" value={cardioProfile.familiar?.name || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, familiar: { ...(cardioProfile.familiar || {}), name: e.target.value } })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                          <div><label className="block text-[10px] font-bold text-muted-foreground mb-1">Parentesco</label><input type="text" value={cardioProfile.familiar?.relationship || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, familiar: { ...(cardioProfile.familiar || {}), relationship: e.target.value } })} placeholder="Esposo(a), Hijo(a)" className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                          <div><label className="block text-[10px] font-bold text-muted-foreground mb-1">Teléfono</label><input type="text" value={cardioProfile.familiar?.phone || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, familiar: { ...(cardioProfile.familiar || {}), phone: e.target.value } })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                          <div className="col-span-2"><label className="block text-[10px] font-bold text-muted-foreground mb-1">Observaciones</label><textarea rows={2} value={cardioProfile.familiar?.notes || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, familiar: { ...(cardioProfile.familiar || {}), notes: e.target.value } })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background" /></div>
                        </div>
                      </div>
                    </div>
                  )}

                  {fichaSubTab === 'antecedentes' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div className="space-y-2.5">
                        <label className="block font-black text-rose-600 uppercase text-[11px]">Antecedentes Familiares Cardiovasculares</label>
                        <div className="flex flex-wrap gap-1.5">
                          {CARDIO_FAMILY_ANTECEDENT_PRESETS.map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setCardioProfile({ ...cardioProfile, familyHistory: [cardioProfile.familyHistory, p].filter(Boolean).join('\n• ') })}
                              className="px-2 py-1 rounded-lg border border-border bg-background text-[10px] font-bold hover:border-rose-500"
                            >
                              + {p}
                            </button>
                          ))}
                        </div>
                        <textarea rows={4} value={cardioProfile.familyHistory || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, familyHistory: e.target.value })} className="w-full p-3 rounded-xl border border-border bg-background" />
                      </div>

                      <div className="space-y-2.5">
                        <label className="block font-black text-rose-600 uppercase text-[11px]">Antecedentes & Hábitos Personales</label>
                        <div className="flex flex-wrap gap-1.5">
                          {CARDIO_PERSONAL_ANTECEDENT_PRESETS.map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setCardioProfile({ ...cardioProfile, personalHistory: [cardioProfile.personalHistory, p].filter(Boolean).join('\n• ') })}
                              className="px-2 py-1 rounded-lg border border-border bg-background text-[10px] font-bold hover:border-rose-500"
                            >
                              + {p}
                            </button>
                          ))}
                        </div>
                        <textarea rows={3} value={cardioProfile.personalHistory || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, personalHistory: e.target.value })} className="w-full p-3 rounded-xl border border-border bg-background" />
                        <div className="flex flex-wrap gap-3 pt-1">
                          <label className="flex items-center gap-1.5 font-bold"><input type="checkbox" checked={Boolean(cardioProfile.atrialFibrillation)} onChange={(e) => setCardioProfile({ ...cardioProfile, atrialFibrillation: e.target.checked })} /> Fibrilación Auricular</label>
                          <label className="flex items-center gap-1.5 font-bold"><input type="checkbox" checked={Boolean(cardioProfile.priorMI)} onChange={(e) => setCardioProfile({ ...cardioProfile, priorMI: e.target.checked })} /> IAM previo</label>
                          <label className="flex items-center gap-1.5 font-bold"><input type="checkbox" checked={Boolean(cardioProfile.heartFailure)} onChange={(e) => setCardioProfile({ ...cardioProfile, heartFailure: e.target.checked })} /> Insuf. Cardíaca</label>
                        </div>
                      </div>
                    </div>
                  )}

                  {fichaSubTab === 'metas' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block font-bold text-muted-foreground mb-1">Meta de Presión Arterial</label>
                        <input type="text" value={cardioProfile.targetBP || '<130/80 mmHg'} onChange={(e) => setCardioProfile({ ...cardioProfile, targetBP: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
                      </div>
                      <div>
                        <label className="block font-bold text-muted-foreground mb-1">Meta Colesterol LDL</label>
                        <input type="text" value={cardioProfile.targetLDL || '<70 mg/dL'} onChange={(e) => setCardioProfile({ ...cardioProfile, targetLDL: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
                      </div>
                      <div className="flex items-end">
                        <button type="button" onClick={() => setIsCalcOpen(true)} className="w-full py-2.5 px-4 rounded-xl bg-rose-600 text-white font-black flex items-center justify-center gap-1.5">
                          <Calculator className="w-4 h-4" /> Abrir Calculadoras FA / Framingham
                        </button>
                      </div>
                    </div>
                  )}

                  {fichaSubTab === 'medicacion' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-bold text-rose-600 mb-1">Alergias Medicamentosas</label>
                        <input type="text" value={cardioProfile.allergies || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, allergies: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
                      </div>
                      <div>
                        <label className="block font-bold text-muted-foreground mb-1">Esquema Cardiovascular Habitual (Dosis actuales)</label>
                        <textarea rows={4} value={cardioProfile.chronicMedications || ''} onChange={(e) => setCardioProfile({ ...cardioProfile, chronicMedications: e.target.value })} placeholder="Ej. Losartán 50 mg BID, Atorvastatina 20 mg ON..." className="w-full p-3 rounded-xl border border-border bg-background" />
                      </div>
                    </div>
                  )}

                  {fichaSubTab === 'curvas' && <CardioVitalsTrendChart vitalsHistory={vitalsHistory} />}
                </div>
              )}

              {activePatientTab === 'galeria' && (
                <PatientMediaGalleryTab
                  entityId={selectedPatient.id}
                  tenantId={tenantId}
                  actor={effectiveActor}
                  patientName={selectedPatient.name}
                  accentColor="pink"
                />
              )}

              {activePatientTab === 'ordenes' && (
                <div className="rounded-2xl border border-border bg-card p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-black">Órdenes Cardiológicas & Seguimiento Multi-Cita (Holter / MAPA / Eco)</h3>
                  {workOrders.length === 0 ? (
                    <p className="py-8 text-center text-muted-foreground">No hay órdenes enviadas a Caja POS para este paciente.</p>
                  ) : (
                    workOrders.map((ord) => (
                      <div key={ord.id} className="rounded-xl border border-border p-4 bg-background space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="font-black">{ord.documentNumber} · {ord.title}</div>
                          <span className="font-black text-emerald-600">${ord.totalAmount.toFixed(2)}</span>
                        </div>
                        {ord.steps.length > 0 && (
                          <div className="space-y-1 pt-2 border-t border-border">
                            {ord.steps.map((st) => (
                              <label key={st.id} className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={st.completed}
                                  onChange={async (e) => {
                                    await updateCardioWorkOrderStepAction(ord.id, st.id, e.target.checked, tenantId, effectiveActor);
                                    loadPatientRecord(selectedPatient.id);
                                  }}
                                  className="accent-rose-600"
                                />
                                <span className={st.completed ? 'line-through text-muted-foreground' : 'font-semibold'}>{st.title}</span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            /* MODO CONSULTA ACTIVA CARDIOLÓGICA */
            <div className="space-y-5">
              {/* Escriba IA por Voz si ai_scribe está activo */}
              {isModuleActive(currentTenant?.active_modules || tenantMeta?.active_modules, 'ai_scribe') && (
                <CardioVoiceScribeBar
                  tenantId={tenantId}
                  actor={effectiveActor}
                  patientName={selectedPatient.name}
                  catalogProcedures={catalogProcedures}
                  onApplyDraft={handleApplyAiDraft}
                />
              )}

              {/* Chip rápido de Última Consulta */}
              {encounters.length > 0 && (
                <div className="rounded-2xl border border-rose-500/25 bg-rose-500/5 px-4 py-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Clock className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="font-black text-rose-600">
                        Última visita ({new Date(encounters[0].createdAt).toLocaleDateString('es-VE', { timeZone: 'America/Caracas' })}):
                      </span>
                      <span className="font-semibold">
                        {encounters[0].soap?.assessment || encounters[0].chiefComplaint || 'Control cardiovascular'}
                      </span>
                      {encounters[0].vitals?.bloodPressure && (
                        <span className="font-mono px-2 py-0.5 rounded-full bg-card border border-border">
                          PA: {encounters[0].vitals.bloodPressure}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {(encounters[0].prescription?.medications || encounters[0].prescription?.instructions) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (encounters[0].prescription?.medications) setRxMedications(encounters[0].prescription.medications);
                            if (encounters[0].prescription?.instructions) setRxInstructions(encounters[0].prescription.instructions);
                            toast({ title: 'Indicaciones copiadas', description: 'Esquema previo cargado en el récipe actual.', variant: 'success' });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold"
                        >
                          <Copy className="w-3 h-3" /> Copiar indicaciones
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowLastVisitDetail((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-card font-bold"
                      >
                        {showLastVisitDetail ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        {showLastVisitDetail ? 'Ocultar' : 'Ver detalle'}
                      </button>
                    </div>
                  </div>
                  {showLastVisitDetail && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-rose-500/20 text-[11px]">
                      <div><strong>Plan previo:</strong> {encounters[0].soap?.plan || '—'}</div>
                      <div><strong>Medicación previa:</strong> {encounters[0].prescription?.medications || '—'}</div>
                    </div>
                  )}
                </div>
              )}

              {/* Barra Hemodinámica Himego V9+ (PAM, IMC, SC Mosteller, PTI Devine) */}
              <div className="rounded-2xl border border-rose-500/20 bg-card p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-rose-600">
                      Hemodinámica & Antropometría (Himego)
                    </span>
                    <select
                      value={encounterType}
                      onChange={(e) => setEncounterType(e.target.value as any)}
                      className="text-xs font-bold px-2.5 py-1 rounded-lg border border-border bg-background"
                    >
                      <option value="primera">Consulta de Primera</option>
                      <option value="sucesiva">Consulta Sucesiva</option>
                      <option value="preoperatorio">Evaluación Preoperatoria</option>
                      <option value="urgencia_cv">Urgencia Cardiovascular</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`px-2.5 py-1 rounded-lg border font-bold ${mapCalc.alert ? 'border-rose-500 bg-rose-500/15 text-rose-600' : 'border-border bg-background'}`}>
                      PAM: {mapCalc.map || '--'} mmHg ({mapCalc.ahaStage})
                    </span>
                    <span className="px-2.5 py-1 rounded-lg border border-border bg-background font-bold">
                      IMC: {bmiCalc.bmi > 0 ? bmiCalc.bmi : '--'}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 font-bold">
                      SC Mosteller: {bsaCalc.bsaM2 > 0 ? `${bsaCalc.bsaM2} m²` : '--'}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold">
                      PTI Devine: {ptiCalc.idealWeightKg > 0 ? `${ptiCalc.idealWeightKg} kg` : '--'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
                  <div><label className="text-[10px] font-bold text-muted-foreground">PAS (mmHg)</label><input type="number" placeholder="120" value={vitals.systolic || ''} onChange={(e) => setVitals({ ...vitals, systolic: Number(e.target.value) || 0 })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-bold" /></div>
                  <div><label className="text-[10px] font-bold text-muted-foreground">PAD (mmHg)</label><input type="number" placeholder="80" value={vitals.diastolic || ''} onChange={(e) => setVitals({ ...vitals, diastolic: Number(e.target.value) || 0 })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-bold" /></div>
                  <div><label className="text-[10px] font-bold text-muted-foreground">FC (lpm)</label><input type="number" placeholder="72" value={vitals.heartRate || ''} onChange={(e) => setVitals({ ...vitals, heartRate: Number(e.target.value) || 0 })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-bold" /></div>
                  <div><label className="text-[10px] font-bold text-muted-foreground">SpO₂ (%)</label><input type="number" placeholder="98" value={vitals.spo2 || ''} onChange={(e) => setVitals({ ...vitals, spo2: Number(e.target.value) || 0 })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-bold" /></div>
                  <div><label className="text-[10px] font-bold text-muted-foreground">Temp (°C)</label><input type="number" step="0.1" placeholder="36.5" value={vitals.temperature || ''} onChange={(e) => setVitals({ ...vitals, temperature: Number(e.target.value) || 0 })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-bold" /></div>
                  <div><label className="text-[10px] font-bold text-muted-foreground">Peso (kg)</label><input type="number" step="0.1" placeholder="70" value={vitals.weightKg || ''} onChange={(e) => setVitals({ ...vitals, weightKg: Number(e.target.value) || 0 })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-bold" /></div>
                  <div><label className="text-[10px] font-bold text-muted-foreground">Talla (cm)</label><input type="number" placeholder="170" value={vitals.heightCm || ''} onChange={(e) => setVitals({ ...vitals, heightCm: Number(e.target.value) || 0 })} className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-bold" /></div>
                </div>
              </div>

              {/* Barra de Estudios Especializados & Modales (Estilo Ginecología / Himego) */}
              <div className="rounded-2xl border border-border bg-card p-3.5 shadow-sm flex flex-wrap gap-2">
                <button type="button" onClick={() => setIsEcgOpen(true)} className="px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 text-xs font-black hover:bg-rose-500/20 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" /> ECG 12 Derivaciones
                </button>
                <button type="button" onClick={() => setIsEchoOpen(true)} className="px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 text-xs font-black hover:bg-rose-500/20 flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5" /> Ecocardiograma Doppler
                </button>
                <button type="button" onClick={() => setIsDopplerOpen(true)} className="px-3 py-2 rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-600 text-xs font-black hover:bg-sky-500/20 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" /> Eco-Doppler Vascular (Himego)
                </button>
                <button type="button" onClick={() => setIsHolterOpen(true)} className="px-3 py-2 rounded-xl border border-border bg-background text-xs font-bold hover:border-rose-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-rose-500" /> Holter / MAPA 24h
                </button>
                <button type="button" onClick={() => setIsPreopOpen(true)} className="px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-black hover:bg-emerald-500/20 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" /> Preoperatorio (Lee)
                </button>
                <button type="button" onClick={() => setIsStressOpen(true)} className="px-3 py-2 rounded-xl border border-border bg-background text-xs font-bold hover:border-rose-500 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-amber-500" /> Ergometría
                </button>
                <button type="button" onClick={() => setIsLabOpen(true)} className="px-3 py-2 rounded-xl border border-border bg-background text-xs font-bold hover:border-emerald-500 flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-emerald-600" /> Lab Paramétrico
                </button>
                <button type="button" onClick={() => setIsCalcOpen(true)} className="px-3 py-2 rounded-xl border border-border bg-background text-xs font-bold hover:border-indigo-500 flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-indigo-500" /> CHA₂DS₂ / Framingham
                </button>
                <button type="button" onClick={() => setIsDocsOpen(true)} className="px-3 py-2 rounded-xl border border-border bg-background text-xs font-bold hover:border-sky-500 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-sky-500" /> Reposos / Cartas
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Columna SOAP + CIE-10 + Récipe */}
                <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <h2 className="text-sm font-black">Evolución Clínica SOAP, CIE-10 & Récipe</h2>
                    <button
                      type="button"
                      onClick={() => setIsPrintModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold"
                    >
                      <Printer className="w-3.5 h-3.5" /> Imprimir Récipe (Carta)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-1">
                      <label className="block text-[11px] font-bold text-muted-foreground mb-1">Clase NYHA</label>
                      <select value={nyhaClass} onChange={(e) => setNyhaClass(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border border-border bg-background font-semibold">
                        <option value="Clase I (Sin limitación física habitual)">NYHA I</option>
                        <option value="Clase II (Limitación leve)">NYHA II</option>
                        <option value="Clase III (Limitación marcada)">NYHA III</option>
                        <option value="Clase IV (Síntomas en reposo)">NYHA IV</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-muted-foreground mb-1">Motivo de Consulta</label>
                      <input type="text" value={chiefComplaint} onChange={(e) => setChiefComplaint(e.target.value)} placeholder="Control de HTA, precordialgia, palpitaciones, preoperatorio..." className="w-full px-3 py-2 rounded-xl border border-border bg-background font-semibold" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-muted-foreground mb-1">S — Subjetivo / Enfermedad Actual</label>
                      <textarea rows={3} value={soapSubjective} onChange={(e) => setSoapSubjective(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-muted-foreground">O — Objetivo / Examen Físico</label>
                        <button
                          type="button"
                          onClick={() => setSoapObjective(CARDIO_AUTOTEXT_PHYSICAL_PRESETS[0])}
                          className="text-[10px] font-bold text-rose-600 hover:underline"
                        >
                          + Autotexto Normal
                        </button>
                      </div>
                      <textarea rows={3} value={soapObjective} onChange={(e) => setSoapObjective(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
                    </div>
                  </div>

                  {/* Buscador CIE-10 */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-muted-foreground">A — Diagnóstico & Código CIE-10</label>
                    <input type="text" value={cie10Search} onChange={(e) => setCie10Search(e.target.value)} placeholder="Filtrar CIE-10 (I10, I48, I25, Z01.8...)" className="w-full px-3 py-1.5 rounded-lg border border-border bg-background text-[11px]" />
                    <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                      {filteredCie10.slice(0, 10).map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => {
                            setSoapCie10(c.code);
                            setSoapAssessment(`${c.code} — ${c.description}`);
                          }}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                            soapCie10 === c.code ? 'bg-rose-600 text-white border-rose-600' : 'bg-background border-border'
                          }`}
                        >
                          {c.code}: {c.description}
                        </button>
                      ))}
                    </div>
                    <textarea rows={2} value={soapAssessment} onChange={(e) => setSoapAssessment(e.target.value)} placeholder="Impresión diagnóstica..." className="w-full px-3 py-2 rounded-xl border border-border bg-background font-semibold" />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-muted-foreground mb-1">P — Plan Terapéutico</label>
                    <textarea rows={2} value={soapPlan} onChange={(e) => setSoapPlan(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
                  </div>

                  {/* Plantillas de Récipe */}
                  <div className="space-y-2 pt-2 border-t border-border">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black flex items-center gap-1"><Pill className="w-3.5 h-3.5 text-rose-500" /> Plantillas Rápidas de Récipe Cardiológico</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CARDIO_PRESCRIPTION_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            setRxMedications(tpl.medications);
                            setRxInstructions(tpl.instructions);
                            if (tpl.labOrders) setRxLabOrders(tpl.labOrders);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-rose-500/30 bg-rose-500/5 text-rose-600 text-[10px] font-bold hover:bg-rose-500/15"
                        >
                          <Sparkles className="w-3 h-3 inline mr-1" /> {tpl.title}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <textarea rows={4} value={rxMedications} onChange={(e) => setRxMedications(e.target.value)} placeholder="Rp. / Medicamentos..." className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
                      <textarea rows={4} value={rxInstructions} onChange={(e) => setRxInstructions(e.target.value)} placeholder="Indicaciones y posología..." className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
                    </div>
                    <div className="flex gap-2">
                      <input type="text" value={newLabOrderText} onChange={(e) => setNewLabOrderText(e.target.value)} placeholder="Agregar examen/estudio solicitado..." className="flex-1 px-3 py-1.5 rounded-lg border border-border bg-background" />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newLabOrderText.trim()) return;
                          setRxLabOrders((p) => [...p, newLabOrderText.trim()]);
                          setNewLabOrderText('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold"
                      >
                        + Orden
                      </button>
                    </div>
                    {rxLabOrders.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {rxLabOrders.map((o, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 text-[10px] font-bold">
                            {o}
                            <button type="button" onClick={() => setRxLabOrders((p) => p.filter((_, i) => i !== idx))}><X className="w-3 h-3" /></button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Columna Derecha: Catálogo Cardiología Filtrado por Médico + POS (solo si Caja activa) */}
                {isCajaActive && (
                <div className="lg:col-span-5 space-y-4">
                  <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-3 text-xs">
                    <div className="flex items-center justify-between border-b border-border pb-2.5">
                      <div>
                        <span className="text-[10px] font-black uppercase text-rose-600">Catálogo de {selectedDoctor?.name || 'Cardiología'}</span>
                        <h3 className="text-sm font-black">Procedimientos & Estudios a Cobrar</h3>
                      </div>
                    </div>

                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {catalogProcedures.map((proc) => (
                        <div key={proc.id} className="p-3 rounded-xl border border-border bg-background flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold truncate">{proc.name}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {proc.code} · {proc.categoryLabel} · {proc.sessionsRequired} cita(s)
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="number"
                              value={proc.defaultPriceUSD}
                              onChange={(e) => setCustomPrices((p) => ({ ...p, [proc.id]: Number(e.target.value) || 0 }))}
                              className="w-16 px-2 py-1 rounded-lg border border-border bg-card text-right font-black"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setSessionOrderItems((p) =>
                                  p.some((x) => x.code === proc.code)
                                    ? p
                                    : [...p, { id: proc.id, code: proc.code, name: proc.name, price: proc.defaultPriceUSD, sessionsRequired: proc.sessionsRequired, stages: proc.stages }]
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-black"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {sessionOrderItems.length > 0 && (
                      <div className="pt-3 border-t border-border space-y-2">
                        <div className="font-black">Orden de Hoy ({sessionOrderItems.length})</div>
                        {sessionOrderItems.map((it) => (
                          <div key={it.code} className="flex items-center justify-between bg-rose-500/5 border border-rose-500/20 rounded-lg px-2.5 py-1.5">
                            <span className="font-bold truncate">{it.name}</span>
                            <div className="flex items-center gap-2">
                              <span className="font-black text-rose-600">${it.price.toFixed(2)}</span>
                              <button type="button" onClick={() => setSessionOrderItems((p) => p.filter((x) => x.code !== it.code))}><X className="w-3.5 h-3.5 text-rose-500" /></button>
                            </div>
                          </div>
                        ))}
                        <div className="flex items-center justify-between pt-1 font-black text-sm">
                          <span>Total a Caja POS:</span>
                          <span className="text-emerald-600">
                            ${totalOrderUSD.toFixed(2)}
                            {exchangeRate > 0 && <span className="text-[10px] font-normal text-muted-foreground ml-1">(Bs. {(totalOrderUSD * exchangeRate).toLocaleString('es-VE', { maximumFractionDigits: 2 })})</span>}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                      <button
                        type="button"
                        disabled={isSavingAndDispatching}
                        onClick={() => handleSaveEncounterAndPOS(false)}
                        className="py-2.5 px-3 rounded-xl border border-border bg-background font-black hover:bg-muted flex items-center justify-center gap-1.5"
                      >
                        <Save className="w-4 h-4 text-sky-500" /> Solo Guardar Historia
                      </button>
                      <button
                        type="button"
                        disabled={isSavingAndDispatching}
                        onClick={() => handleSaveEncounterAndPOS(true)}
                        className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center justify-center gap-1.5"
                      >
                        <Send className="w-4 h-4" /> Guardar y Caja POS
                      </button>
                    </div>
                  </div>
                </div>
                )}
              </div>

              {/* Barra Fija Inferior de Guardado en 1 Clic */}
              <div className="sticky bottom-3 z-30 rounded-2xl border border-border bg-card/95 backdrop-blur-md p-3 shadow-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setIsConsulting(false)}
                  className="px-3 py-2 rounded-xl border border-border font-bold text-muted-foreground hover:text-foreground"
                >
                  Cancelar
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPrintModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 font-bold border border-sky-500/20"
                  >
                    <Printer className="w-3.5 h-3.5" /> Récipe Carta
                  </button>
                  <button
                    type="button"
                    disabled={isSavingAndDispatching}
                    onClick={() => handleSaveEncounterAndPOS(false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black shadow-sm disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" /> {isSavingAndDispatching ? 'Guardando...' : 'Guardar Historia'}
                  </button>
                  {isCajaActive && sessionOrderItems.length > 0 && (
                    <button
                      type="button"
                      disabled={isSavingAndDispatching}
                      onClick={() => handleSaveEncounterAndPOS(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black shadow-sm disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" /> Guardar y Caja POS (${totalOrderUSD.toFixed(2)})
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Nuevo Paciente */}
      {isNewPatientModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form onSubmit={handleCreateNewPatient} className="w-full max-w-md rounded-2xl border border-border bg-card p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-black">Nuevo Paciente de Cardiología</h3>
              <button type="button" onClick={() => setIsNewPatientModalOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <div><label className="block font-bold mb-1">Nombre Completo *</label><input required type="text" value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
            <div className="grid grid-cols-2 gap-2.5">
              <div><label className="block font-bold mb-1">Cédula / ID</label><input type="text" value={newTaxId} onChange={(e) => setNewTaxId(e.target.value)} placeholder="V-12345678" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
              <div><label className="block font-bold mb-1">Teléfono / WhatsApp</label><input type="text" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
              <div><label className="block font-bold mb-1">F. Nacimiento</label><input type="date" value={newBirthDate} onChange={(e) => setNewBirthDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
              <div><label className="block font-bold mb-1">Sexo</label><select value={newSex} onChange={(e) => setNewSex(e.target.value as any)} className="w-full px-3 py-2 rounded-xl border border-border bg-background"><option value="M">Masculino</option><option value="F">Femenino</option></select></div>
            </div>
            <div><label className="block font-bold mb-1">Alergias</label><input type="text" value={newAllergies} onChange={(e) => setNewAllergies(e.target.value)} placeholder="Negadas" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIsNewPatientModalOpen(false)} className="px-4 py-2 rounded-xl border border-border font-bold">Cancelar</button>
              <button type="submit" disabled={isCreatingPatient} className="px-4 py-2 rounded-xl bg-rose-600 text-white font-black">
                {isCreatingPatient ? 'Creando...' : 'Crear Ficha'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modales Especializados */}
      {selectedPatient && (
        <>
          <CardioEcgModal
            isOpen={isEcgOpen}
            onClose={() => setIsEcgOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientAgeText={`${patientAgeYears} años`}
            biologicalSex={cardioProfile.biologicalSex}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            defaultHR={vitals.heartRate || 72}
            onSaveStudy={handleSaveStudyFromModal}
          />
          <CardioEchoModal
            isOpen={isEchoOpen}
            onClose={() => setIsEchoOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientAgeText={`${patientAgeYears} años`}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            onSaveStudy={handleSaveStudyFromModal}
          />
          <CardioDopplerModal
            isOpen={isDopplerOpen}
            onClose={() => setIsDopplerOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientAgeText={`${patientAgeYears} años`}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            onSaveStudy={handleSaveStudyFromModal}
          />
          <CardioHolterMapaModal
            isOpen={isHolterOpen}
            onClose={() => setIsHolterOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientAgeText={`${patientAgeYears} años`}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            onSaveStudy={handleSaveStudyFromModal}
          />
          <CardioPreopModal
            isOpen={isPreopOpen}
            onClose={() => setIsPreopOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientAgeText={`${patientAgeYears} años`}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            vitalsSummary={vitals.systolic ? `PA ${vitals.systolic}/${vitals.diastolic} mmHg · FC ${vitals.heartRate || '--'} lpm` : undefined}
            onSaveStudy={handleSaveStudyFromModal}
          />
          <CardioStressTestModal
            isOpen={isStressOpen}
            onClose={() => setIsStressOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientAgeYears={patientAgeYears}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            onSaveStudy={handleSaveStudyFromModal}
          />
          <CardioLabPanelModal
            isOpen={isLabOpen}
            onClose={() => setIsLabOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientAgeYears={patientAgeYears}
            biologicalSex={cardioProfile.biologicalSex}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            onSaveStudy={handleSaveStudyFromModal}
          />
          <CardioCalculatorsModal
            isOpen={isCalcOpen}
            onClose={() => setIsCalcOpen(false)}
            patientAgeYears={patientAgeYears}
            biologicalSex={cardioProfile.biologicalSex}
            systolicBP={vitals.systolic || 130}
            onApplyRiskToConsulta={(lbl) => setCvRisk(lbl)}
          />
          <CardioDocumentsModal
            isOpen={isDocsOpen}
            onClose={() => setIsDocsOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientAgeText={`${patientAgeYears} años`}
          />
          <CardioPrescriptionPrintModal
            isOpen={isPrintModalOpen}
            onClose={() => setIsPrintModalOpen(false)}
            clinicName={currentTenant?.name || 'Cardiología'}
            doctorName={selectedDoctor?.name || effectiveActor.email}
            doctorLicense={doctorLicense}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
            patientPhone={selectedPatient.phone || undefined}
            patientAgeText={`${patientAgeYears} años`}
            cie10Code={soapCie10}
            diagnosisText={soapAssessment}
            medications={rxMedications}
            instructions={rxInstructions}
            labOrders={rxLabOrders}
          />
          <CardioEncounterDetailModal
            isOpen={Boolean(detailRecord)}
            onClose={() => setDetailRecord(null)}
            record={detailRecord}
            clinicName={currentTenant?.name || 'Cardiología'}
            patientName={selectedPatient.name}
            patientTaxId={selectedPatient.tax_id || undefined}
          />
        </>
      )}

      <PatientLinkConfirmModal
        isOpen={Boolean(pendingApptToLink)}
        onClose={() => setPendingApptToLink(null)}
        appointment={pendingApptToLink}
        patients={patients}
        accentColor="pink"
        onConfirmLink={handleConfirmLinkAndAttend}
        onCreateAndLink={handleCreateAndLinkAttend}
      />
    </div>
  );
}
