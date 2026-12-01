import { NextRequest, NextResponse } from 'next/server';
import { updateBookingConfigAction } from '@/app/actions/booking';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { tenantId, settings, actor } = body || {};

    if (!tenantId || !settings) {
      return NextResponse.json(
        { success: false, error: 'tenantId y settings son requeridos.' },
        { status: 400 }
      );
    }

    const result = await updateBookingConfigAction(tenantId, settings, actor);
    if (!result?.success) {
      return NextResponse.json(
        { success: false, error: result?.error || 'No se pudo guardar la configuración.' },
        { status: 400 }
      );
    }

    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err: any) {
    console.error('[API /api/booking/config Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error interno al guardar configuración.' },
      { status: 500 }
    );
  }
}
