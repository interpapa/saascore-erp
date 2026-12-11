'use client';

import React, { useState, useRef, useMemo } from 'react';
import { X, Printer, Save, Activity } from 'lucide-react';
import { printElementAsLetter } from '@/lib/core/clinicalPrint';
import { calculateMAPADipper } from '@/lib/medical/cardioCalculators';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clinicName: string;
  patientName: string;
  patientTaxId?: string;
  patientAgeText?: string;
  doctorName: string;
  doctorLicense?: string;
  initialMode?: 'holter' | 'mapa';
  onSaveStudy: (payload: {
    studyType: 'holter' | 'mapa';
    studyLabel: string;
    title: string;
    conclusion: string;
    data: Record<string, any>;
  }) => Promise<void>;
}

export function CardioHolterMapaModal({
  isOpen,
  onClose,
  clinicName,
  patientName,
  patientTaxId,
  patientAgeText,
  doctorName,
  doctorLicense,
  initialMode = 'holter',
  onSaveStudy,
}: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'holter' | 'mapa'>(initialMode);
  const [isSaving, setIsSaving] = useState(false);

  // Holter 24h
  const [fcMin, setFcMin] = useState<number>(0);
  const [fcAvg, setFcAvg] = useState<number>(0);
  const [fcMax, setFcMax] = useState<number>(0);
  const [pauses, setPauses] = useState('');
  const [sve, setSve] = useState('');
  const [ve, setVe] = useState('');
  const [holterConclusion, setHolterConclusion] = useState('');

  // MAPA 24h
  const [sysDay, setSysDay] = useState<number>(0);
  const [diaDay, setDiaDay] = useState<number>(0);
  const [sysNight, setSysNight] = useState<number>(0);
  const [diaNight, setDiaNight] = useState<number>(0);
  const [loadPct, setLoadPct] = useState('');
  const [mapaConclusion, setMapaConclusion] = useState('');

  const dipperInfo = useMemo(
    () => calculateMAPADipper(sysDay, diaDay, sysNight, diaNight),
    [sysDay, diaDay, sysNight, diaNight]
  );

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (mode === 'holter') {
        await onSaveStudy({
          studyType: 'holter',
          studyLabel: 'Holter de Arritmia 24h',
          title: `Holter 24h (FC Prom ${fcAvg || '--'} lpm)`,
          conclusion: holterConclusion || 'Informe de Holter registrado.',
          data: { fcMin, fcAvg, fcMax, pauses, sve, ve, conclusion: holterConclusion },
        });
      } else {
        await onSaveStudy({
          studyType: 'mapa',
          studyLabel: 'MAPA 24 Horas',
          title: `MAPA 24h (${dipperInfo.pattern})`,
          conclusion: mapaConclusion || 'Informe MAPA registrado.',
          data: {
            sysDay,
            diaDay,
            sysNight,
            diaNight,
            systolicDipPct: dipperInfo.systolicDipPct,
            diastolicDipPct: dipperInfo.diastolicDipPct,
            pattern: dipperInfo.pattern,
            loadPct,
            conclusion: mapaConclusion,
          },
        });
      }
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
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Monitoreo Ambulatorio: Holter 24h & MAPA 24h</h3>
              <p className="text-xs text-muted-foreground">Paciente: {patientName}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => printElementAsLetter(printRef.current, `${mode.toUpperCase()} - ${patientName}`)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold">
              <Printer className="w-3.5 h-3.5" /> Imprimir Carta
            </button>
            <button type="button" disabled={isSaving} onClick={handleSave} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50">
              <Save className="w-3.5 h-3.5" /> {isSaving ? 'Guardando...' : 'Guardar Estudio'}
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode('holter')} className={`px-4 py-2 rounded-xl font-bold border ${mode === 'holter' ? 'bg-rose-600 text-white border-rose-600' : 'bg-background border-border'}`}>
              Holter de Arritmia (24h)
            </button>
            <button type="button" onClick={() => setMode('mapa')} className={`px-4 py-2 rounded-xl font-bold border ${mode === 'mapa' ? 'bg-rose-600 text-white border-rose-600' : 'bg-background border-border'}`}>
              MAPA Presión Arterial (24h)
            </button>
          </div>

          {mode === 'holter' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">FC Mínima (lpm)</label><input type="number" value={fcMin || ''} onChange={(e) => setFcMin(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">FC Promedio (lpm)</label><input type="number" value={fcAvg || ''} onChange={(e) => setFcAvg(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">FC Máxima (lpm)</label><input type="number" value={fcMax || ''} onChange={(e) => setFcMax(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Pausas (&gt;2.0 seg)</label><input type="text" value={pauses} onChange={(e) => setPauses(e.target.value)} placeholder="Ausentes" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Ectopias SVE</label><input type="text" value={sve} onChange={(e) => setSve(e.target.value)} placeholder="Cant. / %" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Ectopias VE</label><input type="text" value={ve} onChange={(e) => setVe(e.target.value)} placeholder="Cant. / Lown" className="w-full px-3 py-2 rounded-xl border border-border bg-background" /></div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">Conclusión del Holter 24h</label>
                <textarea rows={3} value={holterConclusion} onChange={(e) => setHolterConclusion(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-medium" />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">PAS Diurna (mmHg)</label><input type="number" value={sysDay || ''} onChange={(e) => setSysDay(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">PAD Diurna (mmHg)</label><input type="number" value={diaDay || ''} onChange={(e) => setDiaDay(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">PAS Nocturna (mmHg)</label><input type="number" value={sysNight || ''} onChange={(e) => setSysNight(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">PAD Nocturna (mmHg)</label><input type="number" value={diaNight || ''} onChange={(e) => setDiaNight(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className={`p-3 rounded-xl border ${dipperInfo.highRiskAlert ? 'border-rose-500/40 bg-rose-500/10' : 'border-emerald-500/30 bg-emerald-500/10'}`}>
                  <div className="text-[10px] font-bold uppercase text-muted-foreground">Patrón Circadiano Calculado</div>
                  <div className="font-black text-sm mt-0.5">{dipperInfo.pattern}</div>
                  <div className="text-[11px] mt-0.5">Caída Sistólica: {dipperInfo.systolicDipPct}% · Diastólica: {dipperInfo.diastolicDipPct}%</div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">Carga Hipertensiva (Diurna / Nocturna %)</label>
                  <input type="text" value={loadPct} onChange={(e) => setLoadPct(e.target.value)} placeholder="Ej. Diurna 22% / Nocturna 18%" className="w-full px-3 py-2 rounded-xl border border-border bg-background" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">Conclusión del MAPA 24h</label>
                <textarea rows={3} value={mapaConclusion} onChange={(e) => setMapaConclusion(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-medium" />
              </div>
            </div>
          )}

          <div className="hidden">
            <div ref={printRef} className="p-8 bg-white text-slate-900 space-y-5 text-xs">
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between items-start">
                <div>
                  <div className="uppercase tracking-widest text-[10px] font-bold text-rose-700">{clinicName}</div>
                  <h1 className="text-lg font-black">{mode === 'holter' ? 'INFORME HOLTER DE ARRITMIAS 24 HORAS' : 'INFORME MAPA DE PRESIÓN ARTERIAL 24 HORAS'}</h1>
                  <p>Dr(a). {doctorName}{doctorLicense ? ` · MPPS/CM: ${doctorLicense}` : ''}</p>
                </div>
                <div className="text-right">
                  <div><strong>Fecha:</strong> {new Date().toLocaleDateString('es-VE')}</div>
                  <div><strong>Paciente:</strong> {patientName}</div>
                  <div>{patientTaxId ? `C.I: ${patientTaxId}` : ''}{patientAgeText ? ` · ${patientAgeText}` : ''}</div>
                </div>
              </div>
              {mode === 'holter' ? (
                <div className="space-y-3">
                  <div><strong>Frecuencia Cardíaca:</strong> Mín: {fcMin} lpm · Promedio: {fcAvg} lpm · Máx: {fcMax} lpm</div>
                  <div><strong>Pausas:</strong> {pauses || '—'}</div>
                  <div><strong>Ectopias SVE:</strong> {sve || '—'} · <strong>VE:</strong> {ve || '—'}</div>
                  <div className="p-3 bg-slate-100 rounded border border-slate-300"><strong>CONCLUSIÓN:</strong><p className="mt-1 whitespace-pre-wrap">{holterConclusion || '—'}</p></div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div><strong>Promedio Diurno:</strong> {sysDay}/{diaDay} mmHg · <strong>Promedio Nocturno:</strong> {sysNight}/{diaNight} mmHg</div>
                  <div><strong>Patrón Circadiano:</strong> {dipperInfo.pattern} (Caída PAS {dipperInfo.systolicDipPct}% / PAD {dipperInfo.diastolicDipPct}%)</div>
                  <div><strong>Carga Tensional:</strong> {loadPct || '—'}</div>
                  <div className="p-3 bg-slate-100 rounded border border-slate-300"><strong>CONCLUSIÓN:</strong><p className="mt-1 whitespace-pre-wrap">{mapaConclusion || '—'}</p></div>
                </div>
              )}
              <div className="pt-12 text-center"><div className="inline-block border-t border-slate-700 pt-1 px-8 font-bold">Dr(a). {doctorName} — Cardiología</div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
