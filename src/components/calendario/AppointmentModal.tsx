'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { isTimeWithinWorkingHours, formatAppointmentTime } from '@/lib/calendario/calendarDateUtils';
import { 
  X, Calendar as CalendarIcon, Clock, User, Briefcase, DollarSign, 
  FileText, Check, Lock, CalendarRange, Building, Palmtree, Coffee, 
  Wrench, ShieldAlert, Sparkles, CheckCircle2, AlertTriangle,
  Search, UserPlus, Users, Plus, Trash2
} from 'lucide-react';
import { Appointment, CreateAppointmentInput, BlockInput, Employee, Service, AppointmentStatus, CourtResource, DEFAULT_SPORTS_COURTS } from '@/types/calendario';
import { Entity } from '@/lib/api/entities';
import { AGENDA_20_COLORS, DEFAULT_AGENDA_COLOR } from '@/lib/calendario/calendarColors';
import { matchesEmployeeService } from '@/lib/services/serviceMatching';
import { isValidUUID } from '@/lib/core/uuid';

export interface AppointmentModalProps {
  isOpen: boolean;
  type?: 'appointment' | 'block';
  onClose: () => void;
  onSave: (input: CreateAppointmentInput) => Promise<void>;
  onSaveBlock?: (input: BlockInput) => Promise<void>;
  onQuickCreateClient?: (input: { name: string; phone?: string; tax_id?: string }) => Promise<Entity | null>;
  employees: Employee[];
  services: Service[];
  clients: Entity[];
  courts?: CourtResource[];
  initialDate?: Date | null;
  initialTime?: string | null;
  initialClientId?: string | null;
  initialLocation?: string | null;
  initialEmployeeId?: string | null;
  existingAppointments?: Appointment[];
}

export const BLOCK_PRESETS = [
  { label: 'Mantenimiento General', icon: '🔧', color: '#f43f5e' },
  { label: 'Feriado / Festivo', icon: '🎉', color: '#8b5cf6' },
  { label: 'Vacaciones', icon: '🏖️', color: '#0284c7' },
  { label: 'Almuerzo / Pausa', icon: '🍽️', color: '#f59e0b' },
  { label: 'Permiso Médico', icon: '🩺', color: '#10b981' },
  { label: 'Capacitación', icon: '📚', color: '#6366f1' },
  { label: 'Remodelación / Obra', icon: '🏗️', color: '#d946ef' },
  { label: 'Cierre Temporal', icon: '🔒', color: '#ef4444' },
];

