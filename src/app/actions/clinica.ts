'use server';

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { isValidUUID, isTemporaryId } from '@/lib/core/uuid';
import { ActionActor } from './entities';

export interface ClinicalMedicalProfile {
  bloodType?: string;
  allergies?: string;
  chronicConditions?: string;
  currentMedications?: string;
  surgicalHistory?: string;
  familyHistory?: string;
  birthDate?: string;
  biologicalSex?: 'M' | 'F' | 'Otro';
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  insuranceProvider?: string;
  insurancePolicyNumber?: string;
  primary_doctor_id?: string;
  primary_doctor_name?: string;
  last_attended_by_id?: string;
  last_attended_by_name?: string;
  last_attended_specialty?: string;
  last_attended_at?: string;
  updatedAt?: string;
  [key: string]: any;
}

export interface ClinicalVitalsEntry {
  id?: string;
  recordedAt: string;
  specialtyId?: string;
  doctorName?: string;
  weightKg?: number;
  heightCm?: number;
  bmi?: number;
  systolicBP?: number;
  diastolicBP?: number;
  map?: number;
  heartRateBpm?: number;
  respiratoryRateRpm?: number;
  temperatureC?: number;
  spo2Percent?: number;
  glucoseMgDl?: number;
  headCircumferenceCm?: number;
  painScaleEva?: number;
  [key: string]: any;
}

export interface ClinicalEncounterRecord {
  id: string;
  createdAt: string;
  specialtyId: string;
  doctorId?: string;
  doctorName: string;
  doctorLicense?: string;
  vitals?: ClinicalVitalsEntry;
  chiefComplaint: string;
  soap: {
    subjective: string;
    objective: string;
    assessment: string;
    cie10Code?: string;
    plan: string;
  };
  prescription?: {
    medications: string;
    instructions: string;
    labOrders?: string;
  };
  selectedProcedures?: Array<{
    id: string;
    code: string;
    name: string;
    price: number;
    sessionsRequired?: number;
    stages?: any[];
  }>;
  specialtySnapshot?: Record<string, any>;
}

/**
 * Obtiene el expediente clínico integral de un paciente desde `entities.metadata`,
 * devolviendo `medical_profile`, `vitals_history`, `specialties_state` y `clinical_encounters`.
 */
