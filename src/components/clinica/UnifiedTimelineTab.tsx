'use client';

import React, { useMemo, useState, useRef } from 'react';
import {
  Clock,
  Search,
  Calendar,
  Filter,
  FileText,
  Printer,
  Share2,
  X,
  Stethoscope,
  Activity,
  Pill,
  Eye,
  Baby,
  Microscope,
  FlaskConical,
  Scissors,
} from 'lucide-react';
import { getLocalDateStringCaracas } from '@/lib/calendario/calendarDateUtils';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';

export type TimelineCategory =
  | 'encounter'
  | 'ultrasound'
  | 'exams'
  | 'lab'
  | 'surgery'
  | 'note';

export interface UnifiedTimelineItem {
  id: string;
  dateIso: string;
  category: TimelineCategory;
  categoryLabel: string;
  specialtyId?: string;
  specialtyLabel?: string;
  title: string;
  doctorName?: string;
  summary?: string;
  diagnosis?: string;
  cie10Code?: string;
  vitalsSummary?: string;
  soap?: {
    subjective?: string;
    objective?: string;
    assessment?: string;
    plan?: string;
  };
  prescription?: {
    medications?: string;
    instructions?: string;
    labOrders?: string[] | string;
  };
  procedures?: Array<{ name: string; price?: number; code?: string }>;
  raw?: any;
}

interface UnifiedTimelineTabProps {
  items: UnifiedTimelineItem[];
  patientName: string;
  patientTaxId?: string | null;
  patientPhone?: string | null;
  clinicName?: string;
  isLoading?: boolean;
  accentColor?: 'pink' | 'sky';
  onStartNewConsultation?: () => void;
  onInspectCustomItem?: (item: UnifiedTimelineItem) => boolean; // si retorna true, delega al modal custom
  onDuplicatePrescription?: (rx: { medications: string; instructions: string }) => void;
}

type DatePreset = 'all' | 'today' | '30d' | 'year' | 'custom';

