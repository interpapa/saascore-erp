/**
 * Suite 21: Cardiología Dedicada (Himego V9+ & Calculadoras CDSS) + Matriz Médica
 */

import assert from 'node:assert/strict';
import {
  calculateBSA_Mosteller,
  calculateIdealBodyWeight_Devine,
  calculateQTc,
  calculateMAPADipper,
  calculateCHA2DS2VASc,
  calculateHASBLED,
  calculateRCRI_Lee,
  calculateCKDEPI,
  calculateFramingham10YrRisk,
} from '../lib/medical/cardioCalculators';
import {
  CARDIO_PROCEDURES_MASTER,
  mergeTenantCardioServices,
} from '../lib/cardiologia/proceduresCatalog';
import { isModuleActive } from '../lib/core/kernel/moduleRegistry';

export async function runCardiologiaHimegoTests() {
  console.log('\n--- ❤️ Módulo 21: Cardiología Himego, Calculadoras & Permisos Médicos ---');

  // 21.1 Calculadoras Hemodinámicas Himego (SC Mosteller y PTI Devine)
  const bsa = calculateBSA_Mosteller(70, 170);
  assert.ok(bsa.bsaM2 >= 1.8 && bsa.bsaM2 <= 1.85, `Mosteller SC esperada ~1.82 m², recibido ${bsa.bsaM2}`);

  const ptiM = calculateIdealBodyWeight_Devine(175, 'M', 82);
  const ptiF = calculateIdealBodyWeight_Devine(160, 'F', 48);
  assert.ok(ptiM.idealWeightKg > 68 && ptiM.idealWeightKg < 72, `PTI hombre 175cm ~70.6 kg, recibido ${ptiM.idealWeightKg}`);
  assert.ok(ptiF.idealWeightKg > 51 && ptiF.idealWeightKg < 54, `PTI mujer 160cm ~52.4 kg, recibido ${ptiF.idealWeightKg}`);
  console.log('  ✓ Calculadoras Himego SC (Mosteller) y PTI (Devine) verificadas');

  // 21.2 QTc Bazett & Fridericia
  const qtcNormal = calculateQTc(380, 60, 'M');
  assert.strictEqual(qtcNormal.qtcBazettMs, 380);
  assert.strictEqual(qtcNormal.isProlonged, false);

  const qtcHigh = calculateQTc(440, 85, 'M');
  assert.ok(qtcHigh.qtcBazettMs > 500, 'QT 440ms a 85 lpm debe superar 500ms');
  assert.strictEqual(qtcHigh.isProlonged, true);
  assert.strictEqual(qtcHigh.severity, 'Crítico (Riesgo Torsades)');
  console.log('  ✓ QTc Bazett y alertas de prolongación verificadas');

  // 21.3 MAPA Dipper
  const dipper = calculateMAPADipper(130, 80, 110, 68);
  assert.strictEqual(dipper.pattern, 'Dipper (Normal 10–20%)');
  assert.strictEqual(dipper.highRiskAlert, false);

  const riser = calculateMAPADipper(135, 82, 142, 88);
  assert.strictEqual(riser.pattern, 'Riser / Invertido (HTA nocturna)');
  assert.strictEqual(riser.highRiskAlert, true);
  console.log('  ✓ Cálculo automático de % Dipper MAPA verificado');

  // 21.4 CHA2DS2-VASc, HAS-BLED, RCRI Lee y CKD-EPI
  const cha = calculateCHA2DS2VASc({
    congestiveHeartFailure: false,
    hypertension: true,
    ageYears: 76,
    diabetes: true,
    strokeOrTia: false,
    vascularDisease: false,
    femaleSex: false,
  });
  assert.strictEqual(cha.score, 4); // HTA(1) + >=75(2) + DM(1)

  const hasbled = calculateHASBLED({
    uncontrolledHypertension: true,
    abnormalRenalFunction: true,
    abnormalLiverFunction: false,
    strokeHistory: false,
    bleedingHistory: true,
    labileINR: false,
    ageOver65: true,
    antiplateletOrNsaid: false,
    alcoholExcess: false,
  });
  assert.strictEqual(hasbled.score, 4);
  assert.strictEqual(hasbled.alert, true);

  const rcri = calculateRCRI_Lee({
    highRiskSurgery: true,
    ischemicHeartDisease: true,
    heartFailureHistory: false,
    cerebrovascularDisease: false,
    insulinDiabetes: false,
    creatinineOver2: false,
  });
  assert.strictEqual(rcri.points, 2);
  assert.strictEqual(rcri.classLabel, 'Clase III (2 puntos)');

  const egfr = calculateCKDEPI(1.1, 65, 'M');
  assert.ok(egfr.egfr > 65 && egfr.egfr < 85, `CKD-EPI esperado ~73, recibido ${egfr.egfr}`);

  const fram = calculateFramingham10YrRisk({
    ageYears: 62,
    sex: 'M',
    systolicBP: 155,
    onBpTreatment: true,
    totalCholesterolMgDl: 240,
    hdlCholesterolMgDl: 38,
    smoker: true,
    diabetic: false,
  });
  assert.ok(fram.riskPercent >= 20, `Riesgo Framingham alto esperado >=20%, recibido ${fram.riskPercent}`);
  console.log('  ✓ Escalas CHA2DS2-VASc, HAS-BLED, Lee RCRI, CKD-EPI y Framingham verificadas');

  // 21.5 Catálogo Cardio + Doppler Himego + Filtrado por Médico Tratante
  assert.ok(CARDIO_PROCEDURES_MASTER.some((p) => p.code === 'CARD-09'), 'Debe incluir Eco-Doppler Arterial y Venoso');
  assert.ok(CARDIO_PROCEDURES_MASTER.some((p) => p.code === 'CARD-11'), 'Debe incluir Estudio Vascular Doppler Carotídeo');

  const doctorSubset = mergeTenantCardioServices(
    [{ id: 'srv-1', name: 'Electrocardiograma de Reposo de 12 Derivaciones (ECG) + Informe', type: 'service', base_price: 35 }],
    {
      allowed_procedure_codes: ['CARD-01', 'CARD-04', 'CARD-07'],
      custom_procedure_prices: { 'CARD-07': 70 },
    }
  );
  assert.strictEqual(doctorSubset.length, 3, 'El médico solo debe ver los 3 procedimientos habilitados');
  assert.strictEqual(doctorSubset.find((p) => p.code === 'CARD-04')?.defaultPriceUSD, 35);
  assert.strictEqual(doctorSubset.find((p) => p.code === 'CARD-07')?.defaultPriceUSD, 70);
  assert.strictEqual(doctorSubset.some((p) => p.code === 'CARD-05'), false);
  console.log('  ✓ Filtrado estricto de procedimientos por médico y precios personalizados verificado');

  // 21.6 Activación por defecto en Kernel
  assert.strictEqual(isModuleActive(null, 'cardiologia'), true, 'Cardiología debe estar en defaults cuando active_modules está vacío');
  assert.strictEqual(isModuleActive(['med_cardiologia'], 'cardiologia'), true);
  console.log('✅ [21_cardiologia_himego.test.ts] Todos los tests pasaron exitosamente.');
}