export async function getClinicalPatientRecordAction(
  tenantId: string,
  patientId: string,
  actor: ActionActor
): Promise<{
  success: boolean;
  patient?: {
    id: string;
    name: string;
    tax_id?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
  };
  medical_profile: ClinicalMedicalProfile;
  vitals_history: ClinicalVitalsEntry[];
  specialties_state: Record<string, any>;
  clinical_encounters: ClinicalEncounterRecord[];
  entity_records?: any[];
  attachments?: any[];
  orders?: any[];
  record?: {
    medical_profile: ClinicalMedicalProfile;
    vitals_history: ClinicalVitalsEntry[];
    specialties_state: Record<string, any>;
    clinical_encounters: ClinicalEncounterRecord[];
  };
  error?: string;
}> {
  try {
    const emptyRecord = {
      medical_profile: {},
      vitals_history: [],
      specialties_state: {},
      clinical_encounters: [],
    };

    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return {
        success: false,
        ...emptyRecord,
        error: securityCheck.error || 'Acceso multi-tenant denegado.',
      };
    }

    if (!patientId || !isValidUUID(patientId) || isTemporaryId(patientId)) {
      return {
        success: true,
        ...emptyRecord,
        record: emptyRecord,
      };
    }

    const { data: entity, error } = await supabaseAdmin
      .from('entities')
      .select('id, name, tax_id, phone, email, address, metadata')
      .eq('id', patientId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (error) {
      return {
        success: false,
        ...emptyRecord,
        error: error.message,
      };
    }

    if (!entity) {
      return {
        success: false,
        ...emptyRecord,
        error: 'Paciente no encontrado en la empresa actual.',
      };
    }

    const meta = (entity.metadata || {}) as Record<string, any>;

    const medical_profile: ClinicalMedicalProfile =
      meta.medical_profile && typeof meta.medical_profile === 'object'
        ? meta.medical_profile
        : {};

    const vitals_history: ClinicalVitalsEntry[] = Array.isArray(meta.vitals_history)
      ? meta.vitals_history
      : [];

    const specialties_state: Record<string, any> =
      meta.specialties_state && typeof meta.specialties_state === 'object'
        ? meta.specialties_state
        : {};

    const clinical_encounters: ClinicalEncounterRecord[] = Array.isArray(meta.clinical_encounters)
      ? meta.clinical_encounters
      : [];

    // Unificación aditiva: leer también entity_records, entity_attachments y órdenes POS del paciente
    let entity_records: any[] = Array.isArray(meta.records) ? meta.records : [];
    try {
      const { data: recRows, error: recErr } = await supabaseAdmin
        .from('entity_records')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('entity_id', patientId)
        .neq('record_type', 'dental_chart')
        .is('deleted_at', null)
        .order('record_date', { ascending: false })
        .limit(200);
      if (!recErr && Array.isArray(recRows)) {
        entity_records = recRows;
      }
    } catch {}

    let attachments: any[] = Array.isArray(meta.attachments) ? meta.attachments : [];
    try {
      const { data: attRows, error: attErr } = await supabaseAdmin
        .from('entity_attachments')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('entity_id', patientId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(200);
      if (!attErr && Array.isArray(attRows)) {
        attachments = attRows;
      }
    } catch {}

    let orders: any[] = [];
    try {
      const { data: docRows } = await supabaseAdmin
        .from('documents')
        .select('id, document_number, type, status, total_amount, metadata, created_at')
        .eq('tenant_id', tenantId)
        .eq('entity_id', patientId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (Array.isArray(docRows)) {
        orders = docRows.filter((d: any) => {
          const src = d.metadata?.source || '';
          return ['clinica', 'ginecologia', 'ginecologia_surgery'].includes(src);
        });
      }
    } catch {}

    return {
      success: true,
      patient: {
        id: entity.id,
        name: entity.name,
        tax_id: entity.tax_id,
        phone: entity.phone,
        email: entity.email,
        address: entity.address,
      },
      medical_profile,
      vitals_history,
      specialties_state,
      clinical_encounters,
      entity_records,
      attachments,
      orders,
      record: {
        medical_profile,
        vitals_history,
        specialties_state,
        clinical_encounters,
      },
    };
  } catch (err: unknown) {
    console.error('[getClinicalPatientRecordAction]:', err);
    return {
      success: false,
      medical_profile: {},
      vitals_history: [],
      specialties_state: {},
      clinical_encounters: [],
      error: (err as Error).message,
    };
  }
}

/**
 * Guarda una nueva consulta médica multi-especialidad (Encuentro Clínico SOAP + Récipe + Signos Vitales)
 * actualizando `entities.metadata` del paciente.
 */
export async function saveClinicalEncounterAction(
  tenantId: string,
  payload: {
    patientId: string;
    appointmentId?: string;
    specialtyId: string;
    doctorId?: string;
    doctorName: string;
    doctorLicense?: string;
    vitals?: any;
    medicalProfileUpdates?: any;
    specialtyStateUpdates?: any;
    chiefComplaint: string;
    soap: {
      subjective: string;
      objective: string;
      assessment: string;
      cie10Code?: string;
      plan: string;
    };
    prescription?: {
      medications: string;
      instructions: string;
      labOrders?: string;
    };
    selectedProcedures?: Array<{
      id: string;
      code: string;
      name: string;
      price: number;
      sessionsRequired?: number;
      stages?: any[];
    }>;
  },
  actor: ActionActor
): Promise<{
  success: boolean;
  encounter?: ClinicalEncounterRecord;
  medical_profile?: ClinicalMedicalProfile;
  vitals_history?: ClinicalVitalsEntry[];
  specialties_state?: Record<string, any>;
  clinical_encounters?: ClinicalEncounterRecord[];
  error?: string;
}> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return {
        success: false,
        error: securityCheck.error || 'Acceso multi-tenant denegado.',
      };
    }

    if (!payload.patientId || !isValidUUID(payload.patientId) || isTemporaryId(payload.patientId)) {
      return {
        success: false,
        error: 'ID de paciente inválido o temporal. Seleccione un paciente registrado.',
      };
    }

    const { data: entity, error: fetchErr } = await supabaseAdmin
      .from('entities')
      .select('id, name, metadata')
      .eq('id', payload.patientId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !entity) {
      return {
        success: false,
        error: fetchErr?.message || 'No se encontró el expediente del paciente.',
      };
    }

    const nowIso = new Date().toISOString();
    const currentMeta = (entity.metadata || {}) as Record<string, any>;

    // 1. Actualizar perfil médico (alergias, antecedentes, grupo sanguíneo, etc.)
    const currentProfile: ClinicalMedicalProfile =
      currentMeta.medical_profile && typeof currentMeta.medical_profile === 'object'
        ? currentMeta.medical_profile
        : {};

    const updatedMedicalProfile: ClinicalMedicalProfile = {
      ...currentProfile,
      ...(payload.medicalProfileUpdates || {}),
      primary_doctor_id:
        currentProfile.primary_doctor_id || payload.doctorId || undefined,
      primary_doctor_name:
        currentProfile.primary_doctor_name || (payload.doctorId ? payload.doctorName : undefined),
      last_attended_by_id: payload.doctorId || currentProfile.last_attended_by_id,
      last_attended_by_name: payload.doctorName || actor.email,
      last_attended_specialty: payload.specialtyId,
      last_attended_at: nowIso,
      updatedAt: nowIso,
    };

    // 2. Agregar signos vitales al historial si fueron suministrados
    const currentVitalsHistory: ClinicalVitalsEntry[] = Array.isArray(currentMeta.vitals_history)
      ? currentMeta.vitals_history
      : [];

    let newVitalsEntry: ClinicalVitalsEntry | undefined;
    const updatedVitalsHistory = [...currentVitalsHistory];

    if (payload.vitals && typeof payload.vitals === 'object' && Object.keys(payload.vitals).length > 0) {
      const createdVitals: ClinicalVitalsEntry = {
        ...payload.vitals,
        id: `vit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recordedAt: nowIso,
        specialtyId: payload.specialtyId,
        doctorName: payload.doctorName,
      };
      newVitalsEntry = createdVitals;
      updatedVitalsHistory.unshift(createdVitals);
    }

    // 3. Actualizar el estado específico de la especialidad (ej. FUR obstétrica, odontograma/refracción, mapa dermatológico)
    const currentSpecialtiesState: Record<string, any> =
      currentMeta.specialties_state && typeof currentMeta.specialties_state === 'object'
        ? currentMeta.specialties_state
        : {};

    const updatedSpecialtiesState: Record<string, any> = {
      ...currentSpecialtiesState,
    };

    if (payload.specialtyStateUpdates && typeof payload.specialtyStateUpdates === 'object') {
      updatedSpecialtiesState[payload.specialtyId] = {
        ...(currentSpecialtiesState[payload.specialtyId] || {}),
        ...payload.specialtyStateUpdates,
        updatedAt: nowIso,
      };
    }

    // 4. Construir y añadir el nuevo encuentro clínico a `clinical_encounters`
    const currentEncounters: ClinicalEncounterRecord[] = Array.isArray(currentMeta.clinical_encounters)
      ? currentMeta.clinical_encounters
      : [];

    const newEncounter: ClinicalEncounterRecord = {
      id: `enc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: nowIso,
      specialtyId: payload.specialtyId,
      doctorId: payload.doctorId,
      doctorName: payload.doctorName || actor.email,
      doctorLicense: payload.doctorLicense,
      vitals: newVitalsEntry,
      chiefComplaint: payload.chiefComplaint,
      soap: {
        subjective: payload.soap?.subjective || '',
        objective: payload.soap?.objective || '',
        assessment: payload.soap?.assessment || '',
        cie10Code: payload.soap?.cie10Code || '',
        plan: payload.soap?.plan || '',
      },
      prescription: payload.prescription,
      selectedProcedures: payload.selectedProcedures || [],
      specialtySnapshot:
        payload.specialtyStateUpdates && typeof payload.specialtyStateUpdates === 'object'
          ? { ...payload.specialtyStateUpdates }
          : undefined,
    };

    const updatedEncounters: ClinicalEncounterRecord[] = [newEncounter, ...currentEncounters];

    const updatedMetadata = {
      ...currentMeta,
      medical_profile: updatedMedicalProfile,
      vitals_history: updatedVitalsHistory,
      specialties_state: updatedSpecialtiesState,
      clinical_encounters: updatedEncounters,
      last_clinical_visit: nowIso,
    };

    const { error: updateErr } = await supabaseAdmin
      .from('entities')
      .update({ metadata: updatedMetadata })
      .eq('id', payload.patientId)
      .eq('tenant_id', tenantId);

    if (updateErr) {
      return {
        success: false,
        error: updateErr.message,
      };
    }

    // Si viene de una cita en Agenda, marcarla completada automáticamente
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
      action: 'clinical_encounter.saved',
      target_type: 'entity',
      target_id: payload.patientId,
      metadata: {
        encounterId: newEncounter.id,
        specialtyId: payload.specialtyId,
        cie10Code: payload.soap?.cie10Code,
        doctorName: payload.doctorName,
      },
    });

    return {
      success: true,
      encounter: newEncounter,
      medical_profile: updatedMedicalProfile,
      vitals_history: updatedVitalsHistory,
      specialties_state: updatedSpecialtiesState,
      clinical_encounters: updatedEncounters,
    };
  } catch (err: unknown) {
    console.error('[saveClinicalEncounterAction]:', err);
    return {
      success: false,
      error: (err as Error).message,
    };
  }
}

