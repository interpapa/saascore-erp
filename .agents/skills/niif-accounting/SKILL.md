---
name: niif-accounting
description: Motor y reglas de contabilidad internacional NIIF y partida doble en Rendo ERP. Plan de cuentas estandarizado (1 Activo, 2 Pasivo, 3 Patrimonio, 4 Ingreso, 5 Costo, 6 Gasto), generación automática de asientos en journal_entries y conciliación de caja POS.
---

# 📊 Skill: Motor Contable NIIF & Partida Doble (Rendo ERP)

Esta habilidad proporciona los estándares contables y las reglas matemáticas para que toda transacción financiera en Rendo ERP quede respaldada por un asiento contable balanceado.

---

## 1. El Principio Fundamental de Partida Doble
Toda transacción económica debe cumplir la ecuación fundamental de la contabilidad:
$$\sum \text{Débitos} = \sum \text{Créditos}$$
Ningún asiento contable (`journal_entries`) puede guardarse si la diferencia entre débitos y créditos es mayor a $0.00$.

---

## 2. Catálogo Oficial de Cuentas (Plan Único de Cuentas Rendo NIIF — Completo VE / LATAM)

La fuente de verdad del código vive en `src/lib/core/accounting/chartOfAccounts.ts` (`DEFAULT_CHART_OF_ACCOUNTS`). Resume la estructura jerárquica completa:

| Clase / Código Base | Rubros Principales | Cuentas Imputables Clave |
| :--- | :--- | :--- |
| **`1.1.01`** | Caja, Bancos y Equivalentes | `1.1.01.01` Caja Efectivo USD, `1.1.01.02` Bancos Nacionales (Pago Móvil/Transf./POS), `1.1.01.03` Divisas Zelle/USD, `1.1.01.04` Binance/USDT, `1.1.01.05` Caja Chica, `1.1.01.06` Caja Bs, `1.1.01.07` Fondos en Tránsito POS. |
| **`1.1.02`** | Cuentas por Cobrar | `1.1.02.01` Clientes Comerciales (AR), `1.1.02.02` Pacientes/Seguros, `1.1.02.03` Empleados, `1.1.02.09` (-) Provisión NIIF 9. |
| **`1.1.03`** | Inventarios (NIC 2) | `1.1.03.01` Mercancías para la Venta, `1.1.03.02` Materias Primas, `1.1.03.03` Insumos Clínicos, `1.1.03.04` Prod. en Proceso, `1.1.03.05` Prod. Terminados MRP, `1.1.03.06` Mercancía en Tránsito. |
| **`1.1.04`** | Créditos Fiscales y Anticipos | `1.1.04.01` IVA Crédito Fiscal, `1.1.04.02` Retenciones IVA por Compensar (75%/100%), `1.1.04.03` Retenciones ISLR por Compensar, `1.1.04.04` Excedente Crédito IVA, `1.1.04.05` Anticipos a Proveedores, `1.1.04.06` Gastos Pagados por Anticipado. |
| **`1.2`** | Activo No Corriente (NIC 16/38) | `1.2.01.01–06` Equipos Médicos, Mobiliario, Computación/POS, Maquinaria, Vehículos, Mejoras; `1.2.01.09` (-) Depreciación Acumulada; `1.2.02.01–09` Software/Garantías/Amortización. |
| **`2.1.01`** | Cuentas por Pagar | `2.1.01.01` Proveedores Nacionales (AP), `2.1.01.02` Honorarios Médicos por Pagar, `2.1.01.03` Proveedores Exterior, `2.1.01.04` Acreedores Varios, `2.1.01.05` Anticipos de Clientes (NIIF 15). |
| **`2.1.02`** | Tributos y Retenciones | `2.1.02.01` Débito Fiscal IVA por Pagar, `2.1.02.02` Recargos/Tasas, `2.1.02.03` IGTF 3% por Pagar, `2.1.02.04` Ret. IVA por Enterar, `2.1.02.05` Ret. ISLR por Enterar, `2.1.02.06` ISLR del Ejercicio, `2.1.02.07` Impuesto Municipal. |
| **`2.1.03 / 2.2`** | Laboral LOTTT y Pasivo LP | `2.1.03.01` Sueldos por Pagar, `2.1.03.02` IVSS/FAOV/INCES/RPE, `2.1.03.03–05` Vacaciones, Utilidades, Prestaciones Sociales LOTTT; `2.1.04` / `2.2` Préstamos Bancarios CP/LP. |
| **`3`** | Patrimonio | `3.1` Capital Social, `3.1.01` Aportes por Capitalizar, `3.2` Resultados Acumulados, `3.2.01` Reserva Legal, `3.2.02` Resultado del Ejercicio, `3.2.03` Dividendos. |
| **`4`** | Ingresos y Contracuentas | `4.1.01` Ventas Productos, `4.1.02` Servicios Clínicos/Profesionales, `4.1.03` Suscripciones, `4.1.04` Alquileres, `4.1.09` (-) Devoluciones/Descuentos; `4.2.01` Diferencial Cambiario, `4.2.02` Sobrantes POS, `4.2.03` Intereses. |
| **`5`** | Costos y Gastos | `5.1`/`5.1.01–04` Costo de Ventas, Insumos Clínicos, Fletes, Mermas; `5.2.01–13` Sueldos, Pérdida Cambiaria, Honorarios, Beneficios, Aportes, Alquiler, Servicios Públicos, Mantenimiento, Papelería, Marketing, Seguros, Municipales, Depreciación; `5.3.01–04` Comisiones POS/Bancarias, IGTF Asumido, Intereses, Faltantes POS. |
| **`6`** | Cierre y Apertura | `6.1` Pérdidas y Ganancias (Cierre Fiscal), `6.2` Cuenta Puente Saldos Iniciales. |

---

## 3. Matriz de Asientos Automáticos por Evento

### A. Venta en Caja de Mostrador (Pago Mixto con IVA)
* **Débito:** `1.1.01.01` Caja Efectivo (monto en efectivo)
* **Débito:** `1.1.01.02` Bancos Pago Móvil (monto bancario)
* **Crédito:** `4.1.01` Ingresos por Ventas (Subtotal neto sin IVA)
* **Crédito:** `2.1.02.01` Débito Fiscal IVA por Pagar (Monto exacto del IVA)

### B. Venta a Crédito en POS
* **Débito:** `1.1.02.01` Cuentas por Cobrar Comerciales (Total)
* **Crédito:** `4.1.01` Ingresos por Ventas (Total)

### C. Recepción de Compra de Mercancía (`/compras` ➔ `/inventario`)
* **Débito:** `1.1.03.01` Inventario de Mercancías (Costo total) + `1.1.04.01` IVA Crédito Fiscal (si aplica)
* **Crédito:** `1.1.01.02` Bancos o `2.1.01.01` Proveedores Nacionales (AP)

---

## 4. Cuadre y Arqueo de Caja POS (`cashRegister.ts`)
Al cerrar turno en `/caja`:
$$\text{Diferencia} = \text{Saldo Físico Contado} - \text{Saldo Esperado por Sistema}$$
* Si $\text{Diferencia} > 0$: Sobrante de caja.
* Si $\text{Diferencia} < 0$: Faltante de caja.
* Si $\text{Diferencia} = 0$: Turno cuadrado al centavo.
