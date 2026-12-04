import { seedQATenant } from './helpers/seed_qa_tenant';

export default async function globalSetup() {
  console.log('[Playwright GlobalSetup] Inicializando Sandbox QA-AUTO en Supabase...');
  await seedQATenant();
  console.log('[Playwright GlobalSetup] Sandbox QA-AUTO listo.');
}
