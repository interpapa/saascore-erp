'use client';

import React, { useState, useRef } from 'react';
import { X, Printer, Save, Heart, Sparkles } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';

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
    studyType: 'echo';
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  }) => Promise<void>;
}

export function CardioEchoModal({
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

  const [fevi, setFevi] = useState<number>(0);
  const [ddviMm, setDdviMm] = useState<number>(0);
  const [dsviMm, setDsviMm] = useState<number>(0);
  const [sivMm, setSivMm] = useState<number>(0);
  const [ppviMm, setPpviMm] = useState<number>(0);
  const [aiMm, setAiMm] = useState<number>(0);
  const [aortaMm, setAortaMm] = useState<number>(0);
  const [psapMmHg, setPsapMmHg] = useState<number>(0);
  const [diastolicPattern, setDiastolicPattern] = useState('');
  const [wallMotion, setWallMotion] = useState('');
  const [valves, setValves] = useState('');
  const [pericardium, setPericardium] = useState('');
  const [conclusion, setConclusion] = useState('');

  if (!isOpen) return null;

  const loadNormalTemplate = () => {
    setFevi(62);
    setDdviMm(47);
    setDsviMm(30);
    setSivMm(9);
    setPpviMm(9);
    setAiMm(35);
    setAortaMm(30);
    setPsapMmHg(24);
    setDiastolicPattern('Función diastólica conservada (Patrón E/A > 1)');
    setWallMotion('Motilidad global y segmentaria del VI conservada en reposo');
    setValves('Válvulas mitral, aórtica, tricuspídea y pulmonar normoinsertas, sin estenosis ni insuficiencias hemodinámicamente significativas.');
    setPericardium('Pericardio libre, sin derrame.');
    setConclusion('Ecocardiograma transtorácico Doppler color dentro de límites normales. Cavidades de diámetros conservados y función sistólica global preservada (FEVI 62%).');
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveStudy({
        studyType: 'echo',
        studyLabel: 'Ecocardiograma Transtorácico',
        title: `Ecocardiograma Doppler${fevi > 0 ? ` (FEVI ${fevi}%)` : ''}`,
        conclusion: conclusion || 'Ecocardiograma registrado.',
        data: {
          fevi,
          ddviMm,
          dsviMm,
          sivMm,
          ppviMm,
          aiMm,
          aortaMm,
          psapMmHg,
          diastolicPattern,
          wallMotion,
          valves,
          pericardium,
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
              <Heart className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Ecocardiograma Transtorácico Doppler Color</h3>
              <p className="text-xs text-muted-foreground">Paciente: {patientName} · Cavidades, FEVI Simpson y Flujos Valvulares</p>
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
              onClick={() => printElementAsLetter(printRef.current, `Ecocardiograma - ${patientName}`)}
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

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">FEVI % (Simpson)</label>
              <input type="number" value={fevi || ''} onChange={(e) => setFevi(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-black text-rose-600" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">DDVI (mm)</label>
              <input type="number" value={ddviMm || ''} onChange={(e) => setDdviMm(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">DSVI (mm)</label>
              <input type="number" value={dsviMm || ''} onChange={(e) => setDsviMm(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">SIV / PPVI (mm)</label>
              <div className="flex gap-1.5">
                <input type="number" placeholder="SIV" value={sivMm || ''} onChange={(e) => setSivMm(Number(e.target.value) || 0)} className="w-1/2 px-2 py-2 rounded-xl border border-border bg-background font-bold" />
                <input type="number" placeholder="PPVI" value={ppviMm || ''} onChange={(e) => setPpviMm(Number(e.target.value) || 0)} className="w-1/2 px-2 py-2 rounded-xl border border-border bg-background font-bold" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Aurícula Izq (mm)</label>
              <input type="number" value={aiMm || ''} onChange={(e) => setAiMm(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Raíz Aórtica (mm)</label>
              <input type="number" value={aortaMm || ''} onChange={(e) => setAortaMm(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">PSAP Est. (mmHg)</label>
              <input type="number" value={psapMmHg || ''} onChange={(e) => setPsapMmHg(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Función Diastólica</label>
              <input type="text" value={diastolicPattern} onChange={(e) => setDiastolicPattern(e.target.value)} placeholder="Conservada / Grado I-III" className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Motilidad Segmentaria</label>
              <textarea rows={2} value={wallMotion} onChange={(e) => setWallMotion(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Aparato Valvular & Doppler</label>
              <textarea rows={2} value={valves} onChange={(e) => setValves(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Pericardio & Grandes Vasos</label>
              <textarea rows={2} value={pericardium} onChange={(e) => setPericardium(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Conclusión Ecocardiográfica</label>
              <textarea rows={2} value={conclusion} onChange={(e) => setConclusion(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-medium" />
            </div>
          </div>

          <div className="hidden">
            <div ref={printRef} className="p-8 bg-white text-slate-900 space-y-5 text-xs">
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between items-start">
                <div>
                  <div className="uppercase tracking-widest text-[10px] font-bold text-rose-700">{clinicName}</div>
                  <h1 className="text-lg font-black">INFORME DE ECOCARDIOGRAMA TRANSTORÁCICO DOPPLER COLOR</h1>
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
                  <tr className="border-b border-slate-200">
                    <td className="p-2 font-bold">FEVI (Simpson)</td><td className="p-2 font-bold">{fevi || '—'}%</td>
                    <td className="p-2 font-bold">DDVI / DSVI</td><td className="p-2">{ddviMm || '—'} / {dsviMm || '—'} mm</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="p-2 font-bold">SIV / PPVI</td><td className="p-2">{sivMm || '—'} / {ppviMm || '—'} mm</td>
                    <td className="p-2 font-bold">AI / Raíz Ao</td><td className="p-2">{aiMm || '—'} / {aortaMm || '—'} mm</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-bold">PSAP</td><td className="p-2">{psapMmHg || '—'} mmHg</td>
                    <td className="p-2 font-bold">Diastólica</td><td className="p-2">{diastolicPattern || '—'}</td>
                  </tr>
                </tbody>
              </table>
              <div><strong>Motilidad:</strong><p className="mt-1">{wallMotion || '—'}</p></div>
              <div><strong>Válvulas & Doppler:</strong><p className="mt-1">{valves || '—'}</p></div>
              <div><strong>Pericardio:</strong><p className="mt-1">{pericardium || '—'}</p></div>
              <div className="p-3 bg-slate-100 rounded border border-slate-300">
                <strong>CONCLUSIÓN:</strong>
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