/**
 * Despacha una orden médica multi-especialidad hacia Caja POS (`type: 'quotation'`, `status: 'draft'`)
 * e inyecta los pasos clínicos (`steps` + `kanban_status: 'pending'`) para que también aparezca en Kanban
 * cuando incluye paquetes de rehabilitación o procedimientos multisesión.
 */
export async function dispatchClinicalOrderToPOSAction(
  tenantId: string,
  payload: {
    patientId: string;
    patientName: string;
    specialtyId: string;
    specialtyName: string;
    doctorId?: string;
    doctorName: string;
    doctorCommissionPercent?: number;
    appointmentId?: string;
    items: Array<{
      id: string;
      code: string;
      name: string;
      price: number;
      quantity: number;
      sessionsRequired?: number;
      stages?: any[];
    }>;
    notes?: string;
  },
  actor: ActionActor
): Promise<{
  success: boolean;
  documentId?: string;
  documentNumber?: string;
  totalAmount?: number;
  error?: string;
}> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return {
        success: false,
        error: securityCheck.error || 'Acceso multi-tenant denegado.',
      };
    }

    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      return {
        success: false,
        error: 'Debe seleccionar al menos un procedimiento o servicio médico para enviar a Caja POS.',
      };
    }

    const safeEntityId =
      payload.patientId && isValidUUID(payload.patientId) && !isTemporaryId(payload.patientId)
        ? payload.patientId
        : null;

    const subtotalAmount = Number(
      payload.items
        .reduce((acc, item) => acc + Number(item.price || 0) * Number(item.quantity || 1), 0)
        .toFixed(2)
    );

    const cartLines = payload.items.map((item) => {
      const qty = Number(item.quantity || 1);
      const unitPrice = Number(item.price || 0);
      return {
        id: item.id,
        item_id: isValidUUID(item.id) ? item.id : null,
        code: item.code,
        name: item.name,
        description: `[${item.code}] ${item.name}`,
        price: unitPrice,
        unit_price: unitPrice,
        quantity: qty,
        subtotal: Number((unitPrice * qty).toFixed(2)),
        sessionsRequired: item.sessionsRequired || 1,
        stages: item.stages || [],
      };
    });

    // Construir etapas (steps) para seguimiento en tablero Kanban de Órdenes Clínicas
    const steps: Array<{
      id: string;
      title: string;
      order: number;
      sessionNumber?: number;
      completed: boolean;
      completed_at: string | null;
    }> = [];

    let stepOrder = 1;
    for (const item of payload.items) {
      if (Array.isArray(item.stages) && item.stages.length > 0) {
        for (const stg of item.stages) {
          steps.push({
            id: `${item.id}-${stg.id || stepOrder}-${Math.random().toString(36).slice(2, 5)}`,
            title: `${item.name}: ${stg.title}`,
            order: stepOrder++,
            sessionNumber: stg.sessionNumber || 1,
            completed: false,
            completed_at: null,
          });
        }
      } else {
        steps.push({
          id: `step-med-${stepOrder}-${Math.random().toString(36).slice(2, 6)}`,
          title: `${item.code ? `[${item.code}] ` : ''}${item.name}`,
          order: stepOrder++,
          sessionNumber: 1,
          completed: false,
          completed_at: null,
        });
      }
    }

    const docNumber = `CLI-${Date.now().toString().slice(-6)}`;
    const nowIso = new Date().toISOString();

    const docMetadata = {
      title: `Clínica (${payload.specialtyName}) — ${payload.patientName}`,
      source: 'clinica',
      pipeline: 'clinica',
      payment_status: 'pending_cashier',
      specialty_id: payload.specialtyId,
      specialty_name: payload.specialtyName,
      doctor_id: payload.doctorId,
      doctor_name: payload.doctorName,
      doctor_commission_percent: payload.doctorCommissionPercent ?? 0,
      appointment_id: payload.appointmentId,
      patient_name: payload.patientName,
      cart_lines: cartLines,
      items: cartLines.map((line) => ({
        id: line.id,
        code: line.code,
        procedureName: line.name,
        name: line.name,
        cost: line.price,
        price: line.price,
        quantity: line.quantity,
      })),
      kanban_status: 'pending',
      process_mode: 'step_by_step',
      steps,
      total_amount: subtotalAmount,
      paid_amount: 0,
      notes: payload.notes || '',
      created_by: actor.email,
      issue_date: nowIso,
    };

    const { data: newDoc, error: docErr } = await supabaseAdmin
      .from('documents')
      .insert({
        tenant_id: tenantId,
        entity_id: safeEntityId,
        type: 'quotation',
        status: 'draft',
        document_number: docNumber,
        subtotal_amount: subtotalAmount,
        tax_amount: 0,
        total_amount: subtotalAmount,
        metadata: docMetadata,
      })
      .select('id, document_number')
      .single();

    if (docErr || !newDoc) {
      console.error('[dispatchClinicalOrderToPOSAction]:', docErr);
      return {
        success: false,
        error: docErr?.message || 'Error al despachar la orden médica a Caja POS.',
      };
    }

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
      action: 'clinical_order.dispatched_to_pos',
      target_type: 'document',
      target_id: newDoc.id,
      metadata: {
        patientId: payload.patientId,
        patientName: payload.patientName,
        specialtyId: payload.specialtyId,
        totalAmount: subtotalAmount,
        itemsCount: payload.items.length,
      },
    });

    return {
      success: true,
      documentId: newDoc.id,
      documentNumber: newDoc.document_number,
      totalAmount: subtotalAmount,
    };
  } catch (err: unknown) {
    console.error('[dispatchClinicalOrderToPOSAction]:', err);
    return {
      success: false,
      error: (err as Error).message,
    };
  }
}

