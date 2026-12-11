'use client';

import React, { useState, useRef, useMemo } from 'react';
import { X, Printer, Save, FlaskConical, AlertTriangle } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';
import { calculateCKDEPI } from '@/lib/medical/cardioCalculators';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  patientName: string;
  patientTaxId?: string;
  patientAgeYears?: number;
  biologicalSex?: 'M' | 'F' | 'Otro';
  doctorName: string;
  doctorLicense?: string;
  onSaveStudy: (payload: {
    studyType: 'lab';
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  }) => Promise<void>;
}

export function CardioLabPanelModal({
  isOpen,
  onClose,
  clinicName,
  patientName,
  patientTaxId,
  patientAgeYears = 55,
  biologicalSex = 'M',
  doctorName,
  doctorLicense,
  onSaveStudy,
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [cholesterolTotal, setCholesterolTotal] = useState<string>('');
  const [ldl, setLdl] = useState<string>('');
  const [hdl, setHdl] = useState<string>('');
  const [triglycerides, setTriglycerides] = useState<string>('');
  const [glucose, setGlucose] = useState<string>('');
  const [hba1c, setHba1c] = useState<string>('');
  const [creatinine, setCreatinine] = useState<string>('');
  const [potassium, setPotassium] = useState<string>('');
  const [troponin, setTroponin] = useState<string>('');
  const [bnp, setBnp] = useState<string>('');
  const [inr, setInr] = useState<string>('');
  const [tsh, setTsh] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const ckd = useMemo(
    () => calculateCKDEPI(Number(creatinine || 0), patientAgeYears, biologicalSex),
    [creatinine, patientAgeYears, biologicalSex]
  );

  if (!isOpen) return null;

  const ldlNum = Number(ldl || 0);
  const kNum = Number(potassium || 0);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const summaryParts = [
        ldl ? `LDL: ${ldl} mg/dL` : '',
        hba1c ? `HbA1c: ${hba1c}%` : '',
        creatinine ? `Creatinina: ${creatinine} mg/dL (TFGe ${ckd.egfr})` : '',
        bnp ? `NT-proBNP: ${bnp}` : '',
        inr ? `INR: ${inr}` : '',
      ].filter(Boolean);

      await onSaveStudy({
        studyType: 'lab',
        studyLabel: 'Laboratorio Cardiovascular',
        title: `Panel Metabólico/Cardíaco (${summaryParts.slice(0, 3).join(' · ') || 'Registrado'})`,
        conclusion: notes || summaryParts.join(' · ') || 'Paraclínicos cardiovasculares registrados.',
        data: {
          cholesterolTotal,
          ldl,
          hdl,
          triglycerides,
          glucose,
          hba1c,
          creatinine,
          egfrCkdEpi: ckd.egfr,
          ckdStage: ckd.stage,
          potassium,
          troponin,
          bnp,
          inr,
          tsh,
          notes,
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
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Laboratorio Paramétrico Cardiovascular & Renal</h3>
              <p className="text-xs text-muted-foreground">Paciente: {patientName} · Cálculo automático TFGe CKD-EPI</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => printElementAsLetter(printRef.current, `Laboratorio Cardio - ${patientName}`)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold">
              <Printer className="w-3.5 h-3.5" /> Imprimir Carta
            </button>
            <button type="button" disabled={isSaving} onClick={handleSave} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50">
              <Save className="w-3.5 h-3.5" /> {isSaving ? 'Guardando...' : 'Guardar Lab'}
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          {(ckd.requiresDrugAdjustment || ldlNum >= 130 || kNum >= 5.5) && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {ckd.requiresDrugAdjustment ? `TFGe ${ckd.egfr} mL/min (${ckd.stage}): ajustar dosis renal de ACOD/IECA. ` : ''}
                {ldlNum >= 130 ? `LDL elevado (${ldlNum} mg/dL). ` : ''}
                {kNum >= 5.5 ? `Hiperkalemia (K+ ${kNum} mEq/L).` : ''}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Colesterol Total (mg/dL)</label><input type="number" value={cholesterolTotal} onChange={(e) => setCholesterolTotal(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Colesterol LDL (mg/dL)</label><input type="number" value={ldl} onChange={(e) => setLdl(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Colesterol HDL (mg/dL)</label><input type="number" value={hdl} onChange={(e) => setHdl(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Triglicéridos (mg/dL)</label><input type="number" value={triglycerides} onChange={(e) => setTriglycerides(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>

            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Glicemia Basal (mg/dL)</label><input type="number" value={glucose} onChange={(e) => setGlucose(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">HbA1c (%)</label><input type="number" step="0.1" value={hba1c} onChange={(e) => setHba1c(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Creatinina (mg/dL)</label>
              <input type="number" step="0.1" value={creatinine} onChange={(e) => setCreatinine(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
              {ckd.egfr > 0 && <div className="text-[10px] text-emerald-600 font-bold mt-0.5">TFGe: {ckd.egfr} · {ckd.stage}</div>}
            </div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Potasio K+ (mEq/L)</label><input type="number" step="0.1" value={potassium} onChange={(e) => setPotassium(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>

            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Troponina I/T</label><input type="text" value={troponin} onChange={(e) => setTroponin(e.target.value)} placeholder="ng/mL" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">NT-proBNP / BNP</label><input type="text" value={bnp} onChange={(e) => setBnp(e.target.value)} placeholder="pg/mL" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">INR / Coagulación</label><input type="number" step="0.1" value={inr} onChange={(e) => setInr(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
            <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">TSH (µUI/mL)</label><input type="number" step="0.1" value={tsh} onChange={(e) => setTsh(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-muted-foreground mb-1">Observaciones e Interpretación Clínica</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
          </div>

          <div className="hidden">
            <div ref={printRef} className="p-8 bg-white text-slate-900 space-y-4 text-xs">
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between">
                <div><div className="text-[10px] font-bold text-emerald-700">{clinicName}</div><h1 className="text-lg font-black">RESUMEN PARACLÍNICO CARDIOVASCULAR</h1><p>Dr(a). {doctorName}{doctorLicense ? ` · ${doctorLicense}` : ''}</p></div>
                <div className="text-right"><div>Fecha: {new Date().toLocaleDateString('es-VE')}</div><div>Paciente: {patientName}</div>{patientTaxId && <div>C.I: {patientTaxId}</div>}</div>
              </div>
              <table className="w-full border border-slate-300">
                <tbody>
                  <tr className="border-b"><td className="p-2 font-bold">Lípidos</td><td className="p-2">CT: {cholesterolTotal || '—'} · LDL: {ldl || '—'} · HDL: {hdl || '—'} · TG: {triglycerides || '—'} mg/dL</td></tr>
                  <tr className="border-b"><td className="p-2 font-bold">Metabólico</td><td className="p-2">Glicemia: {glucose || '—'} mg/dL · HbA1c: {hba1c || '—'}%</td></tr>
                  <tr className="border-b"><td className="p-2 font-bold">Renal / Electrolitos</td><td className="p-2">Creatinina: {creatinine || '—'} mg/dL · TFGe CKD-EPI: {ckd.egfr || '—'} mL/min ({ckd.stage}) · K+: {potassium || '—'} mEq/L</td></tr>
                  <tr><td className="p-2 font-bold">Biomarcadores / Coag</td><td className="p-2">Troponina: {troponin || '—'} · NT-proBNP: {bnp || '—'} · INR: {inr || '—'} · TSH: {tsh || '—'}</td></tr>
                </tbody>
              </table>
              {notes && <div className="p-3 bg-slate-100 rounded border"><strong>Interpretación:</strong><p className="mt-1">{notes}</p></div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
