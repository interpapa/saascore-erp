import { teardownQATenant, verifyProtectedTenantsUnchanged } from './helpers/seed_qa_tenant';

export default async function globalTeardown() {
  console.log('[Playwright GlobalTeardown] Verificando inmutabilidad de tenants reales y limpiando Sandbox...');
  try {
    await verifyProtectedTenantsUnchanged();
  } finally {
    await teardownQATenant({ purgeTenantAndAuth: true });
    console.log('[Playwright GlobalTeardown] Limpieza de Sandbox QA-AUTO completada.');
  }
}
