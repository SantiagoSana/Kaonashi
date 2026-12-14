# Referencia: técnicas de frenessi.co

> Estudio hecho el 13 dic 2026 con Playwright (Chromium) a 390 × 844 y 1440 × 900 px, con un recorrido completo del scroll después de la pantalla de entrada.
> **Solo se anotan técnicas.** No se copian su marca, sus textos, sus imágenes, sus videos ni su código. Las capturas y los videos del estudio quedan fuera del repositorio.
> Lo que Kaonashi adopta, adapta o descarta está en `DESIGN.md` § «Inmersión».

## 1. Pila técnica

| Pregunta | Hallazgo |
| :--- | :--- |
| Framework | Ninguno. HTML estático, una hoja de estilos (~79 KB sin comprimir) y tres scripts propios: `script.js` (~49 KB), `drama.js` (~7 KB) y `medicion.js` (~7 KB). |
| GSAP / ScrollTrigger | **No.** No hay `window.gsap` ni scripts de GSAP. |
| Lenis / Locomotive / ScrollSmoother | **No.** El scroll es el nativo del navegador, con `scroll-behavior: smooth` en `html`. |
| three.js / WebGL | **No.** Hay dos `<canvas>` 2D: el campo de estrellas de la pantalla de entrada y un efecto de fondo. |
| Animación | `requestAnimationFrame` a mano, interpolación (`lerp`) e `IntersectionObserver`. Escriben `transform: translate3d(...)` y variables CSS con `style.setProperty`. |
| Video | `<video muted loop playsinline>` sin `autoplay` en el HTML: el script lo arranca al entrar. |
| Tipografía | Una sola familia, Space Grotesk (300–700), desde Google Fonts con `display=swap`. |
| Medición | Google Tag Manager, Google Ads y Meta Pixel. **No aplica a Kaonashi**: la app tiene su propia analítica y no suma rastreadores de terceros. |

## 2. Estructura de la página

1. **Pantalla de entrada (`#gate`).** Cubre todo y **bloquea el scroll** (`body.is-locked`) hasta que la persona pulsa un botón. Mientras tanto muestra una animación de «arranque» y un campo de estrellas en canvas. El botón se habilita cuando el HTML está armado (mínimo ~1,4 s), sin esperar a las imágenes.
2. **Portada a pantalla completa** con video de fondo, logotipo grande, una línea de subtítulo y dos llamados a la acción: reservar (relleno) y «ver la experiencia» (borde).
3. **Secciones narrativas** (~10), cada una con un rótulo pequeño numerado («02 — …») y un título grande.
4. **Capas de fondo fijas por tramo.** Hay varios fondos `position: fixed`. Al bajar, el del tramo actual aparece y el anterior se desvanece, con un breve solape. Cada cambio de tramo se anuncia con un rótulo grande unos 2 s («Entrando a …»).
5. **Sección «fijada» con riel horizontal.** Un contenedor `position: sticky` de `100svh` y un riel que se desplaza en X según el scroll vertical. La altura de la sección se calcula para cubrir el recorrido. **En celular se apaga:** pasa a `position: static` con un carrusel que se desliza con el dedo.
6. **Cierre** con un llamado grande y los mismos dos botones, y luego un pie.
7. **Navegación fija** con el botón de reservar siempre visible, una barra de progreso de lectura y un menú lateral (drawer) en celular.

## 3. Técnicas de movimiento

| Técnica | Cómo lo hacen | Nota de rendimiento |
| :--- | :--- | :--- |
| Aparición al entrar en cuadro | `IntersectionObserver` agrega una clase `.on`; la transición es CSS. | Barata. |
| Texto palabra a palabra | Parte el párrafo en `<span>` por palabra (`data-words`) y las enciende según cuánto entró el bloque en pantalla. | Partir el texto cambia cómo lo lee un lector de pantalla si no se cuida. |
| Parallax | `data-par` con un factor. Mide la posición de reposo **una vez** y en cada fotograma solo resta el scroll (dicen que medir en cada fotograma hacía temblar). | Solo `transform`. |
| Elemento guía que recorre la página | Un personaje (un astronauta) sigue una ruta de puntos ligada al scroll y persigue su objetivo con inercia (~0,25 s), de modo que un scroll brusco se vuelve un deslizamiento. En celular se retira, pequeño, a una esquina para no tapar el texto. Cuando se queda quieto, deja de pedir fotogramas. | Kaonashi no usa personajes. |
| Contadores | `data-count`: los números suben al entrar en cuadro. | — |
| Barra de progreso | `transform: scaleX(p)` en lugar de `width`, para no recalcular la maqueta en cada fotograma. | Buena práctica. |
| Grano y líneas de escaneo | Capas fijas encima de todo, que se apagan en pantallas pequeñas. | `mix-blend-mode` sobre todo el viewport es caro en Android. |
| Luz que sigue el cursor, tarjetas con inclinación (tilt), botones magnéticos | Solo con mouse. En táctil y en pantallas de menos de 900 px no existen. | — |
| Rótulos que se «decodifican» como una terminal | Animación de texto al entrar en cuadro (`drama.js`). | Estética de ciencia ficción, ajena a Kaonashi. |
| Movimiento reducido | Con `prefers-reduced-motion: reduce`, `drama.js` no corre y `script.js` vacía las listas de parallax y capas. El contenido queda igual. | Bien resuelto. |
| Alto de ventana estable | Guardan `innerHeight` y solo lo actualizan si cambia el ancho o el giro del teléfono, porque la barra del navegador móvil cambia la altura al hacer scroll y hacía saltar las animaciones. | Muy útil para nosotros. |