export function UnifiedTimelineTab({
  items,
  patientName,
  patientTaxId,
  patientPhone,
  clinicName = 'Rendo Salud',
  isLoading = false,
  accentColor = 'sky',
  onStartNewConsultation,
  onInspectCustomItem,
  onDuplicatePrescription,
}: UnifiedTimelineTabProps) {
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<UnifiedTimelineItem | null>(null);
  const detailPrintRef = useRef<HTMLDivElement>(null);

  const todayCaracas = getLocalDateStringCaracas();

  const availableCategories = useMemo(() => {
    const map = new Map<string, string>();
    items.forEach((it) => {
      const key = it.specialtyLabel || it.categoryLabel;
      if (key) map.set(key, key);
    });
    return Array.from(map.values());
  }, [items]);

  const filteredItems = useMemo(() => {
    const now = new Date();
    const q = searchQuery.trim().toLowerCase();

    return items
      .filter((item) => {
        const localDate = item.dateIso ? item.dateIso.slice(0, 10) : '';

        if (datePreset === 'today' && localDate !== todayCaracas) return false;
        if (datePreset === '30d' && item.dateIso) {
          const diffDays = (now.getTime() - new Date(item.dateIso).getTime()) / (1000 * 60 * 60 * 24);
          if (diffDays > 30) return false;
        }
        if (datePreset === 'year' && item.dateIso) {
          if (localDate.slice(0, 4) !== todayCaracas.slice(0, 4)) return false;
        }
        if (datePreset === 'custom') {
          if (fromDate && localDate < fromDate) return false;
          if (toDate && localDate > toDate) return false;
        }

        if (categoryFilter !== 'all') {
          const itemKey = item.specialtyLabel || item.categoryLabel;
          if (itemKey !== categoryFilter) return false;
        }

        if (q) {
          const haystack = [
            item.title,
            item.summary,
            item.diagnosis,
            item.cie10Code,
            item.doctorName,
            item.specialtyLabel,
            item.soap?.subjective,
            item.soap?.objective,
            item.soap?.assessment,
            item.soap?.plan,
            item.prescription?.medications,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime());
  }, [items, datePreset, fromDate, toDate, categoryFilter, searchQuery, todayCaracas]);

  const groupedByDate = useMemo(() => {
    const groups: Array<{ dateKey: string; label: string; rows: UnifiedTimelineItem[] }> = [];
    const index = new Map<string, number>();

    filteredItems.forEach((it) => {
      const d = it.dateIso ? new Date(it.dateIso) : new Date();
      const dateKey = Number.isNaN(d.getTime()) ? 'sin-fecha' : d.toISOString().slice(0, 10);
      const label = Number.isNaN(d.getTime())
        ? 'Sin fecha'
        : d.toLocaleDateString('es-VE', {
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            timeZone: 'America/Caracas',
          });

      if (!index.has(dateKey)) {
        index.set(dateKey, groups.length);
        groups.push({ dateKey, label, rows: [it] });
      } else {
        groups[index.get(dateKey)!].rows.push(it);
      }
    });

    return groups;
  }, [filteredItems]);

  const getCategoryIcon = (cat: TimelineCategory) => {
    switch (cat) {
      case 'ultrasound':
        return <Baby size={14} className="text-blue-500" />;
      case 'exams':
        return <Microscope size={14} className="text-purple-500" />;
      case 'lab':
        return <FlaskConical size={14} className="text-emerald-500" />;
      case 'surgery':
        return <Scissors size={14} className="text-amber-500" />;
      default:
        return <FileText size={14} className={accentColor === 'pink' ? 'text-pink-500' : 'text-sky-500'} />;
    }
  };

  const handleShareWhatsApp = (item: UnifiedTimelineItem) => {
    const labsText = Array.isArray(item.prescription?.labOrders)
      ? item.prescription!.labOrders.join(', ')
      : item.prescription?.labOrders || '';

    const lines = [
      `*${clinicName}*`,
      `*RESUMEN DE CONSULTA MÉDICA*`,
      `Paciente: ${patientName}${patientTaxId ? ` (${patientTaxId})` : ''}`,
      `Fecha: ${new Date(item.dateIso).toLocaleDateString('es-VE', { timeZone: 'America/Caracas' })}`,
      item.doctorName ? `Médico: ${item.doctorName}` : '',
      item.diagnosis ? `Diagnóstico: ${item.cie10Code ? `[${item.cie10Code}] ` : ''}${item.diagnosis}` : '',
      item.prescription?.medications ? `\n*RÉCIPE:*\n${item.prescription.medications}` : '',
      item.prescription?.instructions ? `\n*INDICACIONES:*\n${item.prescription.instructions}` : '',
      labsText ? `\n*EXÁMENES SOLICITADOS:*\n${labsText}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const cleanPhone = (patientPhone || '').replace(/\D/g, '');
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines)}`
      : `https://wa.me/?text=${encodeURIComponent(lines)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const activePillClass =
    accentColor === 'pink'
      ? 'bg-pink-500 text-white border-pink-500'
      : 'bg-sky-600 text-white border-sky-600';

  return (
    <div className="space-y-4">
      {/* Barra de Filtros por Fecha, Tipo y Buscador */}
      <div className="rounded-2xl border border-border bg-card p-3.5 sm:p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Todo el historial' },
                { id: 'today', label: 'Hoy' },
                { id: '30d', label: 'Últimos 30 días' },
                { id: 'year', label: 'Este año' },
                { id: 'custom', label: 'Por fechas' },
              ] as Array<{ id: DatePreset; label: string }>
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setDatePreset(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all btn-haptic ${
                  datePreset === p.id
                    ? activePillClass
                    : 'bg-slate-50 dark:bg-slate-900 border-border text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <span className="text-xs font-bold text-slate-400">
            {filteredItems.length} de {items.length} registros
          </span>
        </div>

        {datePreset === 'custom' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <div>
              <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Desde</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Hasta</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="relative sm:col-span-7">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por diagnóstico, CIE-10, medicamento o nota..."
              className="w-full pl-8 pr-8 py-2 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 text-xs font-medium outline-none focus:border-sky-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-foreground"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="sm:col-span-5 flex items-center gap-1.5">
            <Filter size={14} className="text-slate-400 shrink-0" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 text-xs font-bold outline-none"
            >
              <option value="all">Todas las especialidades y estudios</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Línea de tiempo agrupada por fecha */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400 space-y-2 rounded-2xl border border-border bg-card">
          <div className="w-6 h-6 border-2 border-sky-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="font-semibold">Cargando historial clínico...</p>
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-border bg-card space-y-2.5">
          <Clock size={28} className="mx-auto text-slate-300" />
          <p className="text-sm font-black text-foreground">
            {items.length === 0
              ? 'Este paciente aún no tiene consultas ni estudios archivados'
              : 'No hay registros que coincidan con el filtro aplicado'}
          </p>
          {items.length === 0 && onStartNewConsultation && (
            <button
              type="button"
              onClick={onStartNewConsultation}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all btn-haptic ${activePillClass}`}
            >
              + Iniciar Primera Consulta
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <div key={group.dateKey} className="space-y-2">
              <div className="flex items-center gap-2 px-1">
                <Calendar size={13} className="text-slate-400" />
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  {group.label}
                </span>
                <div className="flex-1 h-px bg-border/70" />
              </div>

              <div className="space-y-2">
                {group.rows.map((item) => {
                  const timeStr = item.dateIso
                    ? new Date(item.dateIso).toLocaleTimeString('es-VE', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                        timeZone: 'America/Caracas',
                      })
                    : '';

                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (onInspectCustomItem && onInspectCustomItem(item)) return;
                        setSelectedItem(item);
                      }}
                      className="p-3.5 sm:p-4 rounded-2xl border border-border bg-card hover:border-sky-500/40 hover:shadow-sm transition-all cursor-pointer group space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {getCategoryIcon(item.category)}
                          <span className="text-xs sm:text-sm font-black text-foreground group-hover:text-sky-600 transition-colors truncate">
                            {item.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold shrink-0">
                            {item.specialtyLabel || item.categoryLabel}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">{timeStr}</span>
                      </div>

                      {item.diagnosis && (
                        <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          Dx: {item.cie10Code ? `[${item.cie10Code}] ` : ''}
                          {item.diagnosis}
                        </p>
                      )}

                      {item.summary && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {item.summary}
                        </p>
                      )}

                      <div className="pt-2 border-t border-border/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <div className="flex flex-wrap items-center gap-3">
                          {item.doctorName && <span>Dr(a). {item.doctorName}</span>}
                          {item.vitalsSummary && <span className="font-mono">{item.vitalsSummary}</span>}
                        </div>
                        <span className="text-sky-600 font-bold inline-flex items-center gap-1">
                          <Eye size={13} /> Abrir detalle ↗
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Detalle Completo de Consulta / Estudio */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-3xl rounded-3xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/60 print:hidden">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                  accentColor === 'pink'
                    ? 'bg-pink-500/10 border-pink-500/20 text-pink-600'
                    : 'bg-sky-500/10 border-sky-500/20 text-sky-600'
                }`}>
                  <Stethoscope size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-foreground truncate">{selectedItem.title}</h3>
                  <p className="text-[11px] text-slate-500">
                    {new Date(selectedItem.dateIso).toLocaleString('es-VE', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'America/Caracas',
                    })}{' '}
                    {selectedItem.doctorName ? `· Dr(a). ${selectedItem.doctorName}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleShareWhatsApp(selectedItem)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 text-xs font-bold flex items-center gap-1"
                >
                  <Share2 size={13} /> WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printElementAsLetter(detailPrintRef.current, `${selectedItem.title} - ${patientName}`)
                  }
                  className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Printer size={13} /> Imprimir
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-foreground"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              <div ref={detailPrintRef} className="space-y-4 text-xs">
                <div className="border-b border-border pb-3 flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      {clinicName} · {selectedItem.specialtyLabel || selectedItem.categoryLabel}
                    </p>
                    <h4 className="text-base font-black text-foreground">{selectedItem.title}</h4>
                    <p className="text-slate-500">
                      Paciente: <strong>{patientName}</strong>
                      {patientTaxId ? ` · C.I: ${patientTaxId}` : ''}
                    </p>
                  </div>
                  <div className="text-right text-slate-500">
                    <p className="font-mono">
                      {new Date(selectedItem.dateIso).toLocaleDateString('es-VE', { timeZone: 'America/Caracas' })}
                    </p>
                    {selectedItem.doctorName && <p>Dr(a). {selectedItem.doctorName}</p>}
                  </div>
                </div>

                {selectedItem.vitalsSummary && (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-border flex items-center gap-2">
                    <Activity size={14} className="text-emerald-500 shrink-0" />
                    <span className="font-mono font-bold">{selectedItem.vitalsSummary}</span>
                  </div>
                )}

                {selectedItem.diagnosis && (
                  <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                    <span className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">
                      Diagnóstico / Impresión Clínica
                    </span>
                    <p className="font-bold text-foreground mt-0.5">
                      {selectedItem.cie10Code ? `[${selectedItem.cie10Code}] ` : ''}
                      {selectedItem.diagnosis}
                    </p>
                  </div>
                )}

                {selectedItem.soap && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedItem.soap.subjective && (
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-border space-y-1">
                        <span className="text-[10px] font-black uppercase text-slate-400 block">S · Subjetivo</span>
                        <p className="whitespace-pre-wrap text-foreground">{selectedItem.soap.subjective}</p>
                      </div>
                    )}
                    {selectedItem.soap.objective && (
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-border space-y-1">
                        <span className="text-[10px] font-black uppercase text-slate-400 block">O · Objetivo</span>
                        <p className="whitespace-pre-wrap text-foreground">{selectedItem.soap.objective}</p>
                      </div>
                    )}
                    {selectedItem.soap.plan && (
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-border space-y-1 sm:col-span-2">
                        <span className="text-[10px] font-black uppercase text-slate-400 block">P · Plan Terapéutico</span>
                        <p className="whitespace-pre-wrap text-foreground">{selectedItem.soap.plan}</p>
                      </div>
                    )}
                  </div>
                )}

                {selectedItem.summary && !selectedItem.soap?.subjective && (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-border">
                    <p className="whitespace-pre-wrap text-foreground">{selectedItem.summary}</p>
                  </div>
                )}

                {(selectedItem.prescription?.medications || selectedItem.prescription?.instructions) && (
                  <div className="p-4 rounded-2xl border border-sky-500/20 bg-sky-500/5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase text-sky-600 flex items-center gap-1">
                        <Pill size={13} /> Récipe & Indicaciones
                      </span>
                      {onDuplicatePrescription && (
                        <button
                          type="button"
                          onClick={() => {
                            onDuplicatePrescription({
                              medications: selectedItem.prescription?.medications || '',
                              instructions: selectedItem.prescription?.instructions || '',
                            });
                            setSelectedItem(null);
                          }}
                          className="text-[11px] font-bold text-sky-600 hover:underline print:hidden"
                        >
                          Usar en consulta actual →
                        </button>
                      )}
                    </div>
                    {selectedItem.prescription.medications && (
                      <p className="whitespace-pre-wrap font-medium text-foreground">
                        {selectedItem.prescription.medications}
                      </p>
                    )}
                    {selectedItem.prescription.instructions && (
                      <p className="whitespace-pre-wrap text-slate-600 dark:text-slate-300 border-t border-sky-500/20 pt-2">
                        {selectedItem.prescription.instructions}
                      </p>
                    )}
                  </div>
                )}

                {Array.isArray(selectedItem.procedures) && selectedItem.procedures.length > 0 && (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-border space-y-1">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">
                      Procedimientos realizados
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedItem.procedures.map((p, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-lg bg-card border border-border font-semibold"
                        >
                          {p.name}
                          {p.price ? ` ($${Number(p.price).toFixed(2)})` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
