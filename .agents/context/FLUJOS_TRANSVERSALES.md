# 🔄 Flujos de Datos Transversales (Interoperabilidad de Punta a Punta)

> **Propósito:** Trazar cómo los datos viajan de un módulo a otro para evitar que los módulos funcionen como silos aislados.

---

## 1. Flujo Salud: Cita ➔ Consulta Médica ➔ Caja POS ➔ Contabilidad

```mermaid
sequenceDiagram
    participant Paciente as Paciente / CRM
    participant Agenda as /calendario (Citas)
    participant Clinica as /clinica o /odontologia
    participant POS as /caja (POS)
    participant Contab as /contabilidad (NIIF)

    Paciente->>Agenda: Agenda Cita (Fecha, Doctor, Servicio)
    Agenda->>Clinica: Paciente en Sala de Espera
    Clinica->>Clinica: Atención Médica (SOAP, Triaje, Procedimientos)
    Clinica->>POS: dispatchClinicalOrderToPOSAction (Orden de Cobro)
    POS->>POS: Cobro Multimétodo ($ Efectivo + Pago Móvil)
    POS->>Contab: Asiento Contable Automático (Doble Partida NIIF)
```

1. **Agendamiento:** Se crea el turno en `appointments` vinculado al `client_id` (en `entities`).
2. **Atención Médica:** El médico registra la consulta en `saveClinicalEncounterAction` (o `dental.ts` / `ginecologia.ts`). Se actualizan los antecedentes y el expediente de la especialidad.
3. **Despacho a Caja:** La orden se envía a Caja POS (`dispatchClinicalOrderToPOSAction`), precargando el ticket con el paciente y los honorarios/servicios correspondientes.
4. **Checkout en Mostrador:** El cajero cobra en efectivo, divisas o pago electrónico. Si el inventario incluye insumos médicos, se descuentan atómicamente con `decrement_item_stock`.
5. **Impacto Contable:** Se registra un documento de venta en `documents` y se asienta automáticamente en `journal_entries` afectando Caja/Bancos e Ingresos.

---

## 2. Flujo Cadena de Suministro: Compras ➔ Almacén ➔ Kardex ➔ Contabilidad

1. **Órdenes de Compra (`/compras`):** Registro de requerimiento a proveedores en `documents` (`type: 'purchase_order'`).
2. **Recepción de Mercancía:** Al recibir los productos, se valida la coincidencia con la factura del proveedor (3-Way Match).
3. **Ingreso a Kardex (`/inventario`):** Se llama a `adjustItemStockAction` para sumar las unidades al stock real con su costo unitario exacto.
4. **Asiento de Compra:** Se debita la cuenta `1.1.04 (Inventario de Mercancías)` y se acredita `1.1.01.02 (Bancos)` o `2.1.01 (Cuentas por Pagar Proveedores)`.

---

## 3. Flujo CRM & Saldos por Cobrar (Ventas a Crédito y Citas Pendientes)

1. En `/caja` (pago a Crédito) o en `/calendario` (`Dejar Pago Pendiente` sobre una cita con precio y cliente vinculado), el saldo deudor se suma de forma atómica e idempotente (`debt_synced_amount`) a `entities.metadata.total_debt`.
2. Cuando la cita o deuda se cobra (`Marcar como Pagado` en `/calendario`, abono en `ClientDrawer`, o liquidación en `/caja`), `total_debt` se descuenta en tiempo real y se propaga vía Supabase Realtime + `BroadcastChannel('rendo_entities_sync')`.
3. En `/clientes`, el cliente muestra su semáforo de deuda y el botón para registrar abonos parciales, balanceando la cuenta `1.1.02.01 (Cuentas por Cobrar)`.

---

## 4. Flujo Distribuidora & Facturación Digital (Providencia SNAT/2026/00093)

