# 🗄️ Esquema Maestro de Base de Datos (PostgreSQL / Supabase)

> **Propósito:** Especificación canónica de las tablas, columnas, restricciones de integridad y campos flexibles (`metadata`) de Rendo ERP.  
> **REGLA DE ORO:** Base de datos compartida entre Producción (`main`) y Desarrollo (`dev`). Todo cambio DEBE ser **aditivo** (`CREATE TABLE`, `ADD COLUMN`). Terminantemente prohibido ejecutar `DROP COLUMN` o `RENAME COLUMN`.

---

## 1. Tablas Maestras del Núcleo Multi-Tenant

### 1. `tenants` (Empresas / Clínicas / Comercios)
* **`id`** `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
* **`name`** `TEXT NOT NULL`: Nombre comercial de la empresa.
* **`tax_id`** `TEXT`: Cédula jurídica, RIF o NIT.
* **`currency`** `TEXT DEFAULT 'USD'`: Moneda contable principal.
* **`symbol`** `TEXT DEFAULT '$'`: Símbolo de moneda.
* **`country_code`** `TEXT DEFAULT 'VE'`: Código de país ISO.
* **`is_active`** `BOOLEAN DEFAULT TRUE`: Estado de suscripción.
* **`active_modules`** `JSONB DEFAULT '[]'::jsonb`: Array de slugs de módulos habilitados (ej: `["caja", "inventario", "clinica"]`).
* **`metadata`** `JSONB DEFAULT '{}'::jsonb`:
  - `phone`, `address`, `logo_url`: Datos de contacto y branding.
  - `printer_paper_width`: Ancho de ticket POS (`"80mm"` o `"58mm"`).
  - `mobile_dock_modules`: Array de slugs (hasta 3) anclados al dock móvil inferior.
  - `fiscal_settings` / `tax_config`: `{ taxes_enabled: boolean, region: string, tax_rate: number, enable_igtf: boolean, igtf_rate: number }`.
  - `accounting_settings`: `{ business_profile: AccountingBusinessProfile, balances_visible: boolean, enable_trial_balance: boolean, enable_balance_sheet: boolean, enable_income_statement: boolean, enable_bank_feed: boolean, enable_bimoneda_bs: boolean, hide_zero_accounts: boolean, trial_balance_columns: '4_classic' | '6_niif', disabled_account_codes: string[] }` (adaptabilidad contable y toggle de balances por empresa).
  - `tax_rate`: Número (tasa de impuesto general si está habilitada).
  - `owner_email`: Correo canónico del propietario principal de la empresa.
* **`created_at`**, **`updated_at`** `TIMESTAMPTZ`

### 2. `user_tenants` (Membresía & RBAC)
* **`id`** `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
* **`user_email`** `TEXT NOT NULL`
* **`tenant_id`** `UUID REFERENCES tenants(id) ON DELETE CASCADE`
* **`role`** `TEXT DEFAULT 'staff'`: `'owner' | 'manager' | 'seller' | 'technician' | 'superadmin'`
* **`created_at`** `TIMESTAMPTZ`
* **Restricción:** `UNIQUE(user_email, tenant_id)`

---

## 2. Entidades & Catálogo Comercial

