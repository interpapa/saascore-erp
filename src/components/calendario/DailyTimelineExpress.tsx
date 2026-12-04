'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { 
  CalendarDays, 
  Clock, 
  MessageSquare, 
  DollarSign, 
  Stethoscope, 
  User, 
  CheckCircle2, 
  AlertCircle, 
  ChevronLeft, 
  ChevronRight,
  Plus,
  Lock,
  Play,
  UserCheck
} from 'lucide-react';
import { Appointment, AppointmentStatus, Employee } from '@/types/calendario';
import { getPrimaryWhatsAppUrl } from '@/lib/phoneUtils';
import { getAppointmentVisualStatus } from '@/lib/calendario/calendarColors';
import { formatAppointmentTime, formatAppointmentTime12h } from '@/lib/calendario/calendarDateUtils';
import { getPatientDisplayName, getDoctorDisplayName } from './CalendarGrid';

interface DailyTimelineExpressProps {
  appointments: Appointment[];
  onSelectAppointment: (appt: Appointment) => void;
  onUpdateStatus: (id: string, status: AppointmentStatus) => Promise<void>;
  onOpenCreateModal: (employeeId?: string) => void;
  currentDate: Date;
  onDateChange: (date: Date) => void;
  isDentalActive?: boolean;
  onOpenBlockModal?: () => void;
  employees?: Employee[];
}

