import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { assertModuleEnabled } from '@/lib/core/kernel/moduleRegistry';
import { checkRateLimit } from '@/lib/core/rateLimiter';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { GINECO_CIE10_CATALOG, GINECO_PROCEDURES_MASTER } from '@/lib/ginecologia/proceduresCatalog';
import {
  GinecoScribeOutputSchema,
  getGinecoScribeJsonSchema,
  type GinecoScribeDraftResult,
} from '@/lib/ai/ginecoScribeSchema';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB límite inline seguro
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

    const [ginecoCheck, scribeCheck] = await Promise.all([
      assertModuleEnabled(tenantId, 'ginecologia'),
      assertModuleEnabled(tenantId, 'ai_scribe'),
    ]);
    if (!ginecoCheck.authorized) {
      return NextResponse.json({ success: false, error: ginecoCheck.error }, { status: 403 });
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
        {
          success: false,
          error: 'GEMINI_API_KEY no está configurada en el servidor. Agrégala en tus variables de entorno.',
        },
        { status: 503 }
      );
    }

    if (!(audioFile instanceof Blob) || audioFile.size === 0) {
      return NextResponse.json(
        { success: false, error: 'No se recibió archivo de audio válido.' },
        { status: 400 }
      );
    }
    if (audioFile.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { success: false, error: 'El audio supera el límite de 15 MB para el MVP.' },
        { status: 413 }
      );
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
        : GINECO_PROCEDURES_MASTER.map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            category: p.category,
            price: p.defaultPriceUSD,
          }));

    const catalogText = effectiveCatalog
      .map((c) => `${c.code}: ${c.name} (${c.category})`)
      .join('\n');

    const cie10Text = GINECO_CIE10_CATALOG.map((c) => `${c.code}: ${c.description}`).join('\n');

    const audioBuffer = Buffer.from(await audioFile.arrayBuffer());
    const audioBase64 = audioBuffer.toString('base64');

    const ai = new GoogleGenAI({ vertexai: false, apiKey });
    const systemPrompt = `Eres un escriba médico especialista en Ginecología y Obstetricia en Latinoamérica (Venezuela).
Escucha el audio de la consulta y extrae ÚNICAMENTE la información clínica explícitamente dicha en voz alta.
REGLAS ESTRICTAS ANTI-ALUCINACIÓN:
1. Si un signo vital (tensión arterial, peso, talla, frecuencia cardíaca, temperatura) NO fue mencionado, devuelve null en ese campo. JAMÁS inventes valores normales.
2. Si la FUM o medidas fetales (altura uterina, FCF) NO se mencionaron, devuelve null.
3. En suggestedCie10Code usa EXCLUSIVAMENTE un código exacto de la lista CIE-10 provista, o null si no aplica.
4. En suggestedProcedureCodes incluye EXCLUSIVAMENTE códigos exactos de servicios del catálogo provisto que realmente se hayan realizado o indicado en la consulta.
5. Redacta en español clínico profesional y claro.

CATÁLOGO CIE-10 PERMITIDO:
${cie10Text}

CATÁLOGO DE SERVICIOS DEL CONSULTORIO:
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
        responseJsonSchema: getGinecoScribeJsonSchema(),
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

    const validated = GinecoScribeOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      return NextResponse.json(
        { success: false, error: 'La respuesta estructurada no cumplió el esquema clínico esperado.' },
        { status: 502 }
      );
    }

    const out = validated.data;
    const matchedCie10 = out.suggestedCie10Code
      ? GINECO_CIE10_CATALOG.find(
          (c) => c.code.toLowerCase() === out.suggestedCie10Code!.trim().toLowerCase()
        ) || null
      : null;

    const matchedProcedures = out.suggestedProcedureCodes
      .map((code) =>
        effectiveCatalog.find(
          (item) => item.code.toLowerCase() === code.trim().toLowerCase()
        )
      )
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .map((item) => ({
        id: item.id,
        code: item.code,
        name: item.name,
        price: Number(item.price || 0),
        category: item.category,
      }));

    const draft: GinecoScribeDraftResult = {
      ...out,
      matchedCie10: matchedCie10 ? { code: matchedCie10.code, description: matchedCie10.description } : null,
      matchedProcedures,
    };

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actorEmail,
      actor_role: actorRole,
      action: 'ai_scribe.processed',
      target_type: 'module',
      target_id: 'ginecologia',
      metadata: {
        encounterType: out.encounterType,
        cie10: matchedCie10?.code || null,
        proceduresCount: matchedProcedures.length,
        audioSizeBytes: audioFile.size,
      },
    });

    return NextResponse.json({ success: true, draft }, { status: 200 });
  } catch (err: any) {
    console.error('[API /api/ai/gineco-scribe Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error inesperado procesando audio en Escriba IA.' },
      { status: 500 }
    );
  }
}
