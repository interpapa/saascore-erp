# 🗺️ Mapa Maestro de Rutas, Navegación y UI (Rendo ERP)

> **Propósito:** Fuente única de verdad sobre la estructura de pantallas, navegación real y componentes del sistema. Ningún agente debe asumir cómo navega el usuario sin consultar este documento.

---

## 1. Topología de Navegación del Usuario (¿Cómo se mueve el usuario?)

Existen **3 mecanismos reales de navegación** en el sistema:

### A. El Tablero Principal (`/dashboard`)
* **Archivo:** `src/app/(erp)/dashboard/page.tsx`
* **Función:** Es la pantalla de inicio del ERP tras el login.
* **Comportamiento:** Muestra el saludo al negocio, métricas rápidas y el **Grid Principal de Aplicaciones** con tarjetas visuales táctiles. Cada tarjeta tiene su propiedad `href` explícita (`href: '/caja'`, `href: '/inventario'`, etc.) y abre directamente el módulo al hacer clic.

### B. El Muelle Inferior Táctil (`MobileDock.tsx`)
* **Archivo:** `src/components/core/MobileDock.tsx`
* **Función:** Barra de navegación persistente en la parte inferior para teléfonos y tablets.
* **Comportamiento:**
  - Botón fijo de **Inicio** (`/dashboard`).
  - Hasta **3 accesos directos configurables** por el usuario en `/configuracion` (almacenados en `currentTenant.metadata.mobile_dock_modules`).
  - Botón **"Más"** (`LayoutGrid`) que despliega un Bottom Sheet modal categorizado (Comercial, Operaciones, Salud, Servicios) con todos los módulos activos del tenant para saltar a cualquiera con un solo toque.

### C. La Barra Superior Flotante (`FloatingHeader.tsx`)
* **Archivo:** `src/components/core/FloatingHeader.tsx`
* **Función:** Navegación auxiliar en escritorio.
* **Comportamiento:**
  - `Breadcrumbs` interactivos para saber la ruta activa.
  - `TenantSwitcher` interactivo: selector desplegable exclusivo de empresas propias del usuario (`getMyOwnTenantsAction`). Para acceder a empresas de clientes como Superadmin, se utiliza el panel `/admin` (Modo Soporte), evitando contaminación del menú principal.
  - Gatillo de `CommandPalette` (`Ctrl + K` o lupa) para búsqueda rápida global.
  - Notificaciones y selector de tema claro/oscuro.
  - Se oculta automáticamente cuando se abre cualquier modal para no interferir visualmente.

### D. El Gestor de Licencias de Módulos (`/apps`)
* **Archivo:** `src/app/(erp)/apps/page.tsx`
* **Función:** Es la tienda/gestor de activación de módulos (estilo Odoo Apps).
* **Comportamiento:** Permite al administrador activar (`+ Activar`) o desactivar módulos disponibles según la suscripción. Resuelve dependencias en cascada (ej. si activas caja, activa inventario). Para módulos ya instalados, incluye el botón directo `Abrir Módulo ↗` para ingresar inmediatamente a la aplicación.

---

## 2. Catálogo Completo de Rutas del ERP (`src/app/(erp)/*`)

### 🛒 Clúster Comercial & Finanzas
| Ruta | Archivo Principal | Tamaño / Tipo | Propósito y Capacidades |
| :--- | :--- | :--- | :--- |
| `/caja` | `src/app/(erp)/caja/page.tsx` | ~195 KB (Página Mayor) | Punto de Venta (POS) bimoneda ($ USD / Bs VES), calculadora de vuelto, arqueo de turno, pago mixto (Efectivo, Pago Móvil, Zelle, Tarjeta), régimen fiscal opt-in (exento o IVA/IGTF). |
| `/clientes` | `src/app/(erp)/clientes/page.tsx` | ~41 KB | Directorio CRM y `ClientDrawer` unificado en 3 fichas claras (`Ficha del Cliente`, `Historial de Compras` si Caja activa, y `Historial Médico`/`Historial & Notas` con línea de tiempo unificada multi-especialidad, bitácora y galería por fecha). |
| `/inventario` | `src/app/(erp)/inventario/page.tsx` | ~64 KB | Catálogo de productos/servicios, existencias físicas, precios, costos, stock crítico y ajustes de Kardex (sin botones manuales por especialidad). |
| `/compras` | `src/app/(erp)/compras/page.tsx` | ~8.5 KB | Órdenes de compra a proveedores, recepción de mercancía y conciliación 3-Way Match. |
| `/contabilidad` | `src/app/(erp)/contabilidad/page.tsx` | ~22 KB | Libro mayor NIIF unificado, Balance de Comprobación de 6 Columnas (Saldos Iniciales/Movimiento/Finales + jerarquía 1–4 + $0 toggle), Balance General (`BalanceSheetCard`), Estado de Resultados NIIF (`IncomeStatementCard`), Libro Mayor Analítico por cuenta (`AccountLedgerDrawer`) y controles adaptables por empresa (`TenantAccountingControls` para quitar/poner balances y perfil sectorial). |
| `/estadisticas` | `src/app/(erp)/estadisticas/page.tsx` | SSR + Action `getAnalyticsDashboardAction` | Centro de BI consolidado en servidor (paginado, zona `America/Caracas`, Bimoneda `$ / Bs`, NIIF P&L y exportación CSV móvil/desktop). |
| `/suscripciones` | `src/app/(erp)/suscripciones/page.tsx` | ~78 KB | Facturación recurrente, mensualidades de membresías, academias o pólizas. |

