import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const QA_TENANT_ID = '00000000-0000-4000-8000-00000000e2e1';
export const QA_TENANT_NAME = 'QA-AUTO-Sandbox Clínica & Comercio';
export const QA_OWNER_EMAIL = 'qa-auto-owner@rendo.test';
export const QA_INTRUDER_EMAIL = 'qa-auto-intruder@rendo.test';

export const QA_CLIENT_CONTADO_ID = '00000000-0000-4000-8000-000000e2e101';
export const QA_CLIENT_CREDITO_ID = '00000000-0000-4000-8000-000000e2e102';
export const QA_EMP_1_ID = '00000000-0000-4000-8000-000000e2e201';
export const QA_EMP_2_ID = '00000000-0000-4000-8000-000000e2e202';
export const QA_ITEM_PROD_ID = '00000000-0000-4000-8000-000000e2e301';
export const QA_ITEM_SERV_ID = '00000000-0000-4000-8000-000000e2e302';
export const QA_OPENING_JE_DOC_ID = '00000000-0000-4000-8000-000000e2e401';

const AUTH_DIR = path.resolve(process.cwd(), 'playwright/.auth');
export const CREDS_FILE = path.join(AUTH_DIR, 'qa-creds.json');
export const SNAPSHOT_FILE = path.join(AUTH_DIR, 'protected-snapshot.json');

const PROTECTED_TENANT_IDS = [
  'af6f32b9-2313-42e1-bdc5-e16e643a0cda', // Djumbo
  '45b6404f-3469-4c42-99c1-85416a411f4f', // rendo corp
];

export function loadLocalEnvFallback() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export function getQASupabaseAdmin(): SupabaseClient {
  loadLocalEnvFallback();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('[QA Sandbox] Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.');
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function assertSafeSandboxTarget(tenantId: string, tenantName?: string) {
  if (tenantId !== QA_TENANT_ID) {
    throw new Error(`[GUARDRAIL] Bloqueado: intento de mutar tenant no-sandbox (${tenantId}).`);
  }
  if (PROTECTED_TENANT_IDS.includes(tenantId)) {
    throw new Error(`[GUARDRAIL] Bloqueado: ID pertenece a tenant protegido (${tenantId}).`);
  }
  if (tenantName && /consultorio\s*25|djumbo|rendo\s*corp/i.test(tenantName)) {
    throw new Error(`[GUARDRAIL] Bloqueado: nombre protegido detectado (${tenantName}).`);
  }
}

async function safeDeleteByCol(supabaseAdmin: SupabaseClient, table: string, col: string, val: string | string[]) {
  const query = Array.isArray(val)
    ? supabaseAdmin.from(table).delete().in(col, val)
    : supabaseAdmin.from(table).delete().eq(col, val);
  const { error } = await query;
  if (error && !['42P01', 'PGRST205'].includes(error.code || '')) {
    console.warn(`[QA Teardown warn] ${table}: ${error.message}`);
  }
}

export async function captureProtectedSnapshot(supabaseAdmin: SupabaseClient) {
  const { data: realTenants } = await supabaseAdmin
    .from('tenants')
    .select('id, name')
    .neq('id', QA_TENANT_ID);

  const trackedIds = Array.from(
    new Set([
      ...PROTECTED_TENANT_IDS,
      ...(realTenants || [])
        .filter((t: any) => /consultorio\s*25|djumbo|rendo\s*corp/i.test(t.name || ''))
        .map((t: any) => t.id),
    ])
  );

  const snapshot: Record<string, { docs: number; apts: number; entities: number; items: number; jes: number }> = {};
  for (const tid of trackedIds) {
    const [d, a, e, i, j] = await Promise.all([
      supabaseAdmin.from('documents').select('*', { count: 'exact', head: true }).eq('tenant_id', tid),
      supabaseAdmin.from('appointments').select('*', { count: 'exact', head: true }).eq('tenant_id', tid),
      supabaseAdmin.from('entities').select('*', { count: 'exact', head: true }).eq('tenant_id', tid),
      supabaseAdmin.from('items').select('*', { count: 'exact', head: true }).eq('tenant_id', tid),
      supabaseAdmin.from('journal_entries').select('*', { count: 'exact', head: true }).eq('tenant_id', tid),
    ]);
    snapshot[tid] = {
      docs: d.count || 0,
      apts: a.count || 0,
      entities: e.count || 0,
      items: i.count || 0,
      jes: j.count || 0,
    };
  }
  return snapshot;
}

export async function teardownQATenant(options: { purgeTenantAndAuth?: boolean } = {}) {
  const supabaseAdmin = getQASupabaseAdmin();
  assertSafeSandboxTarget(QA_TENANT_ID, QA_TENANT_NAME);

  const { data: jeRows } = await supabaseAdmin
    .from('journal_entries')
    .select('id')
    .eq('tenant_id', QA_TENANT_ID);
  if (jeRows && jeRows.length > 0) {
    await safeDeleteByCol(supabaseAdmin, 'journal_entry_lines', 'journal_entry_id', jeRows.map((r: any) => r.id));
  }

  const { data: docRows } = await supabaseAdmin
    .from('documents')
    .select('id')
    .eq('tenant_id', QA_TENANT_ID);
  if (docRows && docRows.length > 0) {
    await safeDeleteByCol(supabaseAdmin, 'document_lines', 'document_id', docRows.map((r: any) => r.id));
  }

  const orderedTables = [
    'journal_entries',
    'documents',
    'appointments',
    'inventory_logs',
    'entity_logs',
    'entity_records',
    'entity_attachments',
    'attendance_logs',
    'whatsapp_messages',
    'whatsapp_conversations',
    'memberships',
    'bank_accounts',
    'exchange_rates',
    'audit_logs',
    'tenant_entity_schema',
    'items',
    'entities',
    'user_tenants',
  ];
  for (const table of orderedTables) {
    await safeDeleteByCol(supabaseAdmin, table, 'tenant_id', QA_TENANT_ID);
  }

  if (options.purgeTenantAndAuth) {
    await safeDeleteByCol(supabaseAdmin, 'tenants', 'id', QA_TENANT_ID);
    const { data: listRes } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
    for (const targetEmail of [QA_OWNER_EMAIL, QA_INTRUDER_EMAIL]) {
      const found = listRes?.users?.find((u) => u.email?.toLowerCase() === targetEmail);
      if (found) {
        await supabaseAdmin.auth.admin.deleteUser(found.id);
      }
    }
  }
}

async function ensureAuthUser(
  supabaseAdmin: SupabaseClient,
  email: string,
  password: string,
  appMetadata: Record<string, unknown>
) {
  const { data: listRes } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
  const found = listRes?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (found) {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(found.id, {
      password,
      email_confirm: true,
      app_metadata: { ...(found.app_metadata || {}), ...appMetadata },
    });
    if (error) throw new Error(`[QA Seed] updateUserById(${email}): ${error.message}`);
    return found.id;
  }

  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: appMetadata,
  });
  if (error || !data.user) throw new Error(`[QA Seed] createUser(${email}): ${error?.message}`);
  return data.user.id;
}

