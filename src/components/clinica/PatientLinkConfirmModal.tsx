'use client';

import React, { useMemo, useState } from 'react';
import { X, Search, UserPlus, Link2, CheckCircle2, Phone, CreditCard, AlertCircle } from 'lucide-react';
import { rankPatientSuggestions } from '@/lib/core/patientIdentity';

export interface PatientLinkCandidate {
  id: string;
  name: string;
  phone?: string | null;
  tax_id?: string | null;
  metadata?: Record<string, any> | null;
}

export interface UnlinkedAppointmentContext {
  id: string;
  title?: string;
  client_id?: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  service_name?: string | null;
  start_time?: string | null;
  metadata?: Record<string, any> | null;
}

interface PatientLinkConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  appointment: UnlinkedAppointmentContext | null;
  patients: PatientLinkCandidate[];
  accentColor?: 'pink' | 'sky';
  onConfirmLink: (patientId: string) => Promise<void> | void;
  onCreateAndLink: (initialData: { name: string; phone?: string; tax_id?: string }) => Promise<void> | void;
}

export function PatientLinkConfirmModal({
  isOpen,
  onClose,
  appointment,
  patients,
  accentColor = 'sky',
  onConfirmLink,
  onCreateAndLink,
}: PatientLinkConfirmModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const apptName =
    appointment?.client_name ||
    appointment?.metadata?.client_name ||
    appointment?.metadata?.patient_name ||
    appointment?.title ||
    'Paciente';
  const apptPhone =
    appointment?.client_phone ||
    appointment?.metadata?.client_phone ||
    '';
  const apptTaxId = appointment?.metadata?.client_tax_id || '';

  const suggested = useMemo(() => {
    if (!appointment) return [];
    return rankPatientSuggestions(
      patients,
      { name: apptName, phone: apptPhone, taxId: apptTaxId },
      5
    );
  }, [patients, appointment, apptName, apptPhone, apptTaxId]);

  const manualFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return patients
      .filter((p) => {
        const metaTax = (p.metadata as any)?.cedula || '';
        return (
          p.name.toLowerCase().includes(q) ||
          (p.tax_id || '').toLowerCase().includes(q) ||
          String(metaTax).toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [patients, searchQuery]);

  if (!isOpen || !appointment) return null;

  const badgeClass =
    accentColor === 'pink'
      ? 'bg-pink-500/10 text-pink-600 border-pink-500/20'
      : 'bg-sky-500/10 text-sky-600 border-sky-500/20';

  const btnPrimary =
    accentColor === 'pink'
      ? 'bg-pink-500 hover:bg-pink-600 text-white'
      : 'bg-sky-600 hover:bg-sky-500 text-white';

  const handleLink = async (patientId: string) => {
    setIsProcessing(true);
    try {
      await onConfirmLink(patientId);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCreate = async () => {
    setIsProcessing(true);
    try {
      await onCreateAndLink({
        name: apptName,
        phone: apptPhone || undefined,
        tax_id: apptTaxId || undefined,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl bg-card border border-border shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${badgeClass}`}>
              <Link2 size={18} />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Confirmar Ficha del Paciente</h3>
              <p className="text-[11px] text-slate-500">
                Evita duplicar expedientes vinculando esta cita al paciente correcto
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-foreground hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-1 text-xs">
            <div className="flex items-center gap-1.5 font-black text-amber-700 dark:text-amber-300">
              <AlertCircle size={14} />
              <span>Datos registrados en la cita:</span>
            </div>
            <p className="font-bold text-foreground">
              {apptName}
              {apptTaxId ? ` · C.I: ${apptTaxId}` : ''}
            </p>
            {(apptPhone || appointment.service_name) && (
              <p className="text-[11px] text-slate-500">
                {apptPhone ? `Tel: ${apptPhone}` : 'Sin teléfono'}
                {appointment.service_name ? ` · ${appointment.service_name}` : ''}
              </p>
            )}
          </div>

          {suggested.length > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
                Posibles pacientes ya existentes en directorio
              </span>
              <div className="space-y-1.5">
                {suggested.map(({ entity, reason }) => (
                  <div
                    key={entity.id}
                    className="p-3 rounded-2xl border border-border bg-slate-50/70 dark:bg-slate-900/40 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black text-foreground truncate">{entity.name}</p>
                      <p className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <CreditCard size={11} /> {entity.tax_id || 'S/C'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone size={11} /> {entity.phone || 'S/T'}
                        </span>
                        <span className="text-emerald-600 font-bold">· {reason}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => handleLink(entity.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black shrink-0 flex items-center gap-1 transition-all btn-haptic disabled:opacity-50 ${btnPrimary}`}
                    >
                      <CheckCircle2 size={13} /> Vincular y Atender
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 block">
              Buscar manualmente otro expediente existente
            </span>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, cédula o teléfono..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-xs font-semibold outline-none focus:border-sky-500"
              />
            </div>

            {manualFiltered.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
                {manualFiltered.map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-xl border border-border bg-card flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-foreground truncate">{p.name}</p>
                      <p className="text-[10px] text-slate-500 font-mono">
                        C.I: {p.tax_id || 'S/C'} · Tel: {p.phone || 'S/T'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => handleLink(p.id)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shrink-0"
                    >
                      Vincular
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              ¿Es realmente un paciente nuevo sin historia previa?
            </span>
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleCreate}
              className="px-3.5 py-2 rounded-xl border border-border bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-black text-foreground flex items-center justify-center gap-1.5 btn-haptic disabled:opacity-50"
            >
              <UserPlus size={14} /> Crear Ficha Nueva y Atender
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