### 🩺 Clúster de Salud & Especialidades
| Ruta | Archivo Principal | Tamaño / Tipo | Propósito y Capacidades |
| :--- | :--- | :--- | :--- |
| `/clinica` | `src/app/(erp)/clinica/page.tsx` | Torre de Control Policlínica + Consultorio | 4 modos (`Torre de Control & Estadísticas`, `Médicos & Procedimientos`, `Pacientes & Trazabilidad`, `Consultorio Ambulatorio`), breadcrumb con botón `← Volver`, chip *"Última visita"* con copiado de indicaciones, widget de especialidad colapsable, barra fija de guardado, soporte `?client_id=`/`?from=clientes` y ocultación automática de POS si Caja está desactivada. |
| `/odontologia` | `src/app/(erp)/odontologia/page.tsx` | ~154 KB (Suite Especializada) | Odontograma digital FDI interactivo (piezas 11-48 y temporales 51-85), ortodoncia, endodoncia, periodoncia, presupuestos por fases, retorno `← Volver a Clientes` y siembra automática silenciosa del catálogo dental en Inventario al abrir. |
| `/ginecologia` | `src/app/(erp)/ginecologia/page.tsx` | Suite Especializada + IA MVP | Agenda del día, 4 Tabs unificados, breadcrumb `← Volver`, chip *"Última visita"* y barra fija de guardado, biometría Robinson/Hadlock IV, selector POS (`ORD-GIN-*` y `QX-*`) y Escriba Clínico IA (`GinecoVoiceScribeBar`). |
| `/cardiologia` | `src/app/(erp)/cardiologia/page.tsx` | Suite Especializada Himego + IA | Cockpit Cardiovascular y Vascular: 4 Tabs unificados, Ficha Permanente 5 pestañas, breadcrumb `← Volver`, chip *"Última visita"* y barra fija de guardado, hemodinámica (`PAM/IMC/SC Mosteller/PTI Devine`), CDSS (`QTc`, `% Dipper`, `CHA₂DS₂-VASc`, `HAS-BLED`, `Lee`, `CKD-EPI`, `Framingham`), modales `ECG/Eco/Eco-Doppler/Holter/MAPA/Pre-Op/Ergometría/Lab`, POS condicional y Escriba Clínico IA (`CardioVoiceScribeBar`). |
| `/pediatria` | `src/app/(erp)/pediatria/page.tsx` | 136 B (Redirección) | `redirect('/clinica?spec=pediatria')` con percentiles de crecimiento y dosis por peso. |
| `/dermatologia` | `src/app/(erp)/dermatologia/page.tsx` | 142 B (Redirección) | `redirect('/clinica?spec=dermatologia')` con fototipo Fitzpatrick y mapa dérmico. |
| `/oftalmologia` | `src/app/(erp)/oftalmologia/page.tsx` | 142 B (Redirección) | `redirect('/clinica?spec=oftalmologia')` con Snellen y refracción OD/OI. |
| `/traumatologia` | `src/app/(erp)/traumatologia/page.tsx` | 144 B (Redirección) | `redirect('/clinica?spec=traumatologia')` con arcos de movilidad articular (ROM). |

### ⚙️ Clúster Operativo & Especialidades de Servicio
| Ruta | Archivo Principal | Tamaño / Tipo | Propósito y Capacidades |
| :--- | :--- | :--- | :--- |
| `/calendario` | `src/app/(erp)/calendario/page.tsx` | ~28 KB | Agenda de citas y turnos, slots horarios por profesional, sincronización con clientes, selector táctil móvil de triple vista (Hoy, Mes, Agenda) y anticipación de próximas citas. |
| `/whatsapp` | `src/app/(erp)/whatsapp/page.tsx` | ~25 KB | Bandeja omnicanal de mensajería vinculada a fichas de clientes y recordatorios. |
| `/kanban` | `src/app/(erp)/kanban/page.tsx` | ~23 KB | Tablero interactivo de órdenes de trabajo, seguimiento de servicios y diagnósticos. |
| `/barberia` | `src/app/(erp)/barberia/page.tsx` | ~36 KB | Estaciones de silla de barbero, turnos walk-in, comisiones por corte y catálogo de estilo. |
| `/grooming` | `src/app/(erp)/grooming/page.tsx` | ~35 KB | Ficha de mascotas (canino/felino), temperamento, pipeline de baño/corte y citas. |
| `/produccion` | `src/app/(erp)/produccion/page.tsx` | ~59 KB | Listas de materiales (BOM), recetas, escandallos y conversión de materia prima (MRP). |

