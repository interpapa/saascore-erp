/**
 * Rendo ERP / SaaSCore - Test Runner Maestro por Módulos
 * Ejecuta todas las suites de prueba unitarias e integrales del sistema.
 */

import { runSeguridadTests } from './01_seguridad.test';
import { runCatalogoTests } from './02_catalogo.test';
import { runClientesTests } from './03_clientes.test';
import { runCitasTests } from './04_citas.test';
import { runCajaTests } from './05_caja.test';
import { runContabilidadTests } from './06_contabilidad.test';
import { runEquipoTests } from './07_equipo.test';
import { runOdontologiaKanbanTests } from './08_odontologia_kanban.test';
import { runQASchemaResilienceTests } from './09_qa_schema_resilience.test';
import { runEnterpriseEnhancementsTests } from './10_enterprise_enhancements.test';
import { runDualModeWorkflowsTests } from './11_dual_mode_workflows.test';
import { runRendoSaludTests } from './12_rendo_salud.test';
import { runGinecologiaObstetriciaTests } from './13_ginecologia_obstetricia.test';
import { runSuscripcionesYProduccionTests } from './14_suscripciones_y_produccion.test';
import { runSyntheticQAFullSuite } from './synthetic_full_qa';
import { runConcurrencyAndIdempotencyTests } from './concurrency_race_qa';
import { runFuzzingHostileDataTests } from './fuzzing_data_qa';
import { runFacturacionDigitalSENIAT2026Tests } from './18_facturacion_digital_seniat2026.test';
import { runAPMTelemetriaSRETests } from './19_apm_telemetria_sre.test';
import { runIntegracionContabilidadRealTests } from './20_integracion_y_contabilidad_real.test';
import { runCardiologiaHimegoTests } from './21_cardiologia_himego.test';

async function main() {
  console.log('====================================================');
  console.log('       RENDO ERP - MASTER SUITE DE PRUEBAS          ');
  console.log('====================================================');
  const startTime = Date.now();

  const suites = [
    { name: '01. Seguridad & Aislamiento Tenant', fn: runSeguridadTests },
    { name: '02. Catálogo & Inventario', fn: runCatalogoTests },
    { name: '03. Clientes & Directorio CRM', fn: runClientesTests },
    { name: '04. Citas & Agenda de Turnos', fn: runCitasTests },
    { name: '05. Caja POS & Arqueo', fn: runCajaTests },
    { name: '06. Contabilidad NIIF & Partida Doble', fn: runContabilidadTests },
    { name: '07. Personal & Nómina', fn: runEquipoTests },
    { name: '08. Odontología Especializada & Kanban', fn: runOdontologiaKanbanTests },
    { name: '09. QA de Esquema & Resiliencia de Columnas', fn: runQASchemaResilienceTests },
    { name: '10. Mejoras de Grado Enterprise (ESC/POS & Worker Queue)', fn: runEnterpriseEnhancementsTests },
    { name: '11. Paradigma Dual & Flujos Operativos UX', fn: runDualModeWorkflowsTests },
    { name: '12. Clínica Médica Multi-Especialidad (Rendo Salud)', fn: runRendoSaludTests },
    { name: '13. Ginecología & Obstetricia (Módulo Dedicado)', fn: runGinecologiaObstetriciaTests },
    { name: '14. Suscripciones & Producción MRP', fn: runSuscripcionesYProduccionTests },
    { name: '15. QA Sintético Extenso de Interconexión Total', fn: runSyntheticQAFullSuite },
    { name: '16. Concurrencia, Carrera e Idempotencia en Ráfaga', fn: runConcurrencyAndIdempotencyTests },
    { name: '17. Fuzzing Hostil & Resiliencia de Datos Extremos', fn: runFuzzingHostileDataTests },
    { name: '18. Facturación Digital SENIAT Providencia SNAT/2026/00093', fn: runFacturacionDigitalSENIAT2026Tests },
    { name: '19. APM Telemetría, Latencia & Confiabilidad SRE', fn: runAPMTelemetriaSRETests },
    { name: '20. Integración Real Zero-Trust, PUC NIIF & Contabilidad', fn: runIntegracionContabilidadRealTests },
    { name: '21. Cardiología Dedicada (Himego, CDSS & Matriz Médica)', fn: runCardiologiaHimegoTests },
  ];

  let passed = 0;
  let failed = 0;

  for (const suite of suites) {
    try {
      await suite.fn();
      passed++;
    } catch (error) {
      console.error(`\n❌ FALLÓ LA SUITE: ${suite.name}`);
      console.error(error);
      failed++;
    }
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log('\n====================================================');
  console.log(` RESUMEN FINAL: ${passed} pasadas, ${failed} fallidas (${duration}s)`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('✨ TODAS LAS SUITES DE PRUEBA PASARON EXITOSAMENTE ✨\n');
  }
}

main().catch(err => {
  console.error('Error fatal en el runner:', err);
  process.exit(1);
});
