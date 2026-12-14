# Complemento §28 y §29 — Una sola inmobiliaria y rendimiento

Trabajo realizado sobre la Etapa 19 (HEAD local `22e9f65`, 715 tests).
Sin commits, sin push/deploy y sin migraciones (integra el coordinador).
No se tocaron `src/features/formularios/**`, `db/**` ni `scripts/**`
(otros agentes trabajan ahí en paralelo).

## §28 — Una sola inmobiliaria (Mariel López – Corretora de Imóveis)

### Comprobación previa de dependencias (grep)

La creación de empresas vivía exactamente en estos puntos, sin otros
consumidores:

- `src/features/empresas/pages/CompanyOnboardingPage.tsx` — única
  pantalla que llamaba a `createCompanyWithAdminProfile`; tenía dos
  modos: «Criar uma empresa» (formulario de registro empresarial) y
  «Entrar com convite».
- `src/features/empresas/services/companies.ts` —
  `createCompanyWithAdminProfile` + `CreateCompanyInput`; solo lo
  importaban esa página y su test. El resto del servicio
  (`updateCompany`, `listCompanyMembers`, `listCompanyRoles`,
  `assignRole`, `removeRole`, `updateMemberStatus`) lo usan
  `CompanyPage` y `UsersPage` y se conserva intacto.
- Ruta `/empresas/nueva` en `src/features/empresas/routes.tsx`;
  redirecciones hacia ella en `RequireAuth` (usuario sin perfil) y en
  `RegisterPage` (tras crear la cuenta).
- No existía selector/cambio de empresa en la UI: `useCurrentCompany`
  ya resolvía «un usuario, una empresa» desde `profiles.company_id`
  (solo su comentario prometía un futuro cambio de empresa; se
  actualizó). Textos que ofrecían crear empresa: `RegisterPage`
  (subtítulo y aviso de confirmación) y un comentario en
  `src/features/auth/services/auth.ts`.
- `partner_companies` (empresas asociadas, módulo `operacoes`) no se
  tocó. No se borraron tablas ni columnas `company_id`, ni se tocó RLS:
  el modelo de datos sigue igual; lo que desaparece es la vía de
  interfaz para crear otra empresa. La página «Minha empresa» sigue
  editando los datos de la empresa existente (`updateCompany`).

### Qué se eliminó / deshabilitó

1. **Pantalla de creación de empresa eliminada**:
   `CompanyOnboardingPage.tsx` se borró y se sustituyó por
   `InviteOnlyPage.tsx`: mensaje claro en pt-BR («Acesso somente por
   convite… Esta plataforma é da Mariel López – Corretora de Imóveis e
   o acesso é somente por convite do administrador. Não é possível
   criar uma nova empresa aqui.») + formulario de código de convite
   (rescate con `redeemCompanyInvite`, sistema de convites únicos de
   la migración 017). Sin opción de crear empresa.
2. **Ruta de registro empresarial eliminada**: la nueva ruta es
   `/convite`. `/empresas/nueva` queda solo como redirección
   (`<Navigate to="/convite" replace />`) para que enlaces antiguos no
   den 404; no crea nada.
3. **Servicio**: `createCompanyWithAdminProfile` y `CreateCompanyInput`
   eliminados de `companies.ts` (cabecera reescrita explicando §28).
4. **Flujo sin empresa**: `RequireAuth` redirige al usuario autenticado
   sin perfil a `/convite` (antes a `/empresas/nueva`);
   `RegisterPage` navega a `/convite` y sus textos ya solo hablan del
   código de convite del administrador.
5. **Textos**: el error `invite_already_member` ya no sugiere «trocar
   de empresa» («Você já faz parte da empresa…»); comentario de
   `useCurrentCompany` actualizado (no habrá selector de empresa).

### Por qué es seguro

- Ningún otro módulo importaba la función/página eliminadas (grep
  arriba); typecheck y suite completa verdes lo confirman.
- Los usuarios existentes con perfil no notan cambio: su empresa,
  roles y RLS son los mismos. Los nuevos solo entran rescatando un
  convite, que es el flujo ya probado desde la migración 017.
- Nota para el coordinador (fuera de mi alcance, `db/**`): a nivel de
  base de datos la política RLS que permitía a un autenticado insertar
  en `companies` sigue existiendo; cerrar también esa vía es una
  migración futura si Victor la quiere. La interfaz ya no la ofrece.

### Tests §28

- `companies.test.ts` reescrito: los 4 tests de creación de empresa se
  sustituyeron por 9 tests del servicio que queda (antes sin
  cobertura): `updateCompany` (incluye «nunca inserta una empresa
  nueva»), `listCompanyMembers` (junta roles, ignora nulos, propaga
  error), `listCompanyRoles`, `assignRole`, `removeRole`,
  `updateMemberStatus` y propagación de errores de escritura.
- `InviteOnlyPage.test.tsx` nuevo (3 tests): mensaje solo-convite y
  ausencia de formulario/botón de crear empresa; rescate del código;
  error visible con código inválido.
- `invitations.test.ts`: actualizado el texto esperado de
  `invite_already_member`.

## §29 — Rendimiento

### Medición antes (HEAD `22e9f65`, árbol limpio, `npm run build`)

Un único chunk JS, sin code-splitting:

| Archivo | Tamaño | gzip |
| --- | ---: | ---: |
| `index-*.js` (todo) | 1.861,99 kB | 554,42 kB |
| `index-*.css` | 48,01 kB | 9,11 kB |
| `logo-mariel-*.jpg` | 34,25 kB | — |
| `index.html` | 1,30 kB | 0,71 kB |

Carga inicial JS+CSS ≈ 563,5 kB gzip. (La cifra «~2,08 MB» del encargo
no se reprodujo en este HEAD: lo medido es 1,86 MB.)

