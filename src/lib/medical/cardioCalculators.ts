/**
 * Rendo Salud / Cardiología — Motor de Calculadoras Hemodinámicas Himego & CDSS Cardiovascular
 *
 * Funciones puras y determinísticas para evaluación clínica cardiovascular:
 * - Superficie Corporal (Mosteller m²) y Peso Teórico Ideal (Devine kg) [Base Himego V9+]
 * - QTc (Bazett y Fridericia) para ECG de 12 derivaciones
 * - % Dipper Nocturno y Carga Circadiana para MAPA 24h
 * - CHA₂DS₂-VASc y HAS-BLED (Fibrilación Auricular y Anticoagulación)
 * - Índice de Riesgo Cardíaco Revisado de Lee (RCRI) para Evaluación Preoperatoria
 * - Tasa de Filtración Glomerular CKD-EPI 2021 (Ajuste renal de fármacos)
 * - Riesgo Cardiovascular Global a 10 años (Framingham simplificado / OMS)
 */

export interface BSAResult {
  bsaM2: number;
  formula: 'Mosteller';
}

/**
 * Superficie Corporal (SC) según fórmula de Mosteller: sqrt((peso_kg * talla_cm) / 3600).
 */
export function calculateBSA_Mosteller(weightKg: number, heightCm: number): BSAResult {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) {
    return { bsaM2: 0, formula: 'Mosteller' };
  }
  const bsaM2 = Number(Math.sqrt((weightKg * heightCm) / 3600).toFixed(2));
  return { bsaM2, formula: 'Mosteller' };
}

export interface IdealWeightResult {
  idealWeightKg: number;
  weightDiffKg: number;
}

/**
 * Peso Teórico Ideal (PTI) según Devine:
 * Hombre: 50 + 0.91 * (talla_cm - 152.4)
 * Mujer: 45.5 + 0.91 * (talla_cm - 152.4)
 */
export function calculateIdealBodyWeight_Devine(
  heightCm: number,
  biologicalSex: 'M' | 'F' | 'Otro' = 'M',
  actualWeightKg?: number
): IdealWeightResult {
  if (!heightCm || heightCm <= 0) {
    return { idealWeightKg: 0, weightDiffKg: 0 };
  }
  const base = biologicalSex === 'F' ? 45.5 : 50;
  const rawIdeal = Math.max(30, base + 0.91 * (heightCm - 152.4));
  const idealWeightKg = Number(rawIdeal.toFixed(1));
  const weightDiffKg =
    actualWeightKg && actualWeightKg > 0
      ? Number((actualWeightKg - idealWeightKg).toFixed(1))
      : 0;
  return { idealWeightKg, weightDiffKg };
}

export interface QTcResult {
  rrSec: number;
  qtcBazettMs: number;
  qtcFridericiaMs: number;
  isProlonged: boolean;
  severity: 'Normal' | 'Limítrofe' | 'Prolongado' | 'Crítico (Riesgo Torsades)';
}

/**
 * Calcula QTc por Bazett y Fridericia a partir de QT medido (ms) y FC (lpm).
 */
export function calculateQTc(
  qtMs: number,
  heartRateBpm: number,
  biologicalSex: 'M' | 'F' | 'Otro' = 'M'
): QTcResult {
  if (!qtMs || !heartRateBpm || qtMs <= 0 || heartRateBpm <= 0) {
    return {
      rrSec: 0,
      qtcBazettMs: 0,
      qtcFridericiaMs: 0,
      isProlonged: false,
      severity: 'Normal',
    };
  }

  const rrSec = 60 / heartRateBpm;
  const qtcBazettMs = Math.round(qtMs / Math.sqrt(rrSec));
  const qtcFridericiaMs = Math.round(qtMs / Math.cbrt(rrSec));

  const prolongedCutoff = biologicalSex === 'F' ? 460 : 450;
  const borderlineCutoff = biologicalSex === 'F' ? 450 : 440;

  let severity: QTcResult['severity'] = 'Normal';
  if (qtcBazettMs >= 500) {
    severity = 'Crítico (Riesgo Torsades)';
  } else if (qtcBazettMs > prolongedCutoff) {
    severity = 'Prolongado';
  } else if (qtcBazettMs >= borderlineCutoff) {
    severity = 'Limítrofe';
  }

  return {
    rrSec: Number(rrSec.toFixed(3)),
    qtcBazettMs,
    qtcFridericiaMs,
    isProlonged: qtcBazettMs > prolongedCutoff,
    severity,
  };
}