export function DailyTimelineExpress({
  appointments,
  onSelectAppointment,
  onUpdateStatus,
  onOpenCreateModal,
  currentDate,
  onDateChange,
  isDentalActive = false,
  onOpenBlockModal,
  employees = [],
}: DailyTimelineExpressProps) {
  const router = useRouter();
  const [selectedEmployeeId, setSelectedEmployeeId] = React.useState<string>('all');

  // Cambiar día
  const handlePrevDay = () => {
    const prev = new Date(currentDate);
    prev.setDate(prev.getDate() - 1);
    onDateChange(prev);
  };

  const handleNextDay = () => {
    const next = new Date(currentDate);
    next.setDate(next.getDate() + 1);
    onDateChange(next);
  };

  const handleToday = () => {
    onDateChange(new Date());
  };

  // Filtrar citas del día seleccionado usando componentes locales para evitar desface horario
  const year = currentDate.getFullYear();
  const month = String(currentDate.getMonth() + 1).padStart(2, '0');
  const day = String(currentDate.getDate()).padStart(2, '0');
  const dateStr = `${year}-${month}-${day}`;

  const getEffectiveDayStr = (a: Appointment) => {
    if (a.metadata?.is_block && a.metadata?.all_day) {
      const bd = (a.metadata as any).block_date;
      if (typeof bd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bd)) return bd;
      if (typeof a.start_time === 'string' && a.start_time.includes('T00:00:00')) {
        return a.start_time.slice(0, 10);
      }
    }
    try {
      const d = new Date(a.start_time);
      if (!isNaN(d.getTime())) {
        const aYear = d.getFullYear();
        const aMonth = String(d.getMonth() + 1).padStart(2, '0');
        const aDay = String(d.getDate()).padStart(2, '0');
        return `${aYear}-${aMonth}-${aDay}`;
      }
    } catch {}
    return a.start_time.slice(0, 10);
  };

  const dayAppointments = appointments
    .filter((a) => getEffectiveDayStr(a) === dateStr)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  // Siempre conservar bloqueos generales de toda la empresa incluso al filtrar por un especialista
  const filteredDayAppointments = selectedEmployeeId === 'all'
    ? dayAppointments
    : dayAppointments.filter((a) => a.employee_id === selectedEmployeeId || (!a.employee_id && Boolean(a.metadata?.is_block)));

  // Citas futuras a partir del final del día seleccionado
  const futureAppointments = appointments
    .filter((a) => {
      try {
        const d = new Date(a.start_time);
        const ref = new Date(currentDate);
        ref.setHours(23, 59, 59, 999);
        return d.getTime() > ref.getTime();
      } catch {
        return false;
      }
    })
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  return (
    <div className="space-y-4">
      {/* 1. SELECTOR DE FECHA RÁPIDO */}
      <div className="bg-card border border-border rounded-2xl p-3 shadow-xs flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handlePrevDay}
          className="p-2 rounded-xl border border-border hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors btn-haptic"
          aria-label="Día anterior"
        >
          <ChevronLeft size={16} />
        </button>

        <div className="text-center">
          <span className="text-sm font-black text-foreground capitalize block">
            {currentDate.toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
          <button
            type="button"
            onClick={handleToday}
            className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline"
          >
            Ir a Hoy
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleNextDay}
            className="p-2 rounded-xl border border-border hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors btn-haptic"
            aria-label="Día siguiente"
          >
            <ChevronRight size={16} />
          </button>
          {onOpenBlockModal && (
            <button
              type="button"
              onClick={onOpenBlockModal}
              className="p-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-black hover:bg-rose-500/20 transition-all btn-haptic shadow-xs"
              title="Bloquear Horario / Mantenimiento"
            >
              <Lock size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenCreateModal(selectedEmployeeId !== 'all' ? selectedEmployeeId : undefined)}
            className="p-2 rounded-xl bg-primary text-primary-foreground font-black hover:bg-primary/90 transition-all btn-haptic shadow-xs"
            title="Nueva Cita"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      {/* 2. SELECTOR HORIZONTAL RÁPIDO DE PROFESIONAL */}
      {employees.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          <button
            type="button"
            onClick={() => setSelectedEmployeeId('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-black shrink-0 transition-all ${
              selectedEmployeeId === 'all'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'bg-card border border-border text-muted-foreground hover:bg-muted'
            }`}
          >
            Todos ({dayAppointments.length})
          </button>
          {employees.map((emp) => {
            const isSelected = selectedEmployeeId === emp.id;
            const empCount = dayAppointments.filter((a) => a.employee_id === emp.id).length;
            const firstName = emp.name.split(' ')[0];
            return (
              <button
                key={emp.id}
                type="button"
                onClick={() => setSelectedEmployeeId(emp.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black shrink-0 transition-all ${
                  isSelected
                    ? 'bg-teal-600 text-white shadow-xs ring-2 ring-teal-500/30'
                    : 'bg-card border border-border text-muted-foreground hover:bg-muted'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-[9px] font-bold overflow-hidden shrink-0">
                  {emp.avatar_url ? (
                    <img src={emp.avatar_url} alt={emp.name} className="w-full h-full object-cover" />
                  ) : (
                    <span>{emp.name.charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <span>{firstName}</span>
                {empCount > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    isSelected ? 'bg-teal-700/80 text-white' : 'bg-muted text-foreground'
                  }`}>
                    {empCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* 3. LISTA CRONOLÓGICA DE CITAS */}
      <div className="space-y-3">
        {filteredDayAppointments.length === 0 ? (
          <div className="space-y-4">
            <div className="bg-card border border-dashed border-border rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                <CalendarDays size={24} />
              </div>
              <div>
                <p className="text-sm font-black text-foreground">
                  {selectedEmployeeId !== 'all' ? 'Sin citas para este especialista hoy' : 'Sin citas para este día'}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">Toca el botón (+) para agendar un turno.</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenCreateModal(selectedEmployeeId !== 'all' ? selectedEmployeeId : undefined)}
                className="px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-xl shadow-xs btn-haptic"
              >
                + Agendar Cita
              </button>
            </div>

            {/* Banner de Próximas Citas Agendadas */}
            {futureAppointments.length > 0 && (
              <div className="p-4 rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/60 text-left space-y-3 animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black text-teal-800 dark:text-teal-300 uppercase tracking-wider block">
                      Próxima Fecha con Citas
                    </span>
                    <span className="text-sm font-bold text-foreground capitalize">
                      {new Date(futureAppointments[0].start_time).toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDateChange(new Date(futureAppointments[0].start_time))}
                    className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-all shadow-xs btn-haptic flex items-center gap-1"
                  >
                    <span>Ver Fecha ({futureAppointments.filter(a => {
                      const d1 = new Date(a.start_time);
                      const d2 = new Date(futureAppointments[0].start_time);
                      return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
                    }).length})</span>
                    <ChevronRight size={14} />
                  </button>
                </div>

                <div className="space-y-1.5 pt-1 border-t border-teal-200/60 dark:border-teal-800/40">
                  <span className="text-[10px] text-muted-foreground font-black uppercase tracking-wider">
                    {futureAppointments.length} turnos siguientes agendados:
                  </span>
                  {futureAppointments.slice(0, 4).map((fAppt) => (
                    <div
                      key={fAppt.id}
                      onClick={() => onSelectAppointment(fAppt)}
                      className="p-2.5 rounded-xl bg-card hover:bg-accent border border-border flex items-center justify-between text-xs cursor-pointer transition-colors shadow-2xs"
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span className="font-black text-teal-600 dark:text-teal-400 shrink-0">
                          {formatAppointmentTime(fAppt.start_time)}
                        </span>
                        <span className="font-semibold text-foreground truncate">
                          {getPatientDisplayName(fAppt)}
                        </span>
                      </div>
                      <span className="text-[10px] text-muted-foreground uppercase font-bold shrink-0 ml-2">
                        {new Date(fAppt.start_time).toLocaleDateString('es-VE', { day: 'numeric', month: 'short' })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          filteredDayAppointments.map((appt) => {
            // Conversión estricta a hora local (evita desfase de 5 horas entre móvil y PC)
            const timeFormatted = formatAppointmentTime(appt.start_time);
            const endTimeFormatted = formatAppointmentTime(appt.end_time);
            const timeFormatted12h = formatAppointmentTime12h(appt.start_time);

            const visual = getAppointmentVisualStatus(appt.status, appt.metadata);
            const clientPhone = (appt as any).client_phone || (appt as any).client?.phone;
            const apptColor = (appt.metadata?.color as string) || visual.color || '#6366f1';
            const cardBorderColor = visual.isPendingPayment ? '#f59e0b' : (visual.isPaid ? '#10b981' : apptColor);

            if (appt.metadata?.is_block) {
              const isAllDay = appt.metadata?.all_day === true;
              const isCompanyWide = !appt.employee_id || appt.metadata?.scope === 'all';
              const scopeStyle = isCompanyWide
                ? 'border-rose-500/50 bg-rose-50/75 dark:bg-rose-950/30'
                : 'border-amber-500/50 bg-amber-50/70 dark:bg-amber-950/25';
              const accentColor = isCompanyWide ? '#e11d48' : '#d97706';
              return (
                <div
                  key={appt.id}
                  className={`border rounded-2xl p-4 shadow-xs space-y-3 transition-all ${scopeStyle}`}
                  style={{ borderLeftColor: accentColor, borderLeftWidth: '5px' }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className={`p-2.5 rounded-xl border text-center shrink-0 ${
                        isCompanyWide
                          ? 'border-rose-500/30 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}>
                        <Lock size={16} className="mx-auto mb-0.5" />
                        <span className="text-[10px] font-black font-mono block">
                          {isAllDay ? 'TODO EL DÍA' : `${timeFormatted} - ${endTimeFormatted}`}
                        </span>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 
                            onClick={() => onSelectAppointment(appt)}
                            className={`text-sm font-black hover:underline cursor-pointer transition-colors ${
                              isCompanyWide ? 'text-rose-800 dark:text-rose-200' : 'text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            🔒 {appt.title}
                          </h4>
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${
                            isCompanyWide
                              ? 'bg-rose-600 text-white border-rose-700'
                              : 'bg-amber-600 text-white border-amber-700'
                          }`}>
                            {isCompanyWide ? '🏢 TODA LA EMPRESA' : `👤 SOLO ${appt.employee_name || 'ESPECIALISTA'}`}
                          </span>
                          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border border-slate-300/60">
                            {String(appt.metadata?.block_type || 'Bloqueo')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 font-medium mt-1">
                          {isCompanyWide
                            ? 'Bloquea todas las reservas web e internas de todo el negocio.'
                            : `Bloquea únicamente la agenda de ${appt.employee_name || 'este profesional'} (el resto del equipo sigue disponible).`}
                        </p>
                        {appt.notes && (
                          <p className="text-[11px] text-slate-500 italic mt-0.5">"{appt.notes}"</p>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-black/5 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => onSelectAppointment(appt)}
                      className={`w-full py-2 px-3 rounded-xl text-white text-xs font-black flex items-center justify-center gap-2 transition-all btn-haptic shadow-xs cursor-pointer ${
                        isCompanyWide ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
                      }`}
                    >
                      <Lock size={13} />
                      <span>Administrar / Desbloquear</span>
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={appt.id}
                className={`border rounded-2xl p-4 shadow-xs space-y-3 transition-all hover:border-teal-500/40 ${
                  visual.isPendingPayment 
                    ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-300/50 dark:border-amber-700/40' 
                    : visual.isPaid
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-300/40'
                      : 'bg-card border-border'
                }`}
                style={{ borderLeftColor: cardBorderColor, borderLeftWidth: '5px' }}
              >
                {/* Cabecera de la Cita */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`p-2.5 rounded-xl border text-center shrink-0 ${
                      visual.isPendingPayment
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                        : 'bg-teal-500/10 border-teal-500/20 text-teal-600 dark:text-teal-400'
                    }`}>
                      <Clock size={16} className="mx-auto mb-0.5" />
                      <span className="text-xs font-black font-mono block">{timeFormatted}</span>
                      <span className="text-[10px] text-teal-600 dark:text-teal-400 font-bold block">{timeFormatted12h}</span>
                      {endTimeFormatted && (
                        <span className="text-[10px] text-slate-400 font-mono block mt-0.5">hasta {endTimeFormatted}</span>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 
                          onClick={() => onSelectAppointment(appt)}
                          className="text-sm font-black text-foreground hover:text-teal-600 cursor-pointer transition-colors"
                        >
                          {getPatientDisplayName(appt)}
                        </h4>
                        {visual.isPendingPayment && (
                          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/30">
                            🟡 Pago Pendiente
                          </span>
                        )}
                      </div>
                      {getDoctorDisplayName(appt) && (
                        <p className="text-xs text-indigo-700 dark:text-indigo-300 font-bold mt-0.5 flex items-center gap-1">
                          <span>👨‍⚕️</span> Atiende: <strong className="text-indigo-900 dark:text-indigo-100">{getDoctorDisplayName(appt)}</strong>
                        </p>
                      )}
                      <p className="text-xs text-slate-500 font-medium mt-0.5">
                        {appt.service_name || (appt.title?.includes(' - ') ? appt.title.split(' - ')[0]?.replace(/^Cita:\s*/i, '') : appt.description || 'Consulta General')}
                        {appt.price ? ` · $${appt.price.toFixed(2)}` : ''}
                      </p>
                    </div>
                  </div>

                  <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border shrink-0 ${visual.tagBg}`}>
                    {visual.label}
                  </span>
                </div>

                {/* Acciones Rápidas de 1-Toque */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60">
                  {/* Botón WhatsApp Recordatorio (con hora local exacta) */}
                  {clientPhone ? (
                    <a
                      href={getPrimaryWhatsAppUrl(
                        clientPhone,
                        `Hola ${appt.client_name}, te recordamos tu cita hoy a las ${timeFormatted} (${timeFormatted12h}) para ${appt.service_name || appt.title || 'tu consulta'}. ¡Te esperamos!`
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2 px-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold text-center flex items-center justify-center gap-1.5 transition-all btn-haptic"
                    >
                      <MessageSquare size={13} />
                      <span className="truncate">WhatsApp</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="py-2 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 text-[11px] font-bold text-center opacity-50 cursor-not-allowed"
                    >
                      Sin Teléfono
                    </button>
                  )}

                  {/* Botón Iniciar Consulta / Sillón o Ver Ficha */}
                  {isDentalActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (appt.client_id) {
                          router.push(`/odontologia?client_id=${appt.client_id}`);
                        } else {
                          onSelectAppointment(appt);
                        }
                      }}
                      className="py-2 px-2 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/20 text-teal-600 dark:text-teal-400 text-[11px] font-bold text-center flex items-center justify-center gap-1.5 transition-all btn-haptic"
                      title="Atender en Sillón Odontológico"
                    >
                      <Stethoscope size={13} />
                      <span className="truncate">Sillón</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectAppointment(appt)}
                      className="py-2 px-2 rounded-xl bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 text-blue-600 dark:text-blue-400 text-[11px] font-bold text-center flex items-center justify-center gap-1.5 transition-all btn-haptic"
                      title="Ver Ficha de Consulta"
                    >
                      <UserCheck size={13} />
                      <span className="truncate">Ficha</span>
                    </button>
                  )}

                  {/* Botón Cobrar en Caja con Vinculación al Médico Tratante */}
                  <button
                    type="button"
                    onClick={() => {
                      const params = new URLSearchParams();
                      if (appt.client_id) params.set('client_id', appt.client_id);
                      params.set('appointment_id', appt.id);
                      if (appt.price) params.set('price', appt.price.toString());
                      const sName = appt.service_name || appt.title;
                      if (sName) params.set('title', sName);
                      if (appt.employee_id) params.set('doctor_id', appt.employee_id);
                      if (appt.employee_name) params.set('doctor_name', appt.employee_name);
                      router.push(`/caja?${params.toString()}`);
                    }}
                    className="py-2 px-2 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[11px] font-bold text-center flex items-center justify-center gap-1.5 transition-all btn-haptic"
                  >
                    <DollarSign size={13} />
                    <span className="truncate">Cobrar</span>
                  </button>
                </div>
              </div>
            );
          })
        )}

        {/* Acceso rápido a las siguientes citas al terminar la jornada del día */}
        {filteredDayAppointments.length > 0 && futureAppointments.length > 0 && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onDateChange(new Date(futureAppointments[0].start_time))}
              className="w-full p-3 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800/80 border border-border flex items-center justify-between text-xs transition-colors btn-haptic group"
            >
              <div className="flex items-center gap-2">
                <CalendarDays size={15} className="text-teal-600 dark:text-teal-400" />
                <span className="font-semibold text-foreground">
                  Próximas citas: <span className="font-black capitalize">{new Date(futureAppointments[0].start_time).toLocaleDateString('es-VE', { weekday: 'short', day: 'numeric', month: 'short' })}</span> ({futureAppointments.length} turnos)
                </span>
              </div>
              <ChevronRight size={14} className="text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
