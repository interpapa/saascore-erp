'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Activity,
  Heart,
  Baby,
  Stethoscope,
  Sparkles,
  Bone,
  Eye,
  DollarSign,
  Users,
  CalendarCheck,
  Clock,
  CheckCircle2,
  ShieldCheck,
  Search,
  ArrowUpRight,
  SlidersHorizontal,
  Save,
  UserCheck,
  RefreshCw,
  FileSpreadsheet,
} from 'lucide-react';
import { Entity } from '@/lib/api/entities';
import { ActionActor } from '@/app/actions/entities';
import {
  getMedicalControlTowerAction,
  updateDoctorClinicalMatrixAction,
  assignPatientPrimaryDoctorAction,
  MedicalControlTowerResult,
} from '@/app/actions/clinica';
import { CARDIO_PROCEDURES_MASTER } from '@/lib/cardiologia/proceduresCatalog';
import { GINECO_PROCEDURES_MASTER } from '@/lib/ginecologia/proceduresCatalog';
import { MEDICAL_PROCEDURES_MASTER, MEDICAL_SPECIALTIES_LIST } from '@/lib/medical/specialtyRegistry';
import { useToast } from '@/components/core/ToastProvider';
import { isModuleActive } from '@/lib/core/kernel/moduleRegistry';

interface MedicalControlTowerViewProps {
  mode: 'control' | 'medicos' | 'trazabilidad';
  tenantId: string;
  actor: ActionActor;
  activeModules: string[];
  doctors: Entity[];
  patients: Entity[];
  canManageDoctors: boolean;
  onRefreshData: () => void;
  onOpenPatientExpediente: (patient: Entity, tab?: 'historial' | 'ficha' | 'galeria' | 'ordenes') => void;
  onSwitchToConsultorio: (specialtyId?: string) => void;
}

const PROCEDURE_SPECIALTIES = [
  { id: 'med_cardiologia', label: 'Cardiología & Vascular', procs: CARDIO_PROCEDURES_MASTER },
  { id: 'med_ginecologia', label: 'Ginecología & Obstetricia', procs: GINECO_PROCEDURES_MASTER },
  ...MEDICAL_SPECIALTIES_LIST.filter(
    (s) => s.id !== 'med_cardiologia' && s.id !== 'med_ginecologia'
  ).map((s) => ({
    id: s.id,
    label: s.name,
    procs: MEDICAL_PROCEDURES_MASTER.filter((p) => p.specialtyId === s.id),
  })),
];

