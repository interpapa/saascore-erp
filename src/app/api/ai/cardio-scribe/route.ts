import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { assertModuleEnabled } from '@/lib/core/kernel/moduleRegistry';
import { checkRateLimit } from '@/lib/core/rateLimiter';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { CARDIO_CIE10_CATALOG, CARDIO_PROCEDURES_MASTER } from '@/lib/cardiologia/proceduresCatalog';
import {
  CardioScribeOutputSchema,
  getCardioScribeJsonSchema,
  type CardioScribeDraftResult,
} from '@/lib/ai/cardioScribeSchema';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
  'audio/flac',
]);

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const audioFile = formData.get('audio');
    const tenantId = String(formData.get('tenantId') || '').trim();
    const actorEmail = String(formData.get('actorEmail') || '').trim();
    const actorRole = String(formData.get('actorRole') || 'owner').trim();
    const actorToken = String(formData.get('actorToken') || '').trim();
    const rawMime = String(formData.get('mimeType') || '').split(';')[0].trim().toLowerCase();
    const catalogJson = String(formData.get('catalogContext') || '[]');

    if (!tenantId || !actorEmail) {
      return NextResponse.json(
        { success: false, error: 'Sesión o empresa inválida para invocar Escriba Clínico IA.' },
        { status: 401 }
      );
    }

    const actor = { email: actorEmail, role: actorRole as any, token: actorToken || undefined };
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return NextResponse.json(
        { success: false, error: securityCheck.error || 'Acceso multi-tenant denegado.' },
        { status: 403 }
      );
    }

    const [cardioCheck, scribeCheck] = await Promise.all([
      assertModuleEnabled(tenantId, 'cardiologia'),
      assertModuleEnabled(tenantId, 'ai_scribe'),
    ]);
    if (!cardioCheck.authorized) {
      return NextResponse.json({ success: false, error: cardioCheck.error }, { status: 403 });
    }
    if (!scribeCheck.authorized) {
      return NextResponse.json({ success: false, error: scribeCheck.error }, { status: 403 });
    }

    const rateCheck = checkRateLimit(`${tenantId}:${actorEmail}`, 'mutation');
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { success: false, error: `Demasiadas solicitudes seguidas. Intenta en ${rateCheck.retryAfterSec || 10}s.` },
        { status: 429 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: 'GEMINI_API_KEY no está configurada en el servidor.' },
        { status: 503 }
      );
    }

    if (!(audioFile instanceof Blob) || audioFile.size === 0) {
      return NextResponse.json({ success: false, error: 'Audio inválido o vacío.' }, { status: 400 });
    }
    if (audioFile.size > MAX_AUDIO_BYTES) {
      return NextResponse.json({ success: false, error: 'El audio supera el límite de 15 MB.' }, { status: 413 });
    }

    const mimeType = ALLOWED_AUDIO_MIMES.has(rawMime)
      ? rawMime
      : ALLOWED_AUDIO_MIMES.has((audioFile.type || '').split(';')[0].toLowerCase())
      ? (audioFile.type || '').split(';')[0].toLowerCase()
      : 'audio/webm';

    let catalogItems: Array<{ id: string; code: string; name: string; category: string; price: number }> = [];
    try {
      const parsedCatalog = JSON.parse(catalogJson);
      if (Array.isArray(parsedCatalog)) catalogItems = parsedCatalog.slice(0, 50);
    } catch {}

    const effectiveCatalog =
      catalogItems.length > 0
        ? catalogItems
        : CARDIO_PROCEDURES_MASTER.map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            category: p.category,
            price: p.defaultPriceUSD,
          }));

    const catalogText = effectiveCatalog.map((c) => `${c.code}: ${c.name} (${c.category})`).join('\n');
    const cie10Text = CARDIO_CIE10_CATALOG.map((c) => `${c.code}: ${c.description}`).join('\n');

    const audioBuffer = Buffer.from(await audioFile.arrayBuffer());
    const audioBase64 = audioBuffer.toString('base64');

    const ai = new GoogleGenAI({ vertexai: false, apiKey });
    const systemPrompt = `Eres un escriba médico especialista en Cardiología y Estudio Vascular en Latinoamérica (Venezuela).
Escucha el audio de la consulta y extrae ÚNICAMENTE la información clínica explícitamente dicha en voz alta.
REGLAS ESTRICTAS ANTI-ALUCINACIÓN:
1. Si un signo vital (PA sistólica, diastólica, FC, peso, talla, SpO2) NO fue mencionado, devuelve null. JAMÁS inventes valores normales.
2. En suggestedCie10Code usa EXCLUSIVAMENTE un código exacto del catálogo CIE-10 provisto, o null.
3. En suggestedProcedureCodes incluye EXCLUSIVAMENTE códigos exactos del catálogo provisto realmente realizados o indicados.
4. Redacta en español médico profesional y claro.

CATÁLOGO CIE-10 CARDIOLÓGICO PERMITIDO:
${cie10Text}

CATÁLOGO DE SERVICIOS DEL MÉDICO:
${catalogText}`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            { text: systemPrompt },
            { inlineData: { mimeType, data: audioBase64 } },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: getCardioScribeJsonSchema(),
        temperature: 0.1,
      },
    });

    const rawText = response.text || '';
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { success: false, error: 'La IA no devolvió una estructura JSON válida. Intenta dictar con mayor claridad.' },
        { status: 502 }
      );
    }

    const validated = CardioScribeOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      return NextResponse.json(
        { success: false, error: 'La respuesta clínica no cumplió la validación de esquema.' },
        { status: 502 }
      );
    }

    const data = validated.data;
    const matchedCie10 = data.suggestedCie10Code
      ? CARDIO_CIE10_CATALOG.find((c) => c.code.toUpperCase() === data.suggestedCie10Code!.toUpperCase()) || null
      : null;

    const matchedProcedures = data.suggestedProcedureCodes
      .map((code) => {
        const clean = code.trim().toUpperCase();
        const found = effectiveCatalog.find((item) => item.code.toUpperCase() === clean);
        if (!found) return null;
        return {
          id: found.id,
          code: found.code,
          name: found.name,
          price: Number(found.price || 0),
          category: found.category,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const draft: CardioScribeDraftResult = {
      ...data,
      matchedCie10,
      matchedProcedures,
    };

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actorEmail,
      actor_role: actorRole,
      action: 'ai_cardio_scribe.processed',
      target_type: 'ai_scribe',
      target_id: tenantId,
      metadata: {
        audioBytes: audioFile.size,
        encounterType: data.encounterType,
        cie10: matchedCie10?.code || null,
        proceduresCount: matchedProcedures.length,
      },
    });

    return NextResponse.json({ success: true, draft });
  } catch (err: unknown) {
    console.error('[Cardio Scribe API Error]:', err);
    return NextResponse.json(
      { success: false, error: (err as Error).message || 'Error procesando el audio con IA.' },
      { status: 500 }
    );
  }
}
