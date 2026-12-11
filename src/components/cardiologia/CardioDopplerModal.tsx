'use client';

import React, { useState, useRef } from 'react';
import { X, Printer, Save, Activity, Sparkles } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';

type DopplerProtocol = 'arterial_venoso' | 'miembros_inferiores' | 'carotideo';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  patientName: string;
  patientTaxId?: string;
  patientAgeText?: string;
  doctorName: string;
  doctorLicense?: string;
  onSaveStudy: (payload: {
    studyType: 'doppler';
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  }) => Promise<void>;
}

const PROTOCOL_LABELS: Record<DopplerProtocol, string> = {
  arterial_venoso: 'Eco-Doppler Arterial-Venoso',
  miembros_inferiores: 'Eco-Doppler de Miembros Inferiores',
  carotideo: 'Estudio Vascular Doppler Carotídeo',
};

export function CardioDopplerModal({
  isOpen,
  onClose,
  clinicName,
  patientName,
  patientTaxId,
  patientAgeText,
  doctorName,
  doctorLicense,
  onSaveStudy,
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [protocol, setProtocol] = useState<DopplerProtocol>('arterial_venoso');
  const [reportTitle, setReportTitle] = useState('');
  const [arterialSystem, setArterialSystem] = useState('');
  const [venousSystem, setVenousSystem] = useState('');
  const [carotidRight, setCarotidRight] = useState('');
  const [carotidLeft, setCarotidLeft] = useState('');
  const [gimMm, setGimMm] = useState('');
  const [ceapStage, setCeapStage] = useState('No aplica');
  const [impression, setImpression] = useState('');
  const [suggestions, setSuggestions] = useState('');

  if (!isOpen) return null;

  const loadTemplate = () => {
    if (protocol === 'arterial_venoso') {
      setReportTitle('Informe Eco-Doppler Arterial y Venoso');
      setArterialSystem('Eje arterial permeable con paredes de calibre conservado, sin placas ateromatosas estenosantes. Espectro Doppler trifásico normovelocimétrico.');
      setVenousSystem('Sistema venoso profundo totalmente compresible al transductor, sin signos de trombosis venosa profunda (TVP). Cayados safeno-femorales continentes sin reflujo significativo a la maniobra de Valsalva.');
      setImpression('Estudio Eco-Doppler arterial y venoso dentro de parámetros normales.');
    } else if (protocol === 'miembros_inferiores') {
      setReportTitle('Eco-Doppler Bilateral de Miembros Inferiores');
      setArterialSystem('Arterias Femoral Común, Superficial, Profunda, Poplítea, Tibial Anterior y Pedia bilateralmente permeables, flujo trifásico conservado.');
      setVenousSystem('Venas femorales, poplíteas y troncos tibiales bilateralmente compresibles, permeables, sin trombos ni reflujo patológico.');
      setCeapStage('C0 (Sin signos visibles de enfermedad venosa)');
      setImpression('Eco-Doppler vascular de miembros inferiores bilateralmente normal.');
    } else {
      setReportTitle('Estudio Vascular Doppler Carotídeo y Vertebral');
      setGimMm('0.7 mm');
      setCarotidRight('Arteria Carótida Común, Bulbo, Carótida Interna y Externa derechas de calibre normal, sin placas de ateroma ni estenosis significativa. Arteria vertebral derecha con flujo anterógrado.');
      setCarotidLeft('Arteria Carótida Común, Bulbo, Carótida Interna y Externa izquierdas permeables, flujo laminar normovelocimétrico. Arteria vertebral izquierda anterógrada.');
      setImpression('Estudio Doppler carotídeo y vertebral bilateral sin placas estenosantes hemodinámicamente significativas.');
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveStudy({
        studyType: 'doppler',
        studyLabel: PROTOCOL_LABELS[protocol],
        title: reportTitle || PROTOCOL_LABELS[protocol],
        conclusion: impression || 'Estudio Eco-Doppler registrado.',
        data: {
          protocol,
          reportTitle: reportTitle || PROTOCOL_LABELS[protocol],
          arterialSystem,
          venousSystem,
          carotidRight,
          carotidLeft,
          gimMm,
          ceapStage,
          impression,
          suggestions,
        },
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-6">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Estudios Vasculares Eco-Doppler (Base Himego)</h3>
              <p className="text-xs text-muted-foreground">Paciente: {patientName} · Arterial-Venoso, Miembros Inferiores y Carotídeo</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={loadTemplate} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border bg-background text-xs font-bold hover:bg-muted">
              <Sparkles className="w-3.5 h-3.5 text-sky-500" /> Plantilla Normal
            </button>
            <button type="button" onClick={() => printElementAsLetter(printRef.current, `Eco-Doppler - ${patientName}`)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold">
              <Printer className="w-3.5 h-3.5" /> Imprimir Carta
            </button>
            <button type="button" disabled={isSaving} onClick={handleSave} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50">
              <Save className="w-3.5 h-3.5" /> {isSaving ? 'Guardando...' : 'Guardar Estudio'}
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          {/* Selector de los 3 protocolos Himego */}
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PROTOCOL_LABELS) as DopplerProtocol[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setProtocol(key)}
                className={`px-3.5 py-2 rounded-xl font-bold border transition-all ${
                  protocol === key
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {PROTOCOL_LABELS[key]}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Título del Estudio</label>
              <input
                type="text"
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder={PROTOCOL_LABELS[protocol]}
                className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold"
              />
            </div>
            {protocol === 'carotideo' ? (
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">Espesor Íntima-Media (GIM)</label>
                <input type="text" value={gimMm} onChange={(e) => setGimMm(e.target.value)} placeholder="Ej. 0.7 mm" className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">Estadiaje Venoso CEAP</label>
                <select value={ceapStage} onChange={(e) => setCeapStage(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-semibold">
                  <option value="No aplica">No aplica</option>
                  <option value="C0 (Sin signos visibles)">C0 — Sin signos visibles</option>
                  <option value="C1 (Telangiectasias / Reticulares)">C1 — Telangiectasias</option>
                  <option value="C2 (Venas varicosas)">C2 — Várices tronculares</option>
                  <option value="C3 (Edema)">C3 — Edema</option>
                  <option value="C4 (Cambios tróficos / Pigmentación)">C4 — Cambios cutáneos</option>
                  <option value="C5 (Úlcera cicatrizada)">C5 — Úlcera venosa cicatrizada</option>
                  <option value="C6 (Úlcera venosa activa)">C6 — Úlcera activa</option>
                </select>
              </div>
            )}
          </div>

          {protocol === 'carotideo' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">Eje Carotídeo & Vertebral Derecho</label>
                <textarea rows={4} value={carotidRight} onChange={(e) => setCarotidRight(e.target.value)} placeholder="Carótida común, bulbo, interna, externa, vertebral..." className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">Eje Carotídeo & Vertebral Izquierdo</label>
                <textarea rows={4} value={carotidLeft} onChange={(e) => setCarotidLeft(e.target.value)} placeholder="Carótida común, bulbo, interna, externa, vertebral..." className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">Sistema Arterial (Calibre, Placas, Ondas, VPS/VDF)</label>
                <textarea rows={4} value={arterialSystem} onChange={(e) => setArterialSystem(e.target.value)} placeholder="Descripción del sistema arterial..." className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">Sistema Venoso (Compresibilidad/TVP, Valsalva, Safenas)</label>
                <textarea rows={4} value={venousSystem} onChange={(e) => setVenousSystem(e.target.value)} placeholder="Descripción del sistema venoso..." className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Impresión Diagnóstica Vascular</label>
              <textarea rows={3} value={impression} onChange={(e) => setImpression(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-medium" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Sugerencias / Conducta</label>
              <textarea rows={3} value={suggestions} onChange={(e) => setSuggestions(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
            </div>
          </div>

          <div className="hidden">
            <div ref={printRef} className="p-8 bg-white text-slate-900 space-y-5 text-xs">
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between items-start">
                <div>
                  <div className="uppercase tracking-widest text-[10px] font-bold text-sky-700">{clinicName}</div>
                  <h1 className="text-lg font-black">{(reportTitle || PROTOCOL_LABELS[protocol]).toUpperCase()}</h1>
                  <p>Dr(a). {doctorName}{doctorLicense ? ` · MPPS/CM: ${doctorLicense}` : ''}</p>
                </div>
                <div className="text-right">
                  <div><strong>Fecha:</strong> {new Date().toLocaleDateString('es-VE')}</div>
                  <div><strong>Paciente:</strong> {patientName}</div>
                  <div>{patientTaxId ? `C.I: ${patientTaxId}` : ''}{patientAgeText ? ` · ${patientAgeText}` : ''}</div>
                </div>
              </div>
              {protocol === 'carotideo' ? (
                <>
                  {gimMm && <div><strong>Espesor Íntima-Media (GIM):</strong> {gimMm}</div>}
                  <div><strong>Eje Carotídeo & Vertebral Derecho:</strong><p className="mt-1 whitespace-pre-wrap">{carotidRight || '—'}</p></div>
                  <div><strong>Eje Carotídeo & Vertebral Izquierdo:</strong><p className="mt-1 whitespace-pre-wrap">{carotidLeft || '—'}</p></div>
                </>
              ) : (
                <>
                  <div><strong>Sistema Arterial:</strong><p className="mt-1 whitespace-pre-wrap">{arterialSystem || '—'}</p></div>
                  <div><strong>Sistema Venoso:</strong><p className="mt-1 whitespace-pre-wrap">{venousSystem || '—'}</p></div>
                  {ceapStage !== 'No aplica' && <div><strong>Clasificación CEAP:</strong> {ceapStage}</div>}
                </>
              )}
              <div className="p-3 bg-slate-100 rounded border border-slate-300">
                <strong>IMPRESIÓN DIAGNÓSTICA:</strong>
                <p className="mt-1 whitespace-pre-wrap">{impression || '—'}</p>
              </div>
              {suggestions && <div><strong>Sugerencias:</strong><p className="mt-1 whitespace-pre-wrap">{suggestions}</p></div>}
              <div className="pt-12 text-center">
                <div className="inline-block border-t border-slate-700 pt-1 px-8 font-bold">Dr(a). {doctorName} — Cardiología & Vascular</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