function toYYYYMMDD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function AppointmentModal({
  isOpen,
  type = 'appointment',
  onClose,
  onSave,
  onSaveBlock,
  onQuickCreateClient,
  employees,
  services,
  clients,
  courts,
  initialDate,
  initialTime,
  initialClientId,
  initialLocation,
  initialEmployeeId,
  existingAppointments = [],
}: AppointmentModalProps) {
  const [allowOutsideHours, setAllowOutsideHours] = useState(false);
  const [title, setTitle] = useState('');
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
  const [serviceId, setServiceId] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [isQuickCreatingClient, setIsQuickCreatingClient] = useState(false);
  const [quickClientName, setQuickClientName] = useState('');
  const [quickClientPhone, setQuickClientPhone] = useState('');
  const [quickClientTaxId, setQuickClientTaxId] = useState('');
  const [isSavingQuickClient, setIsSavingQuickClient] = useState(false);
  const [employeeId, setEmployeeId] = useState(initialEmployeeId || '');
  const [dateStr, setDateStr] = useState(toYYYYMMDD(new Date()));
  const [timeStr, setTimeStr] = useState('09:00');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [status, setStatus] = useState<AppointmentStatus>('scheduled');
  const [price, setPrice] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isGroupClass, setIsGroupClass] = useState(false);
  const [maxCapacity, setMaxCapacity] = useState<number>(4);
  const [groupAttendees, setGroupAttendees] = useState<Array<{ id: string; name: string; phone?: string }>>([]);
  const [customClientName, setCustomClientName] = useState('');
  const [color, setColor] = useState(DEFAULT_AGENDA_COLOR);
  const [location, setLocation] = useState(initialLocation || '');
  const [customLocation, setCustomLocation] = useState('');
  const [isFixedClass, setIsFixedClass] = useState(false);
  const [showAdvancedLocation, setShowAdvancedLocation] = useState(false);
  const hasCourts = Boolean(courts && courts.length > 0);

  const selectedEmp = useMemo(() => employees.find(e => e.id === employeeId), [employees, employeeId]);
  const empSchedule = (selectedEmp?.metadata as any)?.working_hours;
  const scheduleValidation = useMemo(() => {
    if (!employeeId || !empSchedule) return null;
    return isTimeWithinWorkingHours(dateStr, timeStr, durationMinutes, empSchedule);
  }, [employeeId, empSchedule, dateStr, timeStr, durationMinutes]);

  // Detección en tiempo real de colisión / solapamiento para evitar citas duplicadas
  const scheduleConflict = useMemo(() => {
    if (type !== 'appointment' || !dateStr || !timeStr) return null;
    const start = new Date(`${dateStr}T${timeStr}:00`).getTime();
    if (isNaN(start)) return null;
    const end = start + (durationMinutes || 60) * 60000;

    // 0. Conflicto por bloqueo general de toda la empresa o bloqueo del día completo
    const companyBlockConflict = existingAppointments.find((a) => {
      if (a.status === 'cancelled' || a.status === 'no_show') return false;
      if (!a.metadata?.is_block) return false;
      if (a.employee_id && a.employee_id !== employeeId) return false;
      if (a.metadata?.all_day) {
        const bd = (a.metadata as any).block_date || (typeof a.start_time === 'string' && a.start_time.includes('T00:00:00') ? a.start_time.slice(0, 10) : toYYYYMMDD(new Date(a.start_time)));
        return bd === dateStr;
      }
      const aStart = new Date(a.start_time).getTime();
      const aEnd = new Date(a.end_time || aStart + 45 * 60000).getTime();
      return aStart < end && start < aEnd;
    });

    if (companyBlockConflict) {
      return {
        type: 'block',
        message: companyBlockConflict.employee_id
          ? `🔒 El especialista tiene la agenda bloqueada en esa fecha/hora ("${companyBlockConflict.title}").`
          : `🔒 La empresa está cerrada en esa fecha/hora ("${companyBlockConflict.title}").`,
        conflictAppt: companyBlockConflict,
      };
    }

    // 1. Conflicto por especialista / médico
    if (employeeId) {
      const empConflict = existingAppointments.find((a) => {
        if (a.status === 'cancelled' || a.status === 'no_show') return false;
        if (a.metadata?.is_slot_freed || a.metadata?.is_block) return false;
        if (a.employee_id !== employeeId) return false;
        const aStart = new Date(a.start_time).getTime();
        const aEnd = new Date(a.end_time || aStart + 45 * 60000).getTime();
        return aStart < end && start < aEnd;
      });

      if (empConflict) {
        const emp = employees.find((e) => e.id === employeeId);
        const oStart = formatAppointmentTime(empConflict.start_time);
        const oEnd = formatAppointmentTime(empConflict.end_time);
        const patientName = empConflict.client_name || empConflict.title || 'Consulta agendada';
        return {
          type: 'employee',
          message: `El profesional ${emp?.name || 'seleccionado'} ya tiene una cita agendada en ese turno (${oStart} a ${oEnd}: "${patientName}"). No es posible duplicar reservas en el mismo turno.`,
          conflictAppt: empConflict,
        };
      }
    }

    // 2. Conflicto por paciente (mismo paciente a la misma hora)
    if (clientId && clientId !== 'manual') {
      const clientConflict = existingAppointments.find((a) => {
        if (a.status === 'cancelled' || a.status === 'no_show') return false;
        if (a.metadata?.is_slot_freed) return false;
        if (a.client_id !== clientId) return false;
        const aStart = new Date(a.start_time).getTime();
        const aEnd = new Date(a.end_time || aStart + 45 * 60000).getTime();
        return aStart < end && start < aEnd;
      });

      if (clientConflict) {
        const oStart = formatAppointmentTime(clientConflict.start_time);
        const oEnd = formatAppointmentTime(clientConflict.end_time);
        return {
          type: 'client',
          message: `Este paciente ya tiene otra cita activa a esa misma hora (${oStart} a ${oEnd}: "${clientConflict.title}").`,
          conflictAppt: clientConflict,
        };
      }
    }

    // 3. Conflicto por espacio físico / consultorio / cancha
    const targetLoc = (location === 'custom' ? customLocation : location).trim().toLowerCase();
    if (targetLoc) {
      const locConflict = existingAppointments.find((a) => {
        if (a.status === 'cancelled' || a.status === 'no_show') return false;
        if (a.metadata?.is_slot_freed) return false;
        const aLoc = (a.location || (a.metadata as any)?.court_name || (a.metadata as any)?.court_id || '').trim().toLowerCase();
        if (aLoc !== targetLoc) return false;
        const aStart = new Date(a.start_time).getTime();
        const aEnd = new Date(a.end_time || aStart + 45 * 60000).getTime();
        return aStart < end && start < aEnd;
      });

      if (locConflict) {
        const oStart = formatAppointmentTime(locConflict.start_time);
        const oEnd = formatAppointmentTime(locConflict.end_time);
        return {
          type: 'location',
          message: `El espacio o consultorio "${location === 'custom' ? customLocation : location}" ya está ocupado en ese horario (${oStart} a ${oEnd}: "${locConflict.title}").`,
          conflictAppt: locConflict,
        };
      }
    }

    return null;
  }, [type, dateStr, timeStr, durationMinutes, employeeId, clientId, location, customLocation, existingAppointments, employees]);

  // Estados dedicados para Bloqueo / Mantenimiento
  const [blockMode, setBlockMode] = useState<'hours' | 'full_day' | 'multi_day'>('full_day');
  const [blockScope, setBlockScope] = useState<'all' | 'employee'>('all');
  const [blockReasonType, setBlockReasonType] = useState('Mantenimiento General');
  const [blockStartDate, setBlockStartDate] = useState(toYYYYMMDD(new Date()));
  const [blockEndDate, setBlockEndDate] = useState(toYYYYMMDD(new Date()));

  useEffect(() => {
    if (isOpen) {
      const d = initialDate || new Date();
      const dateFormatted = toYYYYMMDD(d);
      setDateStr(dateFormatted);
      setTimeStr(initialTime || '09:00');
      setLocation(initialLocation || '');
      setCustomLocation('');
      setIsFixedClass(false);
      setIsGroupClass(false);
      setMaxCapacity(4);
      setGroupAttendees([]);
      setShowAdvancedLocation(Boolean(initialLocation || (courts && courts.length > 0)));
      
      setServiceId('');
      setClientId(initialClientId || '');
      setClientSearch('');
      setIsQuickCreatingClient(false);
      setQuickClientName('');
      setQuickClientPhone('');
      setCustomClientName('');
      const autoEmployeeId = initialEmployeeId || (employees.length === 1 ? employees[0].id : '');
      setEmployeeId(autoEmployeeId);
      setAllowOutsideHours(false);
      setDurationMinutes(60);
      setStatus('scheduled');
      setPrice(0);
      setNotes('');
      setFormError(null);
      setTitleManuallyEdited(false);

      // Inicialización para bloqueos
      setBlockMode('full_day');
      setBlockScope('all');
      setBlockReasonType('Mantenimiento General');
      setBlockStartDate(dateFormatted);
      setBlockEndDate(dateFormatted);

      if (type === 'block') {
        setTitle('Mantenimiento General');
        setColor('#f43f5e');
      } else {
        setTitle('');
        const autoEmp = employees.find(e => e.id === autoEmployeeId);
        setColor((autoEmp?.metadata?.color as string) || DEFAULT_AGENDA_COLOR);
      }
    }
  }, [isOpen, initialDate, initialTime, initialClientId, initialEmployeeId, initialLocation, type, employees, courts]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  // Handle service selection change
  const handleServiceChange = (id: string) => {
    setServiceId(id);

    // Si es la rama o consulta general del colaborador
    if (id.startsWith('emp-branch-')) {
      const branchTitle = id.replace('emp-branch-', '');
      const emp = employees.find(e => e.id === employeeId);
      const prc = Number((emp?.metadata as any)?.general_service_price) || 0;
      const dur = Number((emp?.metadata as any)?.default_slot_minutes || (emp?.metadata as any)?.general_slot_minutes) || 60;
      setTitle(branchTitle);
      setDurationMinutes(dur);
      setPrice(prc);
      return;
    }

    // Si es un procedimiento particular configurado en la ficha del colaborador
    if (id.startsWith('emp-svc-')) {
      const svcName = id.replace('emp-svc-', '');
      const emp = employees.find(e => e.id === employeeId);
      const empSvcs = (emp?.metadata as any)?.services as Array<{ name: string; durationMinutes?: number; price?: number }> | undefined;
      const match = empSvcs?.find(s => s.name === svcName);
      if (match) {
        setTitle(match.name);
        setDurationMinutes(Number(match.durationMinutes) || 45);
        setPrice(Number(match.price) || 0);
      }
      return;
    }

    const s = services.find((srv) => srv.id === id);
    if (s) {
      if (!titleManuallyEdited || !title.trim()) {
        setTitle(s.name);
      }
      let dur = s.duration_minutes || 60;
      let prc = s.price !== undefined ? s.price : 0;
      
      // Si no hay empleado seleccionado, intentar vincular automáticamente al especialista de esa rama/origen
      let activeEmpId = employeeId;
      if (!activeEmpId) {
        const sourceEmpId = (s.metadata as any)?.source_employee_id;
        const matchedEmp = sourceEmpId
          ? employees.find(emp => emp.id === sourceEmpId)
          : employees.find(emp => matchesEmployeeService(emp, s.name));
        if (matchedEmp) {
          activeEmpId = matchedEmp.id;
          setEmployeeId(matchedEmp.id);
          if (typeof (matchedEmp.metadata as any)?.color === 'string' && (matchedEmp.metadata as any).color) {
            setColor((matchedEmp.metadata as any).color);
          }
        }
      }

      // Si ya hay un empleado seleccionado, ver si tiene tarifa o duración personalizada
      if (activeEmpId) {
        const emp = employees.find(e => e.id === activeEmpId);
        const empSvcs = (emp?.metadata as any)?.services as Array<{ name: string; durationMinutes?: number; price?: number }> | undefined;
        if (empSvcs) {
          const match = empSvcs.find(es => es.name?.trim().toLowerCase() === s.name.trim().toLowerCase());
          if (match) {
            if (match.durationMinutes) dur = match.durationMinutes;
            if (match.price !== undefined && match.price > 0) prc = match.price;
          }
        }
      }
      
      setDurationMinutes(dur);
      setPrice(prc);
      
      const isGroup = Boolean(s.is_group_session || s.metadata?.is_group_session);
      if (isGroup) {
        setIsGroupClass(true);
        setMaxCapacity(Number(s.max_capacity || s.metadata?.max_capacity || 4));
      }
    }
  };

  const handleEmployeeChange = (empId: string) => {
    setEmployeeId(empId);
    if (!empId) return;
    const emp = employees.find(e => e.id === empId);
    if (typeof emp?.metadata?.color === 'string' && emp.metadata.color) {
      setColor(emp.metadata.color);
    }
    const srv = services.find(s => s.id === serviceId);
    if (emp && srv) {
      const empSvcs = (emp?.metadata as any)?.services as Array<{ name: string; durationMinutes?: number; price?: number }> | undefined;
      if (empSvcs) {
        const match = empSvcs.find(es => es.name?.trim().toLowerCase() === srv.name.trim().toLowerCase());
        if (match) {
          if (match.durationMinutes) setDurationMinutes(match.durationMinutes);
          if (match.price !== undefined && match.price > 0) setPrice(match.price);
        }
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (type === 'block') {
      try {
        setIsSubmitting(true);
        if (blockMode === 'multi_day') {
          if (!blockStartDate || !blockEndDate) {
            throw new Error('Debes indicar fecha inicial y fecha final.');
          }
          if (blockStartDate > blockEndDate) {
            throw new Error('La fecha inicial no puede ser posterior a la fecha final.');
          }
        }

        const blockPayload: BlockInput = {
          title: title.trim() || blockReasonType,
          reasonType: blockReasonType,
          scope: blockScope,
          employeeId: blockScope === 'employee' ? (employeeId || null) : null,
          mode: blockMode,
          date: dateStr,
          startTime: timeStr,
          durationMinutes,
          startDate: blockStartDate,
          endDate: blockEndDate,
          notes: notes.trim() || undefined,
          color: color || '#f43f5e',
        };

        if (onSaveBlock) {
          await onSaveBlock(blockPayload);
        } else {
          const startDateTime = new Date(`${dateStr}T${timeStr}:00`);
          await onSave({
            title: blockPayload.title,
            employee_id: blockPayload.employeeId || null,
            start_time: startDateTime.toISOString(),
            end_time: new Date(startDateTime.getTime() + durationMinutes * 60000).toISOString(),
            duration_minutes: durationMinutes,
            status: 'scheduled',
            price: 0,
            notes: notes || null,
            metadata: {
              is_block: true,
              block_type: blockReasonType,
              color: color || '#f43f5e',
            },
          });
        }

        onClose();
      } catch (err: unknown) {
        setFormError((err as Error).message || 'Error al procesar el bloqueo.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const selectedServiceObj = services.find((s) => s.id === serviceId);
    const resolvedServiceName = serviceId.startsWith('emp-branch-')
      ? serviceId.replace('emp-branch-', '')
      : serviceId.startsWith('emp-svc-')
        ? serviceId.replace('emp-svc-', '')
        : (selectedServiceObj?.name || '');

    const selectedClientObj = clients.find((c) => c.id === clientId);
    const apptTitle =
      title.trim() ||
      resolvedServiceName ||
      (customClientName.trim()
        ? `Cita - ${customClientName.trim()}`
        : selectedClientObj?.name
          ? `Cita - ${selectedClientObj.name}`
          : 'Cita General');

    try {
      setIsSubmitting(true);

      const startDateTime = new Date(`${dateStr}T${timeStr}:00`);
      if (isNaN(startDateTime.getTime())) {
        throw new Error('Fecha u hora inválida.');
      }

      // Validación de jornada laboral del médico (permite excepción con allowOutsideHours)
      if (type === 'appointment' && employeeId && scheduleValidation) {
        if (scheduleValidation.hasScheduleConfigured && !scheduleValidation.isWithinHours && !allowOutsideHours) {
          throw new Error(`${scheduleValidation.error || 'El profesional no atiende en el horario seleccionado'}. Marca la casilla "Permitir Horario Especial / Urgencia" si deseas agendarlo de todos modos.`);
        }
      }

      // Validación estricta anti-duplicados y solapamiento de turno
      if (type === 'appointment' && scheduleConflict && !allowOutsideHours) {
        throw new Error(`${scheduleConflict.message} Marca la casilla de sobrecupo excepcional si se trata de una urgencia médica.`);
      }

      const startTimeISO = startDateTime.toISOString();
      const endTimeISO = new Date(startDateTime.getTime() + durationMinutes * 60000).toISOString();

      const courtLocation = location === 'custom' ? customLocation.trim() : location.trim();

      let appointmentMetadata: Record<string, unknown> = {
        color: color || DEFAULT_AGENDA_COLOR,
        location: courtLocation || null,
        court_name: courtLocation || null,
        is_fixed_class: isFixedClass,
        allow_outside_hours: allowOutsideHours,
        service_name: resolvedServiceName || title.trim() || undefined,
        durationMinutes,
      };
      if (isGroupClass || isFixedClass) {
        const cap = Math.max(2, Number(maxCapacity) || Number(selectedServiceObj?.metadata?.max_capacity) || 4);
        appointmentMetadata.is_group_class = true;
        appointmentMetadata.max_capacity = cap;
        appointmentMetadata.attendees = groupAttendees.map(a => ({
          id: a.id,
          name: a.name,
          phone: a.phone || '',
          payment_status: 'pending',
          joined_at: new Date().toISOString(),
        }));
      }
      if (customClientName.trim()) {
        appointmentMetadata.client_name = customClientName.trim();
      } else if (selectedClientObj) {
        appointmentMetadata.client_name = selectedClientObj.name;
        if (selectedClientObj.phone) appointmentMetadata.client_phone = selectedClientObj.phone;
      }

      const dbServiceId = isValidUUID(serviceId) ? serviceId : null;

      await onSave({
        title: apptTitle,
        service_id: dbServiceId,
        client_id: (isGroupClass || clientId === 'manual') ? null : (clientId || null),
        employee_id: employeeId || null,
        location: courtLocation || null,
        start_time: startTimeISO,
        end_time: endTimeISO,
        duration_minutes: durationMinutes,
        status,
        price: Number(price) || 0,
        notes: notes || null,
        metadata: appointmentMetadata
      });

      onClose();
    } catch (err: unknown) {
      setFormError((err as Error).message || 'Error al agendar cita.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Cálculo de días para bloqueos multi-día
  const calculateDaysDiff = () => {
    if (!blockStartDate || !blockEndDate) return 1;
    const start = new Date(blockStartDate);
    const end = new Date(blockEndDate);
    const diffTime = end.getTime() - start.getTime();
    if (diffTime < 0) return 0;
    return Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
  };

  const daysCount = calculateDaysDiff();

  return (
    <div 
      className="fixed inset-0 z-60 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-hidden"
      onClick={() => { if (!isSubmitting) onClose(); }}
    >
      <div
        className="bg-card border border-border w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`shrink-0 border-b border-border p-4 sm:p-5 flex items-center justify-between ${type === 'block' ? 'bg-rose-50/70 dark:bg-rose-950/30' : 'bg-slate-50/50 dark:bg-slate-900/50'}`}>
          <div className="flex items-center gap-3">
            {type === 'block' && (
              <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-500/20 shadow-xs">
                <Lock size={20} />
              </div>
            )}
            <div>
              <h3 className={`text-xl font-black tracking-tight ${type === 'block' ? 'text-rose-700 dark:text-rose-400' : 'text-foreground'}`}>
                {type === 'block' ? 'Bloqueo / Mantenimiento' : 'Agendar Cita / Turno'}
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                {type === 'block' 
                  ? 'Inhabilita horarios, pausas o días completos' 
                  : 'Asigne servicio, profesional y horario'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-foreground hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form con contenedor con scroll y footer sticky */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
            {formError && (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold">
                {formError}
              </div>
            )}

          {/* ======================================================== */}
          {/* VISTA ESPECÍFICA DE BLOQUEO / MANTENIMIENTO               */}
          {/* ======================================================== */}
          {type === 'block' ? (
            <>
              {/* 1. Selector de Modo: Horas vs Día Completo vs Varios Días */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Tipo de Bloqueo
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setBlockMode('hours')}
                    className={`py-2 px-1 text-xs font-black rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                      blockMode === 'hours'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-slate-500 hover:text-foreground'
                    }`}
                  >
                    <Clock size={13} /> Por Horas
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlockMode('full_day')}
                    className={`py-2 px-1 text-xs font-black rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                      blockMode === 'full_day'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-slate-500 hover:text-foreground'
                    }`}
                  >
                    <CalendarIcon size={13} /> 1 Día
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlockMode('multi_day')}
                    className={`py-2 px-1 text-xs font-black rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                      blockMode === 'multi_day'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-slate-500 hover:text-foreground'
                    }`}
                  >
                    <CalendarRange size={13} /> Varios Días
                  </button>
                </div>
              </div>

              {/* 2. Chips Rápidos de Motivo / Preset */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Motivo Frecuente</span>
                  <span className="text-[10px] text-slate-400">1 clic para preconfigurar</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {BLOCK_PRESETS.map((preset) => {
                    const isSelected = blockReasonType === preset.label;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setBlockReasonType(preset.label);
                          if (!title || BLOCK_PRESETS.some(p => p.label === title)) {
                            setTitle(preset.label);
                          }
                          setColor(preset.color);
                        }}
                        className={`text-xs px-2.5 py-1.5 rounded-xl border font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40 shadow-xs ring-1 ring-rose-500/30'
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{preset.icon}</span>
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Alcance del Bloqueo (Toda la Empresa vs Profesional Específico) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  ¿A quién afecta este bloqueo?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBlockScope('all');
                      setEmployeeId('');
                    }}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      blockScope === 'all'
                        ? 'bg-rose-500/10 border-rose-500/40 text-rose-800 dark:text-rose-300 ring-1 ring-rose-500/30'
                        : 'bg-card border-border text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-black text-xs">
                      <Building size={14} className="text-rose-500" />
                      Toda la Empresa
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Cierra agenda y reservas online para todos los especialistas.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBlockScope('employee')}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      blockScope === 'employee'
                        ? 'bg-rose-500/10 border-rose-500/40 text-rose-800 dark:text-rose-300 ring-1 ring-rose-500/30'
                        : 'bg-card border-border text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-black text-xs">
                      <User size={14} className="text-rose-500" />
                      Profesional Específico
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Inhabilita solo al especialista seleccionado.
                    </p>
                  </button>
                </div>

                {/* Selector de empleado condicional */}
                {blockScope === 'employee' && (
                  <div className="pt-1.5 animate-in fade-in duration-150">
                    <select
                      value={employeeId}
                      onChange={(e) => handleEmployeeChange(e.target.value)}
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-rose-500/30 font-medium"
                    >
                      <option value="">-- Seleccionar Profesional a Bloquear * --</option>
                      {employees.map((emp) => {
                        const spec = 
                          (emp.metadata as any)?.doctor_config?.specialty || 
                          (emp.metadata as any)?.specialty || 
                          (emp.metadata as any)?.role_title || 
                          emp.role;
                        return (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} {spec ? `· ${spec}` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
              </div>

              {/* 4. Fechas y Horarios según Modo */}
              {blockMode === 'multi_day' ? (
                <div className="space-y-2 p-3.5 bg-rose-500/5 border border-rose-500/20 rounded-2xl">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                        <CalendarIcon size={12} className="text-rose-500" /> Desde (Fecha Inicio) *
                      </label>
                      <input
                        type="date"
                        required
                        value={blockStartDate}
                        onChange={(e) => setBlockStartDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-card border border-border text-xs sm:text-sm font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                        <CalendarIcon size={12} className="text-rose-500" /> Hasta (Fecha Fin) *
                      </label>
                      <input
                        type="date"
                        required
                        min={blockStartDate}
                        value={blockEndDate}
                        onChange={(e) => setBlockEndDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-card border border-border text-xs sm:text-sm font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300 pt-1">
                    <ShieldAlert size={14} className="shrink-0" />
                    <span>
                      {daysCount > 0 
                        ? `Se inhabilitarán ${daysCount} día(s) completo(s) consecutivos en agenda.` 
                        : 'Fecha inválida.'}
                    </span>
                  </div>
                </div>
              ) : blockMode === 'full_day' ? (
                <div className="space-y-2 p-3.5 bg-rose-500/5 border border-rose-500/20 rounded-2xl">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                      <CalendarIcon size={13} className="text-rose-500" /> Fecha del Día Completo *
                    </label>
                    <input
                      type="date"
                      required
                      value={dateStr}
                      onChange={(e) => setDateStr(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-card border border-border text-sm font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                    />
                  </div>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                    ⚡ Se bloqueará toda la jornada de 00:00 a 23:59. Nadie podrá reservar este día.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                      <CalendarIcon size={13} className="text-slate-400" /> Fecha *
                    </label>
                    <input
                      type="date"
                      required
                      value={dateStr}
                      onChange={(e) => setDateStr(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                      <Clock size={13} className="text-slate-400" /> Hora Inicio *
                    </label>
                    <input
                      type="time"
                      required
                      value={timeStr}
                      onChange={(e) => setTimeStr(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Duración
                    </label>
                    <select
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    >
                      <option value={30}>30 min</option>
                      <option value={45}>45 min</option>
                      <option value={60}>1 hora (60 min)</option>
                      <option value={90}>1.5 horas</option>
                      <option value={120}>2 horas</option>
                      <option value={180}>3 horas</option>
                      <option value={240}>4 horas (Medio día)</option>
                      <option value={480}>8 horas (Jornada)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* 5. Título o Detalle del Bloqueo */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Título Visible en la Agenda *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Mantenimiento Técnico, Feriado Nacional, Almuerzo"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-rose-500/30 font-semibold"
                />
              </div>
            </>
          ) : (
            /* ======================================================== */
            /* VISTA NORMAL DE AGENDAR CITA / TURNO                     */
            /* ======================================================== */
            <>
              {/* 1. Profesional / Especialista (opcional al inicio para filtrar/autoasignar) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <User size={14} className="text-slate-400" /> Profesional / Especialista
                  </span>
                  {employeeId && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                      Agenda y tarifas cargadas
                    </span>
                  )}
                </label>
                <select
                  value={employeeId}
                  onChange={(e) => handleEmployeeChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                >
                  <option value="">-- Cualquier Profesional / Sin Asignar --</option>
                  {employees.map((emp) => {
                    const spec = 
                      (emp.metadata as any)?.doctor_config?.specialty || 
                      (emp.metadata as any)?.specialty || 
                      (emp.metadata as any)?.dentist_config?.specialty ||
                      (emp.metadata as any)?.role_title ||
                      (emp.role !== 'Empleado' ? emp.role : '');
                    return (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} {spec ? `· ${spec}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* 2. Procedimiento / Servicio (siempre muestra catálogo + servicios de especialistas) */}
              {(() => {
                const selectedEmp = employees.find(e => e.id === employeeId);
                const employeeParticularServices = ((selectedEmp?.metadata as any)?.services || []) as Array<{ id?: string; name: string; durationMinutes?: number; price?: number }>;
                const empRoleTitle = ((selectedEmp?.metadata as any)?.role_title || selectedEmp?.role || '').trim();
                const empGeneralName = ((selectedEmp?.metadata as any)?.general_service_name || '').trim();
                const branchName = empGeneralName || (empRoleTitle && empRoleTitle !== 'Espacio / Recurso' && empRoleTitle !== 'Especialista' ? empRoleTitle : '');
                const empSpecificNames = new Set([
                  ...employeeParticularServices.map(ps => ps.name.trim().toLowerCase()),
                  ...(branchName ? [branchName.toLowerCase()] : []),
                ]);
                const catalogOrAllServices = services.filter(s => !selectedEmp || !empSpecificNames.has(s.name.trim().toLowerCase()));

                return (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                      <Briefcase size={14} className="text-slate-400" /> Servicio / Procedimiento
                    </label>
                    <select
                      value={serviceId}
                      onChange={(e) => handleServiceChange(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all font-medium"
                    >
                      <option value="">
                        {employeeParticularServices.length > 0 || branchName || services.length > 0
                          ? '-- Seleccionar Servicio / Procedimiento --'
                          : '-- Servicio Personalizado (Escribe el título abajo) --'}
                      </option>
                      {selectedEmp && (employeeParticularServices.length > 0 || branchName) && (
                        <optgroup label={`Servicios de ${selectedEmp.name}`}>
                          {branchName && !employeeParticularServices.some(ps => ps.name.toLowerCase() === branchName.toLowerCase()) && (
                            <option value={`emp-branch-${branchName}`}>
                              {branchName} {Number((selectedEmp?.metadata as any)?.general_service_price) > 0 ? `($${(selectedEmp?.metadata as any)?.general_service_price})` : ''} • {Number((selectedEmp?.metadata as any)?.default_slot_minutes || 60)} min
                            </option>
                          )}
                          {employeeParticularServices.map((ps, idx) => (
                            <option key={`emp-svc-${idx}`} value={`emp-svc-${ps.name}`}>
                              {ps.name} {ps.price !== undefined && ps.price > 0 ? `($${ps.price})` : ''} • {ps.durationMinutes || 45} min
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {catalogOrAllServices.length > 0 && (
                        <optgroup label={selectedEmp ? 'Otros Servicios del Negocio' : 'Servicios del Negocio'}>
                          {catalogOrAllServices.map((srv) => (
                            <option key={srv.id} value={srv.id}>
                              {srv.name} {srv.price > 0 ? `($${srv.price})` : ''} • {srv.duration_minutes || 60} min
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                );
              })()}

              {/* 3. Título de la Cita (Sincronizado automático con el servicio, editable) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>Título de la Cita</span>
                  <span className="text-[10px] font-normal text-slate-400">Se sincroniza con el servicio (editable)</span>
                </label>
                <input
                  type="text"
                  placeholder="Ej: Manicure Semipermanente, Consulta, Control..."
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleManuallyEdited(e.target.value.trim().length > 0);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all font-medium"
                />
              </div>

              {/* 4. Cliente: Buscador por nombre/teléfono/cédula + Creación rápida inline */}
              {!isGroupClass && (() => {
                const normalizedSearch = clientSearch.trim().toLowerCase();
                const filteredClients = normalizedSearch
                  ? clients.filter(c =>
                      (c.name || '').toLowerCase().includes(normalizedSearch) ||
                      (c.phone || '').toLowerCase().includes(normalizedSearch) ||
                      (c.tax_id || '').toLowerCase().includes(normalizedSearch)
                    )
                  : clients;
                const selectedClientObj = clients.find(c => c.id === clientId);
                const selectedClientDebt = Number((selectedClientObj?.metadata as any)?.total_debt || 0);

                return (
                  <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <User size={14} className="text-primary" /> Cliente / Paciente
                        {selectedClientObj && selectedClientDebt > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
                            Debe ${selectedClientDebt.toFixed(2)}
                          </span>
                        )}
                      </label>
                      <div className="flex items-center gap-2">
                        {onQuickCreateClient && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsQuickCreatingClient(prev => !prev);
                              if (!quickClientName && clientSearch.trim()) {
                                setQuickClientName(clientSearch.trim());
                              }
                            }}
                            className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <UserPlus size={12} />
                            {isQuickCreatingClient ? 'Cancelar nuevo' : '+ Nuevo Cliente'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (clientId === 'manual') {
                              setClientId('');
                              setCustomClientName('');
                            } else {
                              setClientId('manual');
                              setIsQuickCreatingClient(false);
                            }
                          }}
                          className="text-[11px] text-primary hover:underline font-bold cursor-pointer"
                        >
                          {clientId === 'manual' ? 'Buscar en directorio' : 'Solo anotar nombre'}
                        </button>
                      </div>
                    </div>

                    {isQuickCreatingClient ? (
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-emerald-500/30 space-y-2.5 animate-in fade-in duration-150">
                        <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                          Crear cliente en el directorio al instante:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            placeholder="Nombre completo *"
                            value={quickClientName}
                            onChange={(e) => setQuickClientName(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                          />
                          <input
                            type="text"
                            placeholder="Cédula / RIF (Ej: V-18452123)"
                            value={quickClientTaxId}
                            onChange={(e) => setQuickClientTaxId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                          />
                          <input
                            type="text"
                            placeholder="Teléfono / WhatsApp"
                            value={quickClientPhone}
                            onChange={(e) => setQuickClientPhone(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={isSavingQuickClient || !quickClientName.trim() || !onQuickCreateClient}
                            onClick={async () => {
                              if (!onQuickCreateClient || !quickClientName.trim()) return;
                              setIsSavingQuickClient(true);
                              try {
                                const created = await onQuickCreateClient({
                                  name: quickClientName.trim(),
                                  phone: quickClientPhone.trim() || undefined,
                                  tax_id: quickClientTaxId.trim() || undefined,
                                });
                                if (created?.id) {
                                  setClientId(created.id);
                                  setClientSearch('');
                                  setQuickClientName('');
                                  setQuickClientPhone('');
                                  setQuickClientTaxId('');
                                  setIsQuickCreatingClient(false);
                                }
                              } finally {
                                setIsSavingQuickClient(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Check size={13} />
                            {isSavingQuickClient ? 'Guardando...' : 'Guardar y Seleccionar'}
                          </button>
                        </div>
                      </div>
                    ) : clientId === 'manual' ? (
                      <input
                        type="text"
                        placeholder="Escribe el nombre o teléfono del cliente pasajero..."
                        value={customClientName}
                        onChange={(e) => setCustomClientName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    ) : (
                      <div className="space-y-2">
                        <div className="relative">
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            placeholder="Buscar cliente por nombre, teléfono o cédula..."
                            value={clientSearch}
                            onChange={(e) => setClientSearch(e.target.value)}
                            className="w-full pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                          />
                        </div>
                        <select
                          value={clientId}
                          onChange={(e) => setClientId(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                        >
                          <option value="">
                            {filteredClients.length === 0
                              ? '-- Sin coincidencias (usa + Nuevo Cliente) --'
                              : `-- Seleccionar Cliente (${filteredClients.length}) --`}
                          </option>
                          {filteredClients.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}{c.phone ? ` · ${c.phone}` : ''}{Number((c.metadata as any)?.total_debt || 0) > 0 ? ` (Debe $${Number((c.metadata as any).total_debt).toFixed(0)})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 5. Fecha, Hora y Duración */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <CalendarIcon size={14} className="text-slate-400" /> Fecha
                  </label>
                  <input
                    type="date"
                    required
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Clock size={14} className="text-slate-400" /> Hora
                  </label>
                  <input
                    type="time"
                    required
                    value={timeStr}
                    onChange={(e) => setTimeStr(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Duración
                  </label>
                  <select
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>1 hora</option>
                    <option value={90}>1h 30m</option>
                    <option value={120}>2 horas</option>
                    <option value={180}>3 horas</option>
                  </select>
                </div>
              </div>

              {/* Alerta de Detección de Turno Ocupado / Bloqueado / Duplicado en Tiempo Real */}
              {scheduleConflict && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs space-y-2 animate-in fade-in duration-150">
                  <div className="flex items-center gap-2 font-black text-amber-800 dark:text-amber-300">
                    <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                    <span>⚠️ Horario No Disponible</span>
                  </div>
                  <p className="text-amber-800 dark:text-amber-200 font-semibold leading-relaxed">
                    {scheduleConflict.message}
                  </p>
                  <div className="pt-1.5 flex items-center justify-between border-t border-amber-500/20">
                    <label className="flex items-center gap-2 font-bold cursor-pointer text-[11px] text-amber-900 dark:text-amber-200">
                      <input
                        type="checkbox"
                        checked={allowOutsideHours}
                        onChange={(e) => setAllowOutsideHours(e.target.checked)}
                        className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500"
                      />
                      <span>Permitir sobrecupo excepcional</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Alerta interactiva si el horario seleccionado está fuera de la jornada habitual */}
              {scheduleValidation?.hasScheduleConfigured && !scheduleValidation?.isWithinHours && !scheduleConflict && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-900 dark:text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">⚠️</span>
                    <span className="font-medium">{scheduleValidation.error}</span>
                  </div>
                  <label className="flex items-center gap-2 font-bold cursor-pointer bg-white/80 dark:bg-black/40 px-3 py-1.5 rounded-xl border border-amber-500/30 shrink-0">
                    <input
                      type="checkbox"
                      checked={allowOutsideHours}
                      onChange={(e) => setAllowOutsideHours(e.target.checked)}
                      className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500"
                    />
                    <span className="text-[11px]">Permitir Horario Especial</span>
                  </label>
                </div>
              )}

              {/* 6. Precio & Estado */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1.5"><DollarSign size={14} className="text-slate-400" /> Precio / Monto ($)</span>
                    <span className="text-[10px] text-slate-400 font-normal">Atado al servicio y editable</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={price === 0 ? '' : price}
                    onChange={(e) => setPrice(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))}
                    placeholder="0.00 (Precio libre)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Estado Inicial
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="scheduled">Programada</option>
                    <option value="confirmed">Confirmada</option>
                    <option value="in_progress">En Curso</option>
                    <option value="completed">Completada</option>
                  </select>
                </div>
              </div>

              {/* 7. Cita Múltiple / Por Cupos (Neutro, reemplaza "Modo Academia") */}
              <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/25 rounded-2xl border border-indigo-200/70 dark:border-indigo-800/60 space-y-3">
                <label htmlFor="isGroupClass" className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isGroupClass}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsGroupClass(next);
                      if (next && clientId && clientId !== 'manual') {
                        const chosen = clients.find(c => c.id === clientId);
                        if (chosen && !groupAttendees.some(a => a.id === chosen.id)) {
                          setGroupAttendees([{ id: chosen.id, name: chosen.name, phone: chosen.phone || '' }]);
                        }
                      }
                    }}
                    id="isGroupClass"
                    className="w-4 h-4 text-indigo-600 rounded border-indigo-300 focus:ring-indigo-500 cursor-pointer"
                  />
                  <div className="flex-1">
                    <span className="text-xs font-black text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                      <Users size={14} className="text-indigo-600" />
                      Cita Múltiple / Por Cupos (Varios clientes en un mismo horario)
                    </span>
                    <p className="text-[10px] text-indigo-700/90 dark:text-indigo-300/80">
                      Ideal para sesiones grupales, talleres, clases o atención compartida con cupo máximo.
                    </p>
                  </div>
                </label>

                {isGroupClass && (
                  <div className="pt-2 border-t border-indigo-200/60 dark:border-indigo-800/50 space-y-2.5 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between gap-3">
                      <label className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                        Capacidad máxima (cupos):
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={50}
                        value={maxCapacity}
                        onChange={(e) => setMaxCapacity(Math.max(2, Number(e.target.value) || 2))}
                        className="w-24 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-950 border border-indigo-300 dark:border-indigo-700 text-xs font-black text-center text-foreground"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                          Participantes ({groupAttendees.length} / {maxCapacity})
                        </span>
                      </div>
                      <select
                        value=""
                        onChange={(e) => {
                          const cid = e.target.value;
                          if (!cid) return;
                          const c = clients.find(item => item.id === cid);
                          if (c && !groupAttendees.some(a => a.id === c.id) && groupAttendees.length < maxCapacity) {
                            setGroupAttendees(prev => [...prev, { id: c.id, name: c.name, phone: c.phone || '' }]);
                          }
                        }}
                        disabled={groupAttendees.length >= maxCapacity}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-indigo-200 dark:border-indigo-800 text-xs text-foreground"
                      >
                        <option value="">+ Agregar participante del directorio...</option>
                        {clients
                          .filter(c => !groupAttendees.some(a => a.id === c.id))
                          .map(c => (
                            <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ''}</option>
                          ))}
                      </select>

                      {groupAttendees.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {groupAttendees.map(att => (
                            <span key={att.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-foreground">
                              {att.name}
                              <button
                                type="button"
                                onClick={() => setGroupAttendees(prev => prev.filter(a => a.id !== att.id))}
                                className="text-rose-500 hover:text-rose-700"
                              >
                                <X size={11} />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Cancha / Ubicación (Prominente solo si el negocio usa canchas; opcional/colapsable en el resto) */}
              {(hasCourts || showAdvancedLocation) ? (
                <div className="bg-slate-50 dark:bg-slate-900/60 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      {hasCourts ? '🎾 Pista / Cancha Asignada' : '📍 Sala / Consultorio / Estación (Opcional)'}
                    </label>
                    {!hasCourts && (
                      <button
                        type="button"
                        onClick={() => setShowAdvancedLocation(false)}
                        className="text-[10px] font-bold text-slate-400 hover:text-foreground"
                      >
                        Ocultar
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 font-medium"
                    >
                      <option value="">{hasCourts ? '-- Sin Cancha Específica --' : '-- Sin Espacio Específico --'}</option>
                      {hasCourts && (courts || []).map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} {c.type ? `(${c.type})` : ''}
                        </option>
                      ))}
                      <option value="custom">
                        {hasCourts ? '✏️ Escribir otra pista...' : '✏️ Escribir consultorio, cabina o mesa...'}
                      </option>
                    </select>

                    {location === 'custom' ? (
                      <input
                        type="text"
                        placeholder={hasCourts ? 'Ej: Pista Central...' : 'Ej: Mesa 2, Sillón 1...'}
                        value={customLocation}
                        onChange={(e) => setCustomLocation(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    ) : (
                      <div className="text-[11px] text-slate-400 flex items-center px-1">
                        {location ? `Asignada a ${location}` : 'Opcional'}
                      </div>
                    )}
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={isFixedClass}
                      onChange={(e) => setIsFixedClass(e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Marcar como turno fijo semanal
                    </span>
                  </label>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAdvancedLocation(true)}
                  className="text-[11px] font-bold text-slate-500 hover:text-primary flex items-center gap-1"
                >
                  <Plus size={12} /> Asignar sala / estación o marcar turno fijo (opcional)
                </button>
              )}
            </>
          )}

          {/* Paleta Protegida de 20 Colores para la Agenda */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Color de Identificación en Agenda
              </label>
              <span className="text-[10px] text-slate-400">
                20 tonos protegidos (no chocan con estados)
              </span>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="grid grid-cols-10 gap-1.5 justify-items-center">
                {AGENDA_20_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setColor(c.hex)}
                    title={c.name}
                    className={`w-6 h-6 rounded-full transition-transform hover:scale-125 flex items-center justify-center shadow-xs cursor-pointer ${
                      color === c.hex ? 'ring-2 ring-offset-2 ring-primary scale-110' : ''
                    }`}
                    style={{ backgroundColor: c.hex }}
                  >
                    {color === c.hex && <Check size={12} className="text-white drop-shadow-sm" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <FileText size={14} className="text-slate-400" /> Observaciones / Notas
            </label>
            <textarea
              rows={2}
              placeholder={type === 'block' ? 'Detalles del motivo del bloqueo...' : 'Detalles adicionales o solicitudes del cliente...'}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            />
          </div>
        </div>

        {/* Actions Sticky Footer (Siempre visible sin depender de scroll o rueda de ratón) */}
        <div className="shrink-0 p-4 sm:px-6 bg-slate-50/90 dark:bg-slate-900/90 border-t border-border flex items-center justify-end gap-3 z-10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || Boolean(type === 'appointment' && scheduleConflict && !allowOutsideHours)}
              className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-2 shadow-sm btn-haptic disabled:opacity-50 disabled:cursor-not-allowed ${
                type === 'block'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : scheduleConflict && !allowOutsideHours
                    ? 'bg-amber-600 text-white hover:bg-amber-700'
                    : 'bg-primary hover:bg-primary/90 text-primary-foreground'
              }`}
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : type === 'block' ? (
                <Lock size={15} />
              ) : scheduleConflict && !allowOutsideHours ? (
                <AlertTriangle size={15} />
              ) : (
                <Check size={16} />
              )}
              {type === 'block' 
                ? (blockMode === 'multi_day' ? `Bloquear ${daysCount} Día(s)` : 'Confirmar Bloqueo')
                : scheduleConflict && !allowOutsideHours
                  ? 'Turno Ocupado (No disponible)'
                  : 'Guardar Cita'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
