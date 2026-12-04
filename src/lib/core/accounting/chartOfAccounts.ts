/**
 * Rendo - Plan Contable Jerárquico NIIF / IFRS (Localización Venezuela / LATAM)
 *
 * Estructura estándar adaptable por tipo de empresa:
 * 1. Activo (1.1 Corriente: Caja/Bancos/Divisas/Cripto, CxC, Inventarios NIC 2, Créditos Fiscales; 1.2 No Corriente: PPE, Intangibles)
 * 2. Pasivo (2.1 Corriente: Proveedores, Honorarios, Tributos/IVA/IGTF/Retenciones, Laboral LOTTT; 2.2 No Corriente)
 * 3. Patrimonio (3.1 Capital y Aportes, 3.2 Reservas y Resultados)
 * 4. Ingresos (4.1 Operacionales + Contracuentas; 4.2 Otros Ingresos y Diferencial Cambiario)
 * 5. Costos y Gastos (5.1 Costos Directos; 5.2 Gastos Operativos y Administrativos; 5.3 Gastos Financieros / Comisiones / IGTF Asumido)
 * 6. Cuentas de Cierre y Apertura (6.1 Pérdidas y Ganancias; 6.2 Puente de Apertura)
 */

import { AccountingBusinessProfile, TenantAccountingSettings } from '@/types/accounting';

export interface AccountNode {
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  level: number;
  parentCode?: string;
  isHeader?: boolean; // true: rubro agrupador consolidado, false: cuenta auxiliar imputable
  nature?: 'debit' | 'credit';
  description?: string;
  profiles?: AccountingBusinessProfile[]; // Omitir o ['general'] = común a todos los giros
}

export const DEFAULT_TENANT_ACCOUNTING_SETTINGS: TenantAccountingSettings = {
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
};

export const ACCOUNTING_PROFILE_LABELS: Record<AccountingBusinessProfile, { label: string; description: string }> = {
  general: { label: 'NIIF Completo (General)', description: 'Plan único completo con las 6 clases contables para cualquier negocio.' },
  clinica_salud: { label: 'Clínica / Consultorio Médico & Dental', description: 'Enfocado en servicios médicos, honorarios profesionales, insumos clínicos e historial de pacientes.' },
  estetica_belleza: { label: 'Estética, Uñas, Spa & Barbería', description: 'Simplificado para citas, servicios personales, comisiones de especialistas e insumos de cabina.' },
  comercio_retail: { label: 'Comercio, Tienda & Retail', description: 'Optimizado para inventarios NIC 2, compras, margen bruto AVCO, POS multicanal e IVA/IGTF.' },
  servicios_profesionales: { label: 'Servicios & Suscripciones SaaS', description: 'Orientado a prestación de servicios, membresías recurrentes, retenciones e ingresos diferidos.' },
  manufactura_industrial: { label: 'Manufactura, Producción & Taller (MRP)', description: 'Incluye materias primas, productos en proceso, productos terminados y mermas.' },
};

