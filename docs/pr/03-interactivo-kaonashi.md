# Capa interactiva: quiz «Eres lo que comes», luz de linterna, vapor y noren

**Rama:** `interactivo-kaonashi` → `diseno-kaonashi` · 5 commits · 21 archivos

Va sobre `diseno-kaonashi`. Cuando esa rama se fusione en `main`, este PR debe apuntar a `main`. GitHub lo cambia solo si se borra `diseno-kaonashi`; si no, hay que cambiarlo a mano.

## Qué trae

### Quiz «Eres lo que comes» (`/eres-lo-que-comes`)

- **Tres preguntas** llevan a platos reales de la carta: son 27 resultados aprobados por el equipo.
- **Cada resultado muestra:**
  - el precio del servidor;
  - los alérgenos;
  - el enlace a la ficha del plato;
  - un cierre con mochis.
- **Una hoja combinada** agrega todos los platos al pedido a la vez, cada uno con sus opciones.
- **La imagen para historias** se dibuja en el navegador con canvas y usa los títulos de la carta impresa.
- **Los textos en japonés** están escritos pero ocultos hasta que los revise un hablante nativo.
- La carta abre directamente un plato con `?plato=<id>`.

### Movimiento

- **Luz de linterna:**
  - con mouse, un resplandor ámbar sigue el puntero en las tarjetas de la carta;
  - en pantallas táctiles, la luz sube desde el borde la primera vez que la tarjeta aparece, una vez por plato y por visita.
- **Vapor** sobre las fotos de ramen, solo con CSS y solo mientras se ven.
- **El plato vuela a la barra del pedido** al agregarlo (Web Animations API).
- **Noren:** la cortina se abre en la primera visita, bajo el encabezado.
- **Títulos del inicio:** aparecen una vez, sin desenfoque.
- **La tira del omikuji** se desenrolla desde arriba.

Todo está escrito a mano y anima solo `transform` y `opacity`. Con movimiento reducido, todo queda quieto. Nada se oculta al foco del teclado.

## Créditos

La luz que sigue al mouse está adaptada del *Spotlight Card* de PrequelUI Animate (licencia MIT). El crédito está en `docs/CREDITOS.md`.

## Verificación

- `tsc` sin errores.
- 137 pruebas de 137, entre ellas `tests/quiz.test.ts`, que comprueba que todos los resultados existen en la carta.
- `vite build` correcto.
- `npm run verify` (circuito BTL) correcto.

## Para revisar después de desplegar

1. El quiz en el celular, hasta compartir la imagen.
2. El vapor y la luz con «reducir movimiento» activado en el sistema: deben quedar quietos.