### 3. `entities` (Clientes / Pacientes / Proveedores / Empleados)
* **`id`** `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
* **`tenant_id`** `UUID REFERENCES tenants(id) ON DELETE CASCADE`
* **`type`** `TEXT NOT NULL CHECK (type IN ('customer', 'supplier', 'employee', 'lead', 'branch'))`
* **`name`** `TEXT NOT NULL`: Nombre y apellido o razón social.
* **`email`**, **`phone`**, **`tax_id`**, **`address`** `TEXT`
* **`status`** `TEXT DEFAULT 'active'`
* **`deleted_at`** `TIMESTAMPTZ DEFAULT NULL` (Borrado suave / Soft Delete)
* **`metadata`** `JSONB DEFAULT '{}'::jsonb`:
  - *Paciente Médico / Odontológico / Cardiológico / Ginecológico:*
    - `medical_profile`: `{ bloodType, allergies, chronicConditions, emergencyContact, surgicalHistory, primary_doctor_id?, primary_doctor_name?, last_attended_doctor_id?, last_attended_doctor_name?, last_attended_specialty?, last_attended_at? }`
    - `clinical_encounters`: Array cronológico de consultas (`ClinicalEncounterRecord[]`) con `specialtyId`, `specialtySnapshot`, signos vitales, SOAP, CIE-10 y prescripciones.
    - `cardio_profile`, `cardio_encounters`, `cardio_studies`: Expediente dedicado cardiovascular/vascular Himego (`Antecedentes F/P`, `Factores CV`, `Dispositivos`, consultas hemodinámicas `PAM/IMC/SC/PTI`, estudios `ECG`, `Ecocardiograma`, `Eco-Doppler Vascular/MMII/Carotídeo`, `Holter/MAPA`, `Pre-Op`, `Prueba de Esfuerzo`, `Lab`).
    - `specialties_state`: Objeto indexado por `specialtyId` con datos avanzados (odontograma FDI, gestograma obstétrico, etc.).
    - `client_records`: Notas rápidas, archivos adjuntos y documentos emitidos.
  - *Profesional / Médico (`type: 'employee'`):*
    - `doctor_config`: `{ specialties?: string[], allowed_procedure_codes?: string[], custom_procedure_prices?: Record<string, number>, patient_scope?: 'all' | 'assigned_only', commission_rate?: number }` (gobernado desde Torre de Control `/clinica`).
  - *Financiero / CRM:*
    - `debt_balance`: Saldo deudor acumulado en USD.
    - `payment_terms_days`: Días de crédito concedidos.
* **`created_at`**, **`updated_at`** `TIMESTAMPTZ`

### 4. `items` (Productos de Inventario / Servicios / Procedimientos)
* **`id`** `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
* **`tenant_id`** `UUID REFERENCES tenants(id) ON DELETE CASCADE`
* **`type`** `TEXT NOT NULL CHECK (type IN ('product', 'service', 'subscription'))`
* **`sku`** `TEXT`: Código de barras o SKU interno.
* **`name`** `TEXT NOT NULL`
* **`description`**, **`category`** `TEXT`
* **`base_price`** `NUMERIC(15, 4) NOT NULL DEFAULT 0.0000`: Precio de venta unitario.
* **`cost`** `NUMERIC(15, 4) NOT NULL DEFAULT 0.0000`: Costo de adquisición o escandallo.
* **`stock`** `INT DEFAULT NULL`: Cantidad física disponible (`NULL` para servicios exentos de inventario).
* **`is_active`** `BOOLEAN DEFAULT TRUE`
* **`deleted_at`** `TIMESTAMPTZ DEFAULT NULL`
* **`metadata`** `JSONB DEFAULT '{}'::jsonb`:
  - `min_stock`: Umbral de alerta para reposición de compras.
  - `is_service`: Booleano para obviar validaciones de inventario.
  - `specialty_id`: Si pertenece a un procedimiento médico específico (`med_odontologia`, etc.).
  - `kardex`: Array histórico de ajustes transaccionales `{ timestamp, type, quantity, reason, actorEmail }`.

---

## 3. Transacciones, POS & Contabilidad NIIF

