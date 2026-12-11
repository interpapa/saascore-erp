import { z } from 'zod';

/**
 * Esquema estricto de salida del Escriba Clínico IA para Cardiología & Estudio Vascular.
 * Regla anti-alucinación: cualquier parámetro no dictado en voz alta debe ser null.
 */
export const CardioScribeOutputSchema = z.object({
  transcriptSummary: z
    .string()
    .describe('Resumen clínico claro y ordenado de la consulta cardiológica.'),
  encounterType: z
    .enum(['primera', 'sucesiva', 'preoperatorio', 'urgencia_cv'])
    .describe('Tipo de consulta cardiológica detectado.'),
  chiefComplaint: z
    .string()
    .describe('Motivo principal de consulta en una frase breve.'),
  vitals: z
    .object({
      systolic: z.number().nullable().describe('Presión arterial sistólica mmHg si se dictó; null si no.'),
      diastolic: z.number().nullable().describe('Presión arterial diastólica mmHg si se dictó; null si no.'),
      heartRate: z.number().nullable().describe('Frecuencia cardíaca lpm si se dictó; null si no.'),
      weightKg: z.number().nullable().describe('Peso en kg si se dictó; null si no.'),
      heightCm: z.number().nullable().describe('Talla en cm si se dictó; null si no.'),
      spo2: z.number().nullable().describe('Saturación SpO2 % si se dictó; null si no.'),
    })
    .describe('Signos vitales mencionados explícitamente.'),
  soap: z.object({
    subjective: z.string().describe('S: Síntomas cardiovasculares (disnea, dolor torácico, palpitaciones, síncope) y antecedentes mencionados.'),
    objective: z.string().describe('O: Examen físico cardiopulmonar y hallazgos de ECG/Eco/Doppler mencionados.'),
    assessment: z.string().describe('A: Impresión diagnóstica cardiológica.'),
    plan: z.string().describe('P: Plan terapéutico, metas y seguimiento.'),
  }),
  suggestedCie10Code: z
    .string()
    .nullable()
    .describe('Código CIE-10 exacto del catálogo cardiológico provisto o null.'),
  prescription: z.object({
    medications: z.string().describe('Fármacos cardiovasculares y presentaciones dictadas (vacío si no hubo récipe).'),
    instructions: z.string().describe('Indicaciones, posología y metas de control.'),
    labOrders: z.array(z.string()).describe('Exámenes de laboratorio o estudios solicitados (ECG, Eco, Holter, MAPA, Doppler).'),
  }),
  suggestedProcedureCodes: z
    .array(z.string())
    .describe('Códigos exactos CARD-01..CARD-11 realizados o indicados del catálogo provisto.'),
  clinicalWarnings: z
    .array(z.string())
    .describe('Alertas clínicas relevantes detectadas (ej. crisis hipertensiva, alergia, anticoagulación).'),
});

export type CardioScribeOutput = z.infer<typeof CardioScribeOutputSchema>;

export interface CardioScribeDraftResult extends CardioScribeOutput {
  matchedProcedures: Array<{
    id: string;
    code: string;
    name: string;
    price: number;
    category: string;
    stages?: any[];
  }>;
  matchedCie10?: { code: string; description: string } | null;
}

export function getCardioScribeJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(CardioScribeOutputSchema) as Record<string, unknown>;
}