export const DEFAULT_CHART_OF_ACCOUNTS: AccountNode[] = [
  // =========================================================================
  // 1. ACTIVO
  // =========================================================================
  { code: '1', name: 'ACTIVO', type: 'asset', level: 1, isHeader: true, nature: 'debit' },
  { code: '1.1', name: 'Activo Corriente', type: 'asset', level: 2, parentCode: '1', isHeader: true, nature: 'debit' },

  // 1.1.01 Efectivo y Equivalentes
  { code: '1.1.01', name: 'Caja, Bancos y Equivalentes de Efectivo', type: 'asset', level: 3, parentCode: '1.1', isHeader: true, nature: 'debit' },
  { code: '1.1.01.01', name: 'Caja Principal (Efectivo USD)', type: 'asset', level: 4, parentCode: '1.1.01', isHeader: false, nature: 'debit', description: 'Efectivo físico en divisas USD en caja mostrador.' },
  { code: '1.1.01.02', name: 'Bancos Nacionales (Pago Móvil / Transferencias / POS)', type: 'asset', level: 4, parentCode: '1.1.01', isHeader: false, nature: 'debit', description: 'Cuentas bancarias en moneda local (Bs), Pago Móvil y punto de venta.' },
  { code: '1.1.01.03', name: 'Cuentas Bancarias y Digitales en Divisas (Zelle / USD)', type: 'asset', level: 4, parentCode: '1.1.01', isHeader: false, nature: 'debit', description: 'Cuentas USD, Zelle, ACH o bancos internacionales.' },
  { code: '1.1.01.04', name: 'Billeteras Digitales y Cripto (Binance / USDT)', type: 'asset', level: 4, parentCode: '1.1.01', isHeader: false, nature: 'debit', description: 'Saldos digitales en stablecoins y billeteras cripto.' },
  { code: '1.1.01.05', name: 'Caja Chica / Fondo Fijo Operativo', type: 'asset', level: 4, parentCode: '1.1.01', isHeader: false, nature: 'debit', description: 'Fondo fijo asignado para gastos menores inmediatos.' },
  { code: '1.1.01.06', name: 'Caja Efectivo Moneda Local (Bs)', type: 'asset', level: 4, parentCode: '1.1.01', isHeader: false, nature: 'debit', description: 'Efectivo físico en bolívares en gaveta de caja.' },
  { code: '1.1.01.07', name: 'Fondos en Tránsito (Lotes POS por Conciliar)', type: 'asset', level: 4, parentCode: '1.1.01', isHeader: false, nature: 'debit', description: 'Cierres de punto de venta pendientes de abono en cuenta bancaria.' },

  // 1.1.02 Cuentas y Documentos por Cobrar
  { code: '1.1.02', name: 'Cuentas y Documentos por Cobrar', type: 'asset', level: 3, parentCode: '1.1', isHeader: true, nature: 'debit' },
  { code: '1.1.02.01', name: 'Clientes Nacionales / Comerciales por Cobrar (AR)', type: 'asset', level: 4, parentCode: '1.1.02', isHeader: false, nature: 'debit', description: 'Facturas y ventas a crédito pendientes de cobro.' },
  { code: '1.1.02.02', name: 'Pacientes, Seguros y Convenios Médicos por Cobrar', type: 'asset', level: 4, parentCode: '1.1.02', isHeader: false, nature: 'debit', profiles: ['general', 'clinica_salud'], description: 'Cuentas por cobrar a aseguradoras o planes clínicos.' },
  { code: '1.1.02.03', name: 'Anticipos y Préstamos por Cobrar a Empleados', type: 'asset', level: 4, parentCode: '1.1.02', isHeader: false, nature: 'debit', description: 'Adelantos de sueldo y préstamos al personal.' },
  { code: '1.1.02.04', name: 'Cuentas por Cobrar Accionistas y Partes Relacionadas', type: 'asset', level: 4, parentCode: '1.1.02', isHeader: false, nature: 'debit', profiles: ['general', 'comercio_retail', 'servicios_profesionales', 'manufactura_industrial'] },
  { code: '1.1.02.09', name: '(-) Deterioro / Provisión Cuentas Incobrables (NIIF 9)', type: 'asset', level: 4, parentCode: '1.1.02', isHeader: false, nature: 'credit', description: 'Cuenta valuadora acreedora de pérdida crediticia esperada.' },

  // 1.1.03 Inventarios (NIC 2)
  { code: '1.1.03', name: 'Inventarios (NIC 2)', type: 'asset', level: 3, parentCode: '1.1', isHeader: true, nature: 'debit' },
  { code: '1.1.03.01', name: 'Inventario de Mercancías para la Venta', type: 'asset', level: 4, parentCode: '1.1.03', isHeader: false, nature: 'debit', profiles: ['general', 'comercio_retail', 'estetica_belleza', 'clinica_salud', 'manufactura_industrial'], description: 'Existencias comerciales listas para venta en POS o despacho.' },
  { code: '1.1.03.02', name: 'Inventario de Materias Primas e Insumos', type: 'asset', level: 4, parentCode: '1.1.03', isHeader: false, nature: 'debit', profiles: ['general', 'manufactura_industrial', 'estetica_belleza'], description: 'Materia prima e insumos para manufactura/recetas MRP.' },
  { code: '1.1.03.03', name: 'Inventario de Insumos Médicos y Materiales Clínicos', type: 'asset', level: 4, parentCode: '1.1.03', isHeader: false, nature: 'debit', profiles: ['general', 'clinica_salud'], description: 'Descartables, resinas, anestesia e insumos de consultorio.' },
  { code: '1.1.03.04', name: 'Productos en Proceso (MRP)', type: 'asset', level: 4, parentCode: '1.1.03', isHeader: false, nature: 'debit', profiles: ['general', 'manufactura_industrial'] },
  { code: '1.1.03.05', name: 'Productos Terminados (MRP)', type: 'asset', level: 4, parentCode: '1.1.03', isHeader: false, nature: 'debit', profiles: ['general', 'manufactura_industrial'] },
  { code: '1.1.03.06', name: 'Mercancía en Tránsito / Importaciones', type: 'asset', level: 4, parentCode: '1.1.03', isHeader: false, nature: 'debit', profiles: ['general', 'comercio_retail', 'manufactura_industrial'] },
  { code: '1.1.03.09', name: '(-) Provisión por Obsolescencia o Deterioro de Inventario', type: 'asset', level: 4, parentCode: '1.1.03', isHeader: false, nature: 'credit', profiles: ['general', 'comercio_retail', 'manufactura_industrial'] },

  // 1.1.04 Créditos Fiscales, Retenciones y Anticipos
  { code: '1.1.04', name: 'Créditos Fiscales, Retenciones y Pagos Anticipados', type: 'asset', level: 3, parentCode: '1.1', isHeader: true, nature: 'debit' },
  { code: '1.1.04.01', name: 'IVA Crédito Fiscal (Compras y Gastos)', type: 'asset', level: 4, parentCode: '1.1.04', isHeader: false, nature: 'debit', description: 'IVA soportado en facturas de proveedores nacionales.' },
  { code: '1.1.04.02', name: 'Retenciones de IVA por Compensar (75% / 100%)', type: 'asset', level: 4, parentCode: '1.1.04', isHeader: false, nature: 'debit', description: 'Comprobantes de retención IVA recibidos de Contribuyentes Especiales.' },
  { code: '1.1.04.03', name: 'Retenciones y Anticipos de ISLR por Compensar', type: 'asset', level: 4, parentCode: '1.1.04', isHeader: false, nature: 'debit', description: 'Retenciones de Impuesto Sobre la Renta aplicadas por clientes.' },
  { code: '1.1.04.04', name: 'Excedente de Crédito Fiscal IVA (Forma 30)', type: 'asset', level: 4, parentCode: '1.1.04', isHeader: false, nature: 'debit' },
  { code: '1.1.04.05', name: 'Anticipos Entregados a Proveedores', type: 'asset', level: 4, parentCode: '1.1.04', isHeader: false, nature: 'debit' },
  { code: '1.1.04.06', name: 'Gastos Pagados por Anticipado (Seguros / Alquileres / Licencias)', type: 'asset', level: 4, parentCode: '1.1.04', isHeader: false, nature: 'debit' },

  // 1.2 Activo No Corriente (NIC 16 / NIC 38)
  { code: '1.2', name: 'Activo No Corriente', type: 'asset', level: 2, parentCode: '1', isHeader: true, nature: 'debit' },
  { code: '1.2.01', name: 'Propiedad, Planta y Equipo (NIC 16)', type: 'asset', level: 3, parentCode: '1.2', isHeader: true, nature: 'debit' },
  { code: '1.2.01.01', name: 'Equipos Médicos, Odontológicos y Clínicos', type: 'asset', level: 4, parentCode: '1.2.01', isHeader: false, nature: 'debit', profiles: ['general', 'clinica_salud', 'estetica_belleza'] },
  { code: '1.2.01.02', name: 'Mobiliario, Enseres y Acondicionamiento', type: 'asset', level: 4, parentCode: '1.2.01', isHeader: false, nature: 'debit' },
  { code: '1.2.01.03', name: 'Equipos de Computación, Servidores y Puntos POS', type: 'asset', level: 4, parentCode: '1.2.01', isHeader: false, nature: 'debit' },
  { code: '1.2.01.04', name: 'Maquinaria, Herramientas e Instalaciones', type: 'asset', level: 4, parentCode: '1.2.01', isHeader: false, nature: 'debit', profiles: ['general', 'manufactura_industrial', 'comercio_retail'] },
  { code: '1.2.01.05', name: 'Vehículos y Equipo de Transporte', type: 'asset', level: 4, parentCode: '1.2.01', isHeader: false, nature: 'debit', profiles: ['general', 'comercio_retail', 'manufactura_industrial'] },
  { code: '1.2.01.06', name: 'Mejoras a Propiedades Arrendadas', type: 'asset', level: 4, parentCode: '1.2.01', isHeader: false, nature: 'debit' },
  { code: '1.2.01.09', name: '(-) Depreciación Acumulada Propiedad, Planta y Equipo', type: 'asset', level: 4, parentCode: '1.2.01', isHeader: false, nature: 'credit' },

  { code: '1.2.02', name: 'Activos Intangibles y Otros Activos No Corrientes', type: 'asset', level: 3, parentCode: '1.2', isHeader: true, nature: 'debit' },
  { code: '1.2.02.01', name: 'Software, Licencias y Marcas (NIC 38)', type: 'asset', level: 4, parentCode: '1.2.02', isHeader: false, nature: 'debit' },
  { code: '1.2.02.02', name: 'Depósitos Entregados en Garantía (Alquileres / Servicios)', type: 'asset', level: 4, parentCode: '1.2.02', isHeader: false, nature: 'debit' },
  { code: '1.2.02.09', name: '(-) Amortización Acumulada de Intangibles', type: 'asset', level: 4, parentCode: '1.2.02', isHeader: false, nature: 'credit' },

  // =========================================================================
  // 2. PASIVO
  // =========================================================================
  { code: '2', name: 'PASIVO', type: 'liability', level: 1, isHeader: true, nature: 'credit' },
  { code: '2.1', name: 'Pasivo Corriente', type: 'liability', level: 2, parentCode: '2', isHeader: true, nature: 'credit' },

  // 2.1.01 Cuentas por Pagar Comerciales
  { code: '2.1.01', name: 'Cuentas por Pagar Comerciales y Operativas', type: 'liability', level: 3, parentCode: '2.1', isHeader: true, nature: 'credit' },
  { code: '2.1.01.01', name: 'Proveedores Nacionales por Pagar (AP)', type: 'liability', level: 4, parentCode: '2.1.01', isHeader: false, nature: 'credit' },
  { code: '2.1.01.02', name: 'Honorarios Médicos, Odontológicos y Profesionales por Pagar', type: 'liability', level: 4, parentCode: '2.1.01', isHeader: false, nature: 'credit', profiles: ['general', 'clinica_salud', 'estetica_belleza', 'servicios_profesionales'] },
  { code: '2.1.01.03', name: 'Proveedores del Exterior por Pagar (USD)', type: 'liability', level: 4, parentCode: '2.1.01', isHeader: false, nature: 'credit', profiles: ['general', 'comercio_retail', 'manufactura_industrial'] },
  { code: '2.1.01.04', name: 'Acreedores Varios y Servicios Públicos por Pagar', type: 'liability', level: 4, parentCode: '2.1.01', isHeader: false, nature: 'credit' },
  { code: '2.1.01.05', name: 'Anticipos Recibidos de Clientes (Ingresos Diferidos NIIF 15)', type: 'liability', level: 4, parentCode: '2.1.01', isHeader: false, nature: 'credit' },

  // 2.1.02 Obligaciones Fiscales, Tributos y Retenciones
  { code: '2.1.02', name: 'Obligaciones Fiscales, Tributos y Retenciones por Enterar', type: 'liability', level: 3, parentCode: '2.1', isHeader: true, nature: 'credit' },
  { code: '2.1.02.01', name: 'Débito Fiscal IVA por Pagar', type: 'liability', level: 4, parentCode: '2.1.02', isHeader: false, nature: 'credit' },
  { code: '2.1.02.02', name: 'Impuestos, Tasas y Recargos Adicionales por Enterar', type: 'liability', level: 4, parentCode: '2.1.02', isHeader: false, nature: 'credit' },
  { code: '2.1.02.03', name: 'IGTF por Pagar (3% SENIAT)', type: 'liability', level: 4, parentCode: '2.1.02', isHeader: false, nature: 'credit' },
  { code: '2.1.02.04', name: 'Retenciones de IVA por Enterar (Agente de Retención)', type: 'liability', level: 4, parentCode: '2.1.02', isHeader: false, nature: 'credit' },
  { code: '2.1.02.05', name: 'Retenciones de ISLR por Enterar (Decreto 1808)', type: 'liability', level: 4, parentCode: '2.1.02', isHeader: false, nature: 'credit' },
  { code: '2.1.02.06', name: 'Impuesto Sobre la Renta (ISLR) por Pagar', type: 'liability', level: 4, parentCode: '2.1.02', isHeader: false, nature: 'credit' },
  { code: '2.1.02.07', name: 'Impuesto Municipal de Actividades Económicas por Pagar', type: 'liability', level: 4, parentCode: '2.1.02', isHeader: false, nature: 'credit' },

  // 2.1.03 Obligaciones Laborales y Nómina (LOTTT)
  { code: '2.1.03', name: 'Obligaciones Laborales y Nómina por Pagar (LOTTT)', type: 'liability', level: 3, parentCode: '2.1', isHeader: true, nature: 'credit' },
  { code: '2.1.03.01', name: 'Sueldos, Salarios y Comisiones por Pagar', type: 'liability', level: 4, parentCode: '2.1.03', isHeader: false, nature: 'credit' },
  { code: '2.1.03.02', name: 'Aportes y Retenciones Parafiscales por Pagar (IVSS / FAOV / INCES / RPE)', type: 'liability', level: 4, parentCode: '2.1.03', isHeader: false, nature: 'credit' },
  { code: '2.1.03.03', name: 'Provisión de Vacaciones y Bono Vacacional por Pagar', type: 'liability', level: 4, parentCode: '2.1.03', isHeader: false, nature: 'credit' },
  { code: '2.1.03.04', name: 'Provisión de Utilidades / Aguinaldos por Pagar', type: 'liability', level: 4, parentCode: '2.1.03', isHeader: false, nature: 'credit' },
  { code: '2.1.03.05', name: 'Garantía de Prestaciones Sociales por Pagar (LOTTT)', type: 'liability', level: 4, parentCode: '2.1.03', isHeader: false, nature: 'credit' },

  // 2.1.04 Obligaciones Financieras Corto Plazo
  { code: '2.1.04', name: 'Obligaciones Financieras a Corto Plazo', type: 'liability', level: 3, parentCode: '2.1', isHeader: true, nature: 'credit' },
  { code: '2.1.04.01', name: 'Préstamos Bancarios y Líneas de Crédito CP', type: 'liability', level: 4, parentCode: '2.1.04', isHeader: false, nature: 'credit' },

  // 2.2 Pasivo No Corriente
  { code: '2.2', name: 'Pasivo No Corriente', type: 'liability', level: 2, parentCode: '2', isHeader: true, nature: 'credit' },
  { code: '2.2.01', name: 'Préstamos y Financiamientos a Largo Plazo', type: 'liability', level: 3, parentCode: '2.2', isHeader: false, nature: 'credit' },
  { code: '2.2.02', name: 'Cuentas por Pagar a Accionistas y Directores LP', type: 'liability', level: 3, parentCode: '2.2', isHeader: false, nature: 'credit' },

  // =========================================================================
  // 3. PATRIMONIO (3.1 y 3.2 ahora son rubros padre consolidados)
  // =========================================================================
  { code: '3', name: 'PATRIMONIO', type: 'equity', level: 1, isHeader: true, nature: 'credit' },
  { code: '3.1', name: 'Capital Social y Aportes', type: 'equity', level: 2, parentCode: '3', isHeader: true, nature: 'credit' },
  { code: '3.1.01', name: 'Capital Social Suscrito y Pagado', type: 'equity', level: 3, parentCode: '3.1', isHeader: false, nature: 'credit' },
  { code: '3.1.02', name: 'Aportes de Socios por Capitalizar', type: 'equity', level: 3, parentCode: '3.1', isHeader: false, nature: 'credit' },
  { code: '3.2', name: 'Reservas y Resultados', type: 'equity', level: 2, parentCode: '3', isHeader: true, nature: 'credit' },
  { code: '3.2.01', name: 'Reserva Legal (Art. 262 Código de Comercio)', type: 'equity', level: 3, parentCode: '3.2', isHeader: false, nature: 'credit' },
  { code: '3.2.02', name: 'Resultado del Ejercicio Actual (Utilidad o Pérdida)', type: 'equity', level: 3, parentCode: '3.2', isHeader: false, nature: 'credit' },
  { code: '3.2.03', name: '(-) Dividendos Decretados por Distribuir', type: 'equity', level: 3, parentCode: '3.2', isHeader: false, nature: 'debit' },
  { code: '3.2.04', name: 'Resultados Acumulados de Ejercicios Anteriores', type: 'equity', level: 3, parentCode: '3.2', isHeader: false, nature: 'credit' },

  // =========================================================================
  // 4. INGRESOS
  // =========================================================================
  { code: '4', name: 'INGRESOS', type: 'revenue', level: 1, isHeader: true, nature: 'credit' },
  { code: '4.1', name: 'Ingresos Operacionales', type: 'revenue', level: 2, parentCode: '4', isHeader: true, nature: 'credit' },
  { code: '4.1.01', name: 'Ventas de Productos y Mercancías', type: 'revenue', level: 3, parentCode: '4.1', isHeader: false, nature: 'credit' },
  { code: '4.1.02', name: 'Ingresos por Servicios Profesionales, Clínicos y Estéticos', type: 'revenue', level: 3, parentCode: '4.1', isHeader: false, nature: 'credit' },
  { code: '4.1.03', name: 'Ingresos por Suscripciones, Planes y Membresías', type: 'revenue', level: 3, parentCode: '4.1', isHeader: false, nature: 'credit' },
  { code: '4.1.04', name: 'Ingresos por Alquiler de Espacios / Turnos', type: 'revenue', level: 3, parentCode: '4.1', isHeader: false, nature: 'credit' },
  { code: '4.1.09', name: '(-) Devoluciones, Rebajas y Descuentos en Ventas', type: 'revenue', level: 3, parentCode: '4.1', isHeader: false, nature: 'debit', description: 'Contracuenta de ingresos operacionales (naturaleza deudora).' },

  { code: '4.2', name: 'Otros Ingresos y Financieros', type: 'revenue', level: 2, parentCode: '4', isHeader: true, nature: 'credit' },
  { code: '4.2.01', name: 'Ingresos por Diferencial Cambiario (NIC 21) / Otros Ingresos', type: 'revenue', level: 3, parentCode: '4.2', isHeader: false, nature: 'credit' },
  { code: '4.2.02', name: 'Sobrantes de Caja POS', type: 'revenue', level: 3, parentCode: '4.2', isHeader: false, nature: 'credit' },
  { code: '4.2.03', name: 'Intereses e Ingresos Financieros Ganados', type: 'revenue', level: 3, parentCode: '4.2', isHeader: false, nature: 'credit' },

  // =========================================================================
  // 5. COSTOS Y GASTOS (5.1 consolidado como header)
  // =========================================================================
  { code: '5', name: 'COSTOS Y GASTOS', type: 'expense', level: 1, isHeader: true, nature: 'debit' },

  // 5.1 Costos Directos de Ventas y Servicios
  { code: '5.1', name: 'Costo de Ventas y Servicios', type: 'expense', level: 2, parentCode: '5', isHeader: true, nature: 'debit' },
  { code: '5.1.01', name: 'Costo de Ventas de Mercancías (Kardex AVCO)', type: 'expense', level: 3, parentCode: '5.1', isHeader: false, nature: 'debit' },
  { code: '5.1.02', name: 'Costo de Insumos Clínicos y Servicios Prestados', type: 'expense', level: 3, parentCode: '5.1', isHeader: false, nature: 'debit', profiles: ['general', 'clinica_salud', 'estetica_belleza'] },
  { code: '5.1.03', name: 'Fletes, Aduanas y Costos Directos de Compra', type: 'expense', level: 3, parentCode: '5.1', isHeader: false, nature: 'debit', profiles: ['general', 'comercio_retail', 'manufactura_industrial'] },
  { code: '5.1.04', name: 'Mermas, Pérdidas y Ajustes de Inventario', type: 'expense', level: 3, parentCode: '5.1', isHeader: false, nature: 'debit' },

  // 5.2 Gastos Operativos y Administrativos
  { code: '5.2', name: 'Gastos Operativos y Administrativos', type: 'expense', level: 2, parentCode: '5', isHeader: true, nature: 'debit' },
  { code: '5.2.01', name: 'Sueldos, Salarios y Nómina Base', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.02', name: 'Pérdida por Diferencia en Cambio (NIC 21)', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.03', name: 'Honorarios Médicos, Odontológicos y Profesionales', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.04', name: 'Cestaticket, Bonificaciones y Comisiones de Ventas', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.05', name: 'Aportes Patronales y Prestaciones Sociales (IVSS / FAOV / LOTTT)', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.06', name: 'Alquiler de Local, Consultorio y Condominio', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.07', name: 'Servicios Públicos (Electricidad, Agua, Internet, Telefonía)', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.08', name: 'Mantenimiento, Reparaciones, Bioseguridad y Aseo', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.09', name: 'Papelería, Suministros de Oficina y Gastos Menores', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.10', name: 'Publicidad, Marketing Digital y Pauta', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.11', name: 'Seguros, Suscripciones SaaS y Vigilancia', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.12', name: 'Tributos Municipales, Tasas y Permisología', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },
  { code: '5.2.13', name: 'Gasto de Depreciación y Amortización del Período', type: 'expense', level: 3, parentCode: '5.2', isHeader: false, nature: 'debit' },

  // 5.3 Gastos Financieros y Otros Egresos
  { code: '5.3', name: 'Gastos Financieros y Otros Egresos', type: 'expense', level: 2, parentCode: '5', isHeader: true, nature: 'debit' },
  { code: '5.3.01', name: 'Comisiones Bancarias y de Puntos de Venta (POS)', type: 'expense', level: 3, parentCode: '5.3', isHeader: false, nature: 'debit' },
  { code: '5.3.02', name: 'IGTF Asumido y Gastos Tributarios No Deducibles', type: 'expense', level: 3, parentCode: '5.3', isHeader: false, nature: 'debit' },
  { code: '5.3.03', name: 'Intereses Bancarios y Costos de Financiamiento', type: 'expense', level: 3, parentCode: '5.3', isHeader: false, nature: 'debit' },
  { code: '5.3.04', name: 'Faltantes de Caja POS y Pérdidas Operativas', type: 'expense', level: 3, parentCode: '5.3', isHeader: false, nature: 'debit' },

  // =========================================================================
  // 6. CUENTAS DE CIERRE Y APERTURA
  // =========================================================================
  { code: '6', name: 'CUENTAS DE CIERRE Y ORDEN', type: 'equity', level: 1, isHeader: true, nature: 'credit' },
  { code: '6.1', name: 'Pérdidas y Ganancias (Resumen del Ejercicio)', type: 'equity', level: 2, parentCode: '6', isHeader: false, nature: 'credit', description: 'Cuenta transitoria de cierre anual que consolida clases 4 y 5 hacia 3.2.02.' },
  { code: '6.2', name: 'Saldos Iniciales y Migración de Apertura', type: 'equity', level: 2, parentCode: '6', isHeader: false, nature: 'credit', description: 'Contrapartida puente para carga de inventario y saldos iniciales.' },
];

export function findAccountNode(code: string): AccountNode | undefined {
  return DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === code);
}

/**
 * Traduce códigos históricos de rubros que ahora son headers consolidados a sus auxiliares vigentes.
 */
export function normalizeLegacyAccountCode(code: string): string {
  if (code === '5.1') return '5.1.01';
  if (code === '3.1') return '3.1.01';
  if (code === '3.2') return '3.2.04';
  return code;
}

/**
 * Indica si un nodo contable aplica al perfil operativo configurado de la empresa.
 */
export function isAccountApplicableForProfile(
  node: AccountNode,
  profile: AccountingBusinessProfile = 'general',
  disabledCodes: string[] = []
): boolean {
  if (disabledCodes.includes(node.code)) return false;
  if (profile === 'general' || !node.profiles || node.profiles.length === 0) return true;
  return node.profiles.includes(profile);
}
