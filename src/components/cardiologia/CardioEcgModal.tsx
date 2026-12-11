'use client';

import React, { useState, useRef, useMemo } from 'react';
import { X, Printer, Save, Activity, AlertTriangle, Sparkles } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';
import { calculateQTc } from '@/lib/medical/cardioCalculators';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  patientName: string;
  patientTaxId?: string;
  patientAgeText?: string;
  biologicalSex?: 'M' | 'F' | 'Otro';
  doctorName: string;
  doctorLicense?: string;
  defaultHR?: number;
  onSaveStudy: (payload: {
    studyType: 'ecg';
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  }) => Promise<void>;
}

export function CardioEcgModal({
  isOpen,
  onClose,
  clinicName,
  patientName,
  patientTaxId,
  patientAgeText,
  biologicalSex = 'M',
  doctorName,
  doctorLicense,
  defaultHR = 72,
  onSaveStudy,
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [ritmo, setRitmo] = useState('');
  const [hr, setHr] = useState<number>(defaultHR || 72);
  const [axis, setAxis] = useState('');
  const [prMs, setPrMs] = useState<number>(0);
  const [qrsMs, setQrsMs] = useState<number>(0);
  const [qtMs, setQtMs] = useState<number>(0);
  const [stSegment, setStSegment] = useState('');
  const [findings, setFindings] = useState('');
  const [conclusion, setConclusion] = useState('');

  const qtc = useMemo(() => calculateQTc(qtMs, hr, biologicalSex), [qtMs, hr, biologicalSex]);

  if (!isOpen) return null;

  const loadNormalTemplate = () => {
    setRitmo('Sinusal regular');
    setHr(defaultHR || 72);
    setAxis('Normal (+30° a +60°)');
    setPrMs(160);
    setQrsMs(85);
    setQtMs(380);
    setStSegment('Isoeléctrico, ondas T positivas asimétricas en precordiales izquierdas');
    setFindings('Onda P precede a cada QRS, progresión normal de onda R en V1–V6.');
    setConclusion('Electrocardiograma de reposo de 12 derivaciones dentro de límites normales. Ritmo sinusal sin signos agudos de isquemia o arritmia.');
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveStudy({
        studyType: 'ecg',
        studyLabel: 'ECG 12 Derivaciones',
        title: `ECG 12 Derivaciones (${ritmo || 'Evaluado'} · ${hr} lpm)`,
        conclusion: conclusion || 'ECG registrado en consulta.',
        data: {
          ritmo,
          hr,
          axis,
          prMs,
          qrsMs,
          qtMs,
          qtcBazettMs: qtc.qtcBazettMs,
          qtcFridericiaMs: qtc.qtcFridericiaMs,
          qtcSeverity: qtc.severity,
          stSegment,
          findings,
          conclusion,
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
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Informe de Electrocardiograma (12 Derivaciones)</h3>
              <p className="text-xs text-muted-foreground">Paciente: {patientName} · QTc Bazett & Fridericia automático</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadNormalTemplate}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border bg-background text-xs font-bold hover:bg-muted"
            >
              <Sparkles className="w-3.5 h-3.5 text-rose-500" /> Plantilla Normal
            </button>
            <button
              type="button"
              onClick={() => printElementAsLetter(printRef.current, `Informe ECG - ${patientName}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold"
            >
              <Printer className="w-3.5 h-3.5" /> Imprimir Carta
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> {isSaving ? 'Guardando...' : 'Guardar Estudio'}
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {qtc.isProlonged && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-bold text-rose-600 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Alerta Electrocardiográfica: QTc Bazett {qtc.qtcBazettMs} ms ({qtc.severity}). Vigilar fármacos que prolongan QT y electrolitos.
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Ritmo Base</label>
              <input
                type="text"
                value={ritmo}
                onChange={(e) => setRitmo(e.target.value)}
                placeholder="Ej. Sinusal / FA"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Frecuencia (lpm)</label>
              <input
                type="number"
                value={hr || ''}
                onChange={(e) => setHr(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Eje Eléctrico QRS</label>
              <input
                type="text"
                value={axis}
                onChange={(e) => setAxis(e.target.value)}
                placeholder="Ej. +45° / Desv. Izq."
                className="w-full px-3 py-2 rounded-xl border border-border bg-background"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Intervalo PR (ms)</label>
              <input
                type="number"
                value={prMs || ''}
                onChange={(e) => setPrMs(Number(e.target.value) || 0)}
                placeholder="120-200"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Complejo QRS (ms)</label>
              <input
                type="number"
                value={qrsMs || ''}
                onChange={(e) => setQrsMs(Number(e.target.value) || 0)}
                placeholder="80-110"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">QT Medido (ms)</label>
              <input
                type="number"
                value={qtMs || ''}
                onChange={(e) => setQtMs(Number(e.target.value) || 0)}
                placeholder="Ej. 380"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold"
              />
            </div>
            <div className="col-span-2 rounded-xl border border-border bg-muted/30 p-2.5 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold text-muted-foreground uppercase">QTc Calculado Automático</div>
                <div className="text-xs font-black text-foreground">
                  Bazett: {qtc.qtcBazettMs > 0 ? `${qtc.qtcBazettMs} ms` : '--'} · Fridericia: {qtc.qtcFridericiaMs > 0 ? `${qtc.qtcFridericiaMs} ms` : '--'}
                </div>
              </div>
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${qtc.isProlonged ? 'bg-rose-500/20 text-rose-600' : 'bg-emerald-500/15 text-emerald-600'}`}>
                {qtc.severity}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Segmento ST y Onda T</label>
              <textarea
                rows={2}
                value={stSegment}
                onChange={(e) => setStSegment(e.target.value)}
                placeholder="Desnivel ST, inversión de onda T..."
                className="w-full px-3 py-2 rounded-xl border border-border bg-background"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Otros Hallazgos (Hipertrofia, Bloqueos)</label>
              <textarea
                rows={2}
                value={findings}
                onChange={(e) => setFindings(e.target.value)}
                placeholder="Criterios de Sokolow, hemibloqueos..."
                className="w-full px-3 py-2 rounded-xl border border-border bg-background"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block text-[11px] font-bold text-muted-foreground mb-1">Conclusión Electrocardiográfica</label>
            <textarea
              rows={3}
              value={conclusion}
              onChange={(e) => setConclusion(e.target.value)}
              placeholder="Diagnóstico final del trazado..."
              className="w-full px-3 py-2 rounded-xl border border-border bg-background font-medium"
            />
          </div>

          {/* Hoja Carta oculta en UI, usada para printElementAsLetter */}
          <div className="hidden">
            <div ref={printRef} className="p-8 bg-white text-slate-900 space-y-5 text-xs">
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between items-start">
                <div>
                  <div className="uppercase tracking-widest text-[10px] font-bold text-rose-700">{clinicName}</div>
                  <h1 className="text-lg font-black">INFORME DE ELECTROCARDIOGRAMA DE 12 DERIVACIONES</h1>
                  <p>Dr(a). {doctorName}{doctorLicense ? ` · MPPS/CM: ${doctorLicense}` : ''}</p>
                </div>
                <div className="text-right">
                  <div><strong>Fecha:</strong> {new Date().toLocaleDateString('es-VE')}</div>
                  <div><strong>Paciente:</strong> {patientName}</div>
                  <div>{patientTaxId ? `C.I: ${patientTaxId}` : ''}{patientAgeText ? ` · ${patientAgeText}` : ''}</div>
                </div>
              </div>
              <table className="w-full border border-slate-300 text-xs">
                <tbody>
                  <tr className="border-b border-slate-200"><td className="p-2 font-bold">Ritmo</td><td className="p-2">{ritmo || '—'}</td><td className="p-2 font-bold">FC</td><td className="p-2">{hr || '—'} lpm</td></tr>
                  <tr className="border-b border-slate-200"><td className="p-2 font-bold">Eje QRS</td><td className="p-2">{axis || '—'}</td><td className="p-2 font-bold">PR / QRS</td><td className="p-2">{prMs || '—'} ms / {qrsMs || '—'} ms</td></tr>
                  <tr><td className="p-2 font-bold">QT / QTc Bazett</td><td className="p-2">{qtMs || '—'} ms / {qtc.qtcBazettMs || '—'} ms</td><td className="p-2 font-bold">QTc Fridericia</td><td className="p-2">{qtc.qtcFridericiaMs || '—'} ms ({qtc.severity})</td></tr>
                </tbody>
              </table>
              <div><strong>Segmento ST / Onda T:</strong><p className="mt-1 whitespace-pre-wrap">{stSegment || '—'}</p></div>
              <div><strong>Hallazgos Adicionales:</strong><p className="mt-1 whitespace-pre-wrap">{findings || '—'}</p></div>
              <div className="p-3 bg-slate-100 rounded border border-slate-300">
                <strong>CONCLUSIÓN ELECTROCARDIOGRÁFICA:</strong>
                <p className="mt-1 whitespace-pre-wrap">{conclusion || '—'}</p>
              </div>
              <div className="pt-12 text-center">
                <div className="inline-block border-t border-slate-700 pt-1 px-8 font-bold">Dr(a). {doctorName} — Cardiología</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
