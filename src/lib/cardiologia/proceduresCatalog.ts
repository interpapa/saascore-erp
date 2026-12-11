/**
 * Rendo Salud / Cardiología — Catálogo Maestro de Procedimientos, CIE-10, Plantillas y Presets Himego V9+
 *
 * Unifica los códigos cardiológicos (CARD-01..CARD-08) con los estudios vasculares Eco-Doppler
 * de Himego V9+ (CARD-09..CARD-11), con soporte de filtrado por médico tratante (`allowed_procedure_codes`).
 */

export interface CardioClinicalStage {
  id: string;
  title: string;
  order: number;
  sessionNumber?: number;
}

export interface CardioProcedureDefinition {
  id: string;
  code: string;
  name: string;
  category: 'consulta' | 'electrofisiologia' | 'imagen' | 'doppler_vascular' | 'monitoreo' | 'preoperatorio' | 'funcional';
  categoryLabel: string;
  defaultPriceUSD: number;
  estimatedDurationMin: number;
  sessionsRequired: number;
  color: string;
  stages: CardioClinicalStage[];
}

export const CARDIO_PROCEDURES_MASTER: CardioProcedureDefinition[] = [
  {
    id: 'med-card-01',
    code: 'CARD-01',
    name: 'Consulta Cardiológica Integral + ECG',
    category: 'consulta',
    categoryLabel: 'Consultas & Chequeo',
    defaultPriceUSD: 60.0,
    estimatedDurationMin: 45,
    sessionsRequired: 1,
    color: '#e11d48',
    stages: [
      { id: 'card01-s1', title: 'Anamnesis cardiovascular, antecedentes F/P y cálculo hemodinámico (PAM/SC/PTI)', order: 1, sessionNumber: 1 },
      { id: 'card01-s2', title: 'Examen físico cardiopulmonar y trazado ECG de 12 derivaciones', order: 2, sessionNumber: 1 },
      { id: 'card01-s3', title: 'Estratificación de riesgo CV, diagnóstico CIE-10 y récipe terapéutico', order: 3, sessionNumber: 1 },
    ],
  },
  {
    id: 'med-card-02',
    code: 'CARD-02',
    name: 'Holter de Arritmia (24 Horas)',
    category: 'monitoreo',
    categoryLabel: 'Monitoreo Ambulatorio',
    defaultPriceUSD: 50.0,
    estimatedDurationMin: 30,
    sessionsRequired: 2,
    color: '#be123c',
    stages: [
      { id: 'card02-s1', title: 'Colocación de grabadora digital Holter 24h y bitácora de eventos (Cita 1)', order: 1, sessionNumber: 1 },
      { id: 'card02-s2', title: 'Retiro de equipo, análisis de arritmias/pausas e informe Carta (Cita 2)', order: 2, sessionNumber: 2 },
    ],
  },
  {
    id: 'med-card-03',
    code: 'CARD-03',
    name: 'Monitoreo Ambulatorio de Presión Arterial (MAPA 24h)',
    category: 'monitoreo',
    categoryLabel: 'Monitoreo Ambulatorio',
    defaultPriceUSD: 50.0,
    estimatedDurationMin: 30,
    sessionsRequired: 2,
    color: '#9f1239',
    stages: [
      { id: 'card03-s1', title: 'Colocación y calibración de presurómetro MAPA 24h (Cita 1)', order: 1, sessionNumber: 1 },
      { id: 'card03-s2', title: 'Retiro, cálculo de % Dipper nocturno e informe de carga tensional (Cita 2)', order: 2, sessionNumber: 2 },
    ],
  },
  {
    id: 'med-card-04',
    code: 'CARD-04',
    name: 'Electrocardiograma de Reposo de 12 Derivaciones (ECG) + Informe',
    category: 'electrofisiologia',
    categoryLabel: 'Diagnóstico Electrofisiológico',
    defaultPriceUSD: 30.0,
    estimatedDurationMin: 25,
    sessionsRequired: 1,
    color: '#fb7185',
    stages: [
      { id: 'card04-s1', title: 'Adquisición de 12 derivaciones y medición de PR, QRS, QT/QTc', order: 1, sessionNumber: 1 },
      { id: 'card04-s2', title: 'Emisión de informe electrocardiográfico firmado en Carta', order: 2, sessionNumber: 1 },
    ],
  },
  {
    id: 'med-card-05',
    code: 'CARD-05',
    name: 'Ecocardiograma Transtorácico Doppler Color',
    category: 'imagen',
    categoryLabel: 'Ecografía Cardíaca',
    defaultPriceUSD: 80.0,
    estimatedDurationMin: 45,
    sessionsRequired: 1,
    color: '#f43f5e',
    stages: [
      { id: 'card05-s1', title: 'Evaluación cavitaria, FEVI Simpson y motilidad segmentaria', order: 1, sessionNumber: 1 },
      { id: 'card05-s2', title: 'Doppler color valvular, función diastólica, PSAP e informe estructurado', order: 2, sessionNumber: 1 },
    ],
  },
  {
    id: 'med-card-06',
    code: 'CARD-06',
    name: 'Prueba de Esfuerzo en Banda Rodante (Ergometría)',
    category: 'funcional',
    categoryLabel: 'Cardiología Funcional',
    defaultPriceUSD: 90.0,
    estimatedDurationMin: 45,
    sessionsRequired: 1,
    color: '#e11d48',
    stages: [
      { id: 'card06-s1', title: 'ECG basal, PA en reposo y cálculo de FC máxima teórica', order: 1, sessionNumber: 1 },
      { id: 'card06-s2', title: 'Protocolo Bruce progresivo, METs alcanzados e informe de isquemia', order: 2, sessionNumber: 1 },
    ],
  },
  {
    id: 'med-card-07',
    code: 'CARD-07',
    name: 'Evaluación Cardiovascular Preoperatoria Integral (Goldman / Lee)',
    category: 'preoperatorio',
    categoryLabel: 'Evaluación Preoperatoria',
    defaultPriceUSD: 55.0,
    estimatedDurationMin: 35,
    sessionsRequired: 1,
    color: '#be123c',
    stages: [
      { id: 'card07-s1', title: 'ECG de reposo, cálculo de RCRI de Lee, ASA y capacidad funcional METs', order: 1, sessionNumber: 1 },
      { id: 'card07-s2', title: 'Emisión de Pase / Certificado Quirúrgico Preoperatorio en Carta', order: 2, sessionNumber: 1 },
    ],
  },
  {
    id: 'med-card-08',
    code: 'CARD-08',
    name: 'Consulta Sucesiva & Titulación de Fármacos / Anticoagulación',
    category: 'consulta',
    categoryLabel: 'Control & Seguimiento',
    defaultPriceUSD: 40.0,
    estimatedDurationMin: 30,
    sessionsRequired: 1,
    color: '#9f1239',
    stages: [
      { id: 'card08-s1', title: 'Control tensional, adherencia a metas PA/LDL/INR y ajuste farmacológico', order: 1, sessionNumber: 1 },
    ],
  },
  {
    id: 'med-card-09',
    code: 'CARD-09',
    name: 'Eco-Doppler Arterial y Venoso (Estudio Vascular Periférico)',
    category: 'doppler_vascular',
    categoryLabel: 'Eco-Doppler Vascular (Himego)',
    defaultPriceUSD: 85.0,
    estimatedDurationMin: 45,
    sessionsRequired: 1,
    color: '#0ea5e9',
    stages: [
      { id: 'card09-s1', title: 'Exploración Doppler arterial (GIM, placas, VPS/VDF, morfología de ondas)', order: 1, sessionNumber: 1 },
      { id: 'card09-s2', title: 'Exploración venosa (compresibilidad, descartar TVP, reflujo, CEAP) e informe', order: 2, sessionNumber: 1 },
    ],
  },
  {
    id: 'med-card-10',
    code: 'CARD-10',
    name: 'Eco-Doppler Bilateral de Miembros Inferiores',
    category: 'doppler_vascular',
    categoryLabel: 'Eco-Doppler Vascular (Himego)',
    defaultPriceUSD: 95.0,
    estimatedDurationMin: 50,
    sessionsRequired: 1,
    color: '#0284c7',
    stages: [
      { id: 'card10-s1', title: 'Barrido bilateral femoral, poplítea, tibial anterior/posterior, pedia y safenas', order: 1, sessionNumber: 1 },
      { id: 'card10-s2', title: 'Estadiaje CEAP, conclusiones vasculares e informe Carta', order: 2, sessionNumber: 1 },
    ],
  },
  {
    id: 'med-card-11',
    code: 'CARD-11',
    name: 'Estudio Vascular Doppler Carotídeo y Vertebral',
    category: 'doppler_vascular',
    categoryLabel: 'Eco-Doppler Vascular (Himego)',
    defaultPriceUSD: 90.0,
    estimatedDurationMin: 45,
    sessionsRequired: 1,
    color: '#2563eb',
    stages: [
      { id: 'card11-s1', title: 'Medición GIM, carótida común, bulbo, interna, externa y vertebrales D/I', order: 1, sessionNumber: 1 },
      { id: 'card11-s2', title: 'Cuantificación de % estenosis NASCET e informe vascular Carta', order: 2, sessionNumber: 1 },
    ],
  },
];

