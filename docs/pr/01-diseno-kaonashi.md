# Sitio del cliente con el sistema visual Linterna

**Rama:** `diseno-kaonashi` → `main` · 11 commits · 67 archivos

Fusionar **antes** que `fix-desuscripcion`, que está construida encima de esta rama.

## Qué cambia

El sitio del cliente pasa a un solo tema, **Linterna**: laca oscura, luz ámbar y contraste AAA. Las reglas están en `docs/DISENO.md` y los tokens en `src/styles/linterna.css`.

- **Tipografía:** solo Zen Old Mincho y Zen Maru Gothic, con los pesos que se usan y `font-display: swap`. Se quitan las fuentes anteriores.
- **Un solo tema:** desaparecen el selector de apariencia (`BrandingAdmin`), sus permisos `branding:*` y la paleta Bosque.
- **Fotos de platos:** el campo nuevo `MenuItem.fondoFoto` (`claro` | `oscuro`) dice cómo enmarcar cada foto. Hoy todas son `claro`.
- **Cocina cerrada:** el sitio sabe si la cocina está abierta. Cuando descansa, avisa y enlaza el horario de Google Maps. Los botones mantienen el contraste AAA (11:1).
- **Pantallas migradas:**
  - inicio, navegación y pie de página;
  - la carta, con pestañas en la URL, búsqueda, filtros plegados y ficha del plato;
  - pedido, checkout, seguimiento, reservas y cuenta;
  - campañas, omikuji, recompensas, canje, páginas legales, «Tiempos humanos», pago simulado, inicio de sesión y concierge.
- **Accesibilidad:** objetivos táctiles de 48 px, un solo botón ámbar por pantalla, enlace para saltar al contenido, diálogos que retienen el foco y se cierran con Escape, y movimiento reducido respetado.

## Cambios de comportamiento

- **Precios solo en COP:** el selector de moneda se oculta; el código de conversión queda detrás de una bandera.
- **Reservas web:** todas quedan «en espera», porque la familia confirma por WhatsApp. El formulario acepta la hora en palabras del cliente (hasta 40 caracteres) y abre WhatsApp con el mensaje escrito.
- **Seguimiento:** se quita el mapa simulado del repartidor.
- **Omikuji:** ya no recomienda platos que no están en la carta.
- **`npm run verify`:** sin `APP_BASE_URL`, crea su propia base de datos temporal en memoria y la descarta al final.

La lógica de precios, entregas y pagos no cambia.

## Repositorio

- Se versionan los ajustes compartidos de Claude Code y la skill `web-design-guidelines`.
- `docs/contexto/` (documentos internos del negocio) y los ajustes personales quedan fuera del repositorio público.

## Capturas

En `docs/capturas/linterna/`, a 390 y 1440 px: inicio, carta, ficha, pedido, checkout, reservas, recompensas e inicio de sesión, más la carta y el inicio con la cocina cerrada.

## Verificación

- `tsc` sin errores.
- 131 pruebas de 131.
- `vite build` correcto.
- `npm run verify` (circuito BTL) correcto.

## Para revisar después de desplegar

1. El panel de administración sigue funcionando: usa las fuentes nuevas hasta que tenga su propio tema claro.
2. Una reserva desde el celular abre WhatsApp con el mensaje.
3. Con la cocina cerrada, el aviso enlaza a Google Maps.