export interface MedicalControlTowerDoctorStat {
  doctorId: string;
  doctorName: string;
  specialty: string;
  licenseNumber?: string;
  commissionPercent: number;
  patientScope: 'all_clinic' | 'assigned_only';
  allowedSpecialties: string[];
  allowedProcedureCodes: string[];
  encountersCount: number;
  appointmentsCompleted: number;
  appointmentsPending: number;
  revenueUSD: number;
  estimatedCommissionUSD: number;
  assignedPatientsCount: number;
}

export interface MedicalControlTowerSpecialtyStat {
  specialtyKey: string;
  label: string;
  encountersCount: number;
  revenueUSD: number;
  pendingOrdersCount: number;
  doctorsCount: number;
}

export interface MedicalControlTowerPatientRow {
  id: string;
  name: string;
  taxId?: string | null;
  phone?: string | null;
  primaryDoctorId?: string;
  primaryDoctorName?: string;
  lastAttendedById?: string;
  lastAttendedByName?: string;
  lastAttendedSpecialty?: string;
  lastAttendedAt?: string;
  totalEncounters: number;
  specialtiesVisited: string[];
}

export interface MedicalControlTowerResult {
  period: 'today' | 'week' | 'month' | 'year' | 'all';
  exchangeRate: number;
  totalEncounters: number;
  totalRevenueUSD: number;
  totalEstimatedFeesUSD: number;
  pendingPOSOrdersCount: number;
  pendingPOSAmountUSD: number;
  appointmentsScheduled: number;
  appointmentsCompleted: number;
  appointmentsCancelled: number;
  specialtyStats: MedicalControlTowerSpecialtyStat[];
  doctorStats: MedicalControlTowerDoctorStat[];
  patientTraceability: MedicalControlTowerPatientRow[];
}