export interface DoctorFilterConfig {
  allowed_procedure_codes?: string[];
  custom_procedure_prices?: Record<string, number>;
}

/**
 * Fusiona los procedimientos maestros de cardiología con servicios personalizados del tenant
 * y aplica la matriz de permisos/precios del médico tratante (`allowed_procedure_codes`).
 */
export function mergeTenantCardioServices(
  tenantItems: Array<{ id: string; name: string; base_price?: number; type?: string; metadata?: any }>,
  doctorConfig?: DoctorFilterConfig | null
): CardioProcedureDefinition[] {
  const merged: CardioProcedureDefinition[] = [];

  for (const item of tenantItems || []) {
    if (item.type !== 'service') continue;
    const matchMaster = CARDIO_PROCEDURES_MASTER.find(
      (p) => p.name.toLowerCase() === item.name.toLowerCase() || p.code === item.metadata?.code
    );
    if (matchMaster) {
      merged.push({
        ...matchMaster,
        id: item.id,
        defaultPriceUSD: Number(item.base_price ?? matchMaster.defaultPriceUSD),
      });
    } else if (
      item.metadata?.specialty_id === 'med_cardiologia' ||
      item.metadata?.specialty === 'cardiologia' ||
      item.metadata?.module === 'cardiologia'
    ) {
      merged.push({
        id: item.id,
        code: item.metadata?.code || `CARD-${item.id.slice(0, 4).toUpperCase()}`,
        name: item.name,
        category: item.metadata?.category || 'consulta',
        categoryLabel: item.metadata?.category_label || 'Cardiología',
        defaultPriceUSD: Number(item.base_price ?? 50),
        estimatedDurationMin: Number(item.metadata?.duration_minutes ?? 30),
        sessionsRequired: Number(item.metadata?.sessions_required ?? 1),
        color: '#e11d48',
        stages:
          Array.isArray(item.metadata?.stages) && item.metadata.stages.length > 0
            ? item.metadata.stages
            : [{ id: `stg-${item.id}`, title: `Ejecución clínica de ${item.name}`, order: 1, sessionNumber: 1 }],
      });
    }
  }

  for (const master of CARDIO_PROCEDURES_MASTER) {
    if (!merged.some((p) => p.code === master.code || p.name.toLowerCase() === master.name.toLowerCase())) {
      merged.push(master);
    }
  }

  // Filtrado estricto por matriz de procedimientos del médico (si el administrador configuró lista blanca)
  let finalCatalog = merged;
  const allowedCodes = doctorConfig?.allowed_procedure_codes;
  if (Array.isArray(allowedCodes) && allowedCodes.length > 0) {
    finalCatalog = merged.filter((p) => allowedCodes.includes(p.code) || allowedCodes.includes(p.id));
  }

  // Precios personalizados del médico para un estudio específico
  if (doctorConfig?.custom_procedure_prices) {
    const priceOverrides = doctorConfig.custom_procedure_prices;
    finalCatalog = finalCatalog.map((p) =>
      typeof priceOverrides[p.code] === 'number' && priceOverrides[p.code] >= 0
        ? { ...p, defaultPriceUSD: priceOverrides[p.code] }
        : p
    );
  }

  return finalCatalog;
}

