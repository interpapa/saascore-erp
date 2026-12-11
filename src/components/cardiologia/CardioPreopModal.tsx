'use client';

import React, { useState, useRef, useMemo } from 'react';
import { X, Printer, Save, ShieldCheck } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';
import { calculateRCRI_Lee, RCRIInput } from '@/lib/medical/cardioCalculators';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  patientName: string;
  patientTaxId?: string;
  patientAgeText?: string;
  doctorName: string;
  doctorLicense?: string;
  vitalsSummary?: string;
  onSaveStudy: (payload: {
    studyType: 'preop';
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  }) => Promise<void>;
}

export function CardioPreopModal({
  isOpen,
  onClose,
  clinicName,
  patientName,
  patientTaxId,
  patientAgeText,
  doctorName,
  doctorLicense,
  vitalsSummary,
  onSaveStudy,
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [plannedSurgery, setPlannedSurgery] = useState('');
  const [mets, setMets] = useState('≥ 4 METs (Buena capacidad funcional)');
  const [asaClass, setAsaClass] = useState('ASA II');
  const [ecgSummary, setEcgSummary] = useState('');
  const [medGuidelines, setMedGuidelines] = useState('Mantener antihipertensivos hasta la mañana de la cirugía con sorbo de agua.');
  const [rcriInput, setRcriInput] = useState<RCRIInput>({
    highRiskSurgery: false,
    ischemicHeartDisease: false,
    heartFailureHistory: false,
    cerebrovascularDisease: false,
    insulinDiabetes: false,
    creatinineOver2: false,
  });

  const rcri = useMemo(() => calculateRCRI_Lee(rcriInput), [rcriInput]);

  if (!isOpen) return null;

  const toggle = (k: keyof RCRIInput) => setRcriInput((p) => ({ ...p, [k]: !p[k] }));

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveStudy({
        studyType: 'preop',
        studyLabel: 'Pase Preoperatorio (Goldman/Lee)',
        title: `Preoperatorio: ${plannedSurgery || 'Cirugía Electiva'} (${rcri.classLabel})`,
        conclusion: `${rcri.clearanceStatus}. ${rcri.classLabel} (${rcri.maceRiskPct}).`,
        data: {
          plannedSurgery,
          mets,
          asaClass,
          ecgSummary,
          medGuidelines,
          rcriInput,
          rcri,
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
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Evaluación Cardiovascular Preoperatoria (Índice RCRI de Lee)</h3>
              <p className="text-xs text-muted-foreground">Paciente: {patientName} · Emisión de Pase Quirúrgico en Carta</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => printElementAsLetter(printRef.current, `Pase Preoperatorio - ${patientName}`)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold">
              <Printer className="w-3.5 h-3.5" /> Imprimir Pase Carta
            </button>
            <button type="button" disabled={isSaving} onClick={handleSave} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50">
              <Save className="w-3.5 h-3.5" /> {isSaving ? 'Guardando...' : 'Guardar Evaluación'}
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Cirugía / Procedimiento Propuesto</label>
              <input type="text" value={plannedSurgery} onChange={(e) => setPlannedSurgery(e.target.value)} placeholder="Ej. Colecistectomía / Cesárea" className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Capacidad Funcional (METs)</label>
              <select value={mets} onChange={(e) => setMets(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-semibold">
                <option value="≥ 4 METs (Buena capacidad funcional)">≥ 4 METs (Sube escaleras sin disnea)</option>
                <option value="< 4 METs (Limitada)">&lt; 4 METs (Capacidad funcional limitada)</option>
                <option value="No evaluable (Movilidad reducida)">No evaluable</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Clasificación ASA</label>
              <select value={asaClass} onChange={(e) => setAsaClass(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold">
                <option value="ASA I">ASA I — Paciente sano</option>
                <option value="ASA II">ASA II — Enfermedad sistémica leve controlada</option>
                <option value="ASA III">ASA III — Enfermedad sistémica severa</option>
                <option value="ASA IV">ASA IV — Riesgo vital constante</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-border p-4 space-y-2 bg-muted/20">
            <div className="font-black text-xs">Criterios del Índice de Riesgo Cardíaco Revisado (Lee RCRI):</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {([
                { k: 'highRiskSurgery', label: 'Cirugía de alto riesgo (intraperitoneal, intratorácica o vascular suprainguinal)' },
                { k: 'ischemicHeartDisease', label: 'Cardiopatía isquémica (IAM previo, angina, prueba esfuerzo +, Q patológicas)' },
                { k: 'heartFailureHistory', label: 'Antecedente de Insuficiencia Cardíaca Congestiva' },
                { k: 'cerebrovascularDisease', label: 'Enfermedad cerebrovascular (ACV o AIT previo)' },
                { k: 'insulinDiabetes', label: 'Diabetes Mellitus en tratamiento con Insulina' },
                { k: 'creatinineOver2', label: 'Creatinina sérica preoperatoria > 2.0 mg/dL' },
              ] as const).map((item) => (
                <label key={item.k} className="flex items-start gap-2 p-2 rounded-lg border border-border bg-background cursor-pointer">
                  <input type="checkbox" checked={rcriInput[item.k]} onChange={() => toggle(item.k)} className="mt-0.5 accent-rose-600" />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
            <div className={`p-3 rounded-xl border font-bold flex flex-wrap justify-between gap-2 ${rcri.points >= 2 ? 'border-rose-500/40 bg-rose-500/10 text-rose-600' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700'}`}>
              <span>{rcri.classLabel} · Riesgo MACE: {rcri.maceRiskPct}</span>
              <span>DICTAMEN: {rcri.clearanceStatus}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Resumen ECG / Ecocardiograma Preoperatorio</label>
              <textarea rows={2} value={ecgSummary} onChange={(e) => setEcgSummary(e.target.value)} placeholder="Ritmo sinusal, sin alteraciones agudas..." className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Pautas Perioperatorias (Fármacos / Anticoagulación)</label>
              <textarea rows={2} value={medGuidelines} onChange={(e) => setMedGuidelines(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
            </div>
          </div>

          <div className="hidden">
            <div ref={printRef} className="p-8 bg-white text-slate-900 space-y-5 text-xs">
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between items-start">
                <div>
                  <div className="uppercase tracking-widest text-[10px] font-bold text-rose-700">{clinicName}</div>
                  <h1 className="text-lg font-black">EVALUACIÓN CARDIOVASCULAR PREOPERATORIA</h1>
                  <p>Dr(a). {doctorName}{doctorLicense ? ` · MPPS/CM: ${doctorLicense}` : ''}</p>
                </div>
                <div className="text-right">
                  <div><strong>Fecha:</strong> {new Date().toLocaleDateString('es-VE')}</div>
                  <div><strong>Paciente:</strong> {patientName}</div>
                  <div>{patientTaxId ? `C.I: ${patientTaxId}` : ''}{patientAgeText ? ` · ${patientAgeText}` : ''}</div>
                </div>
              </div>
              <div><strong>Cirugía / Procedimiento Propuesto:</strong> {plannedSurgery || 'Procedimiento quirúrgico electivo'}</div>
              {vitalsSummary && <div><strong>Signos Vitales en Consulta:</strong> {vitalsSummary}</div>}
              <div><strong>Capacidad Funcional:</strong> {mets} · <strong>ASA:</strong> {asaClass}</div>
              <div><strong>Electrocardiograma / Paraclínicos:</strong><p className="mt-1">{ecgSummary || 'Sin contraindicación eléctrica aguda.'}</p></div>
              <div className="p-4 bg-slate-100 rounded border-2 border-slate-400 space-y-1">
                <div className="font-black text-sm">DICTAMEN DE RIESGO QUIRÚRGICO: {rcri.clearanceStatus}</div>
                <div>Índice RCRI de Lee: {rcri.classLabel} ({rcri.points} puntos) — Riesgo estimado de evento cardíaco mayor: {rcri.maceRiskPct}</div>
              </div>
              <div><strong>Indicaciones Perioperatorias:</strong><p className="mt-1 whitespace-pre-wrap">{medGuidelines}</p></div>
              <div className="pt-12 text-center"><div className="inline-block border-t border-slate-700 pt-1 px-8 font-bold">Dr(a). {doctorName} — Cardiología</div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