### 5. `documents` (Facturas / Órdenes de Entrega / Compras)
* **`id`** `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
* **`tenant_id`** `UUID REFERENCES tenants(id) ON DELETE CASCADE`
* **`entity_id`** `UUID REFERENCES entities(id)`: Cliente o proveedor.
* **`type`** `TEXT NOT NULL CHECK (type IN ('invoice', 'purchase_order', 'quotation'))`
* **`status`** `TEXT DEFAULT 'draft'`: `'draft' | 'invoiced' | 'paid' | 'partial' | 'completed' | 'cancelled'`
* **`document_number`** `TEXT NOT NULL`: Número correlativo (ej. `FAC-000001`, `COT-000001`, `PO-000001`).
* **`subtotal_amount`**, **`tax_amount`**, **`total_amount`** `NUMERIC(15, 2)`
* **`deleted_at`** `TIMESTAMPTZ DEFAULT NULL`
* **`metadata`** `JSONB DEFAULT '{}'::jsonb`:
  - `doc_type` / `doc_subtype`: `'delivery_order'` (sin IVA / control interno) o `'fiscal_invoice'` (con IVA).
  - *Campos Fiscales Providencia SNAT/2026/00093 (Gaceta Oficial 43.484):*
    - `providencia`: `'SNAT/2026/00093'`
    - `gaceta_oficial`: `'43.484'`
    - `control_number`: Número de control telemático de imprenta digital (`"00-000001"`).
    - `control_range`: Rango autorizado (`"Desde N° 00-000001 hasta N° 00-500000"`).
    - `issue_timestamp`: Marca temporal estricta con segundos (`"YYYY-MM-DD HH:MM:SS a.m./p.m."`) - Art. 8.
    - `buyer_fiscal_address`: Domicilio fiscal completo del adquiriente (mandatorio).
    - `buyer_tax_id`: RIF o Cédula normalizada del comprador (`J-123456789`, `V-12345678`).
    - `digital_hash_sha256`: Hash criptográfico SHA-256 de los datos canónicos del documento.
    - `qr_payload`: Cadena de validación telemática instantánea para Código QR.
    - `bcv_rate`: Tasa de cambio oficial del BCV correspondiente a la fecha.
    - `bcv_rate_date`: Fecha de cotización de la tasa oficial.
    - `total_ves`: Total liquidado en Bolívares.
    - `net_payable_usd`, `net_payable_ves`: Monto neto a pagar tras deducir retenciones.
    - `retentions`: Objeto de retenciones `{ voucher_number, iva_rate, iva_amount_usd, islr_rate, islr_amount_usd, net_payable_usd }`.
    - `contingency_mode`: Booleano para facturas emitidas bajo contingencia física y transmitidas telemáticamente.
  - `payments`: Detalle multimétodo `{ cash, card, transfer, mobile_pay, credit }`.
  - `exchange_rate`: Tasa BCV aplicada a la transacción.
  - *Clasificadores internos (`actual_type` y trazabilidad contable):*
    - `actual_type`: `'journal_entry' | 'whatsapp_log' | 'payroll_slip' | 'petty_cash_expense' | 'inventory_replenishment'` (excluidos automáticamente de CxC/CxP, Aging, Estadísticas y Caja POS).
    - `is_debt_payment`: Booleano para cobros/abonos de deuda previa (enruta crédito a `1.1.02.01` en lugar de `4.1.01`).
    - `payment_channel`: Canal de desembolso en Compras AP (`cash_usd`, `bank_transfer`, `zelle`, `binance`), sincronizado con `cash_sessions` y anticipo `1.1.04.05`.

### 6. `document_lines` (Líneas de Factura / Ticket)
* **`id`** `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
* **`document_id`** `UUID REFERENCES documents(id) ON DELETE CASCADE`
* **`item_id`** `UUID REFERENCES items(id)`
* **`description`** `TEXT NOT NULL`
* **`quantity`** `INT NOT NULL DEFAULT 1`
* **`unit_price`** `NUMERIC(15, 4) NOT NULL`
* **`unit_cost`** `NUMERIC(15, 4) DEFAULT 0.0000` (Costo unitario AVCO congelado al momento de emisión, usado para COGS histórico e informes BI).
* **`tax_amount`** `NUMERIC(15, 2) NOT NULL DEFAULT 0.00`

