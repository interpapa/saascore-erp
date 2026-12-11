'use server';

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { assertModuleEnabled } from '@/lib/core/kernel/moduleRegistry';
import { ActionActor } from './entities';
import { isValidUUID, isTemporaryId } from '@/lib/core/uuid';

export interface CardioFamiliarContact {
  name?: string;
  age?: number | string;
  relationship?: string;
  phone?: string;
  occupation?: string;
  education?: string;
  notes?: string;
}

export interface CardioPatientProfile {
  // Ficha Demográfica / Red Familiar Himego
  historyNumber?: string;
  birthDate?: string;
  biologicalSex?: 'M' | 'F' | 'Otro';
  maritalStatus?: string;
  occupation?: string;
  educationLevel?: string;
  state?: string;
  city?: string;
  referredBy?: string;
  admissionDate?: string;
  familiar?: CardioFamiliarContact;

  // Antecedentes F/P
  familyHistory?: string;
  personalHistory?: string;
  smokingPackYears?: string;
  sedentary?: boolean;
  priorMI?: boolean;
  priorRevascularization?: boolean;
  atrialFibrillation?: boolean;
  heartFailure?: boolean;
  hasPacemaker?: boolean;
  allergies?: string;
  bloodType?: string;

  // Estratificación & Metas Terapéuticas
  nyhaClass?: string;
  cvRiskCategory?: string;
  targetBP?: string; // ej. '<130/80 mmHg'
  targetLDL?: string; // ej. '<70 mg/dL'
  chronicMedications?: string;
  lastFevi?: number | string;
  updatedAt?: string;
}

export interface CardioEncounterPayload {
  patientId: string;
  appointmentId?: string;
  doctorId?: string;
  doctorName: string;
  doctorLicense?: string;
  doctorCommissionPercent?: number;
  encounterType: 'primera' | 'sucesiva' | 'preoperatorio' | 'urgencia_cv';
  chiefComplaint: string;
  vitals?: {
    systolic?: number;
    diastolic?: number;
    map?: number;
    heartRate?: number;
    temperature?: number;
    spo2?: number;
    weightKg?: number;
    heightCm?: number;
    bmi?: number;
    bsaMosteller?: number;
    idealWeightDevine?: number;
  };
  profileUpdates?: Partial<CardioPatientProfile>;
  nyhaClass?: string;
  cvRiskCategory?: string;
  soap: {
    subjective: string;
    objective: string;
    assessment: string;
    cie10Code?: string;
    cie10Description?: string;
    plan: string;
  };
  prescription?: {
    medications: string;
    instructions: string;
    labOrders?: string[];
  };
  selectedProcedures?: Array<{
    id: string;
    code: string;
    name: string;
    price: number;
    sessionsRequired?: number;
    stages?: any[];
  }>;
}

export type CardioStudyType =
  | 'ecg'
  | 'echo'
  | 'doppler'
  | 'holter'
  | 'mapa'
  | 'preop'
  | 'stress_test'
  | 'lab';

export interface CardioStudyRecord {
  id: string;
  createdAt: string;
  studyType: CardioStudyType;
  studyLabel: string;
  title: string;
  doctorId?: string;
  doctorName: string;
  conclusion: string;
  data: Record<string, any>;
}

export interface CardioWorkOrderStep {
  id: string;
  title: string;
  order: number;
  completed: boolean;
  completed_at?: string | null;
}

export interface PatientCardioWorkOrder {
  id: string;
  documentNumber: string;
  title: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  steps: CardioWorkOrderStep[];
  createdAt: string;
  notes?: string;
}

/**
 * Obtiene el expediente cardiovascular completo desde `entities.metadata`.
 */