export const CARDIO_CIE10_CATALOG = [
  { code: 'I10', description: 'Hipertensión arterial esencial (primaria)' },
  { code: 'I11.9', description: 'Enfermedad cardíaca hipertensiva sin insuficiencia cardíaca' },
  { code: 'I20.0', description: 'Angina inestable' },
  { code: 'I20.9', description: 'Angina de pecho, no especificada' },
  { code: 'I25.1', description: 'Enfermedad aterosclerótica del corazón / Cardiopatía isquémica crónica' },
  { code: 'I25.2', description: 'Infarto antiguo de miocardio' },
  { code: 'I34.0', description: 'Insuficiencia (de la válvula) mitral no reumática' },
  { code: 'I35.0', description: 'Estenosis aórtica no reumática' },
  { code: 'I47.1', description: 'Taquicardia supraventricular paroxística' },
  { code: 'I48.0', description: 'Fibrilación auricular paroxística' },
  { code: 'I48.2', description: 'Fibrilación auricular crónica / permanente' },
  { code: 'I49.3', description: 'Despolarización ventricular prematura (Extrasistolia ventricular)' },
  { code: 'I49.9', description: 'Arritmia cardíaca, no especificada' },
  { code: 'I50.9', description: 'Insuficiencia cardíaca, no especificada' },
  { code: 'I65.2', description: 'Oclusión y estenosis de arteria carótida' },
  { code: 'I70.2', description: 'Aterosclerosis de las arterias de los miembros' },
  { code: 'I80.2', description: 'Flebitis y tromboflebitis de otros vasos profundos de MMII (TVP)' },
  { code: 'I87.2', description: 'Insuficiencia venosa (crónica) periférica' },
  { code: 'E78.5', description: 'Dislipidemia / Hiperlipidemia mixta' },
  { code: 'R00.2', description: 'Palpitaciones precordiales' },
  { code: 'R07.9', description: 'Dolor en el pecho / Precordialgia en estudio' },
  { code: 'R55', description: 'Síncope y colapso en estudio cardiológico' },
  { code: 'Z01.8', description: 'Examen cardiovascular preoperatorio / Riesgo quirúrgico' },
];

