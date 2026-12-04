# 🧠 Motor de Estado Global & Sesión (`useERPStore.ts`)

> **Propósito:** Explicar cómo fluye el estado de sesión, el multi-tenant y la seguridad en el cliente (Zustand) y en el servidor (Server Actions & ActionActor).

---

## 1. Arquitectura del Store Cliente (`src/store/useERPStore.ts`)

Rendo ERP utiliza **Zustand** con persistencia aislada por pestaña en **`window.sessionStorage`** (clave: `Rendo-erp-storage`, limpiando cualquier residuo heredado de `localStorage['Rendo-erp-storage']`) y rehidratación asíncrona. Esto evita contaminación cruzada entre pestañas (ej. Modo Soporte en `/admin` en una pestaña vs empresa propia en otra). Las claves auxiliares en `localStorage` (`Rendo_pos_cart:${tenantId}`, `Rendo_pos_held_tickets:${tenantId}`, `rendo_mobile_dock:${tenantId}`, formularios de onboarding/odontología) se prefijan por `tenantId`.

* **Blindaje SSR / Node 22/24:** La función `createJSONStorage` evalúa `typeof window !== 'undefined' && window.sessionStorage`. En el servidor (Node) devuelve un adapter dummy inerte (`getItem: () => null, setItem: () => {}, removeItem: () => {}`), previniendo caídas con `ReferenceError: sessionStorage is not defined` durante el renderizado de Server Components.
* **Menú Principal Limpio & Aislamiento de Clientes (`getMyOwnTenantsAction` + `TenantSwitcher`):** El selector del menú ERP (`TenantSwitcher`) consulta exclusivamente las empresas propias/asociadas directamente al usuario en `user_tenants` via `getMyOwnTenantsAction`. El superadmin no ve empresas de clientes en su menú principal ERP; para dar soporte a un cliente debe usar el panel `/admin` (Modo Soporte).
* **Zero-Trust Auth (`src/lib/core/authResolver.ts` + `useActionActor`):** `resolveAuthenticatedUser(actorToken)` verifica criptográficamente el JWT en Servidor vía `actorToken`, header `Authorization: Bearer` o cookies SSR Supabase (incluyendo formato `base64-` y chunks `.0/.1`). En contexto HTTP no se permite bypass por email ni elevación por `user_metadata.role`, ni existe ningún fallback `'admin@rendo.com'`. `useActionActor` escucha `onAuthStateChange` para propagar tokens renovados automáticamente.

### Estado Principal (`ERPState`):
* **`session: SessionData | null`**:
  - `userEmail`: Correo del usuario autenticado.
  - `role`: Rol RBAC (`'owner' | 'admin' | 'manager' | 'seller' | 'technician' | 'superadmin'`).
  - `tenantId`: ID de la empresa activa.
  - `token`: Token de seguridad / JWT para llamadas firmadas.
  - `allowed_modules`: Módulos específicos asignados al empleado.
* **`currentTenant: Tenant | null`**:
  - `id`: UUID del tenant.
  - `name`: Nombre comercial.
  - `active_modules`: Array de módulos habilitados en la empresa.
  - `metadata`: Configuración del tenant (fiscal, logo, dock móvil, cuentas bancarias).
* **`hasHydrated: boolean`**: Bandera para evitar parpadeos en renderizados SSR.
* **`impersonatedTenant` / `originalTenant`**: Para soporte de Superadmin (cambio de empresa sin perder credenciales originales). Al detener la impersonación (`stopImpersonation`), si `originalTenant` no está definido, se conserva `currentTenant` como blindaje contra reseteo involuntario a `null`.
* **Priorización y Respeto de Empresa Preferida (`getUserTenant`)**: Si el usuario o Superadmin solicita explícitamente un `preferredTenantId` (mediante selector de empresa o contexto activo en el store persistido), el sistema respeta la empresa solicitada en lugar de forzar la empresa por defecto. Además, cuando un usuario posee múltiples asociaciones en `user_tenants` (ej. es `owner` de su propio negocio y `admin` secundario en otra empresa), el sistema prioriza inequívocamente la empresa donde ostenta el rol de `owner`.
* **Blindaje RBAC para Rol `'admin'`**: Se sincroniza el rol `'admin'` en `src/lib/rbac.ts` con permisos totales `*` equivalentes a `'owner'`, impidiendo que usuarios con rol de administrador en BD queden sin módulos operativos o bloqueados por políticas restrictivas.

---

## 2. El Mecanismo de Seguridad en Servidor (`useActionActor` & `validateUserTenantAccess`)

Cualquier mutación crítica (guardar consulta, ajustar inventario, cobrar en caja) no confía ciegamente en los datos que envía el frontend.

### El Objeto `ActionActor`:
* Proporcionado por el hook `useActionActor()`:
  ```ts
  interface ActionActor {
    userId?: string;
    email: string;
    role: UserRole;
    tenantId: string;
    token?: string;
  }
  ```

### Validación en Servidor (`validateUserTenantAccess`):
* Todas las Server Actions en `src/app/actions/*` inician con:
  ```ts
  const auth = await validateUserTenantAccess(tenantId, actor);
  if (!auth.success) return { success: false, error: auth.error };
  ```
* Esto garantiza aislamiento criptográfico **Anti-IDOR**: un usuario de la Empresa A jamás puede leer o escribir registros de la Empresa B, incluso si adultera la URL o la petición HTTP.
