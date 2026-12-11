'use client';

import React, { useState, useMemo } from 'react';
import { X, Calculator } from 'lucide-react';
import {
  calculateCHA2DS2VASc,
  calculateHASBLED,
  calculateFramingham10YrRisk,
} from '@/lib/medical/cardioCalculators';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  patientAgeYears?: number;
  biologicalSex?: 'M' | 'F' | 'Otro';
  systolicBP?: number;
  onApplyRiskToConsulta?: (riskLabel: string) => void;
}

export function CardioCalculatorsModal({
  isOpen,
  onClose,
  patientAgeYears = 55,
  biologicalSex = 'M',
  systolicBP = 130,
  onApplyRiskToConsulta,
}: Props) {
  const [tab, setTab] = useState<'framingham' | 'fa'>('fa');

  // CHA2DS2-VASc & HAS-BLED
  const [chf, setChf] = useState(false);
  const [htn, setHtn] = useState(true);
  const [dm, setDm] = useState(false);
  const [stroke, setStroke] = useState(false);
  const [vascular, setVascular] = useState(false);

  const [uncontrolledBp, setUncontrolledBp] = useState(false);
  const [renal, setRenal] = useState(false);
  const [liver, setLiver] = useState(false);
  const [bleed, setBleed] = useState(false);
  const [labileInr, setLabileInr] = useState(false);
  const [nsaid, setNsaid] = useState(false);
  const [alcohol, setAlcohol] = useState(false);

  // Framingham
  const [totalChol, setTotalChol] = useState(200);
  const [hdlChol, setHdlChol] = useState(45);
  const [smoker, setSmoker] = useState(false);
  const [onBpTx, setOnBpTx] = useState(true);

  const cha = useMemo(
    () =>
      calculateCHA2DS2VASc({
        congestiveHeartFailure: chf,
        hypertension: htn,
        ageYears: patientAgeYears,
        diabetes: dm,
        strokeOrTia: stroke,
        vascularDisease: vascular,
        femaleSex: biologicalSex === 'F',
      }),
    [chf, htn, patientAgeYears, dm, stroke, vascular, biologicalSex]
  );

  const hasbled = useMemo(
    () =>
      calculateHASBLED({
        uncontrolledHypertension: uncontrolledBp,
        abnormalRenalFunction: renal,
        abnormalLiverFunction: liver,
        strokeHistory: stroke,
        bleedingHistory: bleed,
        labileINR: labileInr,
        ageOver65: patientAgeYears > 65,
        antiplateletOrNsaid: nsaid,
        alcoholExcess: alcohol,
      }),
    [uncontrolledBp, renal, liver, stroke, bleed, labileInr, patientAgeYears, nsaid, alcohol]
  );

  const fram = useMemo(
    () =>
      calculateFramingham10YrRisk({
        ageYears: patientAgeYears,
        sex: biologicalSex,
        systolicBP: systolicBP || 130,
        onBpTreatment: onBpTx,
        totalCholesterolMgDl: totalChol,
        hdlCholesterolMgDl: hdlChol,
        smoker,
        diabetic: dm,
      }),
    [patientAgeYears, biologicalSex, systolicBP, onBpTx, totalChol, hdlChol, smoker, dm]
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-6">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-rose-600" />
            <div>
              <h3 className="text-sm font-black">Calculadoras Cardiovasculares CDSS</h3>
              <p className="text-xs text-muted-foreground">Edad: {patientAgeYears} años · PAS: {systolicBP || 130} mmHg</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl border border-border"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="flex gap-2">
            <button type="button" onClick={() => setTab('fa')} className={`px-3.5 py-2 rounded-xl font-bold border ${tab === 'fa' ? 'bg-rose-600 text-white border-rose-600' : 'bg-background border-border'}`}>
              CHA₂DS₂-VASc & HAS-BLED (FA)
            </button>
            <button type="button" onClick={() => setTab('framingham')} className={`px-3.5 py-2 rounded-xl font-bold border ${tab === 'framingham' ? 'bg-rose-600 text-white border-rose-600' : 'bg-background border-border'}`}>
              Riesgo CV a 10 Años (Framingham)
            </button>
          </div>

          {tab === 'fa' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-border p-4 space-y-2">
                <div className="font-black text-rose-600">CHA₂DS₂-VASc: {cha.score} pts ({cha.annualStrokeRiskPct}/año)</div>
                <label className="flex items-center gap-2"><input type="checkbox" checked={chf} onChange={() => setChf(!chf)} /> Insuficiencia Cardíaca (+1)</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={htn} onChange={() => setHtn(!htn)} /> Hipertensión Arterial (+1)</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={dm} onChange={() => setDm(!dm)} /> Diabetes Mellitus (+1)</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={stroke} onChange={() => setStroke(!stroke)} /> ACV / AIT / Embolismo (+2)</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={vascular} onChange={() => setVascular(!vascular)} /> Enfermedad Vascular (+1)</label>
                <div className="p-2.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 font-bold text-[11px]">{cha.recommendation}</div>
              </div>

              <div className="rounded-xl border border-border p-4 space-y-2">
                <div className="font-black text-amber-600">HAS-BLED: {hasbled.score} pts ({hasbled.riskLevel})</div>
                <label className="flex items-center gap-2"><input type="checkbox" checked={uncontrolledBp} onChange={() => setUncontrolledBp(!uncontrolledBp)} /> PAS &gt; 160 mmHg no controlada</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={renal} onChange={() => setRenal(!renal)} /> Disfunción Renal</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={liver} onChange={() => setLiver(!liver)} /> Disfunción Hepática</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={bleed} onChange={() => setBleed(!bleed)} /> Historia/Predisposición de Sangrado</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={labileInr} onChange={() => setLabileInr(!labileInr)} /> INR Lábil</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={nsaid} onChange={() => setNsaid(!nsaid)} /> Antiagregante / AINE</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={alcohol} onChange={() => setAlcohol(!alcohol)} /> Alcohol excesivo</label>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Colesterol Total (mg/dL)</label><input type="number" value={totalChol} onChange={(e) => setTotalChol(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
                <div><label className="block text-[11px] font-bold text-muted-foreground mb-1">Colesterol HDL (mg/dL)</label><input type="number" value={hdlChol} onChange={(e) => setHdlChol(Number(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border border-border bg-background font-bold" /></div>
                <div className="flex flex-col justify-center gap-1.5">
                  <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={smoker} onChange={() => setSmoker(!smoker)} /> Tabaquismo activo</label>
                  <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={dm} onChange={() => setDm(!dm)} /> Diabetes</label>
                  <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={onBpTx} onChange={() => setOnBpTx(!onBpTx)} /> En tx antihipertensivo</label>
                </div>
              </div>
              <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-rose-600">Riesgo Estimado a 10 Años</div>
                  <div className="text-lg font-black text-foreground">{fram.riskPercent}% — {fram.category}</div>
                </div>
                {onApplyRiskToConsulta && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyRiskToConsulta(`${fram.category} (${fram.riskPercent}% a 10 años)`);
                      onClose();
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold"
                  >
                    Aplicar a la Consulta
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
