# CLAUDE.md — Kaonashi (plataforma phygital)

Contexto para Claude Code. Léelo antes de tocar el código.

## Qué es

Sitio y panel para **Kaonashi**, restaurante japonés familiar inspirado en Studio Ghibli (Dg. 61 Sur # 68A-03 Sur, Bogotá). El marketing físico (BTL: portavasos, flyers, table tents, cajas para llevar, eventos) lleva al cliente por un **QR firmado con HMAC** a una landing. Desde ahí el recorrido sigue así: lead y cupón → menú → checkout → cocina (KDS) → seguimiento. Cada paso queda atribuido y medido. El panel de administración incluye analítica de ventas, marketing BTL, clientes e inventario.

Es un proyecto universitario (curso de Hacking Ético). Además de la app, el equipo entrega un documento de ingeniería de prompts y una exposición de pentest.

- Repositorio: https://github.com/SantiagoSana/Kaonashi (rama `main` = lo desplegado)
- Producción: Vercel + Neon Postgres
- Idioma del equipo: **español**. Responde en español; el código y los commits van en inglés.

## Cómo se llegó aquí (resumen)

1. El prompt maestro v1.0 → v7.0 se redactó con Claude.
2. Google AI Studio (modo Build, Gemini) generó la primera versión y se exportó a GitHub (commit `c5c87b2`). El prompt pedía Next.js + Firestore + Argon2id + Stripe; AI Studio hizo React/Vite + Express + scrypt (ver `docs/PLATFORM_ADAPTATIONS.md`).
3. Claude auditó esa versión. Encontró 7 errores de TypeScript, rutas `/api/admin/*` sin autenticación, el rol elegido desde el navegador, la mesa (`tableSource`) aceptada del cliente, pedidos marcados como pagados sin cobro y el OTP devuelto en la respuesta.
4. Pull requests integrados:
   - #1: Postgres (Neon/PGlite), login real, big data, analítica SQL y despliegue en Vercel.
   - #2: páginas legales `/legal/privacy` y `/legal/terms`, exigidas por Google OAuth.
   - #3: OTP por correo real (Gmail/SMTP/Resend).
5. PR #4 (`security-headers`) se fusionó el 7 dic 2026: CSP y cabeceras en `build-vercel.mjs`, `Cache-Control: private, no-cache` en el HTML y `/api/health` mínimo para anónimos. Después entraron #5 (Linterna, ya descartado) y #6 (baja de mensajes en el servidor).

La historia completa y los prompts usados están en `docs/contexto/`.

**Contexto del negocio real** (identidad, tono y vocabulario, público, carta 2026-I con precios, pagos, política de entregas, Instagram, fotografía): `docs/contexto/NEGOCIO.md`; documentos fuente en `docs/contexto/fuentes/`. Léelo antes de cambiar textos, precios, campañas o analítica.

⚠️ Los datos de demostración de la app (menú de alta gama con omakase/Wagyu, sede en la Calle 85, pop-up, depósitos de reserva) **no** corresponden al negocio real. La sección «Diferencias entre la app y el negocio real» de `NEGOCIO.md` lista qué alinear. No lo cambies sin confirmarlo con el usuario: la demo se usa en la exposición académica.

Al escribir textos para clientes usa el vocabulario de la marca: «entregas» (nunca «domicilios»), «brindar experiencias» (nunca «vender»); tono cálido, íntimo, contemplativo, frases cortas.

## Stack

| Capa | Tecnología |
| :--- | :--- |
| Frontend | React 19 + Vite 8 (SPA), wouter, Tailwind 4, lucide-react, motion, Recharts |
| i18n | JSON propio en `messages/{es,en,ja}.json` (deben tener las mismas claves: hay un test) |
| API | Express 4 en `src/server/app.ts` |
| Producción | Todo empaquetado con esbuild en **una** función de Vercel (Node 22) vía Build Output API (`scripts/build-vercel.mjs` → `.vercel/output`). Rutas `/api/*` y `/r/*` → `/__kns` |
| Base de datos | Postgres. Neon en producción (`@neondatabase/serverless`), **PGlite** en local (`./.data/pglite`, sin instalar nada) |
| Modelo de datos | Documentos JSONB en `docs(collection, id, data)` con índices de expresión, más las tablas `sessions`, `rate_limits`, `login_challenges`, `audit_log` y `system_meta` |
| Auth personal | usuario + contraseña con scrypt, bloqueo progresivo (429 + `Retry-After`), JWT (jose) en cookie HttpOnly revocable en BD, RBAC en `src/lib/security/authorize.ts` |
| Auth clientes | Google Identity Services (ID token verificado con JWKS) y OTP de 6 dígitos por e-mail (nodemailer Gmail/SMTP o Resend). Sin proveedor, en demo hay un buzón simulado |
| IA | Concierge e informe del panel con `@google/genai`, solo en el servidor; modelo en `GEMINI_MODEL` (por defecto `gemini-2.5-flash`) |
| Tiempo real | SSE que consulta la BD cada 1,5 s y se reconecta cada ~50 s (límite de las funciones de Vercel) |
| Cron | Vercel Cron diario → `/api/cron/tick` (protegido con `CRON_SECRET`) |

## Mapa del código

```
src/server/app.ts        API Express: auth, pedidos, cupones, QR, analítica, exportaciones
src/server/security.ts   sesiones, permisos, rate limits, auditoría encadenada (SHA-256), OTP, Google
src/server/analytics.ts  SQL: ventas (heatmap, BCG), BTL (embudo, ROAS), clientes (RFM, CLV, cohortes), inventario
src/server/store.ts, db.ts  almacén JSONB sobre Postgres (Neon / PGlite)
src/server/seed.ts       histórico determinista (~120 días, ~15k pedidos, ~22k escaneos, ~67k eventos, ~2k clientes)
src/server/vercel-entry.ts  entrada de la función de Vercel
src/lib/env.ts           variables de entorno validadas con zod
src/lib/security/        authorize.ts (roles/permisos), password.ts, rate-limit.ts
src/lib/pricing.ts, qr.ts, csv.ts, money.ts
src/pages/               sitio de clientes; admin/ (panel); auth/ (StaffLogin, CustomerLogin)
dev-server.ts            servidor local: misma API + Vite
scripts/                 build-vercel.mjs, seed-db.ts, verify-*.ts, security-smoke-test.ts
tests/                   node:test con tsx
docs/                    DEPLOY_VERCEL, AUTH_FLOWS, BTL_PLAYBOOK, PENTEST_CHECKLIST, PLATFORM_ADAPTATIONS, SBOM
.aistudio/artifacts/     capturas que tomó el agente de AI Studio (evidencia para el documento; no tocar)
```

## Comandos

```bash
npm install --legacy-peer-deps   # OBLIGATORIO el flag: conflicto de peers Vite 8 / esbuild
npm run dev                      # http://localhost:3000, sin configurar nada (PGlite + datos demo)
npm run typecheck                # tsc --noEmit: debe quedar en 0 errores
npm test                         # node:test; de a 4 archivos (cada uno abre su propio Postgres en memoria, hasta ~1 GB). No subir el límite: sin él la suite pide ~12 GB
npm run verify                   # circuito BTL completo en una base temporal en memoria (perfil kaonashi, crea y descarta sus datos)
npx tsx scripts/security-smoke-test.ts   # fuerza bruta, permisos, QR alterado, exportaciones
npm run build:vercel             # genera .vercel/output
DATABASE_URL=... npm run db:seed # sembrar una base Neon desde local
```

Los scripts de verificación aceptan `APP_BASE_URL` para probar un despliegue.

**Antes de dar algo por terminado:** `npm run typecheck` y `npm test` en verde. Si tocaste la API o la auth, corre también `npm run verify` y el smoke test de seguridad con `npm run dev` levantado.

## Cuentas demo (solo si no se definieron `ENV_MASTER_SEED` / `DEMO_STAFF_PASSWORD`)

Las cuentas y contraseñas de demostración no se escriben en este archivo. Pídeselas al equipo o defínelas con esas variables en `.env`.

Login de personal en `/login`; login de clientes en `/account/login`.

Ojo: el smoke test de fuerza bruta bloquea temporalmente la cuenta o la IP local. Si te bloqueas en local, borra `./.data/pglite` y vuelve a arrancar (eso regenera la base).

## Reglas del proyecto (no romperlas)

- **El servidor es la fuente de verdad.** Precios, descuentos, impuestos y stock se recalculan en el servidor dentro de una transacción. Nunca confíes en montos, roles ni mesa enviados por el cliente.
- **Toda ruta de admin** exige sesión de personal y el permiso del rol (`authorize.ts`). Un acceso denegado responde 403 y queda auditado. Si agregas un permiso, agrégalo a los roles que correspondan.
- **La mesa** solo se acepta desde el QR firmado; una mesa escrita a mano queda en `pending_confirmation`.
- **QR:** firmados con `QR_HMAC_SECRET`. Si cambia el secreto, los QR impresos dejan de validar.
- **Cupones:** el canje es atómico. Hay un test de concurrencia: 20 canjes simultáneos con tope 5 deben dar exactamente 5.
- **Auditoría** append-only y encadenada con SHA-256: no se edita ni se borra.
- **Exportaciones CSV** con defensa contra inyección de fórmulas (`src/lib/csv.ts`).
- **Secretos:** en desarrollo, los que falten se generan una vez y se guardan en `system_meta`; en producción la app no arranca sin `SESSION_SECRET`, `QR_HMAC_SECRET` y `OTP_PEPPER`. Nunca escribas secretos en el código ni los subas al repo (`.env*` está en `.gitignore`; la plantilla es `.env.example`).
- **Los OTP nunca vuelven en la respuesta HTTP** fuera del buzón simulado del modo demo.
- **Textos de la UI:** agrégalos en los tres idiomas de `messages/`.
- **Datos del seed:** son deterministas (semilla fija). Si cambias el generador, las cifras de la analítica cambian; avísalo.

## Despliegue (Vercel)

`vercel.json` ya fija `installCommand` (con `--legacy-peer-deps`) y `buildCommand`. Para cambiar el proyecto basta con hacer push a `main`. Guía completa: `docs/DEPLOY_VERCEL.md`.

Variables de entorno: ver `.env.example`. En Vercel deben estar al menos:
- `DATABASE_URL` (la pone la integración con Neon);
- `ENV_MASTER_SEED`, `DEMO_STAFF_PASSWORD` y `CRON_SECRET`;
- para el login real: `GOOGLE_CLIENT_ID` y `GMAIL_USER` + `GMAIL_APP_PASSWORD` (o SMTP/Resend);
- para la IA: `GEMINI_API_KEY`.

Google OAuth: el dominio de Vercel debe estar en *Authorized JavaScript origins* del cliente OAuth; si no, sale `Error 400: origin_mismatch`. Cada URL de *preview* de Vercel es un origen distinto.

## Pendiente / conocido

- CSP: endurecer `img-src` (hoy `https:`) después de publicar carta viva.
- Pagos: Stripe no está conectado; el pago en línea es simulado y el pago en el local queda `unpaid`.
- Sin MFA (TOTP) para el personal.
- Pantallas heredadas de AI Studio (Centro de Datos `DataHub`, Generador de QR `QrWizard`): sus llamadas a la API están protegidas, pero la interfaz no se auditó a fondo.
- `firestore.rules` y `firestore.indexes.json` son restos de la versión de AI Studio; no se usan.

## Forma de trabajar con este repo

- Trabaja en una rama y entrega por pull request a `main`; no hagas push directo a `main` sin que el usuario lo pida.
- Mensajes de commit en inglés, en imperativo; descripciones de PR en español.
- Explícale al usuario los pasos de configuración externa (Vercel, Google Cloud, Neon, Gmail) paso a paso y en español sencillo: no es desarrollador de tiempo completo.

## Diseño de interfaz

**La dirección que manda es «Ensō»** (aprobada el 24 dic 2026; reemplaza a «La carta que cobra vida», que sigue solo en las pantallas aún no migradas). Su prototipo está en `docs/referencias/carta-viva/` (`index.html`, la portada; `carta.html`, `/menu`), con `LEEME.md` e imágenes. **`DESIGN.md` (en la raíz) manda en todo lo visual:** paleta, tipografía, componentes, movimiento, accesibilidad y panel. Si `DESIGN.md` y el prototipo no coinciden, manda el prototipo. Si una skill o un componente externo los contradice, ganan ellos.

- Tokens Ensō y portada: `src/styles/enso.css`; `/menu`: `src/styles/enso-menu.css`; «Tu pedido» y el pago: `src/styles/enso-pedido.css`; seguimiento: `src/styles/enso-seguimiento.css`. Las rutas ya migradas se listan en `src/lib/rutasEnso.ts`. Tokens anteriores (aún en el quiz): `src/styles/carta-viva.css`. Recetas y componentes: `src/components/carta-viva/`. Detalle, contrastes e historia: `docs/DISENO.md`.
- Para cambiar una regla visual, primero se actualiza `DESIGN.md` (con aprobación) y después el código.
- **«Linterna» (oscuro) está descartado.** No se usa en pantallas nuevas; `styles/linterna.css` y `components/linterna.tsx` se borran cuando la última pantalla haya migrado. Las ramas `diseno-kaonashi`, `interactivo-kaonashi` e `inmersivo-kaonashi` quedan como archivo: no se borran ni se cierran.

Skills para la interfaz: design-taste-frontend y frontend-design al construir; emil-design-eng para todo movimiento; impeccable para criticar y pulir antes de mostrar; web-design-guidelines para la auditoría final. Si contradicen el prototipo, manda el prototipo.

Flujo para cualquier pantalla nueva o rediseño:
1. Parte de `DESIGN.md` y de `docs/contexto/NEGOCIO.md`. Kaonashi es un restaurante familiar, cálido, íntimo y contemplativo; su público son sobre todo mujeres de 25 a 34 años que llegan desde el celular por Instagram.
2. Implementa mobile first y reutiliza los tokens; no metas colores ni tamaños sueltos.
3. Animaciones de scroll solo con CSS nativo (`animation-timeline`) dentro de `@supports`; ningún ancestro con `overflow: hidden` (usa `clip`); solo `transform` y `opacity`; con movimiento reducido no se mueve nada. Sin GSAP ni Lenis.
4. Al terminar, audita con web-design-guidelines los archivos tocados, corrige los hallazgos y vuelve a auditar hasta que no queden errores de accesibilidad.
5. Antes de cada entrega: `npm run typecheck`, `npm test`, `npm run verify` y el smoke test de seguridad en verde. Muéstrale al usuario capturas a 390 y 1440 px.

Prohibido: dibujar o generar personajes de Studio Ghibli (ni siluetas), con ninguna skill. Solo se usan las fotos de `docs/referencias/carta-viva/imagenes/` y las que suba el equipo.