export interface MAPADipperResult {
  systolicDipPct: number;
  diastolicDipPct: number;
  pattern:
    | 'Dipper (Normal 10–20%)'
    | 'Non-Dipper (<10% caída nocturna)'
    | 'Riser / Invertido (HTA nocturna)'
    | 'Extreme Dipper (>20% caída)';
  highRiskAlert: boolean;
}

/**
 * Calcula el % de descenso nocturno (Dipper) en MAPA 24h.
 */
export function calculateMAPADipper(
  systolicDay: number,
  diastolicDay: number,
  systolicNight: number,
  diastolicNight: number
): MAPADipperResult {
  if (!systolicDay || !diastolicDay || !systolicNight || !diastolicNight) {
    return {
      systolicDipPct: 0,
      diastolicDipPct: 0,
      pattern: 'Dipper (Normal 10–20%)',
      highRiskAlert: false,
    };
  }

  const systolicDipPct = Number((((systolicDay - systolicNight) / systolicDay) * 100).toFixed(1));
  const diastolicDipPct = Number((((diastolicDay - diastolicNight) / diastolicDay) * 100).toFixed(1));

  if (systolicDipPct < 0) {
    return {
      systolicDipPct,
      diastolicDipPct,
      pattern: 'Riser / Invertido (HTA nocturna)',
      highRiskAlert: true,
    };
  }
  if (systolicDipPct < 10) {
    return {
      systolicDipPct,
      diastolicDipPct,
      pattern: 'Non-Dipper (<10% caída nocturna)',
      highRiskAlert: true,
    };
  }
  if (systolicDipPct > 20) {
    return {
      systolicDipPct,
      diastolicDipPct,
      pattern: 'Extreme Dipper (>20% caída)',
      highRiskAlert: true,
    };
  }

  return {
    systolicDipPct,
    diastolicDipPct,
    pattern: 'Dipper (Normal 10–20%)',
    highRiskAlert: false,
  };
}

export interface CHA2DS2VAScInput {
  congestiveHeartFailure: boolean;
  hypertension: boolean;
  ageYears: number;
  diabetes: boolean;
  strokeOrTia: boolean;
  vascularDisease: boolean;
  femaleSex: boolean;
}

export interface CHA2DS2VAScResult {
  score: number;
  annualStrokeRiskPct: string;
  recommendation: string;
}

export function calculateCHA2DS2VASc(input: CHA2DS2VAScInput): CHA2DS2VAScResult {
  let score = 0;
  if (input.congestiveHeartFailure) score += 1;
  if (input.hypertension) score += 1;
  if (input.ageYears >= 75) score += 2;
  else if (input.ageYears >= 65) score += 1;
  if (input.diabetes) score += 1;
  if (input.strokeOrTia) score += 2;
  if (input.vascularDisease) score += 1;
  if (input.femaleSex) score += 1;

  const riskTable: Record<number, string> = {
    0: '0.0%',
    1: '1.3%',
    2: '2.2%',
    3: '3.2%',
    4: '4.0%',
    5: '6.7%',
    6: '9.8%',
    7: '9.6%',
    8: '12.5%',
    9: '15.2%',
  };

  const nonSexPoints = score - (input.femaleSex ? 1 : 0);
  let recommendation = 'Riesgo embólico bajo: no requiere anticoagulación crónica.';
  if (nonSexPoints >= 2) {
    recommendation = 'Indicada Anticoagulación Oral (ACOD / Warfarina) salvo contraindicación absoluta.';
  } else if (nonSexPoints === 1) {
    recommendation = 'Considerar Anticoagulación Oral individualizada según riesgo hemorrágico (HAS-BLED).';
  }

  return {
    score,
    annualStrokeRiskPct: riskTable[Math.min(9, score)] || '>15%',
    recommendation,
  };
}