export const CARDIO_PRESCRIPTION_TEMPLATES = [
  {
    id: 'tpl-cardio-hta',
    title: 'HTA Esencial (ARA-II + Calcioantagonista)',
    medications:
      '1. Losartán Potásico 50 mg (Tabletas) — Caja x 30\n2. Amlodipino 5 mg (Tabletas) — Caja x 30',
    instructions:
      '• Tomar 1 tableta de Losartán 50 mg vía oral en la mañana.\n• Tomar 1 tableta de Amlodipino 5 mg vía oral en la noche.\n• Dieta hiposódica (<2 g sal/día) y llevar bitácora de PA AM/PM.',
    labOrders: ['Perfil Lipídico Completo', 'Glicemia Basal y HbA1c', 'Creatinina, Urea y Electrolitos (Na/K)', 'Examen de Orina / Microalbuminuria'],
  },
  {
    id: 'tpl-cardio-fa',
    title: 'Fibrilación Auricular + Anticoagulación Oral',
    medications:
      '1. Apixabán 5 mg (Tabletas) — Caja x 60\n2. Bisoprolol Fumarato 2.5 mg (Tabletas) — Caja x 30',
    instructions:
      '• Tomar 1 tableta de Apixabán 5 mg vía oral cada 12 horas (ajustar a 2.5 mg BID según TFG/edad/peso).\n• Tomar 1 tableta de Bisoprolol 2.5 mg cada mañana.\n• Vigilar signos de sangrado (encías, equimosis, melena) y no suspender sin orden médica.',
    labOrders: ['Creatinina Sérica (Cálculo TFG CKD-EPI)', 'Hematología Completa', 'TSH Ultrasensible y T4 Libre', 'Perfil Hepático (TGO/TGP)'],
  },
  {
    id: 'tpl-cardio-isquemica',
    title: 'Cardiopatía Isquémica / Prevención Secundaria',
    medications:
      '1. Ácido Acetilsalicílico 81–100 mg (Tabletas) — Caja x 30\n2. Atorvastatina 40 mg (Tabletas) — Caja x 30\n3. Carvedilol 6.25 mg (Tabletas) — Caja x 30',
    instructions:
      '• Tomar 1 tableta de Aspirina 81–100 mg al mediodía con alimento.\n• Tomar 1 tableta de Atorvastatina 40 mg cada noche.\n• Tomar 1 tableta de Carvedilol 6.25 mg cada 12 horas.\n• Meta terapéutica: LDL < 55 mg/dL y PA < 130/80 mmHg.',
    labOrders: ['Perfil Lipídico de Control (Meta LDL <55)', 'Glicemia y HbA1c', 'TGO / TGP / CPK Total'],
  },
  {
    id: 'tpl-cardio-ic',
    title: 'Insuficiencia Cardíaca (Terapia Fundacional)',
    medications:
      '1. Sacubitrilo / Valsartán 50 mg (Tabletas) — Caja x 28\n2. Empagliflozina 10 mg (Tabletas) — Caja x 30\n3. Espironolactona 25 mg (Tabletas) — Caja x 30',
    instructions:
      '• Tomar Sacubitrilo/Valsartán 50 mg cada 12 horas (vigilar hipotensión).\n• Tomar Empagliflozina 10 mg cada mañana.\n• Tomar Espironolactona 25 mg al mediodía.\n• Control diario de peso corporal y restricción hídrica si presenta edema.',
    labOrders: ['NT-proBNP / BNP', 'Electrolitos Séricos (K+, Na+)', 'Creatinina y Urea', 'Hematología y Ferritina'],
  },
  {
    id: 'tpl-cardio-insuf-venosa',
    title: 'Insuficiencia Venosa Crónica / Post-Doppler',
    medications:
      '1. Diosmina + Hesperidina 500 mg (Tabletas) — Caja x 30\n2. Medias de Compresión Graduada (15–20 o 20–30 mmHg)',
    instructions:
      '• Tomar 2 tabletas de Diosmina/Hesperidina 500 mg juntas al almuerzo por 2 meses.\n• Colocar medias elásticas terapéuticas al despertar antes de levantarse.\n• Elevar miembros inferiores 15 min al finalizar la tarde y evitar bipedestación prolongada.',
    labOrders: ['Dímero-D (si sospecha clínica de TVP)', 'Perfil de Coagulación (TP/TPT)'],
  },
];

