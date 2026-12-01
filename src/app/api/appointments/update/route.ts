import { NextRequest, NextResponse } from 'next/server';
import {
  updateAppointmentMetadataAction,
  updateAppointmentPriceAction,
  updateAppointmentStatusAction,
  updateAppointmentDetailsAction,
} from '@/app/actions/appointments';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { action, id, tenantId, actor, payload } = body || {};

    if (!id || !tenantId || !action) {
      return NextResponse.json(
        { success: false, error: 'action, id y tenantId son requeridos.' },
        { status: 400 }
      );
    }

    if (!actor?.email) {
      return NextResponse.json(
        { success: false, error: 'Actor de sesión requerido.' },
        { status: 401 }
      );
    }

    let result: any;
    if (action === 'metadata') {
      result = await updateAppointmentMetadataAction(id, payload?.metadata || {}, tenantId, actor);
    } else if (action === 'status') {
      result = await updateAppointmentStatusAction(id, payload?.status, tenantId, actor);
    } else if (action === 'price') {
      result = await updateAppointmentPriceAction(id, Number(payload?.price ?? 0), tenantId, actor);
    } else if (action === 'details') {
      result = await updateAppointmentDetailsAction(id, tenantId, payload || {}, actor);
    } else {
      return NextResponse.json(
        { success: false, error: `Acción no soportada: ${action}` },
        { status: 400 }
      );
    }

    if (!result?.success) {
      return NextResponse.json(
        { success: false, error: result?.error || 'No se pudo actualizar la cita.' },
        { status: 400 }
      );
    }

    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err: any) {
    console.error('[API /api/appointments/update Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error interno actualizando la cita.' },
      { status: 500 }
    );
  }
}