export interface HASBLEDInput {
  uncontrolledHypertension: boolean; // PAS > 160 mmHg
  abnormalRenalFunction: boolean;
  abnormalLiverFunction: boolean;
  strokeHistory: boolean;
  bleedingHistory: boolean;
  labileINR: boolean;
  ageOver65: boolean;
  antiplateletOrNsaid: boolean;
  alcoholExcess: boolean;
}

export interface HASBLEDResult {
  score: number;
  riskLevel: 'Bajo' | 'Moderado' | 'Alto (≥3 puntos)';
  alert: boolean;
}

export function calculateHASBLED(input: HASBLEDInput): HASBLEDResult {
  let score = 0;
  if (input.uncontrolledHypertension) score += 1;
  if (input.abnormalRenalFunction) score += 1;
  if (input.abnormalLiverFunction) score += 1;
  if (input.strokeHistory) score += 1;
  if (input.bleedingHistory) score += 1;
  if (input.labileINR) score += 1;
  if (input.ageOver65) score += 1;
  if (input.antiplateletOrNsaid) score += 1;
  if (input.alcoholExcess) score += 1;

  if (score >= 3) {
    return {
      score,
      riskLevel: 'Alto (≥3 puntos)',
      alert: true,
    };
  }
  if (score >= 1) {
    return {
      score,
      riskLevel: 'Moderado',
      alert: false,
    };
  }
  return {
    score,
    riskLevel: 'Bajo',
    alert: false,
  };
}

export interface RCRIInput {
  highRiskSurgery: boolean;
  ischemicHeartDisease: boolean;
  heartFailureHistory: boolean;
  cerebrovascularDisease: boolean;
  insulinDiabetes: boolean;
  creatinineOver2: boolean;
}

export interface RCRIResult {
  points: number;
  classLabel: 'Clase I (0 puntos)' | 'Clase II (1 punto)' | 'Clase III (2 puntos)' | 'Clase IV (≥3 puntos)';
  maceRiskPct: string;
  clearanceStatus: 'Apto — Riesgo Bajo' | 'Apto con Precauciones / Optimización' | 'Alto Riesgo — Requiere Estratificación Adicional';
}

/**
 * Índice de Riesgo Cardíaco Revisado de Lee (RCRI) para Evaluación Preoperatoria.
 */
export function calculateRCRI_Lee(input: RCRIInput): RCRIResult {
  let points = 0;
  if (input.highRiskSurgery) points += 1;
  if (input.ischemicHeartDisease) points += 1;
  if (input.heartFailureHistory) points += 1;
  if (input.cerebrovascularDisease) points += 1;
  if (input.insulinDiabetes) points += 1;
  if (input.creatinineOver2) points += 1;

  if (points === 0) {
    return {
      points,
      classLabel: 'Clase I (0 puntos)',
      maceRiskPct: '0.4% (3.9% según validación reciente)',
      clearanceStatus: 'Apto — Riesgo Bajo',
    };
  }
  if (points === 1) {
    return {
      points,
      classLabel: 'Clase II (1 punto)',
      maceRiskPct: '0.9% (6.0% eventos perioperatorios)',
      clearanceStatus: 'Apto con Precauciones / Optimización',
    };
  }
  if (points === 2) {
    return {
      points,
      classLabel: 'Clase III (2 puntos)',
      maceRiskPct: '6.6% (10.1% eventos perioperatorios)',
      clearanceStatus: 'Alto Riesgo — Requiere Estratificación Adicional',
    };
  }
  return {
    points,
    classLabel: 'Clase IV (≥3 puntos)',
    maceRiskPct: '>11% (15.0% eventos perioperatorios)',
    clearanceStatus: 'Alto Riesgo — Requiere Estratificación Adicional',
  };
}

export interface CKDEPIResult {
  egfr: number;
  stage: 'G1 (Normal ≥90)' | 'G2 (Leve 60–89)' | 'G3a (Moderado 45–59)' | 'G3b (Mod-Severo 30–44)' | 'G4 (Severo 15–29)' | 'G5 (Fallo Renal <15)';
  requiresDrugAdjustment: boolean;
}

