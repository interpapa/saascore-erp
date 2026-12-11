'use client';

import React, { useState, useRef } from 'react';
import { X, Printer, Save, Activity } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  patientName: string;
  patientTaxId?: string;
  patientAgeYears?: number;
  doctorName: string;
  doctorLicense?: string;
  onSaveStudy: (payload: {
    studyType: 'stress_test';
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  }) => Promise<void>;
}

export function CardioStressTestModal({
  isOpen,
  onClose,
  clinicName,
  patientName,
  patientTaxId,
  patientAgeYears = 50,
  doctorName,
  doctorLicense,
  onSaveStudy,
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [isSaving, setIsSaving] = useState(false);

  const maxPredictedHR = Math.max(100, 220 - (patientAgeYears || 50));
  const [protocol, setProtocol] = useState('Bruce Estándar');
  const [stageReached, setStageReached] = useState('');
  const [durationMin, setDurationMin] = useState('');
  const [mets, setMets] = useState<number>(0);
  const [peakHR, setPeakHR] = useState<number>(0);
  const [bpResponse, setBpResponse] = useState('');
  const [stChanges, setStChanges] = useState('');
  const [conclusion, setConclusion] = useState('');

  if (!isOpen) return null;

  const pctMaxHR = peakHR > 0 ? Math.round((peakHR / maxPredictedHR) * 100) : 0;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveStudy({
        studyType: 'stress_test',
        studyLabel: 'Ergometría / Prueba de Esfuerzo',
        title: `Ergometría ${protocol}${mets ? ` (${mets} METs)` : ''}`,
        conclusion: conclusion || 'Prueba de esfuerzo registrada.',
        data: { protocol, stageReached, durationMin, mets, peakHR, maxPredictedHR, pctMaxHR, bpResponse, stChanges, conclusion },
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-6">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center"><Activity className="w-5 h-5" /></div>
            <div>
              <h3 className="text-sm font-black text-foreground">Prueba de Esfuerzo en Banda Rodante (Ergometría)</h3>
              <p className="text-xs text-muted-foreground">Paciente: {patientName} · FC Máx Teórica (220 - edad): {maxPredictedHR} lpm</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => printElementAsLetter(printRef.current, `Ergometría - ${patientName}`)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold"><Printer className="w-3.5 h-3.5" /> Imprimir Carta</button>
            <button type="button" disabled={isSaving} onClick={handleSave} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"><Save className="w-3.5 h-3.5" /> {isSaving ? 'Guardando...' : 'Guardar Estudio'}</button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Protocolo</label><select value={protocol} onChange={(e) => setProtocol(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-semibold"><option value="Bruce Estándar">Bruce Estándar</option><option value="Bruce Modificado">Bruce Modificado</option><option value="Naughton">Naughton</option></select></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Etapa / Tiempo</label><input type="text" value={stageReached} onChange={(e) => setStageReached(e.target.value)} placeholder="Etapa III · 09:00" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">METs Alcanzados</label><input type="number" step="0.5" value={mets || ''} onChange={(e) => setMets(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">FC Máx Alcanzada</label><input type="number" value={peakHR || ''} onChange={(e) => setPeakHR(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />{pctMaxHR > 0 && <div className="text-[10px] font-bold text-sky-600 mt-0.5">{pctMaxHR}% de la FC máx teórica</div>}</div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Respuesta Presora (PA Basal vs Máxima)</label><input type="text" value={bpResponse} onChange={(e) => setBpResponse(e.target.value)} placeholder="Ej. 120/80 -> 170/85 mmHg (Normotensiva)" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Cambios del Segmento ST / Síntomas</label><input type="text" value={stChanges} onChange={(e) => setStChanges(e.target.value)} placeholder="Sin infradesnivel ST ni angina" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
          </div>
          <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Conclusión de la Ergometría</label><textarea rows={3} value={conclusion} onChange={(e) => setConclusion(e.target.value)} placeholder="Prueba de esfuerzo máxima/submáxima negativa o positiva para isquemia miocárdica..." className="w-full px-3 py-2 rounded-xl border border-border bg-background font-medium" /></div>

          <div className="hidden">
            <div ref={printRef} className="p-8 bg-white text-slate-900 space-y-4 text-xs">
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between">
                <div><div className="text-[10px] font-bold text-rose-700">{clinicName}</div><h1 className="text-lg font-black">INFORME DE PRUEBA DE ESFUERZO (ERGOMETRÍA)</h1><p>Dr(a). {doctorName}{doctorLicense ? ` · ${doctorLicense}` : ''}</p></div>
                <div className="text-right"><div>Fecha: {new Date().toLocaleDateString('es-VE')}</div><div>Paciente: {patientName}</div>{patientTaxId && <div>C.I: {patientTaxId}</div>}</div>
              </div>
              <div><strong>Protocolo:</strong> {protocol} · <strong>Etapa:</strong> {stageReached || '—'} · <strong>METs:</strong> {mets || '—'}</div>
              <div><strong>FC Máx:</strong> {peakHR || '—'} lpm ({pctMaxHR}% de {maxPredictedHR} lpm) · <strong>Respuesta PA:</strong> {bpResponse || '—'}</div>
              <div><strong>ECG / ST:</strong> {stChanges || '—'}</div>
              <div className="p-3 bg-slate-100 rounded border"><strong>CONCLUSIÓN:</strong><p className="mt-1">{conclusion || '—'}</p></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