export const CARDIO_FAMILY_ANTECEDENT_PRESETS = [
  'Cardiopatía isquémica prematura (<55 años H / <65 años M)',
  'Hipertensión Arterial Sistémica familiar',
  'Diabetes Mellitus tipo 2',
  'Accidente Cerebrovascular (ACV)',
  'Muerte súbita de causa cardiovascular',
  'Dislipidemia / Hipercolesterolemia familiar',
];

export const CARDIO_PERSONAL_ANTECEDENT_PRESETS = [
  'Hipertensión Arterial Sistémica',
  'Diabetes Mellitus tipo 2',
  'Dislipidemia / Hipertrigliceridemia',
  'Infarto Agudo de Miocardio previo',
  'Angioplastia / Stent Coronario',
  'Revascularización Miocárdica (Bypass)',
  'Fibrilación Auricular',
  'Insuficiencia Cardíaca',
  'Marcapasos / DAI implantado',
  'Tabaquismo activo o pasado',
  'Enfermedad Renal Crónica',
  'Insuficiencia Venosa Crónica / TVP previa',
];

export const CARDIO_AUTOTEXT_PHYSICAL_PRESETS = [
  'Ruidos cardíacos rítmicos y normofonéticos (R1/R2), sin soplos ni galopes. Murmullo vesicular conservado bilateralmente sin agregados. Pulsos periféricos simétricos y presentes, sin edema en MMII.',
  'Ruidos cardíacos arrítmicos de frecuencia variable (compatibles con FA), sin tercer ruido. Sin signos de congestión pulmonar ni ingurgitación yugular.',
  'Pulsos femorales, poplíteos y pedios palpables y simétricos. Signos leves de insuficiencia venosa superficial en miembros inferiores, sin edema asimétrico ni signo de Homans positivo.',
];