export function MedicalControlTowerView({
  mode,
  tenantId,
  actor,
  activeModules,
  doctors,
  patients,
  canManageDoctors,
  onRefreshData,
  onOpenPatientExpediente,
  onSwitchToConsultorio,
}: MedicalControlTowerViewProps) {
  const { toast } = useToast();
  const [period, setPeriod] = useState<'today' | 'week' | 'month' | 'year' | 'all'>('month');
  const [towerData, setTowerData] = useState<MedicalControlTowerResult | null>(null);
  const [isLoadingTower, setIsLoadingTower] = useState(false);

  // Estado de Matriz por Médico
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [editSpecs, setEditSpecs] = useState<string[]>([]);
  const [editCodes, setEditCodes] = useState<string[]>([]);
  const [editCustomPrices, setEditCustomPrices] = useState<Record<string, number>>({});
  const [editCommission, setEditCommission] = useState<number>(50);
  const [editLicense, setEditLicense] = useState<string>('');
  const [editScope, setEditScope] = useState<'all_clinic' | 'assigned_only'>('all_clinic');
  const [isSavingMatrix, setIsSavingMatrix] = useState(false);

  // Estado de Trazabilidad de Pacientes
  const [traceSearch, setTraceSearch] = useState('');
  const [filterPrimaryDoc, setFilterPrimaryDoc] = useState<string>('all');
  const [filterAttendedDoc, setFilterAttendedDoc] = useState<string>('all');
  const [filterSpec, setFilterSpec] = useState<string>('all');
  const [assigningPatientId, setAssigningPatientId] = useState<string | null>(null);

  const loadTower = useCallback(async () => {
    if (!tenantId || !actor?.email) return;
    setIsLoadingTower(true);
    try {
      const res = await getMedicalControlTowerAction(tenantId, period, actor);
      if (res.success && res.data) {
        setTowerData(res.data);
      }
    } finally {
      setIsLoadingTower(false);
    }
  }, [tenantId, period, actor]);

  useEffect(() => {
    loadTower();
  }, [loadTower]);

  // Cargar datos del médico seleccionado en la Matriz
  useEffect(() => {
    if (!doctors.length) return;
    const targetId = selectedDoctorId || doctors[0]?.id || '';
    if (!selectedDoctorId && targetId) setSelectedDoctorId(targetId);

    const doc = doctors.find((d) => d.id === targetId);
    if (!doc) return;
    const meta = (doc.metadata || {}) as Record<string, any>;
    const cfg = (meta.doctor_config || {}) as Record<string, any>;

    const baseSpec = cfg.specialty || meta.specialty || (meta.is_gineco ? 'med_ginecologia' : 'med_general');
    const normalizedBase = baseSpec.startsWith('med_') ? baseSpec : `med_${baseSpec}`;
    const specs: string[] =
      Array.isArray(cfg.allowed_specialties) && cfg.allowed_specialties.length > 0
        ? cfg.allowed_specialties
        : [normalizedBase];

    setEditSpecs(specs);
    setEditCodes(Array.isArray(cfg.allowed_procedure_codes) ? cfg.allowed_procedure_codes : []);
    setEditCustomPrices(cfg.custom_procedure_prices || {});
    setEditCommission(Number(cfg.commission_percent ?? meta.commission_percent ?? 50));
    setEditLicense(cfg.license_number || meta.license_number || '');
    setEditScope(cfg.patient_scope === 'assigned_only' ? 'assigned_only' : 'all_clinic');
  }, [doctors, selectedDoctorId]);

  const availableProceduresForDoctor = useMemo(() => {
    const list: Array<{ code: string; name: string; defaultPriceUSD: number; estimatedDurationMin: number; specLabel: string; specId: string }> = [];
    for (const group of PROCEDURE_SPECIALTIES) {
      if (editSpecs.includes(group.id)) {
        for (const p of group.procs) {
          list.push({
            code: p.code,
            name: p.name,
            defaultPriceUSD: p.defaultPriceUSD,
            estimatedDurationMin: p.estimatedDurationMin,
            specLabel: group.label,
            specId: group.id,
          });
        }
      }
    }
    return list;
  }, [editSpecs]);

  const handleToggleSpecialtyForDoctor = (specId: string) => {
    setEditSpecs((prev) =>
      prev.includes(specId) ? prev.filter((s) => s !== specId) : [...prev, specId]
    );
  };

  const handleToggleProcedureCode = (code: string) => {
    setEditCodes((prev) => {
      // Si estaba vacío (significa "todos permitidos"), inicializar con todos menos el que desmarca
      if (prev.length === 0) {
        return availableProceduresForDoctor.map((p) => p.code).filter((c) => c !== code);
      }
      return prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code];
    });
  };

  const handleSaveDoctorMatrix = async () => {
    if (!selectedDoctorId) return;
    setIsSavingMatrix(true);
    try {
      const effectiveCodes =
        editCodes.length > 0
          ? editCodes
          : availableProceduresForDoctor.map((p) => p.code);

      const syncedServices = availableProceduresForDoctor
        .filter((p) => effectiveCodes.includes(p.code))
        .map((p) => ({
          id: p.code.toLowerCase(),
          name: p.name,
          durationMinutes: p.estimatedDurationMin || 30,
          price: typeof editCustomPrices[p.code] === 'number' ? editCustomPrices[p.code] : p.defaultPriceUSD,
        }));

      const res = await updateDoctorClinicalMatrixAction(
        tenantId,
        selectedDoctorId,
        {
          allowedSpecialties: editSpecs.length > 0 ? editSpecs : ['med_general'],
          allowedProcedureCodes: editCodes,
          customProcedurePrices: editCustomPrices,
          syncedServices,
          commissionPercent: editCommission,
          licenseNumber: editLicense,
          patientScope: editScope,
        },
        actor
      );
      if (res.success) {
        toast({
          title: 'Matriz de médico guardada',
          description: 'Permisos de procedimientos, honorarios y agenda actualizados.',
          variant: 'success',
        });
        onRefreshData();
        loadTower();
      } else {
        toast({ title: 'Error', description: res.error || 'No se pudo guardar.', variant: 'error' });
      }
    } finally {
      setIsSavingMatrix(false);
    }
  };

  const handleAssignPrimaryDoctor = async (patientId: string, doctorId: string) => {
    const doc = doctors.find((d) => d.id === doctorId);
    setAssigningPatientId(patientId);
    try {
      const res = await assignPatientPrimaryDoctorAction(
        tenantId,
        patientId,
        doctorId,
        doc?.name || '',
        actor
      );
      if (res.success) {
        toast({
          title: 'Médico titular asignado',
          description: doc ? `Paciente asignado a ${doc.name}.` : 'Paciente marcado como compartido de clínica.',
          variant: 'success',
        });
        loadTower();
        onRefreshData();
      } else {
        toast({ title: 'Error', description: res.error || 'No se pudo asignar.', variant: 'error' });
      }
    } finally {
      setAssigningPatientId(null);
    }
  };

  const medicalModulesCards = [
    {
      id: 'cardiologia' as const,
      title: 'Cardiología & Vascular',
      subtitle: 'ECG, Ecocardiograma, Doppler Himego, Holter, MAPA, Preoperatorio',
      href: '/cardiologia',
      icon: Heart,
      color: 'from-rose-600 to-red-700',
      active: isModuleActive(activeModules, 'cardiologia'),
    },
    {
      id: 'ginecologia' as const,
      title: 'Ginecología & Obstetricia',
      subtitle: 'Control Prenatal, Ecos I/II/III Trim, Citología, Cirugías y Voz IA',
      href: '/ginecologia',
      icon: Baby,
      color: 'from-pink-500 to-rose-600',
      active: isModuleActive(activeModules, 'ginecologia'),
    },
    {
      id: 'odontologia' as const,
      title: 'Odontología & Ortodoncia',
      subtitle: 'Odontograma FDI, Plan de Tratamiento y Laboratorio Dental Kanban',
      href: '/odontologia',
      icon: Stethoscope,
      color: 'from-teal-500 to-cyan-600',
      active: isModuleActive(activeModules, 'odontologia'),
    },
    {
      id: 'med_pediatria' as const,
      title: 'Pediatría & Vacunas PAI',
      subtitle: 'Edad exacta, Dosis mg/kg -> mL y Carnet Digital OMS',
      onClick: () => onSwitchToConsultorio('med_pediatria'),
      icon: Baby,
      color: 'from-emerald-500 to-teal-600',
      active: isModuleActive(activeModules, 'pediatria') || isModuleActive(activeModules, 'clinica'),
    },
    {
      id: 'med_dermatologia' as const,
      title: 'Dermatología & Estética',
      subtitle: 'Fitzpatrick, Regla ABCDE, Mapa Corporal y Lotes Toxina',
      onClick: () => onSwitchToConsultorio('med_dermatologia'),
      icon: Sparkles,
      color: 'from-violet-500 to-purple-600',
      active: isModuleActive(activeModules, 'dermatologia') || isModuleActive(activeModules, 'clinica'),
    },
    {
      id: 'med_traumatologia' as const,
      title: 'Traumatología & Fisio',
      subtitle: 'Goniometría ROM, Escala EVA, Daniels y Sesiones Rehab',
      onClick: () => onSwitchToConsultorio('med_traumatologia'),
      icon: Bone,
      color: 'from-amber-500 to-orange-600',
      active: isModuleActive(activeModules, 'traumatologia') || isModuleActive(activeModules, 'clinica'),
    },
    {
      id: 'med_oftalmologia' as const,
      title: 'Oftalmología & Optometría',
      subtitle: 'Snellen, Refracción OD/OI, PIO y Fórmula de Lentes Carta',
      onClick: () => onSwitchToConsultorio('med_oftalmologia'),
      icon: Eye,
      color: 'from-cyan-500 to-blue-600',
      active: isModuleActive(activeModules, 'oftalmologia') || isModuleActive(activeModules, 'clinica'),
    },
  ];

  // 1. TORRE DE CONTROL & ESTADÍSTICAS
  if (mode === 'control') {
    return (
      <div className="space-y-5">
        {/* Filtros de Período + Botón Actualizar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4 shadow-sm">
          <div>
            <h2 className="text-sm font-black text-[var(--text-primary)]">
              Torre de Control Policlínica & Estadísticas Médicas
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Consolidado de módulos activos, facturación clínica, honorarios y productividad médica.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'today', label: 'Hoy' },
              { id: 'week', label: '7 Días' },
              { id: 'month', label: 'Mes' },
              { id: 'year', label: 'Año' },
              { id: 'all', label: 'Todo' },
            ] as const).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  period === p.id
                    ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                    : 'bg-[var(--bg-secondary)] border-[var(--border-color)] text-[var(--text-secondary)]'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={loadTower}
              disabled={isLoadingTower}
              className="p-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              title="Actualizar métricas"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTower ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Módulos Médicos Activos (Launchpad) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {medicalModulesCards.map((card) => {
            const Icon = card.icon;
            const inner = (
              <div className="h-full rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4 hover:border-sky-500/40 hover:shadow-md transition-all flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${card.color} text-white flex items-center justify-center shadow-xs shrink-0`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                      card.active
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-500/15 text-slate-500'
                    }`}
                  >
                    {card.active ? 'Activo' : 'Inactivo'}
                  </span>
                </div>
                <div>
                  <h3 className="text-xs font-black text-[var(--text-primary)] flex items-center justify-between gap-1">
                    {card.title}
                    <ArrowUpRight className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1 line-clamp-2">
                    {card.subtitle}
                  </p>
                </div>
              </div>
            );

            if (card.href) {
              return (
                <Link key={card.id} href={card.href} className="block">
                  {inner}
                </Link>
              );
            }
            return (
              <button key={card.id} type="button" onClick={card.onClick} className="text-left block w-full">
                {inner}
              </button>
            );
          })}
        </div>

        {/* KPIs Consolidados */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-bold">
              <span>Consultas y Estudios</span>
              <Activity className="w-4 h-4 text-sky-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-[var(--text-primary)]">
              {towerData?.totalEncounters ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Citas: {towerData?.appointmentsCompleted ?? 0} atendidas · {towerData?.appointmentsScheduled ?? 0} pendientes
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-bold">
              <span>Ingresos Clínicos Cobrados</span>
              <DollarSign className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-emerald-600">
              ${(towerData?.totalRevenueUSD ?? 0).toFixed(2)}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {towerData?.exchangeRate ? `≈ Bs. ${((towerData.totalRevenueUSD || 0) * towerData.exchangeRate).toLocaleString('es-VE', { maximumFractionDigits: 2 })}` : 'Facturación médica del período'}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-bold">
              <span>Honorarios Médicos</span>
              <Users className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-indigo-600">
              ${(towerData?.totalEstimatedFeesUSD ?? 0).toFixed(2)}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Según % de comisión configurado por médico
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-bold">
              <span>Órdenes Abiertas en POS</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-amber-600">
              {towerData?.pendingPOSOrdersCount ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Por cobrar: ${(towerData?.pendingPOSAmountUSD ?? 0).toFixed(2)} USD
            </div>
          </div>
        </div>

        {/* Tablas Comparativas: Por Especialidad y Por Médico */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-5 shadow-sm space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-sky-500" /> Movimiento por Especialidad Médica
            </h3>
            {!towerData?.specialtyStats?.length ? (
              <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
                Aún no hay movimientos clínicos registrados en este período.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)] text-left">
                      <th className="py-2 pr-2">Especialidad</th>
                      <th className="py-2 px-2 text-right">Médicos</th>
                      <th className="py-2 px-2 text-right">Consultas</th>
                      <th className="py-2 px-2 text-right">POS Pend.</th>
                      <th className="py-2 pl-2 text-right">Ingresos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {towerData.specialtyStats.map((row) => (
                      <tr key={row.specialtyKey}>
                        <td className="py-2.5 pr-2 font-bold text-[var(--text-primary)]">{row.label}</td>
                        <td className="py-2.5 px-2 text-right">{row.doctorsCount}</td>
                        <td className="py-2.5 px-2 text-right font-semibold">{row.encountersCount}</td>
                        <td className="py-2.5 px-2 text-right text-amber-600 font-semibold">{row.pendingOrdersCount}</td>
                        <td className="py-2.5 pl-2 text-right font-black text-emerald-600">${row.revenueUSD.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-5 shadow-sm space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-indigo-500" /> Rendimiento y Honorarios por Médico
            </h3>
            {!towerData?.doctorStats?.length ? (
              <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
                No hay médicos configurados en Equipo todavía.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)] text-left">
                      <th className="py-2 pr-2">Médico</th>
                      <th className="py-2 px-2 text-right">Titulares</th>
                      <th className="py-2 px-2 text-right">Consultas</th>
                      <th className="py-2 px-2 text-right">Facturado</th>
                      <th className="py-2 pl-2 text-right">Honorarios</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {towerData.doctorStats.map((d) => (
                      <tr key={d.doctorId}>
                        <td className="py-2.5 pr-2">
                          <div className="font-bold text-[var(--text-primary)]">{d.doctorName}</div>
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            {d.specialty} · {d.commissionPercent}% · {d.allowedProcedureCodes.length > 0 ? `${d.allowedProcedureCodes.length} proc.` : 'Todos'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold">{d.assignedPatientsCount}</td>
                        <td className="py-2.5 px-2 text-right font-semibold">{d.encountersCount}</td>
                        <td className="py-2.5 px-2 text-right font-bold text-emerald-600">${d.revenueUSD.toFixed(2)}</td>
                        <td className="py-2.5 pl-2 text-right font-black text-indigo-600">${d.estimatedCommissionUSD.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 2. MATRIZ DE MÉDICOS & PROCEDIMIENTOS
  if (mode === 'medicos') {
    const activeDoc = doctors.find((d) => d.id === selectedDoctorId) || null;
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Lista de médicos */}
        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-sky-500" /> Staff Médico ({doctors.length})
            </h2>
            <Link href="/equipo" className="text-[11px] font-bold text-sky-600 hover:underline">
              + Ir a Equipo
            </Link>
          </div>
          {doctors.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
              Agrega médicos en el módulo Equipo para configurar sus procedimientos.
            </p>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {doctors.map((doc) => {
                const cfg = (doc.metadata as any)?.doctor_config || {};
                const codesCount = Array.isArray(cfg.allowed_procedure_codes)
                  ? cfg.allowed_procedure_codes.length
                  : 0;
                const isSelected = doc.id === selectedDoctorId;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDoctorId(doc.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-all ${
                      isSelected
                        ? 'border-sky-500 bg-sky-500/10 shadow-xs'
                        : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/50 hover:border-sky-500/40'
                    }`}
                  >
                    <div className="font-black text-xs text-[var(--text-primary)]">{doc.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {cfg.specialty || (doc.metadata as any)?.specialty || 'Medicina General'} · Com. {cfg.commission_percent ?? 50}%
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600">
                        {codesCount > 0 ? `${codesCount} procedimientos permitidos` : 'Catálogo completo'}
                      </span>
                      {cfg.patient_scope === 'assigned_only' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600">
                          Solo sus pacientes
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Configurador del médico seleccionado */}
        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-5 shadow-sm space-y-5">
          {!activeDoc ? (
            <div className="py-16 text-center text-xs text-[var(--text-secondary)]">
              Selecciona un médico para configurar sus especialidades y procedimientos permitidos.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
                <div>
                  <h3 className="text-base font-black text-[var(--text-primary)] flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-sky-500" />
                    Permisos y Procedimientos: {activeDoc.name}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Define exactamente qué procedimientos realiza este médico en Cardiología/Ginecología/Clínica y sincronízalos con su agenda.
                  </p>
                </div>
                {canManageDoctors && (
                  <button
                    type="button"
                    disabled={isSavingMatrix}
                    onClick={handleSaveDoctorMatrix}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {isSavingMatrix ? 'Guardando...' : 'Guardar Matriz del Médico'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    N° Colegio / MPPS
                  </label>
                  <input
                    type="text"
                    value={editLicense}
                    onChange={(e) => setEditLicense(e.target.value)}
                    placeholder="Ej. MPPS 98412"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    Comisión / Honorarios (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={editCommission}
                    onChange={(e) => setEditCommission(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    Visibilidad de Pacientes
                  </label>
                  <select
                    value={editScope}
                    onChange={(e) => setEditScope(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] font-semibold"
                  >
                    <option value="all_clinic">Toda la clínica (Expediente compartido)</option>
                    <option value="assigned_only">Solo pacientes asignados / atendidos por él</option>
                  </select>
                </div>
              </div>

              {/* Áreas / Especialidades que opera */}
              <div className="space-y-2">
                <label className="block text-xs font-black text-[var(--text-primary)]">
                  1. Especialidades que atiende este médico:
                </label>
                <div className="flex flex-wrap gap-2">
                  {PROCEDURE_SPECIALTIES.map((sp) => {
                    const active = editSpecs.includes(sp.id);
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => handleToggleSpecialtyForDoctor(sp.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                          active
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-[var(--bg-secondary)] border-[var(--border-color)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {sp.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Checklist de Procedimientos */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-black text-[var(--text-primary)]">
                    2. Procedimientos que SÍ realiza ({editCodes.length === 0 ? 'Todos habilitados' : `${editCodes.length} seleccionados`}):
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditCodes([])}
                      className="text-[11px] font-bold text-emerald-600 hover:underline"
                    >
                      Habilitar todos (sin restricción)
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditCodes(availableProceduresForDoctor.slice(0, 1).map((p) => p.code))}
                      className="text-[11px] font-bold text-amber-600 hover:underline"
                    >
                      Solo consulta base
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-color)] rounded-xl border border-[var(--border-color)] max-h-[340px] overflow-y-auto">
                  {availableProceduresForDoctor.map((proc) => {
                    const isAllowed = editCodes.length === 0 || editCodes.includes(proc.code);
                    const customPrice = editCustomPrices[proc.code];
                    return (
                      <div key={proc.code} className="p-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--bg-secondary)]/40">
                        <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-[220px]">
                          <input
                            type="checkbox"
                            checked={isAllowed}
                            onChange={() => handleToggleProcedureCode(proc.code)}
                            className="w-4 h-4 rounded accent-sky-600"
                          />
                          <div>
                            <div className="text-xs font-bold text-[var(--text-primary)]">
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-600 mr-1.5">
                                {proc.code}
                              </span>
                              {proc.name}
                            </div>
                            <div className="text-[10px] text-[var(--text-secondary)]">
                              {proc.specLabel} · Tarifa base: ${proc.defaultPriceUSD.toFixed(2)}
                            </div>
                          </div>
                        </label>
                        {isAllowed && (
                          <div className="flex items-center gap-1.5 text-xs">
                            <span className="text-[10px] text-[var(--text-secondary)]">Tarifa médico $:</span>
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              placeholder={proc.defaultPriceUSD.toString()}
                              value={typeof customPrice === 'number' ? customPrice : ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditCustomPrices((prev) => {
                                  const next = { ...prev };
                                  if (val === '') delete next[proc.code];
                                  else next[proc.code] = Number(val);
                                  return next;
                                });
                              }}
                              className="w-20 px-2 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-right font-bold"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // 3. TRAZABILIDAD & PROPIEDAD DE PACIENTES
  const rows = towerData?.patientTraceability || [];
  const filteredRows = rows.filter((r) => {
    const q = traceSearch.toLowerCase().trim();
    if (q) {
      const match =
        r.name.toLowerCase().includes(q) ||
        (r.taxId || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    if (filterPrimaryDoc !== 'all') {
      if (filterPrimaryDoc === 'unassigned' && r.primaryDoctorId) return false;
      if (filterPrimaryDoc !== 'unassigned' && r.primaryDoctorId !== filterPrimaryDoc) return false;
    }
    if (filterAttendedDoc !== 'all' && r.lastAttendedById !== filterAttendedDoc) return false;
    if (filterSpec !== 'all' && !r.specialtiesVisited.includes(filterSpec)) return false;
    return true;
  });

  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
        <div>
          <h2 className="text-sm font-black text-[var(--text-primary)] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-500" />
            Propiedad de Pacientes & Trazabilidad de Atenciones
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Visualiza a qué médico pertenece cada paciente, quién lo atendió por última vez y abre su expediente unificado.
          </p>
        </div>
        <span className="text-xs font-bold text-[var(--text-secondary)]">
          {filteredRows.length} de {rows.length} con actividad clínica
        </span>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={traceSearch}
            onChange={(e) => setTraceSearch(e.target.value)}
            placeholder="Buscar paciente, cédula o tel..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]"
          />
        </div>
        <select
          value={filterPrimaryDoc}
          onChange={(e) => setFilterPrimaryDoc(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] font-semibold"
        >
          <option value="all">Médico Titular: Todos</option>
          <option value="unassigned">Sin médico titular asignado</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>Titular: {d.name}</option>
          ))}
        </select>
        <select
          value={filterAttendedDoc}
          onChange={(e) => setFilterAttendedDoc(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] font-semibold"
        >
          <option value="all">Última Atención: Todos</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>Atendido por: {d.name}</option>
          ))}
        </select>
        <select
          value={filterSpec}
          onChange={(e) => setFilterSpec(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] font-semibold"
        >
          <option value="all">Especialidad: Todas</option>
          <option value="med_cardiologia">Cardiología</option>
          <option value="med_ginecologia">Ginecología</option>
          <option value="med_general">Medicina General</option>
          <option value="med_pediatria">Pediatría</option>
          <option value="med_dermatologia">Dermatología</option>
          <option value="med_traumatologia">Traumatología</option>
          <option value="med_oftalmologia">Oftalmología</option>
        </select>
      </div>

      {/* Tabla */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)] text-left">
              <th className="py-2 pr-3">Paciente</th>
              <th className="py-2 px-3">Médico Titular (Propietario)</th>
              <th className="py-2 px-3">Última Atención</th>
              <th className="py-2 px-3 text-center">Consultas</th>
              <th className="py-2 pl-3 text-right">Expediente</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-color)]">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[var(--text-secondary)]">
                  No hay pacientes que coincidan con estos filtros.
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const entityMatch = patients.find((p) => p.id === row.id);
                return (
                  <tr key={row.id} className="hover:bg-[var(--bg-secondary)]/30">
                    <td className="py-2.5 pr-3">
                      <div className="font-black text-[var(--text-primary)]">{row.name}</div>
                      <div className="text-[10px] font-mono text-[var(--text-secondary)]">
                        {row.taxId || 'S/C'} · {row.phone || 'Sin tel.'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      {canManageDoctors ? (
                        <select
                          disabled={assigningPatientId === row.id}
                          value={row.primaryDoctorId || ''}
                          onChange={(e) => handleAssignPrimaryDoctor(row.id, e.target.value)}
                          className="text-xs px-2 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] font-semibold max-w-[210px]"
                        >
                          <option value="">Clínica (Compartido)</option>
                          {doctors.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-bold text-[var(--text-primary)]">
                          {row.primaryDoctorName || 'Clínica (Compartido)'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {row.lastAttendedByName ? (
                        <div>
                          <div className="font-bold text-[var(--text-primary)]">{row.lastAttendedByName}</div>
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            {row.lastAttendedSpecialty?.replace('med_', '')} ·{' '}
                            {row.lastAttendedAt
                              ? new Date(row.lastAttendedAt).toLocaleDateString('es-VE')
                              : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[var(--text-secondary)]">Sin registro</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 font-black">
                        {row.totalEncounters}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {entityMatch && (
                        <button
                          type="button"
                          onClick={() => onOpenPatientExpediente(entityMatch, 'historial')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px]"
                        >
                          <CalendarCheck className="w-3.5 h-3.5" /> Abrir
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
