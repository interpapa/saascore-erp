'use client';

import React, { useRef } from 'react';
import { X, Printer, Heart, Activity, Pill, FileText } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  record: any | null;
  clinicName: string;
  patientName: string;
  patientTaxId?: string;
}

export function CardioEncounterDetailModal({
  isOpen,
  onClose,
  record,
  clinicName,
  patientName,
  patientTaxId,
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  if (!isOpen || !record) return null;

  const isStudy = Boolean(record.studyType);
  const dateStr = record.createdAt
    ? new Date(record.createdAt).toLocaleString('es-VE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-6">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center">
              {isStudy ? <Activity className="w-5 h-5" /> : <Heart className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">{record.title || record.chiefComplaint || 'Registro Cardiológico'}</h3>
              <p className="text-xs text-muted-foreground">{dateStr} · Dr(a). {record.doctorName || 'Cardiólogo'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => printElementAsLetter(printRef.current, `${record.title || 'Cardiología'} - ${patientName}`)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold">
              <Printer className="w-3.5 h-3.5" /> Imprimir Carta
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div ref={printRef} className="p-6 space-y-4 text-xs bg-white text-slate-900 max-h-[75vh] overflow-y-auto">
          <div className="border-b-2 border-slate-800 pb-3 flex justify-between">
            <div><div className="text-[10px] font-bold text-rose-700 uppercase">{clinicName}</div><h2 className="text-base font-black">{record.title || record.chiefComplaint || 'Registro Cardiovascular'}</h2><p className="text-slate-600">Dr(a). {record.doctorName || 'Cardiólogo'}</p></div>
            <div className="text-right"><div><strong>Fecha:</strong> {dateStr}</div><div><strong>Paciente:</strong> {patientName}</div>{patientTaxId && <div>C.I: {patientTaxId}</div>}</div>
          </div>

          {isStudy ? (
            <div className="space-y-3">
              {record.conclusion && (
                <div className="p-3 rounded-lg bg-slate-100 border border-slate-300">
                  <strong>Conclusión:</strong>
                  <p className="mt-1 whitespace-pre-wrap">{record.conclusion}</p>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(record.data || {}).map(([k, v]) => {
                  if (!v || typeof v === 'object') return null;
                  return (
                    <div key={k} className="p-2 rounded border border-slate-200 bg-slate-50">
                      <span className="font-bold text-slate-600 uppercase text-[10px]">{k}: </span>
                      <span className="font-semibold text-slate-900">{String(v)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {record.vitals && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 flex flex-wrap gap-3 font-bold text-rose-900">
                  {record.vitals.bloodPressure && <span>PA: {record.vitals.bloodPressure} mmHg</span>}
                  {record.vitals.map && <span>PAM: {record.vitals.map} mmHg</span>}
                  {record.vitals.heartRate && <span>FC: {record.vitals.heartRate} lpm</span>}
                  {record.vitals.bmi && <span>IMC: {record.vitals.bmi}</span>}
                  {record.vitals.bsaMosteller && <span>SC: {record.vitals.bsaMosteller} m²</span>}
                  {record.vitals.idealWeightDevine && <span>PTI: {record.vitals.idealWeightDevine} kg</span>}
                </div>
              )}

              {record.soap && (
                <div className="space-y-2">
                  <div className="font-black flex items-center gap-1.5"><FileText className="w-3.5 h-3.5 text-rose-600" /> Evolución Clínica</div>
                  {record.soap.subjective && <div><strong>Motivo / Subjetivo:</strong> <span className="whitespace-pre-wrap">{record.soap.subjective}</span></div>}
                  {record.soap.objective && <div><strong>Examen Físico / Objetivo:</strong> <span className="whitespace-pre-wrap">{record.soap.objective}</span></div>}
                  {record.soap.assessment && <div><strong>Diagnóstico {record.soap.cie10Code ? `[${record.soap.cie10Code}]` : ''}:</strong> <span className="whitespace-pre-wrap">{record.soap.assessment}</span></div>}
                  {record.soap.plan && <div><strong>Plan / Conducta:</strong> <span className="whitespace-pre-wrap">{record.soap.plan}</span></div>}
                </div>
              )}

              {record.prescription && (record.prescription.medications || record.prescription.instructions) && (
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
                  <div className="font-black flex items-center gap-1.5"><Pill className="w-3.5 h-3.5 text-emerald-700" /> Récipe e Indicaciones</div>
                  {record.prescription.medications && <pre className="whitespace-pre-wrap font-sans">{record.prescription.medications}</pre>}
                  {record.prescription.instructions && <pre className="whitespace-pre-wrap font-sans text-slate-600">{record.prescription.instructions}</pre>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