export async function seedQATenant() {
  const supabaseAdmin = getQASupabaseAdmin();
  assertSafeSandboxTarget(QA_TENANT_ID, QA_TENANT_NAME);

  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const preSnapshot = await captureProtectedSnapshot(supabaseAdmin);
  fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(preSnapshot, null, 2), 'utf8');

  await teardownQATenant({ purgeTenantAndAuth: false });

  const ownerPassword = process.env.QA_OWNER_PASSWORD || `QaAuto!${crypto.randomBytes(6).toString('hex')}`;
  const intruderPassword = `QaIntr!${crypto.randomBytes(6).toString('hex')}`;
  fs.writeFileSync(
    CREDS_FILE,
    JSON.stringify({ ownerEmail: QA_OWNER_EMAIL, ownerPassword, intruderEmail: QA_INTRUDER_EMAIL, intruderPassword }, null, 2),
    'utf8'
  );

  const { error: tenantErr } = await supabaseAdmin.from('tenants').upsert(
    {
      id: QA_TENANT_ID,
      name: QA_TENANT_NAME,
      tax_id: 'J-999999990',
      currency: 'USD',
      symbol: '$',
      country_code: 'VE',
      is_active: true,
      active_modules: [
        'caja',
        'clientes',
        'inventario',
        'catalogo',
        'compras',
        'contabilidad',
        'calendario',
        'clinica',
        'med_general',
        'ginecologia',
        'med_ginecologia',
        'cardiologia',
        'med_cardiologia',
        'pediatria',
        'med_pediatria',
        'dermatologia',
        'med_dermatologia',
        'traumatologia',
        'med_traumatologia',
        'oftalmologia',
        'med_oftalmologia',
        'ai_scribe',
        'odontologia',
        'equipo',
        'estadisticas',
        'kanban',
        'whatsapp',
        'produccion',
        'suscripciones',
        'barberia',
        'grooming',
        'franquicias',
        'integraciones',
        'config',
      ],
      metadata: {
        is_qa_sandbox: true,
        owner_email: QA_OWNER_EMAIL,
        fiscal_settings: {
          taxes_enabled: true,
          region: 've_seniat',
          tax_rate: 16,
          enable_igtf: true,
          igtf_rate: 3,
        },
        accounting_settings: {
          business_profile: 'general',
          balances_visible: true,
          enable_trial_balance: true,
          enable_balance_sheet: true,
          enable_income_statement: true,
          enable_bank_feed: true,
          enable_bimoneda_bs: true,
          hide_zero_accounts: false,
          trial_balance_columns: '6_niif',
          disabled_account_codes: [],
        },
        exchange_rate: {
          rate: 100.0,
          currency: 'VES',
          symbol: 'Bs',
          source: 'QA-BCV-SEED',
        },
        cash_sessions: [],
      },
    },
    { onConflict: 'id' }
  );
  if (tenantErr) throw new Error(`[QA Seed] tenants upsert failed: ${tenantErr.message}`);

  await ensureAuthUser(supabaseAdmin, QA_OWNER_EMAIL, ownerPassword, { is_qa_sandbox: true });
  await ensureAuthUser(supabaseAdmin, QA_INTRUDER_EMAIL, intruderPassword, { is_qa_sandbox: true });

  const { error: utErr } = await supabaseAdmin.from('user_tenants').upsert(
    { user_email: QA_OWNER_EMAIL, tenant_id: QA_TENANT_ID, role: 'owner' },
    { onConflict: 'user_email,tenant_id' }
  );
  if (utErr) throw new Error(`[QA Seed] user_tenants upsert failed: ${utErr.message}`);

  await supabaseAdmin.from('entities').upsert([
    {
      id: QA_CLIENT_CONTADO_ID,
      tenant_id: QA_TENANT_ID,
      type: 'customer',
      name: 'QA-AUTO-Cliente Contado',
      tax_id: 'V-11111111',
      phone: '+584120000001',
      status: 'active',
      metadata: { total_debt: 0 },
    },
    {
      id: QA_CLIENT_CREDITO_ID,
      tenant_id: QA_TENANT_ID,
      type: 'customer',
      name: 'QA-AUTO-Paciente Crédito',
      tax_id: 'V-22222222',
      phone: '+584140000002',
      status: 'active',
      metadata: { total_debt: 0 },
    },
    {
      id: QA_EMP_1_ID,
      tenant_id: QA_TENANT_ID,
      type: 'employee',
      name: 'QA-AUTO-Dra. Elena Vance',
      status: 'active',
      metadata: {
        specialty: 'Odontología',
        services: [{ id: 'qa-svc-1', name: 'QA-AUTO-Consulta Especializada', price: 40, durationMinutes: 60 }],
        working_hours: {
          monday: [{ start: '08:00', end: '18:00' }],
          tuesday: [{ start: '08:00', end: '18:00' }],
          wednesday: [{ start: '08:00', end: '18:00' }],
          thursday: [{ start: '08:00', end: '18:00' }],
          friday: [{ start: '08:00', end: '18:00' }],
          saturday: [{ start: '08:00', end: '18:00' }],
          sunday: [{ start: '08:00', end: '18:00' }],
        },
      },
    },
    {
      id: QA_EMP_2_ID,
      tenant_id: QA_TENANT_ID,
      type: 'employee',
      name: 'QA-AUTO-Dr. Carlos Maza',
      status: 'active',
      metadata: {
        specialty: 'Medicina General',
        working_hours: {
          monday: [{ start: '08:00', end: '18:00' }],
          tuesday: [{ start: '08:00', end: '18:00' }],
          wednesday: [{ start: '08:00', end: '18:00' }],
          thursday: [{ start: '08:00', end: '18:00' }],
          friday: [{ start: '08:00', end: '18:00' }],
          saturday: [{ start: '08:00', end: '18:00' }],
          sunday: [{ start: '08:00', end: '18:00' }],
        },
      },
    },
  ]);

  await supabaseAdmin.from('items').upsert([
    {
      id: QA_ITEM_PROD_ID,
      tenant_id: QA_TENANT_ID,
      type: 'product',
      sku: 'QA-AUTO-PROD-01',
      name: 'QA-AUTO-Resina Dental Kit',
      base_price: 50,
      cost: 20,
      stock: 20,
      is_active: true,
      metadata: { min_stock: 5, is_service: false },
    },
    {
      id: QA_ITEM_SERV_ID,
      tenant_id: QA_TENANT_ID,
      type: 'service',
      sku: 'QA-AUTO-SERV-01',
      name: 'QA-AUTO-Consulta Evaluación',
      base_price: 40,
      cost: 0,
      stock: null,
      is_active: true,
      metadata: { is_service: true, duration_minutes: 60 },
    },
  ]);

  await supabaseAdmin.from('documents').upsert({
    id: QA_OPENING_JE_DOC_ID,
    tenant_id: QA_TENANT_ID,
    entity_id: QA_CLIENT_CONTADO_ID,
    type: 'invoice',
    status: 'invoiced',
    document_number: 'JE-QA-APERTURA',
    subtotal_amount: 100,
    tax_amount: 0,
    total_amount: 100,
    metadata: {
      actual_type: 'journal_entry',
      notes: 'QA-AUTO Asiento Apertura Sandbox',
      payment_method: 'cash_usd',
      journal_lines: [
        { account_code: '1.1.01.01', account_name: 'Caja Principal (Efectivo USD)', debit: 100, credit: 0 },
        { account_code: '4.1.02', account_name: 'Ingresos por Servicios Profesionales, Clínicos y Estéticos', debit: 0, credit: 100 },
      ],
      timestamp: new Date().toISOString(),
    },
  });
}

export async function verifyProtectedTenantsUnchanged() {
  if (!fs.existsSync(SNAPSHOT_FILE)) return;
  const supabaseAdmin = getQASupabaseAdmin();
  const preSnapshot = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8'));
  const postSnapshot = await captureProtectedSnapshot(supabaseAdmin);
  assert.deepEqual(
    postSnapshot,
    preSnapshot,
    '[CRÍTICO] Se detectaron mutaciones en tenants reales protegidos durante E2E!'
  );
}