```mermaid
sequenceDiagram
    actor Vendedor as Preventista en Ruta
    participant ERP as Rendo ERP
    participant Almacen as Almacén (Despacho)
    actor Cliente as Cliente Mayorista (Contribuyente Especial)
    participant NIIF as Contabilidad NIIF

    Vendedor->>ERP: Carga Pedido (Cotización `type: quote`)
    ERP->>Almacen: Genera Nota de Entrega (`convertQuoteToDeliveryAndInvoiceAction`)
    Almacen->>Almacen: Picking de Mercancía & Descuento de Kardex
    Almacen->>Cliente: Camión despacha con Nota de Entrega impresa
    Cliente->>ERP: Conformidad de recepción en destino
    ERP->>ERP: Generación de Factura Digital Providencia 00093 con Hash SHA-256 y QR
    ERP->>Cliente: Envío automático de Factura Digital en PDF vía WhatsApp / Email
    Cliente->>ERP: Pago bancario + Comprobante de Retención IVA 75% (`recordFiscalRetentionVoucherAction`)
    ERP->>NIIF: Asiento automático de compensación (Anticipo IVA 1.1.03.01 vs Cuentas por Cobrar 1.1.02.01)
```

1. **Preventa / Cotización:** El vendedor en calle toma el pedido desde la app móvil de Rendo con listas de precio mayoristas.
2. **Despacho Logístico:** Se emite la Nota de Entrega (`type: work_order`, `actual_type: delivery_order`) que ampara la movilización de la carga.
3. **Facturación Digital Telemática:** Una vez entregado el pedido, se timbra la Factura Digital cumpliendo con el Artículo 8 de la Providencia 00093 (estampado con segundos `HH:MM:SS`, bimoneda BCV, domicilio fiscal del comprador y hash SHA-256).
4. **Cruce de Retenciones Fiscales:** Si el cliente mayorista retiene el 75% o 100% de IVA, se registra el comprobante fiscal, deduciéndolo del saldo por cobrar y cargándolo a la cuenta de activo `1.1.03.01 (Anticipo de IVA por Compensar)`.

---

## 5. Gobernanza Central de Activación Fiscal & Blindaje Anti-Manipulación

1. **Jerarquía Exclusiva:** Los parámetros fiscales (`taxes_enabled`, `region`, `tax_rate`, `enable_igtf`, `igtf_rate`) son de **solo lectura** para los usuarios del tenant en `/configuracion`.
2. **Control Centralizado en Rendo Hub (`/admin/tenant/[id]`):** Únicamente el Superadministrador de la plataforma puede activar el régimen formal o alterar las tasas impositivas.
3. **Blindaje en Servidor (`updateTenantSettings`):** Cualquier solicitud proveniente de un actor no-superadmin que intente enviar `fiscal_settings` o `tax_rate` es neutralizada en el backend, restaurando los valores originales de la base de datos.
4. **Impacto en Contabilidad NIIF:**
   - Si `taxes_enabled = false`: El sistema opera en "Solo Gestión Interna" (0% IVA). La cuenta `2.1.02.01 (Débito Fiscal por Pagar)` se mantiene en 0.
   - Si `taxes_enabled = true`: El sistema opera como "Contribuyente Formal". Cada venta desglosa IVA/IGTF, timbra el documento con hash SHA-256 y alimenta el Libro de Ventas Fiscal para la declaración de la Forma 30.

---

## 6. Flujo Ecosistema Integrado: POS (IGTF Mixto / Abonos / Extornos) ➔ Compras AVCO ➔ BI Server-Side

1. **Caja POS (`checkout.ts` + `taxEngine.ts`):**
   - Calcula IVA e IGTF (3%) **proporcional únicamente sobre el tramo pagado en divisas** cuando el pago es `mixed`, sincronizado entre cliente POS y servidor.
   - Si `is_debt_payment = true`, el abono reduce `1.1.02.01 (CxC)` sin inflar ventas (`4.1.01`) ni ingresos de Estadísticas.
   - Si `voidSaleAction` extorna una venta, revierte stock, restaura deuda de cliente (`1.1.02.01`), reabre citas vinculadas y reversa COGS (`1.1.03.01` vs `5.1.01`) y honorarios profesionales (`2.1.01.02` vs `5.2.03`).