export async function getCardioPatientRecordAction(
  patientId: string,
  tenantId: string,
  actor: ActionActor
): Promise<{
  success: boolean;
  profile?: CardioPatientProfile;
  encounters?: any[];
  studies?: CardioStudyRecord[];
  vitalsHistory?: any[];
  error?: string;
}> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) return { success: false, error: securityCheck.error };

    const moduleCheck = await assertModuleEnabled(tenantId, 'cardiologia');
    if (!moduleCheck.authorized) return { success: false, error: moduleCheck.error };

    if (!isValidUUID(patientId) || isTemporaryId(patientId)) {
      return { success: true, profile: undefined, encounters: [], studies: [], vitalsHistory: [] };
    }

    const { data: patient, error: pErr } = await supabaseAdmin
      .from('entities')
      .select('id, name, metadata')
      .eq('id', patientId)
      .eq('tenant_id', tenantId)
      .single();

    if (pErr || !patient) {
      return { success: false, error: pErr?.message || 'Paciente no encontrado.' };
    }

    const meta = (patient.metadata || {}) as Record<string, any>;
    const medProf = meta.medical_profile || {};
    const profile: CardioPatientProfile = {
      historyNumber: meta.cardio_profile?.historyNumber || meta.history_number || '',
      birthDate: meta.cardio_profile?.birthDate || medProf.birthDate || '',
      biologicalSex: meta.cardio_profile?.biologicalSex || medProf.biologicalSex || 'M',
      allergies: meta.cardio_profile?.allergies || medProf.allergies || 'Negadas',
      bloodType: meta.cardio_profile?.bloodType || medProf.bloodType || 'O+',
      personalHistory: meta.cardio_profile?.personalHistory || medProf.chronicConditions || '',
      chronicMedications: meta.cardio_profile?.chronicMedications || medProf.currentMedications || '',
      ...(meta.cardio_profile || {}),
    };

    const cardioEncs = Array.isArray(meta.cardio_encounters) ? meta.cardio_encounters : [];
    const clinCardioEncs = Array.isArray(meta.clinical_encounters)
      ? meta.clinical_encounters.filter((e: any) => e?.specialtyId === 'med_cardiologia' || e?.specialtyId === 'cardiologia')
      : [];

    const encounterMap = new Map<string, any>();
    for (const enc of [...cardioEncs, ...clinCardioEncs]) {
      if (enc?.id && !encounterMap.has(String(enc.id))) {
        encounterMap.set(String(enc.id), enc);
      }
    }

    const encounters = Array.from(encounterMap.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    const studies: CardioStudyRecord[] = (Array.isArray(meta.cardio_studies) ? meta.cardio_studies : []).sort(
      (a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    const vitalsHistory = Array.isArray(meta.vitals_history) ? meta.vitals_history : [];

    return { success: true, profile, encounters, studies, vitalsHistory };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Guarda una consulta cardiológica (Primera o Sucesiva) en `entities.metadata`
 * actualizando ficha cardiovascular, signos vitales, historial y trazabilidad de médico.
 */
export async function saveCardioEncounterAction(
  tenantId: string,
  payload: CardioEncounterPayload,
  actor: ActionActor
): Promise<{
  success: boolean;
  encounter?: any;
  encounters?: any[];
  vitalsHistory?: any[];
  error?: string;
}> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) return { success: false, error: securityCheck.error };

    const moduleCheck = await assertModuleEnabled(tenantId, 'cardiologia');
    if (!moduleCheck.authorized) return { success: false, error: moduleCheck.error };

    if (!isValidUUID(payload.patientId) || isTemporaryId(payload.patientId)) {
      return { success: false, error: 'Paciente inválido.' };
    }

    const { data: patient, error: pErr } = await supabaseAdmin
      .from('entities')
      .select('id, name, metadata')
      .eq('id', payload.patientId)
      .eq('tenant_id', tenantId)
      .single();

    if (pErr || !patient) return { success: false, error: pErr?.message || 'Paciente no encontrado.' };

    const nowIso = new Date().toISOString();
    const meta = (patient.metadata || {}) as Record<string, any>;
    const currentCardioProfile = (meta.cardio_profile || {}) as CardioPatientProfile;
    const currentMedProfile = (meta.medical_profile || {}) as Record<string, any>;

    const updatedCardioProfile: CardioPatientProfile = {
      ...currentCardioProfile,
      ...(payload.profileUpdates || {}),
      nyhaClass: payload.nyhaClass || currentCardioProfile.nyhaClass,
      cvRiskCategory: payload.cvRiskCategory || currentCardioProfile.cvRiskCategory,
      updatedAt: nowIso,
    };

    const updatedMedProfile = {
      ...currentMedProfile,
      birthDate: updatedCardioProfile.birthDate || currentMedProfile.birthDate,
      biologicalSex: updatedCardioProfile.biologicalSex || currentMedProfile.biologicalSex,
      allergies: updatedCardioProfile.allergies || currentMedProfile.allergies,
      bloodType: updatedCardioProfile.bloodType || currentMedProfile.bloodType,
      chronicConditions: updatedCardioProfile.personalHistory || currentMedProfile.chronicConditions,
      currentMedications: updatedCardioProfile.chronicMedications || currentMedProfile.currentMedications,
      primary_doctor_id: currentMedProfile.primary_doctor_id || payload.doctorId || undefined,
      primary_doctor_name:
        currentMedProfile.primary_doctor_name || (payload.doctorId ? payload.doctorName : undefined),
      last_attended_by_id: payload.doctorId || currentMedProfile.last_attended_by_id,
      last_attended_by_name: payload.doctorName || actor.email,
      last_attended_specialty: 'med_cardiologia',
      last_attended_at: nowIso,
      updatedAt: nowIso,
    };

    const currentVitals = Array.isArray(meta.vitals_history) ? meta.vitals_history : [];
    const updatedVitals = [...currentVitals];
    if (payload.vitals && Object.values(payload.vitals).some((v) => typeof v === 'number' && v > 0)) {
      updatedVitals.unshift({
        id: `vit-card-${Date.now()}`,
        recordedAt: nowIso,
        specialtyId: 'med_cardiologia',
        doctorName: payload.doctorName,
        systolicBP: payload.vitals.systolic || undefined,
        diastolicBP: payload.vitals.diastolic || undefined,
        map: payload.vitals.map || undefined,
        heartRateBpm: payload.vitals.heartRate || undefined,
        temperatureC: payload.vitals.temperature || undefined,
        spo2Percent: payload.vitals.spo2 || undefined,
        weightKg: payload.vitals.weightKg || undefined,
        heightCm: payload.vitals.heightCm || undefined,
        bmi: payload.vitals.bmi || undefined,
        bsaMosteller: payload.vitals.bsaMosteller || undefined,
        idealWeightDevine: payload.vitals.idealWeightDevine || undefined,
      });
    }

    const newEncounter = {
      id: `card-enc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: nowIso,
      specialtyId: 'med_cardiologia',
      encounterType: payload.encounterType,
      doctorId: payload.doctorId,
      doctorName: payload.doctorName || actor.email,
      doctorLicense: payload.doctorLicense,
      chiefComplaint: payload.chiefComplaint || 'Consulta Cardiológica',
      vitals: payload.vitals
        ? {
            ...payload.vitals,
            bloodPressure:
              payload.vitals.systolic && payload.vitals.diastolic
                ? `${payload.vitals.systolic}/${payload.vitals.diastolic}`
                : undefined,
          }
        : undefined,
      nyhaClass: payload.nyhaClass,
      cvRiskCategory: payload.cvRiskCategory,
      soap: payload.soap,
      prescription: payload.prescription,
      selectedProcedures: payload.selectedProcedures || [],
    };

    const currentEncs = Array.isArray(meta.cardio_encounters) ? meta.cardio_encounters : [];
    const updatedEncs = [newEncounter, ...currentEncs];

    const { error: updErr } = await supabaseAdmin
      .from('entities')
      .update({
        metadata: {
          ...meta,
          cardio_profile: updatedCardioProfile,
          medical_profile: updatedMedProfile,
          vitals_history: updatedVitals,
          cardio_encounters: updatedEncs,
          last_clinical_visit: nowIso,
        },
      })
      .eq('id', payload.patientId)
      .eq('tenant_id', tenantId);

    if (updErr) return { success: false, error: updErr.message };

    if (payload.appointmentId && isValidUUID(payload.appointmentId)) {
      try {
        await supabaseAdmin
          .from('appointments')
          .update({ status: 'completed' })
          .eq('id', payload.appointmentId)
          .eq('tenant_id', tenantId);
      } catch {}
    }

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'cardio_encounter.saved',
      target_type: 'entity',
      target_id: payload.patientId,
      metadata: {
        encounterId: newEncounter.id,
        encounterType: payload.encounterType,
        doctorName: payload.doctorName,
        cie10Code: payload.soap?.cie10Code,
      },
    });

    return {
      success: true,
      encounter: newEncounter,
      encounters: updatedEncs,
      vitalsHistory: updatedVitals,
    };
  } catch (err: unknown) {
    console.error('[saveCardioEncounterAction]:', err);
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Guarda un estudio cardiológico o vascular individual (ECG, Ecocardiograma, Eco-Doppler Himego,
 * Holter 24h, MAPA 24h, Preoperatorio RCRI, Ergometría o Laboratorio) con historial cronológico propio.
 */
export async function saveCardioStudyRecordAction(
  tenantId: string,
  payload: {
    patientId: string;
    doctorId?: string;
    doctorName: string;
    studyType: CardioStudyType;
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  },
  actor: ActionActor
): Promise<{ success: boolean; study?: CardioStudyRecord; studies?: CardioStudyRecord[]; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) return { success: false, error: securityCheck.error };

    const moduleCheck = await assertModuleEnabled(tenantId, 'cardiologia');
    if (!moduleCheck.authorized) return { success: false, error: moduleCheck.error };

    if (!isValidUUID(payload.patientId) || isTemporaryId(payload.patientId)) {
      return { success: false, error: 'Paciente inválido.' };
    }

    const { data: patient, error: pErr } = await supabaseAdmin
      .from('entities')
      .select('id, name, metadata')
      .eq('id', payload.patientId)
      .eq('tenant_id', tenantId)
      .single();

    if (pErr || !patient) return { success: false, error: pErr?.message || 'Paciente no encontrado.' };

    const nowIso = new Date().toISOString();
    const meta = (patient.metadata || {}) as Record<string, any>;
    const currentStudies: CardioStudyRecord[] = Array.isArray(meta.cardio_studies) ? meta.cardio_studies : [];

    const newStudy: CardioStudyRecord = {
      id: `card-study-${payload.studyType}-${Date.now()}`,
      createdAt: nowIso,
      studyType: payload.studyType,
      studyLabel: payload.studyLabel,
      title: payload.title,
      doctorId: payload.doctorId,
      doctorName: payload.doctorName || actor.email,
      conclusion: payload.conclusion,
      data: payload.data,
    };

    const updatedStudies = [newStudy, ...currentStudies];

    // Si es Ecocardiograma con FEVI, actualizar último FEVI en ficha cardiovascular
    const cardioProfile = { ...(meta.cardio_profile || {}) };
    if (payload.studyType === 'echo' && payload.data?.fevi) {
      cardioProfile.lastFevi = Number(payload.data.fevi);
      cardioProfile.lastFeviDate = nowIso;
    }

    const medProfile = {
      ...(meta.medical_profile || {}),
      last_attended_by_id: payload.doctorId || meta.medical_profile?.last_attended_by_id,
      last_attended_by_name: payload.doctorName || actor.email,
      last_attended_specialty: 'med_cardiologia',
      last_attended_at: nowIso,
    };

    const { error: updErr } = await supabaseAdmin
      .from('entities')
      .update({
        metadata: {
          ...meta,
          cardio_studies: updatedStudies,
          cardio_profile: cardioProfile,
          medical_profile: medProfile,
        },
      })
      .eq('id', payload.patientId)
      .eq('tenant_id', tenantId);

    if (updErr) return { success: false, error: updErr.message };

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'cardio_study.saved',
      target_type: 'entity',
      target_id: payload.patientId,
      metadata: {
        studyId: newStudy.id,
        studyType: payload.studyType,
        title: payload.title,
      },
    });

    return { success: true, study: newStudy, studies: updatedStudies };
  } catch (err: unknown) {
    console.error('[saveCardioStudyRecordAction]:', err);
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Envía orden de procedimientos cardiológicos a Caja POS y Kanban (soporta Holter/MAPA en 2 citas).
 */
export async function sendCardioOrderToCashierAction(
  tenantId: string,
  patientId: string,
  patientName: string,
  itemsToCharge: Array<{
    id: string;
    code: string;
    name: string;
    price: number;
    sessionsRequired?: number;
    stages?: any[];
  }>,
  actor: ActionActor,
  doctorInfo?: { doctorId?: string; doctorName: string; doctorCommissionPercent?: number },
  appointmentId?: string
): Promise<{ success: boolean; documentId?: string; documentNumber?: string; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) return { success: false, error: securityCheck.error };

    const moduleCheck = await assertModuleEnabled(tenantId, 'cardiologia');
    if (!moduleCheck.authorized) return { success: false, error: moduleCheck.error };

    if (!itemsToCharge || itemsToCharge.length === 0) {
      return { success: false, error: 'Debe seleccionar al menos un procedimiento cardiológico.' };
    }

    const amountToCharge = itemsToCharge.reduce((sum, it) => sum + Number(it.price || 0), 0);
    const docNumber = `CARD-${Date.now().toString().slice(-6)}`;
    const safeEntityId = isValidUUID(patientId) && !isTemporaryId(patientId) ? patientId : null;

    const steps: CardioWorkOrderStep[] = [];
    let orderIdx = 1;
    for (const item of itemsToCharge) {
      if (Array.isArray(item.stages) && item.stages.length > 0) {
        for (const stg of item.stages) {
          steps.push({
            id: `step-${item.code}-${orderIdx}-${Date.now()}`,
            title: `${item.name}: ${stg.title}`,
            order: orderIdx++,
            completed: false,
            completed_at: null,
          });
        }
      } else {
        steps.push({
          id: `step-${item.code}-${orderIdx}-${Date.now()}`,
          title: item.name,
          order: orderIdx++,
          completed: false,
          completed_at: null,
        });
      }
    }

    const cartLines = itemsToCharge.map((it) => ({
      itemId: it.id,
      code: it.code,
      name: it.name,
      quantity: 1,
      unitPrice: Number(it.price || 0),
      total: Number(it.price || 0),
    }));

    const docMetadata = {
      source: 'cardiologia',
      source_module: 'cardiologia',
      origin_module: 'cardiologia',
      is_cardio_order: true,
      specialty_id: 'med_cardiologia',
      specialty_name: 'Cardiología & Vascular',
      patient_id: patientId,
      patient_name: patientName,
      title: `Cardiología (${itemsToCharge.map((i) => i.name).join(', ')}) — ${patientName}`,
      doctor_id: doctorInfo?.doctorId,
      doctor_name: doctorInfo?.doctorName || 'Cardiólogo/a Tratante',
      doctor_commission_percent: doctorInfo?.doctorCommissionPercent || 0,
      items: itemsToCharge,
      cart_lines: cartLines,
      steps,
      payment_status: 'pending_cashier',
      issued_at: new Date().toISOString(),
    };

    const { data: newDoc, error: docErr } = await supabaseAdmin
      .from('documents')
      .insert({
        tenant_id: tenantId,
        entity_id: safeEntityId,
        type: 'quotation',
        status: 'draft',
        document_number: docNumber,
        subtotal_amount: amountToCharge,
        tax_amount: 0,
        total_amount: amountToCharge,
        metadata: docMetadata,
      })
      .select('id, document_number')
      .single();

    if (docErr || !newDoc) {
      return { success: false, error: docErr?.message || 'Error al despachar orden a caja.' };
    }

    if (appointmentId && isValidUUID(appointmentId)) {
      try {
        await supabaseAdmin
          .from('appointments')
          .update({ status: 'completed' })
          .eq('id', appointmentId)
          .eq('tenant_id', tenantId);
      } catch {}
    }

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'cardiologia.dispatched_to_cashier',
      target_type: 'document',
      target_id: newDoc.id,
      metadata: { patientId, patientName, amount: amountToCharge, doctor: doctorInfo?.doctorName },
    });

    return { success: true, documentId: newDoc.id, documentNumber: newDoc.document_number };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

export async function getPatientCardioWorkOrdersAction(
  patientId: string,
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; workOrders?: PatientCardioWorkOrder[]; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) return { success: false, error: securityCheck.error };
    if (!isValidUUID(patientId) || isTemporaryId(patientId)) return { success: true, workOrders: [] };

    const { data: docs, error } = await supabaseAdmin
      .from('documents')
      .select('id, document_number, status, total_amount, metadata, created_at')
      .eq('tenant_id', tenantId)
      .eq('entity_id', patientId)
      .in('type', ['work_order', 'quotation', 'quote'])
      .order('created_at', { ascending: false });

    if (error) return { success: false, error: error.message };

    const orders: PatientCardioWorkOrder[] = [];
    for (const d of docs || []) {
      const meta = (d.metadata || {}) as Record<string, any>;
      if (
        meta.source === 'cardiologia' ||
        meta.origin_module === 'cardiologia' ||
        meta.is_cardio_order ||
        meta.specialty_id === 'med_cardiologia'
      ) {
        const steps: CardioWorkOrderStep[] = Array.isArray(meta.steps) ? meta.steps : [];
        const totalAmount = Number(d.total_amount || meta.total_amount || 0);
        const paidAmount = Number(meta.paid_amount || 0);
        orders.push({
          id: d.id,
          documentNumber: d.document_number,
          title: (meta.title as string) || 'Procedimiento Cardiológico',
          status: d.status || 'draft',
          totalAmount,
          paidAmount,
          balanceDue: Math.max(0, totalAmount - paidAmount),
          steps,
          createdAt: d.created_at,
          notes: (meta.notes as string) || '',
        });
      }
    }

    return { success: true, workOrders: orders };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

export async function updateCardioWorkOrderStepAction(
  documentId: string,
  stepId: string,
  completed: boolean,
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) return { success: false, error: securityCheck.error };
    if (!isValidUUID(documentId)) return { success: false, error: 'ID de orden no válido.' };

    const { data: doc, error: fetchErr } = await supabaseAdmin
      .from('documents')
      .select('id, metadata, status')
      .eq('id', documentId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !doc) return { success: false, error: 'Orden no encontrada.' };

    const meta = (doc.metadata || {}) as Record<string, any>;
    const steps: CardioWorkOrderStep[] = Array.isArray(meta.steps) ? [...meta.steps] : [];
    const idx = steps.findIndex((s) => s.id === stepId);
    if (idx === -1) return { success: false, error: 'Etapa no encontrada.' };

    steps[idx] = {
      ...steps[idx],
      completed,
      completed_at: completed ? new Date().toISOString() : null,
    };
    const allDone = steps.every((s) => s.completed);

    const { error: updErr } = await supabaseAdmin
      .from('documents')
      .update({
        metadata: { ...meta, steps },
        status: allDone ? 'completado' : 'en_proceso',
      })
      .eq('id', documentId)
      .eq('tenant_id', tenantId);

    if (updErr) return { success: false, error: updErr.message };
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}