### Qué se implementó

1. **React.lazy por ruta/módulo**: nuevo helper `src/lib/lazyPage.tsx`
   (`lazyPage(loader, 'NombrePage')`, con `Suspense` y fallback ligero
   «Carregando…»). Los 21 módulos con rutas (todos menos
   `formularios`, en manos de otro agente) declaran sus páginas con
   `lazyPage` en su `routes.tsx`; `HomePage` (`/panel`) también, desde
   `src/routes.tsx`. El glob eager de `src/routes.tsx` se mantiene solo
   para descubrir rutas y `navItems` de forma síncrona: la sidebar y el
   descubrimiento de módulos no cambian. Patrón documentado en
   `src/routes.tsx` y en el helper para rutas futuras.
2. **`AUTH_PATHS` extensible**: exportado y comentado en
   `src/routes.tsx`; las próximas rutas públicas de formularios
   (`/formularios/captacao-imoveis`,
   `/formularios/pre-analise-financiamento`) entran con una línea cada
   una, declarando la página con `lazyPage` en su módulo. No se
   crearon esas rutas aquí.
3. **`manualChunks`** en `vite.config.ts`: `vendor-react`
   (react/react-dom/react-router/scheduler), `vendor-supabase`,
   `vendor-query` (TanStack), `vendor-pdf` (solo `pdf-lib`) y
   `vendor-qrcode` (qrcode y sus deps). Ojo aprendido: forzar
   `tslib`/`pako` dentro de `vendor-pdf` arrastraba el chunk de PDF al
   preload inicial porque Supabase también usa `tslib`; por eso
   `vendor-pdf` es solo `pdf-lib` y sus dependencias quedan en el
   chunking automático.
4. **Imágenes `loading="lazy"`** donde faltaba: galería de fotos del
   inmueble (`PhotoGallery`, + `decoding="async"`) y hero de la landing
   (primera imagen `eager`, resto `lazy`). Ya eran lazy
   `PublicPhoto` y la foto de `FeaturedListingCard`; los logos de
   cabecera/panel quedan eager (above the fold).
5. **Caché TanStack Query**: ya había `staleTime` global de 30 s (no
   era 0); se subió a 60 s y se añadió `gcTime` de 10 min en
   `src/lib/queryClient.ts`. Las mutaciones invalidan las consultas
   afectadas, así que no se sirve dato viejo tras editar. Sesión/
   perfil/empresa ya tenían `staleTime` propio (∞/60 s).
6. **Límite en listado grande seguro**: `listAuditEntries` (log de
   auditoría, crece sin parar) ahora trae como máximo los 200
   registros recientes que casan con los filtros — mismo patrón que el
   centro de notificaciones (200). Refinar filtros alcanza registros
   antiguos. El resto de listados ya tenía límites o son catálogos de
   la empresa (clientes/inmuebles), donde un corte silencioso podría
   ocultar datos reales: no se tocaron.

Sin dependencias nuevas.

### Medición después (`npm run build`, árbol con el trabajo paralelo
de formularios ya integrado en el mismo working tree)

156 chunks JS; total JS en disco 2.216.736 bytes (la suma crece por
duplicación entre chunks y por el código nuevo de formularios, pero ya
no se descarga todo al entrar). Chunks principales (cifras de Vite):

| Chunk | Tamaño | gzip | ¿Inicial? |
| --- | ---: | ---: | --- |
| `index-*.js` (entrada) | 43,65 kB | 12,60 kB | sí |
| `vendor-react` | 302,92 kB | 95,67 kB | sí |
| `vendor-supabase` | 218,88 kB | 56,77 kB | sí |
| `vendor-query` | 43,44 kB | 13,18 kB | sí |
| `utils` + `Modal` + runtime | ≈29,7 kB | ≈8,8 kB | sí |
| `index-*.css` | 48,40 kB | 9,17 kB | sí |
| `vendor-pdf` (pdf-lib) | 418,63 kB | 175,26 kB | **no**, solo páginas PDF |
| `vendor-qrcode` | 23,46 kB | 8,86 kB | **no**, solo tarjeta QR |
| `LandingPage` | 32,14 kB | 8,20 kB | solo `/` |
| `HomePage` | 7,55 kB | 2,77 kB | solo `/panel` |
| resto de páginas | 0,4–27 kB c/u | — | solo su ruta |

Carga inicial real (lo que `dist/index.html` precarga: entrada +
vendors + utils/Modal/runtime + CSS) = 686.969 bytes, ≈194 kB gzip
(`gzip -c`), frente a ≈563,5 kB gzip antes: **−66 % aprox.**, y
`vendor-pdf`/`vendor-qrcode` ya no se descargan al entrar (antes
pdf-lib iba dentro del chunk único). Verificado en `dist/index.html`:
los `modulepreload` son solo entrada, runtime, vendor-query,
vendor-react, vendor-supabase, utils y Modal.

Nota: en una medición intermedia el chunk de entrada era de
238,49 kB porque el módulo `formularios` (otro agente) aún importaba
sus páginas de forma eager; ese agente ya adoptó el patrón `lazyPage`
en su `routes.tsx` y la entrada bajó a 43,65 kB. Las cifras finales
de arriba ya incluyen ese estado.

### Verificación

- `npm run typecheck`: OK.
- `npm run lint`: OK, sin errores (en una pasada intermedia hubo 1
  error ajeno en trabajo paralelo de formularios, ya corregido por su
  agente).
- `npm test`: suite completa verde, 767/767 tests en 93 archivos
  (incluye los tests nuevos de §28/§29 y los del trabajo paralelo de
  formularios presente en el árbol; la base de la Etapa 19 era 715).
- `npm run build`: OK, tamaños en la tabla de arriba.
