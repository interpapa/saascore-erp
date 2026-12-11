'use client';

import React, { useState, useRef } from 'react';
import { X, Printer, FileText } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  doctorName: string;
  doctorLicense?: string;
  patientName: string;
  patientTaxId?: string;
  patientAgeText?: string;
}

const TEMPLATES = [
  {
    id: 'reposo',
    label: 'Reposo Médico Cardiológico',
    title: 'CERTIFICADO DE REPOSO MÉDICO',
    body: 'Se hace constar que el(la) paciente evaluado(a) en consulta de Cardiología amerita reposo físico/laboral absoluto por [X] días continuos a partir de la presente fecha, por cuadro cardiovascular en estudio/control.',
  },
  {
    id: 'constancia',
    label: 'Constancia de Asistencia / Control',
    title: 'CONSTANCIA DE EVALUACIÓN CARDIOLÓGICA',
    body: 'Por medio de la presente se hace constar que el(la) paciente acudió el día de hoy a evaluación cardiológica especializada y realización de estudios diagnósticos.',
  },
  {
    id: 'referencia',
    label: 'Referencia / Interconsulta',
    title: 'HOJA DE REFERENCIA E INTERCONSULTA',
    body: 'Estimado(a) Colega:\nRefiero a paciente evaluado(a) en nuestra unidad cardiovascular para valoración conjunta por su especialidad.\n\nResumen Clínico y Conducta Actual:\n• ',
  },
];

export function CardioDocumentsModal({
  isOpen,
  onClose,
  clinicName,
  doctorName,
  doctorLicense,
  patientName,
  patientTaxId,
  patientAgeText,
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [docTitle, setDocTitle] = useState(TEMPLATES[0].title);
  const [docBody, setDocBody] = useState(TEMPLATES[0].body);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-6">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2"><FileText className="w-5 h-5 text-sky-600" /><h3 className="text-sm font-black">Documentos, Reposos & Referencias Cardiológicas</h3></div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => printElementAsLetter(printRef.current, `${docTitle} - ${patientName}`)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold">
              <Printer className="w-3.5 h-3.5" /> Imprimir Carta
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setDocTitle(t.title);
                  setDocBody(t.body);
                }}
                className="px-3 py-1.5 rounded-xl border border-border bg-background hover:border-sky-500 font-bold"
              >
                {t.label}
              </button>
            ))}
          </div>
          <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Título del Documento</label><input type="text" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-black" /></div>
          <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Contenido Médico</label><textarea rows={6} value={docBody} onChange={(e) => setDocBody(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background leading-relaxed" /></div>

          <div className="hidden">
            <div ref={printRef} className="p-10 bg-white text-slate-900 space-y-6 text-xs">
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between">
                <div><div className="text-[10px] font-bold text-rose-700 uppercase">{clinicName}</div><div className="font-black text-base">Cardiología & Estudio Vascular</div><p>Dr(a). {doctorName}{doctorLicense ? ` · MPPS/CM: ${doctorLicense}` : ''}</p></div>
                <div className="text-right"><div>Fecha: {new Date().toLocaleDateString('es-VE')}</div><div>Paciente: {patientName}</div>{patientTaxId && <div>C.I: {patientTaxId}</div>}{patientAgeText && <div>Edad: {patientAgeText}</div>}</div>
              </div>
              <h1 className="text-center text-base font-black underline tracking-wide py-2">{docTitle}</h1>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-loose text-slate-800">{docBody}</pre>
              <div className="pt-16 text-center"><div className="inline-block border-t border-slate-800 pt-1 px-10 font-bold">Dr(a). {doctorName} — Cardiología</div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
