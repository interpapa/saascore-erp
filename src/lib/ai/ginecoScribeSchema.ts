import { z } from 'zod';

/**
 * Esquema estricto de salida del Escriba Clínico IA para Ginecología y Obstetricia.
 * Regla anti-alucinación: cualquier dato no mencionado en el audio debe ser null o cadena vacía.
 */
export const GinecoScribeOutputSchema = z.object({
  transcriptSummary: z
    .string()
    .describe('Resumen clínico claro y ordenado de lo conversado durante la consulta.'),
  encounterType: z
    .enum(['prenatal', 'ginecologia'])
    .describe('Tipo de consulta detectado según el diálogo.'),
  chiefComplaint: z
    .string()
    .describe('Motivo principal de consulta en una frase breve.'),
  vitals: z
    .object({
      bloodPressure: z.string().nullable().describe('Tensión arterial (ej. 120/80) si se dictó; null si no.'),
      heartRate: z.number().nullable().describe('Frecuencia cardíaca materna lpm si se dictó; null si no.'),
      weightKg: z.number().nullable().describe('Peso en kg si se dictó; null si no.'),
      heightCm: z.number().nullable().describe('Talla en cm si se dictó; null si no.'),
      temperature: z.number().nullable().describe('Temperatura en °C si se dictó; null si no.'),
    })
    .describe('Signos vitales mencionados en voz alta. Nunca inventar valores.'),
  obstetricFindings: z
    .object({
      fumMentioned: z.string().nullable().describe('FUM en formato YYYY-MM-DD solo si se mencionó explícitamente.'),
      uterineHeightCm: z.number().nullable().describe('Altura uterina en cm si se mencionó.'),
      fetalHeartRateBpm: z.number().nullable().describe('FCF en lpm si se mencionó.'),
      fetalMovements: z.enum(['presentes', 'disminuidos', 'ausentes']).nullable(),
      presentation: z.enum(['cefalica', 'podalica', 'transversa']).nullable(),
      notes: z.string().nullable(),
    })
    .nullable(),
  gynecologicFindings: z
    .object({
      inspectionVulva: z.string().nullable(),
      speculoscopyVagina: z.string().nullable(),
      speculoscopyCervix: z.string().nullable(),
      aceticAcidTest: z
        .enum(['normal', 'acetoblanco_tenue', 'acetoblanco_denso', 'mosaico', 'punteado'])
        .nullable(),
      schillerTest: z
        .enum(['positivo_caoba', 'negativo_yodonegativo', 'no_realizado'])
        .nullable(),
      bethesdaPapClassification: z.string().nullable(),
    })
    .nullable(),
  soap: z.object({
    subjective: z.string().describe('S: Anamnesis y síntomas referidos por la paciente.'),
    objective: z.string().describe('O: Hallazgos objetivos al examen físico mencionados.'),
    assessment: z.string().describe('A: Impresión diagnóstica clínica.'),
    plan: z.string().describe('P: Plan diagnóstico, seguimiento y conducta terapéutica.'),
  }),
  suggestedCie10Code: z
    .string()
    .nullable()
    .describe('Código CIE-10 exacto del catálogo provisto si aplica; null si no hay certeza.'),
  prescription: z.object({
    medications: z.string().describe('Medicamentos y presentaciones dictadas (vacío si no hubo récipe).'),
    instructions: z.string().describe('Indicaciones, posología y signos de alarma.'),
    labOrders: z.array(z.string()).describe('Exámenes paraclínicos o estudios solicitados.'),
  }),
  suggestedProcedureCodes: z
    .array(z.string())
    .describe('Códigos exactos de servicios/procedimientos realizados del catálogo provisto.'),
  clinicalWarnings: z
    .array(z.string())
    .describe('Advertencias o datos faltantes relevantes detectados durante la escucha.'),
});

export type GinecoScribeOutput = z.infer<typeof GinecoScribeOutputSchema>;

export interface GinecoScribeDraftResult extends GinecoScribeOutput {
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

export function getGinecoScribeJsonSchema(): Record<string, unknown> {
  // Zod v4 provee z.toJSONSchema() de forma nativa
  return z.toJSONSchema(GinecoScribeOutputSchema) as Record<string, unknown>;
}