## 4. Video

| Archivo | Uso | Peso medido |
| :--- | :--- | ---: |
| Portada, versión para celular | `<source>` sin `media` | ~1,5 MB |
| Portada, versión para escritorio | `<source media="(min-width: 800px)">` | ~13 MB |
| Reel de una sección | `preload="none"`, se reproduce al entrar en cuadro | ~8 MB |

- Póster en WebP (~165 KB) en cada `<video>`.
- La portada lleva `preload="metadata"` y el reel `preload="none"`.
- Solo MP4 (H.264): no ofrecen WebM.
- **No miran la conexión** (`navigator.connection.saveData` / `effectiveType`): un celular con datos baja el video igual.
- Detalle del estudio: el Chromium de Playwright no reproduce H.264, así que las capturas muestran el póster.

**Lección para Kaonashi:**
- El modelo de dos fuentes (celular y escritorio) con póster sirve.
- Sus pesos no: nuestro límite es 2 MB por clip.
- A diferencia de ellos, sí hay que respetar «ahorro de datos» y las conexiones lentas.

## 5. Tipografía y ritmo

**Escala medida a 1440 px** (la mayoría de los tamaños son `clamp()` atados al ancho):

| Uso | Tamaño | Peso | Interletra |
| :--- | :--- | :--- | :--- |
| Palabra gigante de capítulo | `clamp(5rem, 20vw, 14rem)` | 200 | −0,04em |
| Título de portada | 86 px | 300 | −0,04em |
| Títulos de sección | 49 px | 300 | −0,028em |
| Subtítulos | 30 px | 300 | — |
| Texto de apoyo | 21 px | 300 | interlineado 1,68 |
| Cuerpo | 14–16 px | 300 | — |
| Rótulos | 12 px | 500 | en MAYÚSCULAS con +0,26em |

**Contraste de escala:** salta de 12 px a 86 px (y a 224 px en la palabra de capítulo). Ese contraste, más que el tamaño, es lo que se siente «de cine».

**Ritmo vertical:**
- Secciones de `clamp(6rem, 15vh, 11rem)` de relleno vertical: mucho aire.
- Una idea por pantalla.
- Página total: ~10.700 px en escritorio y ~8.300 px en celular.

**Márgenes:** `clamp(1.1rem, 4vw, 3.4rem)`.

**Para Kaonashi:**
- Los pesos finos (200–300) **no** sirven: la regla de lectura a pleno sol pide 500 o más en texto de lectura sobre fondo oscuro.
- Las mayúsculas sostenidas en los rótulos tampoco: Linterna usa minúscula normal.
- Tomamos el **contraste de escala** y el **aire**, no el peso.

## 6. Qué tomar, qué adaptar y qué descartar

| Técnica | Decisión | Por qué |
| :--- | :--- | :--- |
| Portada a pantalla completa con video y póster | **Tomar** | Es la puerta de la experiencia. Con nuestros límites: ≤ 2 MB, WebM + MP4, sin video con ahorro de datos o movimiento reducido. |
| Dos fuentes de video por tamaño de pantalla | **Tomar** | Ahorra datos en el celular. |
| Fondos por tramo que se funden al bajar | **Adaptar** | Como «la luz de la noche»: la carta pasa de atardecer a noche con tonos de la paleta (laca, madera), nunca con colores nuevos. |
| Rótulo de capítulo grande al entrar en un tramo | **Adaptar** | Kanji de la carta impresa (前菜, 拉麺, 寿司…) a escala cinematográfica, sin efecto de interferencia. |
| Palabra gigante con `clamp()` atado al ancho | **Tomar** | Con Zen Old Mincho 600, no con pesos finos. |
| Aparición al entrar en cuadro y parallax medido una vez | **Tomar** | Con `useScroll` / `useTransform` de motion, solo `transform` y `opacity`. |
| Alto de ventana estable en celular | **Tomar** | Evita saltos en Android e iOS. |
| Inercia de un elemento guía | **Adaptar** | Sin personajes: el guía puede ser la luz de la linterna. Es opcional. |
| Riel horizontal fijado | **Adaptar con cuidado** | Solo en escritorio y solo si no estorba. En celular, una lista vertical normal. |
| Pantalla de entrada que bloquea el scroll | **Descartar** | Va contra «scroll normal» y «camino corto a la carta». Nuestro noren no bloquea nada. |
| Smooth scroll de terceros (Lenis) | **Descartar** | Ellos tampoco lo usan; el nativo basta. |
| Grano / scanlines / texto que se decodifica / estrellas | **Descartar** | Estética de ciencia ficción y costo en Android de gama media. |
| Botones magnéticos y tarjetas con inclinación | **Descartar** | Ruido. Ya tenemos la luz que sigue al mouse. |
| Rastreadores de terceros | **Descartar** | Privacidad. La app mide con su propia analítica. |