/**
 * Tasa de Filtración Glomerular estimada (TFGe) según ecuación CKD-EPI 2021 (libre de raza).
 */
export function calculateCKDEPI(
  creatinineMgDl: number,
  ageYears: number,
  biologicalSex: 'M' | 'F' | 'Otro' = 'M'
): CKDEPIResult {
  if (!creatinineMgDl || !ageYears || creatinineMgDl <= 0 || ageYears <= 0) {
    return {
      egfr: 0,
      stage: 'G1 (Normal ≥90)',
      requiresDrugAdjustment: false,
    };
  }

  const isFemale = biologicalSex === 'F';
  const kappa = isFemale ? 0.7 : 0.9;
  const alpha = isFemale ? -0.241 : -0.302;
  const sexFactor = isFemale ? 1.012 : 1.0;

  const ratio = creatinineMgDl / kappa;
  const minPart = Math.pow(Math.min(ratio, 1), alpha);
  const maxPart = Math.pow(Math.max(ratio, 1), -1.2);
  const rawEgfr = 142 * minPart * maxPart * Math.pow(0.9938, ageYears) * sexFactor;
  const egfr = Math.round(rawEgfr);

  let stage: CKDEPIResult['stage'] = 'G1 (Normal ≥90)';
  if (egfr < 15) stage = 'G5 (Fallo Renal <15)';
  else if (egfr < 30) stage = 'G4 (Severo 15–29)';
  else if (egfr < 45) stage = 'G3b (Mod-Severo 30–44)';
  else if (egfr < 60) stage = 'G3a (Moderado 45–59)';
  else if (egfr < 90) stage = 'G2 (Leve 60–89)';

  return {
    egfr,
    stage,
    requiresDrugAdjustment: egfr > 0 && egfr < 50,
  };
}

export interface FraminghamInput {
  ageYears: number;
  sex: 'M' | 'F' | 'Otro';
  systolicBP: number;
  onBpTreatment: boolean;
  totalCholesterolMgDl: number;
  hdlCholesterolMgDl: number;
  smoker: boolean;
  diabetic: boolean;
}

export interface FraminghamResult {
  riskPercent: number;
  category: 'Bajo (<5%)' | 'Moderado (5–10%)' | 'Alto (10–20%)' | 'Muy Alto (≥20%)';
}

/**
 * Estimación pragmática de Riesgo Cardiovascular a 10 años (estilo Framingham / OPS).
 */
export function calculateFramingham10YrRisk(input: FraminghamInput): FraminghamResult {
  const age = Math.max(20, Math.min(85, input.ageYears || 45));
  const sbp = Math.max(90, Math.min(220, input.systolicBP || 120));
  const tc = Math.max(100, Math.min(400, input.totalCholesterolMgDl || 190));
  const hdl = Math.max(20, Math.min(100, input.hdlCholesterolMgDl || 48));

  let score = 0;
  // Edad
  score += Math.max(0, (age - 30) * 0.28);
  if (input.sex !== 'F') score += 2.5;
  // PAS
  score += Math.max(0, (sbp - 115) * 0.14);
  if (input.onBpTreatment && sbp >= 130) score += 1.5;
  // Lípidos
  score += Math.max(0, (tc - 170) * 0.045);
  if (hdl < 40) score += 2.5;
  else if (hdl >= 60) score -= 1.5;
  // Factores mayores
  if (input.smoker) score += 4.5;
  if (input.diabetic) score += 6.0;

  const riskPercent = Number(Math.max(1, Math.min(50, score)).toFixed(1));
  let category: FraminghamResult['category'] = 'Bajo (<5%)';
  if (riskPercent >= 20 || input.diabetic) {
    category = riskPercent >= 20 ? 'Muy Alto (≥20%)' : 'Alto (10–20%)';
  } else if (riskPercent >= 10) {
    category = 'Alto (10–20%)';
  } else if (riskPercent >= 5) {
    category = 'Moderado (5–10%)';
  }

  return { riskPercent, category };
}