2. **Compras, Inventario & MRP (`documents.ts`, `items.ts`, `production.ts`, `dental.ts`):**
   - `receivePurchaseOrderAction` y `adjustItemStockAction` recalculan costo promedio ponderado mediante `calculateAVCO({ currentStock, currentCost, newPurchasedQuantity, newPurchasedUnitCost })` (`src/lib/core/inventory/avcoEngine.ts`).
   - Las órdenes pagadas antes de recibirse debitan `1.1.04.05 (Anticipos a Proveedores)` y se compensan al recepcionar en almacén, manteniendo trazabilidad en `getInventoryKardexAction`.
   - `produceBatchAction` y `saveDentalEvolutionAction` aplican AVCO/Kardex y asientos NIC 2 (`1.1.03.05`/`5.1.03` y `5.1.02`/`1.1.03.03`).
3. **Analítica BI (`/estadisticas` via `src/app/actions/analytics.ts`):**
   - `getAnalyticsDashboardAction` ejecuta consultas paginadas en servidor con cortes horarios `America/Caracas`, excluye pseudo-documentos (`journal_entry`, `whatsapp_log`, `payroll_slip`, `petty_cash_expense`, `is_debt_payment`), convierte montos `VES -> USD`, calcula COGS histórico sobre `unit_cost` congelado y enlaza `getAccountingWorkspaceAction` para mostrar la utilidad neta NIIF exacta del período.

---

## 7. Flujo Clínico Unificado: Reservas ➔ Agenda ➔ Expediente 4 Tabs ➔ Escriba IA ➔ Caja POS

1. **Deduplicación e Identidad Única (`patientIdentity.ts` + `booking.ts` + `entities.ts`):**
   - `processBookingAction` y `createEntityAction` normalizan Cédula (`normalizeTaxId`), últimos 10 dígitos de teléfono (`normalizePhoneLast10`) y nombre sin tildes (`normalizePersonName`) para vincular el mismo `entity_id` y evitar fichas duplicadas. `mergeDuplicateEntitiesAction` permite unificar fichas repetidas reasignando citas, documentos, evoluciones y adjuntos.
1. **Sala de Espera ➔ Confirmación ➔ Expediente de 4 Tabs (`/clinica`, `/ginecologia` y `/cardiologia`):**
   - Las citas del día (hora local `America/Caracas`) enlazan por `appt.client_id` o abren `PatientLinkConfirmModal`. Al cambiar de paciente se limpian estrictamente borradores SOAP, vitales y servicios en curso.
   - El expediente unificado presenta 4 pestañas (`UnifiedTimelineTab` con filtros de fecha/especialidad/búsqueda, `Ficha Permanente`, `PatientMediaGalleryTab` organizada por fecha/categoría, y `Órdenes Kanban y Cobros`).
3. **Torre de Control Policlínica (`/clinica`) y Gobernanza Médico-Procedimiento:**
   - Para `owner` y `manager`, `/clinica` abre la Torre de Control consolidada (`getMedicalControlTowerAction`) con KPIs por especialidad/médico, matriz de permisos (`doctor_config.allowed_procedure_codes`, precios personalizados y `patient_scope`: `'all' | 'assigned_only'`), asignación de médico de cabecera (`assignPatientPrimaryDoctorAction`) y acceso al `Consultorio Ambulatorio`.
   - `saveClinicalEncounterAction` congela `specialtySnapshot` en cada encuentro y actualiza trazabilidad (`primary_doctor_id`, `last_attended_doctor_id`, `last_attended_specialty`).
4. **Escribas Clínicos IA (`/api/ai/gineco-scribe` y `/api/ai/cardio-scribe`) ➔ Caja POS ➔ Impresión Carta:**
   - En `/ginecologia` y `/cardiologia` (con módulo `ai_scribe`), los escribas de voz graban audio efímero, lo estructuran en JSON validado por Zod (`GinecoScribeOutputSchema` / `CardioScribeOutputSchema`) y sugieren procedimientos del catálogo filtrado por médico para enviar órdenes (`ORD-GIN-*`, `QX-*`, `ORD-CAR-*`) a Caja POS, marcando la cita como `completed` e imprimiendo récipes/informes en formato Carta mediante `printElementAsLetter` sin alterar el ticket térmico `80mm` (`ReceiptModal`).