### 🏢 Clúster de Administración & Gobernanza
| Ruta | Archivo Principal | Tamaño / Tipo | Propósito y Capacidades |
| :--- | :--- | :--- | :--- |
| `/configuracion` | `src/app/(erp)/configuracion/page.tsx` | ~47 KB | Datos fiscales, régimen tributario (opt-in por país), cuentas bancarias, Pago Móvil y accesos del dock móvil. |
| `/equipo` | `src/app/(erp)/equipo/page.tsx` | ~7 KB | Empleados, roles RBAC, registro biométrico de asistencia y liquidación salarial. |
| `/franquicias` | `src/app/(erp)/franquicias/page.tsx` | ~13 KB | Gestión multi-sede, sucursales y consolidación de ingresos. |
| `/tickets` | `src/app/(erp)/tickets/page.tsx` | ~9 KB | Mesa de ayuda interna e incidencias de soporte. |

### 🌐 Clúster Público & Reservas Telemáticas
| Ruta | Archivo Principal | Tamaño / Tipo | Propósito y Capacidades |
| :--- | :--- | :--- | :--- |
| `/reservas` | `src/app/reservas/page.tsx` | Dinámica / SSR | Portal selector de empresas/especialidades y redirección automática para enlaces sin slug. |
| `/reservas/[tenantId]` | `src/app/reservas/[tenantId]/page.tsx` | Dinámica / SSR | Portal público de agendamiento de citas para pacientes/clientes. Soporta UUID de tenant o slug amigable (`consultorio-25`), selección de especialista, fecha, franja horaria y confirmación vía WhatsApp. |
| `/api/booking/process` | `src/app/api/booking/process/route.ts` | Route Handler (REST) | Endpoint HTTP POST JSON de alta fidelidad para el procesamiento de reservas con diagnóstico técnico completo, fallback resiliente y registro estructurado en `audit_logs`. |
| `/api/booking/times` | `src/app/api/booking/times/route.ts` | Route Handler (REST) | Endpoint HTTP GET/POST para consulta en tiempo real de horarios ocupados y cupos grupales, inmune a restricciones de Server Actions en el ciclo de vida del cliente. |
| `/api/booking/config` | `src/app/api/booking/config/route.ts` | Route Handler (REST) | Endpoint HTTP POST para guardar configuración de portal de reservas (`BookingConfigModal`), visibilidad de precios y WhatsApp como fallback resiliente ante fallos de Server Actions. |
| `/api/appointments/delete` | `src/app/api/appointments/delete/route.ts` | Route Handler (REST) | Endpoint HTTP POST/DELETE para cancelación/liberación atómica de citas y desbloqueo de horarios con auditoría, operando como fallback ultra-resiliente contra fallos de render o digests de Server Components. |
| `/api/appointments/update` | `src/app/api/appointments/update/route.ts` | Route Handler (REST) | Endpoint HTTP POST para actualización de citas (`metadata`/pago, `status`, `price` y `details` base con anti-colisión) como fallback resiliente en `/calendario`. |
| `/api/employees` | `src/app/api/employees/route.ts` | Route Handler (REST) | Endpoint HTTP GET/POST para consulta, creación, edición y eliminación de colaboradores con diagnóstico forense paso a paso y códigos de error PostgreSQL. |
| `/api/ai/gineco-scribe` | `src/app/api/ai/gineco-scribe/route.ts` | Route Handler (REST + Gemini) | Escriba Clínico IA por Voz (`@google/genai` + `gemini-2.5-flash`) protegido por `validateUserTenantAccess`, `ai_scribe` + `ginecologia` y `checkRateLimit`; procesa audio efímero con esquema Zod anti-alucinación y catálogo real. |

---

## 3. Catálogo de Modales y Vistas Especializadas

| Componente | Ubicación | Propósito |
| :--- | :--- | :--- |
| `DigitalInvoiceModal` | `src/components/fiscal/DigitalInvoiceModal.tsx` | Modal interactivo y visor imprimible de **Factura Digital Oficial (Providencia SNAT/2026/00093)**. Soporta formato A4/Carta para mayoristas y Ticket 80mm para mostrador, renderiza Código QR de validación fiscal, Código Hash SHA-256 inalterable y botón de compartir por WhatsApp. |
| `PrescriptionPrintModal` | `src/components/clinica/PrescriptionPrintModal.tsx` | Récipe médico digital para impresión o envío por WhatsApp con membrete clínico, diagnósticos CIE-10 y prescripciones. |
| `HeldTicketsModal` | `src/components/caja/HeldTicketsModal.tsx` | Gestión de cuentas y tickets retenidos en espera en Caja POS. |
| `CatalogModal` | `src/components/catalog/CatalogModal.tsx` | Catálogo emergente para selección rápida de productos y servicios. |
| `PageHeader` / `StatusBadge` / `Select` | `src/components/ui/` | Componentes de diseño unificado sobre tokens semánticos `@theme` de `globals.css` (`--surface-subtle`, `--success`, `--warning`, `--danger`, `--info`) y áreas táctiles mínimas de `44px` en móvil. |