function getCaracasDateBounds(period: 'today' | 'week' | 'month' | 'year' | 'all'): string | null {
  if (period === 'all') return null;
  const nowCaracas = new Date(
    new Date().toLocaleString('en-US', { timeZone: 'America/Caracas' })
  );
  const start = new Date(nowCaracas);
  start.setHours(0, 0, 0, 0);
  if (period === 'week') start.setDate(start.getDate() - 7);
  else if (period === 'month') start.setDate(1);
  else if (period === 'year') {
    start.setMonth(0, 1);
  }
  return start.toISOString();
}

const SPECIALTY_DISPLAY_MAP: Record<string, string> = {
  med_general: 'Medicina General e Interna',
  med_cardiologia: 'Cardiología & Vascular',
  cardiologia: 'Cardiología & Vascular',
  med_ginecologia: 'Ginecología & Obstetricia',
  ginecologia: 'Ginecología & Obstetricia',
  med_pediatria: 'Pediatría & Puericultura',
  pediatria: 'Pediatría & Puericultura',
  med_dermatologia: 'Dermatología & Estética',
  dermatologia: 'Dermatología & Estética',
  med_traumatologia: 'Traumatología & Fisio',
  traumatologia: 'Traumatología & Fisio',
  med_oftalmologia: 'Oftalmología & Optometría',
  oftalmologia: 'Oftalmología & Optometría',
  odontologia: 'Odontología & Ortodoncia',
};

/**
 * Torre de Control Médica (/clinica): consolida actividad de TODOS los módulos médicos,
 * rendimiento por especialidad y médico, órdenes en POS y trazabilidad de pacientes.
 */