### 7. `journal_entries` & `journal_entry_lines` (Libro Mayor NIIF)
* **`journal_entries`**: Encabezado del asiento contable (`entry_date`, `description`, `total_debit`, `total_credit`, `document_id`, `status`). Nota: cuando el fallback inserta en `documents`, se guarda como `type: 'invoice'` con `metadata.actual_type = 'journal_entry'` para respetar el `CHECK` de esquema sin colisionar con facturas comerciales.
* **`journal_entry_lines`**: Líneas de doble partida (`account_code`, `account_name`, `debit`, `credit`, `description`). No se permite imputar cuentas agrupadoras (`3.1`, `3.2`, `5.1`, `isHeader: true`).
* **Cuentas Principales (`chartOfAccounts.ts` — 100+ cuentas NIIF adaptables por giro):**
  - `1.1.01.01–07`: Caja Efectivo USD (`01`), Bancos Nacionales (`02`), Zelle USD (`03`), Binance/USDT (`04`), Caja Chica (`05`), Caja Efectivo Bs (`06`), Fondos POS en Tránsito (`07`)
  - `1.1.02.01–09`: Clientes Comerciales (AR), Pacientes/Seguros, Empleados y (-) Provisión NIIF 9
  - `1.1.03.01–09`: Inventarios NIC 2 (Mercancías, Materias Primas, Insumos Clínicos, MRP en Proceso/Terminados)
  - `1.1.04.01–06`: IVA Crédito Fiscal, Retenciones IVA/ISLR por Compensar, Anticipos a Proveedores
  - `1.2.01–02`: Propiedad, Planta y Equipo, Intangibles y Depreciación/Amortización Acumulada
  - `2.1.01–04 / 2.2`: Proveedores (AP), Honorarios por Pagar, IVA Débito (`2.1.02.01`), IGTF 3% (`2.1.02.03`), Retenciones por Enterar, Nómina/LOTTT (`2.1.03`)
  - `3.x / 4.x / 5.x / 6.x`: Patrimonio (`3.1.01` Capital, `3.1.02` Aportes, `3.2.01` Reserva Legal, `3.2.04` Utilidades Acumuladas), Ingresos (`4.1.01` Productos, `4.1.02` Servicios, `4.1.03` Suscripciones, `4.1.09` Devoluciones/Descuentos, `4.2.01` Dif. Cambiario), Costos (`5.1.01` Costo de Ventas AVCO, `5.1.04` Mermas), Gastos (`5.2.*` y `5.3.*` Financieros) y Cierre (`6.x`)

---

## 4. Agendamiento, Citas & Operaciones

### 8. `appointments` (Agenda de Citas & Turnos)
* **`id`** `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
* **`tenant_id`** `UUID REFERENCES tenants(id) ON DELETE CASCADE`
* **`employee_id`** `UUID`: Profesional / Doctor que atiende.
* **`client_id`** `UUID REFERENCES entities(id)`: Paciente / Cliente.
* **`service_id`** `UUID REFERENCES items(id)`: Servicio agendado.
* **`start_time`**, **`end_time`** `TIMESTAMPTZ NOT NULL`
* **`status`** `TEXT`: `'scheduled' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled'`
* **`price`** `NUMERIC(12, 2) DEFAULT 0`
* **`notes`**, **`description`** `TEXT`
* **`metadata`** `JSONB DEFAULT '{}'::jsonb`

### 9. `cash_registers` (Sesiones y Arqueo de Caja POS)
* **`id`** `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
* **`tenant_id`** `UUID REFERENCES tenants(id) ON DELETE CASCADE`
* **`opened_by`**, **`closed_by`** `TEXT`: Email del cajero.
* **`opened_at`**, **`closed_at`** `TIMESTAMPTZ`
* **`opening_balance`**, **`closing_balance`**, **`expected_balance`** `NUMERIC(15, 2)`
* **`status`** `TEXT`: `'open' | 'closed'`

---

## 5. Funciones RPC Atómicas de PostgreSQL
* **`decrement_item_stock(p_item_id, p_quantity, p_tenant_id)`**: Bloquea la fila con `FOR UPDATE` y descuenta el stock de manera atómica, impidiendo sobreventas simultáneas.
