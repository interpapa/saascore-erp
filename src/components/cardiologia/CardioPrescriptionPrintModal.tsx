'use client';

import React, { useRef } from 'react';
import { X, Printer, MessageSquare, Heart, Pill, ClipboardList, FlaskConical } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  doctorName: string;
  doctorLicense?: string;
  patientName: string;
  patientTaxId?: string;
  patientPhone?: string;
  patientAgeText?: string;
  cie10Code?: string;
  diagnosisText?: string;
  medications: string;
  instructions: string;
  labOrders?: string[];
}

export function CardioPrescriptionPrintModal({
  isOpen,
  onClose,
  clinicName,
  doctorName,
  doctorLicense,
  patientName,
  patientTaxId,
  patientPhone,
  patientAgeText,
  cie10Code,
  diagnosisText,
  medications,
  instructions,
  labOrders = [],
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);

  if (!isOpen) return null;

  const dateFormatted = new Date().toLocaleDateString('es-VE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const handleSendWhatsApp = () => {
    const cleanPhone = (patientPhone || '').replace(/\D/g, '');
    const lines = [
      `*RÉCIPE MÉDICO — CARDIOLOGÍA*`,
      `🏥 *${clinicName}*`,
      `👨‍⚕️ *Cardiólogo:* Dr(a). ${doctorName}`,
      `👤 *Paciente:* ${patientName}${patientTaxId ? ` (${patientTaxId})` : ''}`,
      `📅 *Fecha:* ${dateFormatted}`,
      cie10Code || diagnosisText ? `🩺 *Diagnóstico:* ${cie10Code ? `[${cie10Code}] ` : ''}${diagnosisText || ''}` : '',
      '',
      `💊 *RÉCIPE:*`,
      medications || 'Sin medicamentos prescritos.',
      '',
      `📋 *INDICACIONES:*`,
      instructions || 'Seguir pauta médica indicada.',
      labOrders.length > 0 ? `\n🧪 *ESTUDIOS SOLICITADOS:*\n${labOrders.map((l) => `• ${l}`).join('\n')}` : '',
    ];
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.filter(Boolean).join('\n'))}`
      : `https://wa.me/?text=${encodeURIComponent(lines.filter(Boolean).join('\n'))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-6">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center"><Heart className="w-5 h-5" /></div>
            <div>
              <h3 className="text-sm font-black text-foreground">Vista Previa de Récipe Cardiológico (Formato Carta)</h3>
              <p className="text-xs text-muted-foreground">Aislado de tickets POS 80mm · Listo para imprimir o enviar por WhatsApp</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleSendWhatsApp} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
              <MessageSquare className="w-4 h-4" /> WhatsApp
            </button>
            <button type="button" onClick={() => printElementAsLetter(printRef.current, `Récipe Cardiología - ${patientName}`)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold">
              <Printer className="w-4 h-4" /> Imprimir Carta
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div ref={printRef} className="p-8 bg-white text-slate-900 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-slate-800 pb-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-widest text-rose-700">{clinicName}</div>
              <h2 className="text-xl font-black text-slate-900">Cardiología & Estudio Vascular</h2>
              <p className="text-xs text-slate-600">Dr(a). {doctorName}{doctorLicense ? ` · MPPS/CM: ${doctorLicense}` : ''}</p>
            </div>
            <div className="text-left sm:text-right text-xs space-y-0.5">
              <div className="font-bold">Fecha: {dateFormatted}</div>
              <div>Paciente: <strong>{patientName}</strong></div>
              <div className="text-slate-500">{patientTaxId ? `C.I: ${patientTaxId}` : ''}{patientAgeText ? ` · ${patientAgeText}` : ''}</div>
            </div>
          </div>

          {(cie10Code || diagnosisText) && (
            <div className="rounded-lg bg-slate-100 border border-slate-200 px-4 py-2 text-xs">
              <strong>Impresión Diagnóstica (CIE-10): </strong>
              {cie10Code ? `[${cie10Code}] ` : ''}{diagnosisText}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl border-2 border-slate-200 p-5 flex flex-col justify-between min-h-[260px]">
              <div>
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2 mb-3"><Pill className="w-4 h-4 text-rose-700" /><h4 className="text-xs font-black uppercase">Rp. / Medicamentos</h4></div>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{medications || 'Sin medicamentos prescritos.'}</pre>
              </div>
              <div className="pt-8 mt-6 border-t border-dashed border-slate-300 text-center">
                <div className="text-xs font-bold">Dr(a). {doctorName}</div>
                <div className="text-[10px] text-slate-500">Firma y Sello · Cardiología</div>
              </div>
            </div>

            <div className="rounded-xl border-2 border-slate-200 p-5 flex flex-col justify-between min-h-[260px]">
              <div>
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2 mb-3"><ClipboardList className="w-4 h-4 text-emerald-700" /><h4 className="text-xs font-black uppercase">Indicaciones & Posología</h4></div>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{instructions || 'Seguir recomendaciones médicas.'}</pre>
              </div>
              <div className="pt-8 mt-6 border-t border-dashed border-slate-300 text-center">
                <div className="text-xs font-bold">Dr(a). {doctorName}</div>
                <div className="text-[10px] text-slate-500">Plan Terapéutico Cardiovascular</div>
              </div>
            </div>
          </div>

          {labOrders.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-2 mb-1.5"><FlaskConical className="w-4 h-4 text-indigo-700" /><h4 className="text-xs font-black uppercase">Solicitud de Exámenes y Estudios Paraclínicos</h4></div>
              <ul className="list-disc pl-5 text-xs space-y-1">{labOrders.map((o, i) => <li key={i}>{o}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