export async function getMedicalControlTowerAction(
  tenantId: string,
  period: 'today' | 'week' | 'month' | 'year' | 'all' = 'month',
  actor: ActionActor
): Promise<{ success: boolean; data?: MedicalControlTowerResult; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const startIso = getCaracasDateBounds(period);

    const [tenantRes, employeesRes, customersRes, docsRes, apptsRes] = await Promise.all([
      supabaseAdmin.from('tenants').select('metadata').eq('id', tenantId).maybeSingle(),
      supabaseAdmin
        .from('entities')
        .select('id, name, email, role, metadata')
        .eq('tenant_id', tenantId)
        .eq('type', 'employee')
        .limit(200),
      supabaseAdmin
        .from('entities')
        .select('id, name, tax_id, phone, metadata')
        .eq('tenant_id', tenantId)
        .eq('type', 'customer')
        .limit(1000),
      supabaseAdmin
        .from('documents')
        .select('id, type, status, total_amount, metadata, created_at')
        .eq('tenant_id', tenantId)
        .in('type', ['invoice', 'quotation', 'work_order'])
        .order('created_at', { ascending: false })
        .limit(1000),
      supabaseAdmin
        .from('appointments')
        .select('id, employee_id, client_id, status, start_time, metadata')
        .eq('tenant_id', tenantId)
        .order('start_time', { ascending: false })
        .limit(1000),
    ]);

    const tenantMeta = (tenantRes.data?.metadata || {}) as Record<string, any>;
    const exchangeRate = Number(tenantMeta.exchange_rate?.rate || tenantMeta.exchange_rate || 0);

    const employees = (employeesRes.data || []) as any[];
    const customers = (customersRes.data || []) as any[];
    const docs = (docsRes.data || []) as any[];
    const appts = (apptsRes.data || []) as any[];

    const inPeriod = (iso?: string | null) => {
      if (!startIso) return true;
      if (!iso) return false;
      return iso >= startIso;
    };

    const docStatsMap = new Map<string, MedicalControlTowerDoctorStat>();
    const specStatsMap = new Map<string, MedicalControlTowerSpecialtyStat>();

    const ensureSpec = (rawKey: string) => {
      const normalized = rawKey.startsWith('med_') ? rawKey : (rawKey === 'odontologia' ? 'odontologia' : `med_${rawKey}`);
      const existing = specStatsMap.get(normalized);
      if (existing) return existing;
      const entry: MedicalControlTowerSpecialtyStat = {
        specialtyKey: normalized,
        label: SPECIALTY_DISPLAY_MAP[normalized] || SPECIALTY_DISPLAY_MAP[rawKey] || normalized,
        encountersCount: 0,
        revenueUSD: 0,
        pendingOrdersCount: 0,
        doctorsCount: 0,
      };
      specStatsMap.set(normalized, entry);
      return entry;
    };

    for (const emp of employees) {
      const meta = (emp.metadata || {}) as Record<string, any>;
      const isMedical = Boolean(
        meta.is_doctor ||
          meta.is_dentist ||
          meta.is_gineco ||
          meta.doctor_config?.is_active ||
          meta.dentist_config?.is_active ||
          meta.module === 'clinica' ||
          meta.module === 'ginecologia' ||
          meta.module === 'cardiologia' ||
          meta.module === 'odontologia' ||
          (Array.isArray(meta.modules) &&
            meta.modules.some((m: string) =>
              ['clinica', 'ginecologia', 'cardiologia', 'odontologia', 'pediatria', 'dermatologia', 'traumatologia', 'oftalmologia'].includes(m)
            ))
      );
      if (!isMedical && employees.length > 0 && (meta.is_barber || meta.is_groomer)) continue;

      const rawSpec =
        meta.doctor_config?.specialty ||
        meta.dentist_config?.specialty ||
        meta.specialty ||
        (meta.is_dentist ? 'odontologia' : meta.is_gineco ? 'ginecologia' : 'med_general');
      const allowedSpecialties: string[] = Array.isArray(meta.doctor_config?.allowed_specialties) && meta.doctor_config.allowed_specialties.length > 0
        ? meta.doctor_config.allowed_specialties
        : [rawSpec];
      const allowedCodes: string[] = Array.isArray(meta.doctor_config?.allowed_procedure_codes)
        ? meta.doctor_config.allowed_procedure_codes
        : [];
      const commPct = Number(meta.doctor_config?.commission_percent ?? meta.dentist_config?.commission_percent ?? meta.commission_percent ?? 50);

      docStatsMap.set(emp.id, {
        doctorId: emp.id,
        doctorName: emp.name,
        specialty: SPECIALTY_DISPLAY_MAP[rawSpec] || rawSpec,
        licenseNumber: meta.doctor_config?.license_number || meta.license_number || undefined,
        commissionPercent: commPct,
        patientScope: meta.doctor_config?.patient_scope === 'assigned_only' ? 'assigned_only' : 'all_clinic',
        allowedSpecialties,
        allowedProcedureCodes: allowedCodes,
        encountersCount: 0,
        appointmentsCompleted: 0,
        appointmentsPending: 0,
        revenueUSD: 0,
        estimatedCommissionUSD: 0,
        assignedPatientsCount: 0,
      });

      for (const sKey of allowedSpecialties) {
        ensureSpec(sKey).doctorsCount += 1;
      }
    }

    let totalEncounters = 0;
    const patientTraceability: MedicalControlTowerPatientRow[] = [];

    for (const cust of customers) {
      const meta = (cust.metadata || {}) as Record<string, any>;
      const profile = (meta.medical_profile || {}) as ClinicalMedicalProfile;
      const clinEnc = Array.isArray(meta.clinical_encounters) ? meta.clinical_encounters : [];
      const ginecoEnc = Array.isArray(meta.gineco_encounters) ? meta.gineco_encounters : [];
      const cardioEnc = Array.isArray(meta.cardio_encounters) ? meta.cardio_encounters : [];
      const cardioStudies = Array.isArray(meta.cardio_studies) ? meta.cardio_studies : [];

      const allVisits = [
        ...clinEnc.map((e: any) => ({
          date: e.createdAt,
          doctorId: e.doctorId,
          doctorName: e.doctorName,
          specialty: e.specialtyId || 'med_general',
        })),
        ...ginecoEnc.map((e: any) => ({
          date: e.createdAt || e.created_at,
          doctorId: e.doctorId || e.metadata?.doctorId,
          doctorName: e.doctorName || e.metadata?.doctorName,
          specialty: 'med_ginecologia',
        })),
        ...cardioEnc.map((e: any) => ({
          date: e.createdAt,
          doctorId: e.doctorId,
          doctorName: e.doctorName,
          specialty: 'med_cardiologia',
        })),
        ...cardioStudies.map((s: any) => ({
          date: s.createdAt,
          doctorId: s.doctorId,
          doctorName: s.doctorName,
          specialty: 'med_cardiologia',
        })),
      ].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

      if (profile.primary_doctor_id && docStatsMap.has(profile.primary_doctor_id)) {
        docStatsMap.get(profile.primary_doctor_id)!.assignedPatientsCount += 1;
      }

      for (const v of allVisits) {
        if (!inPeriod(v.date)) continue;
        totalEncounters += 1;
        ensureSpec(v.specialty).encountersCount += 1;
        if (v.doctorId && docStatsMap.has(v.doctorId)) {
          docStatsMap.get(v.doctorId)!.encountersCount += 1;
        }
      }

      const latest = allVisits[0];
      if (allVisits.length > 0 || profile.primary_doctor_id || profile.last_attended_by_name) {
        patientTraceability.push({
          id: cust.id,
          name: cust.name,
          taxId: cust.tax_id,
          phone: cust.phone,
          primaryDoctorId: profile.primary_doctor_id,
          primaryDoctorName: profile.primary_doctor_name,
          lastAttendedById: profile.last_attended_by_id || latest?.doctorId,
          lastAttendedByName: profile.last_attended_by_name || latest?.doctorName,
          lastAttendedSpecialty: profile.last_attended_specialty || latest?.specialty,
          lastAttendedAt: profile.last_attended_at || latest?.date,
          totalEncounters: allVisits.length,
          specialtiesVisited: Array.from(new Set(allVisits.map((v) => v.specialty).filter(Boolean))),
        });
      }
    }

    patientTraceability.sort(
      (a, b) => new Date(b.lastAttendedAt || 0).getTime() - new Date(a.lastAttendedAt || 0).getTime()
    );

    let totalRevenueUSD = 0;
    let totalEstimatedFeesUSD = 0;
    let pendingPOSOrdersCount = 0;
    let pendingPOSAmountUSD = 0;

    for (const d of docs) {
      const meta = (d.metadata || {}) as Record<string, any>;
      if (meta.actual_type === 'journal_entry' || meta.is_annulled || d.status === 'cancelled' || d.status === 'annulled') {
        continue;
      }
      const isMedicalDoc = Boolean(
        meta.specialty_id ||
          meta.is_medical_order ||
          meta.is_gineco_order ||
          meta.is_cardio_order ||
          meta.is_dental_order ||
          meta.origin_module === 'ginecologia' ||
          meta.origin_module === 'cardiologia' ||
          meta.origin_module === 'clinica' ||
          meta.origin_module === 'odontologia' ||
          meta.doctor_id
      );
      if (!isMedicalDoc) continue;

      const specKey =
        meta.specialty_id ||
        (meta.is_gineco_order || meta.origin_module === 'ginecologia'
          ? 'med_ginecologia'
          : meta.is_cardio_order || meta.origin_module === 'cardiologia'
          ? 'med_cardiologia'
          : meta.is_dental_order || meta.origin_module === 'odontologia'
          ? 'odontologia'
          : 'med_general');

      const docTotal = Number(d.total_amount || 0);
      if (d.type === 'quotation' && d.status === 'draft') {
        pendingPOSOrdersCount += 1;
        pendingPOSAmountUSD += docTotal;
        ensureSpec(specKey).pendingOrdersCount += 1;
      }

      if (!inPeriod(d.created_at)) continue;

      if (d.type === 'invoice' || d.status === 'paid' || d.status === 'completed' || d.status === 'invoiced') {
        totalRevenueUSD += docTotal;
        ensureSpec(specKey).revenueUSD += docTotal;
        const docId = meta.doctor_id || meta.specialist_id;
        if (docId && docStatsMap.has(docId)) {
          const stat = docStatsMap.get(docId)!;
          stat.revenueUSD += docTotal;
          const pct = Number(meta.doctor_commission_percent ?? stat.commissionPercent ?? 0);
          const fee = Number(((docTotal * pct) / 100).toFixed(2));
          stat.estimatedCommissionUSD += fee;
          totalEstimatedFeesUSD += fee;
        }
      }
    }

    let appointmentsScheduled = 0;
    let appointmentsCompleted = 0;
    let appointmentsCancelled = 0;

    for (const a of appts) {
      if (!inPeriod(a.start_time)) continue;
      if (a.status === 'cancelled') {
        appointmentsCancelled += 1;
      } else if (a.status === 'completed') {
        appointmentsCompleted += 1;
        if (a.employee_id && docStatsMap.has(a.employee_id)) {
          docStatsMap.get(a.employee_id)!.appointmentsCompleted += 1;
        }
      } else {
        appointmentsScheduled += 1;
        if (a.employee_id && docStatsMap.has(a.employee_id)) {
          docStatsMap.get(a.employee_id)!.appointmentsPending += 1;
        }
      }
    }

    return {
      success: true,
      data: {
        period,
        exchangeRate,
        totalEncounters,
        totalRevenueUSD: Number(totalRevenueUSD.toFixed(2)),
        totalEstimatedFeesUSD: Number(totalEstimatedFeesUSD.toFixed(2)),
        pendingPOSOrdersCount,
        pendingPOSAmountUSD: Number(pendingPOSAmountUSD.toFixed(2)),
        appointmentsScheduled,
        appointmentsCompleted,
        appointmentsCancelled,
        specialtyStats: Array.from(specStatsMap.values()).sort((a, b) => b.revenueUSD - a.revenueUSD || b.encountersCount - a.encountersCount),
        doctorStats: Array.from(docStatsMap.values()).sort((a, b) => b.revenueUSD - a.revenueUSD || b.encountersCount - a.encountersCount),
        patientTraceability: patientTraceability.slice(0, 200),
      },
    };
  } catch (err: unknown) {
    console.error('[getMedicalControlTowerAction]:', err);
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Actualiza la matriz de procedimientos permitidos, especialidades, precios y visibilidad
 * de un médico específico desde la Torre de Control /clinica (sincronizado con /equipo y Agenda).
 */
export async function updateDoctorClinicalMatrixAction(
  tenantId: string,
  doctorId: string,
  matrix: {
    allowedSpecialties: string[];
    allowedProcedureCodes: string[];
    customProcedurePrices?: Record<string, number>;
    syncedServices?: Array<{ id: string; name: string; durationMinutes: number; price: number }>;
    commissionPercent?: number;
    licenseNumber?: string;
    patientScope: 'all_clinic' | 'assigned_only';
  },
  actor: ActionActor
): Promise<{ success: boolean; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }
    if (!['owner', 'manager', 'superadmin', 'admin'].includes(String(actor.role || '').toLowerCase())) {
      return { success: false, error: 'Solo dirección médica o administración puede editar permisos por médico.' };
    }
    if (!isValidUUID(doctorId) || isTemporaryId(doctorId)) {
      return { success: false, error: 'ID de médico inválido.' };
    }

    const { data: docRow, error: fetchErr } = await supabaseAdmin
      .from('entities')
      .select('id, name, metadata')
      .eq('id', doctorId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !docRow) {
      return { success: false, error: fetchErr?.message || 'Médico no encontrado.' };
    }

    const meta = (docRow.metadata || {}) as Record<string, any>;
    const currentConfig = (meta.doctor_config || {}) as Record<string, any>;
    const primarySpec = matrix.allowedSpecialties[0] || currentConfig.specialty || 'med_general';

    const updatedMeta: Record<string, any> = {
      ...meta,
      is_doctor: true,
      specialty: primarySpec,
      modules: Array.from(
        new Set([
          ...(Array.isArray(meta.modules) ? meta.modules : []),
          'clinica',
          ...matrix.allowedSpecialties.map((s) => s.replace(/^med_/, '')),
        ])
      ),
      doctor_config: {
        ...currentConfig,
        is_active: true,
        specialty: primarySpec,
        allowed_specialties: matrix.allowedSpecialties,
        allowed_procedure_codes: matrix.allowedProcedureCodes,
        custom_procedure_prices: matrix.customProcedurePrices || currentConfig.custom_procedure_prices || {},
        patient_scope: matrix.patientScope,
        commission_percent:
          typeof matrix.commissionPercent === 'number'
            ? matrix.commissionPercent
            : Number(currentConfig.commission_percent ?? meta.commission_percent ?? 50),
        license_number: matrix.licenseNumber ?? currentConfig.license_number ?? '',
        updated_at: new Date().toISOString(),
      },
      ...(Array.isArray(matrix.syncedServices) ? { services: matrix.syncedServices } : {}),
    };

    const { error: updErr } = await supabaseAdmin
      .from('entities')
      .update({ metadata: updatedMeta })
      .eq('id', doctorId)
      .eq('tenant_id', tenantId);

    if (updErr) return { success: false, error: updErr.message };

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'doctor_matrix.updated',
      target_type: 'entity',
      target_id: doctorId,
      metadata: {
        doctorName: docRow.name,
        allowedSpecialties: matrix.allowedSpecialties,
        allowedProceduresCount: matrix.allowedProcedureCodes.length,
        patientScope: matrix.patientScope,
      },
    });

    return { success: true };
  } catch (err: unknown) {
    console.error('[updateDoctorClinicalMatrixAction]:', err);
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Asigna o transfiere el Médico Titular de un paciente dentro de la clínica.
 */
export async function assignPatientPrimaryDoctorAction(
  tenantId: string,
  patientId: string,
  doctorId: string,
  doctorName: string,
  actor: ActionActor
): Promise<{ success: boolean; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }
    if (!isValidUUID(patientId) || isTemporaryId(patientId)) {
      return { success: false, error: 'ID de paciente inválido.' };
    }

    const { data: patRow, error: fetchErr } = await supabaseAdmin
      .from('entities')
      .select('id, name, metadata')
      .eq('id', patientId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !patRow) {
      return { success: false, error: fetchErr?.message || 'Paciente no encontrado.' };
    }

    const meta = (patRow.metadata || {}) as Record<string, any>;
    const currentProfile = (meta.medical_profile || {}) as Record<string, any>;
    const updatedMeta = {
      ...meta,
      medical_profile: {
        ...currentProfile,
        primary_doctor_id: doctorId || undefined,
        primary_doctor_name: doctorName || undefined,
        updatedAt: new Date().toISOString(),
      },
    };

    const { error: updErr } = await supabaseAdmin
      .from('entities')
      .update({ metadata: updatedMeta })
      .eq('id', patientId)
      .eq('tenant_id', tenantId);

    if (updErr) return { success: false, error: updErr.message };

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'patient_primary_doctor.assigned',
      target_type: 'entity',
      target_id: patientId,
      metadata: {
        patientName: patRow.name,
        doctorId,
        doctorName,
      },
    });

    return { success: true };
  } catch (err: unknown) {
    console.error('[assignPatientPrimaryDoctorAction]:', err);
    return { success: false, error: (err as Error).message };
  }
}
