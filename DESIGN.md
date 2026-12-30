# DESIGN.md · Kaonashi: «Ensō»

Este documento manda en todo lo visual del sitio de clientes y del panel. Si una skill, un componente externo o una instrucción de diseño lo contradice, gana este documento. Para cambiar una regla, primero se actualiza aquí (con aprobación) y después el código.

- **Prototipo aprobado (24 dic 2026):** `docs/referencias/carta-viva/index.html` (portada) y `carta.html` (`/menu`), con su `LEEME.md` e imágenes. Si este documento y el prototipo no coinciden, manda el prototipo.
- **Tokens y portada:** `src/styles/enso.css` (Tailwind 4, `@theme`). Imágenes en `src/lib/imagenesCarta.ts`.
- **Migración:** la portada (`/`), la carta (`/menu`), la hoja «Tu pedido», el pago (`/checkout`) y el seguimiento (`/order/…`) ya están en Ensō. El quiz sigue con «La carta que cobra vida» (`src/styles/carta-viva.css`, secciones 1 a 8 de abajo) hasta que se migre; después se borra esa parte.
- **Direcciones descartadas:** «La carta que cobra vida» (17 dic 2026: cielo, nubes, colinas, faroles, kanji de colores por capítulo) y «Linterna» (oscura). Sus ramas quedan como archivo.

## Ensō

Sobrio y editorial, como una carta japonesa fina: papel washi, tinta sumi, un sello bermellón y mucho aire. El hilo conductor es el **ensō**, el círculo zen pintado a pincel, que se dibuja con el scroll alrededor de los platos principales. Sin cielos, nubes, colinas, hojas ni luciérnagas; sin dibujos ni siluetas de personajes.

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `sumi` | `#141414` | Secciones oscuras y texto sobre claro |
| `washi` | `#F1EBE1` | Papel, con la textura `washi-768.webp` en mosaico de 768 px |
| `hueso` | `#FAF6EF` | Fondo claro liso y texto sobre oscuro |
| `kao` | `#5B3F73` | Palabras en cursiva (violeta Kaonashi) |
| `noche-1/2/3` | `#47355A` → `#2A2034` → `#1C1624` | Fondo del juego |
| `bermellon` | `#B8322A` | Sello y kanji de capítulo |
| `oro` | `#A8894F` | Filetes de 1 px |
| `texto-washi` | `#57524B` | Texto secundario sobre washi |

- **Tipografías:** Cormorant Garamond 300/400/500 con cursiva (títulos, nombres de platos en minúscula, precios con `lining-nums`); Poppins 300/400 (texto y botones); Josefin Sans 400 en mayúscula a 0,34 em (etiquetas; la marca en 300); Shippori Mincho 500/700 (kanji y katakana).
- **Piezas:** ensō de tinta sobre washi y de hueso sobre oscuro; sello bermellón vertical girado −3°; platos recortados con `drop-shadow`; botones píldora de 48 px con borde de 1 px que se rellenan al pasar el mouse.
- **Portada, en orden:** portada con fideos · manifiesto («un plato puede ser refugio, recuerdo y abrazo» y el cuenco en el ensō) · ramen sobre sumi (Kaonashi y el nuevo) · «nuestra carta», la mesa que gira · para compartir · el juego · ven a vernos · pie.
- **Movimiento (solo CSS):** zoom de la portada, entradas (opacidad y 44 px), el ensō que se pinta (máscara `conic-gradient` sobre la propiedad registrada `--en-a`), el cuenco que gira y se asienta, kanji 拉麺 en paralaje, vapor, bao y alitas que llegan y la fachada que se acerca en el arco. Solo `transform`, `opacity` y la máscara, dentro de `@supports (animation-timeline: view())`. La marca entra con opacidad y escala (el prototipo anima `letter-spacing`, que no está permitido). Vapor y «desliza» se detienen antes de 5 s. Con `prefers-reduced-motion` no se mueve nada y el ensō se ve completo.
- **«nuestra carta» (mesa que gira):** bandeja redonda con los 7 capítulos alrededor y un panel al lado (debajo en el celular). Al elegir un plato la bandeja gira por el camino más corto (1,15 s, `cubic-bezier(.65,0,.25,1)`, propiedad registrada `--en-giro` que solo alimenta `transform`) hasta dejarlo arriba junto a la marca bermellón, y crece a 1,34×. El centro muestra el kanji, el nombre y «04 / 07», y repinta el ensō (1,2 s). El panel estampa el sello y lista tres platos con precio, más el botón «ver los N …» a `/menu?cat=…`; debajo, «ver toda la carta · N platos». Arranca en ramen. Los 7 platos son radios nativos dentro de `role="radiogroup"` (flechas del teclado, anillo de foco violeta). Con movimiento reducido cambia sin girar y el ensō sale completo. Componente: `src/components/enso/MesaCarta.tsx`.
- **La carta (`/menu`):** cabecera fija y barra fija de capítulos (el activo con línea de tinta). Entradas, ramen y especiales con foto por plato; rituales, sushi, mochis y bebidas calientes en lista con una foto de referencia; bebidas en dos columnas. Plato sin recorte: el ensō con el kanji del capítulo y «foto en camino». Botones: «Agregar» si no hay nada que elegir, «Elegir» si hay opciones, y «− 1 +» cuando ya está en el pedido (en un plato con opciones, «+» vuelve a abrir la ficha con lo último elegido). El nombre del plato abre su ficha con ingredientes y alérgenos. En el celular, barra de pedido sobre la navegación. «Pregúntale a la cocina» es la quinta casilla de la navegación inferior («Pregunta»); solo flota en escritorio, para no tapar los botones de pedir. Sin animaciones de scroll. Código: `src/pages/Menu.tsx` y `src/styles/enso-menu.css`.
- **«Tu pedido» y pago (`/checkout`):** pantallas de trabajo, con las mismas piezas de `/menu` (cabecera, campos y botones de 48 px, contador «− 1 +», precios). La hoja entra por la derecha en 0,28 s (opacidad y 28 px; con movimiento reducido aparece quieta) sobre un velo de sumi al 60 %; el total y «Ir al pago» quedan siempre a la vista sobre hueso. El pago va en tres pasos numerados en bermellón, separados por un filete; la opción elegida se rellena de tinta. El resumen es una tarjeta de hueso, fija al lado en escritorio y al final en el celular. Vacío: el ensō de tinta. Código: `src/components/CartDrawer.tsx`, `src/pages/Checkout.tsx` y `src/styles/enso-pedido.css`.
- **Seguimiento (`/order/…`):** el ensō de tinta se va cerrando con cada etapa del pedido, sobre su propia huella al 12 %, y dentro se lee el estado actual. Al cambiar de etapa el trazo avanza en 0,5 s (máscara `--en-a`; con movimiento reducido cambia sin animarse). Debajo, las etapas en lista con filetes, la actual en tinta con «Ahora mismo» en bermellón. En el local no hay etapa de recogida. Los avisos de entrega y de pago van entre filetes de oro, y el detalle usa la tarjeta de hueso del pago. Código: `src/pages/OrderTracking.tsx` y `src/styles/enso-seguimiento.css`.
- **Japonés de la carta:** solo el de la carta impresa 2026-I, en `src/lib/cartaImpresa.ts`. Haku maki y Porco Pagot no llevan: la carta impresa repite ahí, por error, el nombre de otro plato.
- **Bermellón en texto pequeño sobre washi:** mezclado con 14 % de sumi, para cumplir AA (5,1:1) incluso sobre la fibra más oscura del papel.
- **Datos:** platos, precios, combos y estado de la cocina vienen del servidor. Con la cocina cerrada no hay botones para pedir.

# «La carta que cobra vida» (pantallas aún no migradas)

## 1. La idea

La carta impresa de Kaonashi cobra vida al bajar: los platos entran girando, el vapor sube, el kanji de cada capítulo se desliza detrás y, al final, la pared de cielo del local se vuelve noche y se encienden los faroles. Mucho papel blanco y madera clara, tinta casi negra y un color por capítulo, como en la carta.

Kaonashi es un restaurante **familiar**: cálido, cercano, contemplativo. Nada de lujo, nada de estética genérica de SaaS.

## 2. Paleta

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `tinta` | `#161616` | Portada, capítulo de ramen, «ven a vernos», textos sobre claro |
| `papel` | `#FFFFFF` | Fondo claro; texto sobre tinta y violeta |
| `madera-clara` | `#F4F1EC` | Fondo detrás de los platos recortados |
| `cielo` | `#A9C3E8` | La pared del local (inicio de «ven a vernos») |
| `violeta` | `#6E4A86` | «Eres lo que comes» |
| `farol` / `farol-sombra` | `#C8372D` / `#A82C24` | Faroles (decoración) |
| `niebla` | `#E9E6E1` | Texto secundario sobre tinta; divisores sobre papel |
| `brasa` | `#FF7A6E` | Texto de acento sobre tinta (nunca sobre claro) |
| `trazo` | `#767069` | Bordes de controles sobre papel y madera |
| `tinta-suave` | `#333333` | Botón de tinta al pasar el mouse |

**Capítulos** (solo kanji y palabras grandes, 24 px o más):

| Capítulo | Kanji | Token | Valor |
| :--- | :--- | :--- | :--- |
| Entradas | 前菜 | `cap-entradas` | `#D9661A` |
| Rituales compartidos | 共の儀 | `cap-rituales` | `#2F6FC4` |
| Sushi | 寿司 | `cap-sushi` | `#2E8F4D` |
| Ramen | 拉麺 | `cap-ramen` | `#D23A2E` |
| Especiales | 特別 | `cap-especiales` | `#7A45B8` |
| Mochis y bebidas calientes | 餅 | `cap-mochis` | `#C93F75` |
| Bebidas | 飲み物 | `cap-bebidas` | `#2F6FC4` |

## 3. Tipografía

Tres familias de Google Fonts, con `display=swap` y solo los pesos que se usan:

- **Josefin Sans 300**, en mayúsculas muy espaciadas (0,28 a 0,55 em): solo la marca y frases cortas («ERES LO QUE COMES», «DESLIZA»).
- **Poppins 300, 400 y 600**, para todo lo demás:
  - 300 en títulos grandes y nombres de platos;
  - 400 en lectura;
  - 600 en precios, botones y etiquetas.
- **Zen Maru Gothic 500 y 700:** solo los kanji de capítulo y la katakana de la marca.

**Los nombres de platos van en minúscula, como en la carta** (`nombre-plato`). Los lectores de pantalla leen el nombre normal: la minúscula es solo CSS.

| Token | Tamaño | Uso |
| :--- | :--- | :--- |
| `text-marca` | 44 a 120 px | KAONASHI en la portada |
| `text-frase` | 38 a 88 px | «un plato puede ser refugio…» |
| `text-titulo-plato` | 44 a 76 px | Plato destacado |
| `text-titulo` | 40 a 72 px | Títulos de sección y de página |
| `text-pregunta` | 32 a 48 px | Pregunta del quiz |
| `text-combo` | 34 px | Nombre de un ritual |
| `text-plato` | 24 px | Nombre de plato en tarjeta |
| `text-precio` | 22 px, 600 | Precios |
| `text-lectura-grande` | 18 px | Párrafos de entrada |
| `text-lectura` | 17 px | Descripciones |
| `text-etiqueta` | 14 px, 600 | Etiquetas, píldoras, leyendas (nunca menos de 14 px) |

## 4. Forma y espacio

- **Margen lateral** `orilla` 24 px. Contenido hasta 1180 a 1240 px de ancho.
- **Aire entre capítulos** `aire` 140 px en escritorio (menos en el celular).
- **Radios:**
  - `tarjeta` 28 px (tarjetas de plato);
  - `foto` 32 px (fotos);
  - `bloque` 36 px (bloques de color);
  - píldora para todos los botones.
- **Botones:**
  - de 50 px de alto (`boton`), nunca menos de 48 px;
  - tinta sobre claro y papel sobre tinta o violeta;
  - el secundario lleva borde del color del texto;
  - un solo botón principal por pantalla.
- **Platos:** recortados (fondo transparente) sobre madera clara. Mientras un plato no tenga recorte, se muestra el kanji de su capítulo grande y en su color. Nunca un dibujo ni una imagen generada.

## 5. Movimiento

Los efectos del inicio son los del prototipo. Ninguno más:

1. **Portada:** los fideos se acercan (escala 1,3 → 1 con el scroll); KAONASHI aparece al cargar (opacidad y una escala de 1,12 a 1: el prototipo cerraba el espaciado, pero animar `letter-spacing` rompe la regla de solo `transform` y `opacity`); «DESLIZA» con una línea que oscila cuatro veces.
2. **La frase** «un plato puede ser refugio, recuerdo y abrazo» sube línea por línea.
3. **Capítulo ramen en tinta:** kanji 拉麺 gigante con paralaje; los platos entran girando desde los lados; vapor sobre el bowl (una sola vez, cuando la sección se ve).
4. **«La carta, de un vistazo»:** una sección fija con un carril horizontal que avanza con el scroll vertical.
5. **Para compartir:** el bao y las alitas llegan desde los lados.
6. **La tarjeta violeta** sube al entrar.
7. **«Ven a vernos»:** el fondo pasa de cielo a tinta y los faroles se mecen dos veces. El cielo es una capa que se desvanece (`opacity`), así que no hace falta la excepción de color; el texto aparece cuando ya es de noche, para que nunca quede sobre un fondo a medio camino.

Los movimientos que se repiten solos (vapor, faroles, «DESLIZA») empiezan cuando se ven y se detienen antes de 5 segundos.

**Reglas técnicas:**

- **Scroll:** animaciones de CSS nativas (`animation-timeline: view()` / `scroll()`) dentro de `@supports (animation-timeline: view())`. Sin soporte, todo se ve completo y quieto. Sin GSAP, Lenis ni otras librerías de scroll.
- **Ancestros:** ningún ancestro de una animación de scroll o de un `sticky` lleva `overflow: hidden`; se usa `overflow: clip`.
- **Rangos:** cada elemento termina de aparecer dentro de su rango de entrada (por ejemplo `entry 0% entry 75%`). Nada queda a medio aparecer al llegar al fondo.
- **Solo `transform` y `opacity`.** Sin excepciones: el fondo de «ven a vernos» también se hace con opacidad.
- **Microinteracciones:** con `motion` (ya instalado) o transiciones de CSS.
  - Al presionar, `scale(0.97)` en 160 ms con `--ease-toque` (ease-out fuerte).
  - El hover, solo con mouse (`@media (hover: hover)`).
  - Las transiciones de interfaz duran menos de 300 ms; las hojas y modales, hasta 500 ms.
- **Pantallas de trabajo** (pedido, checkout, formularios): casi sin movimiento. La prioridad es pedir rápido.
- **Movimiento reducido** (`prefers-reduced-motion`): no se mueve nada, y todo es visible y usable. Solo quedan cambios de color o de opacidad cortos.
- **Rendimiento:** fluido en un Android de gama media. Se mide el peso de la página antes y después de cada cambio grande.

## 6. Accesibilidad

- **Contraste AA como mínimo en todo, y AAA (7:1) en textos de lectura.** Los valores están en `docs/DISENO.md` §3.
- **Kanji de color solo en tamaño grande** (24 px o más). Los textos pequeños van siempre en tinta o en papel.
- **Objetivos táctiles de 48 px como mínimo.**
- **Teclado:** todo se usa con el teclado, con un anillo de foco visible (`foco-carta`: tinta sobre claro y papel sobre tinta o violeta, con `.sobre-tinta` / `.sobre-violeta`).
- **Texto sobre foto, solo en la portada,** con un oscurecido de al menos 60 %. La portada usa 70 % (el prototipo, 66 %), para que el texto blanco de lectura pase de 7:1 sobre la zona más clara de la foto.
- **Imágenes:** WebP en dos tamaños (`src/lib/imagenesCarta.ts`), con `width` y `height` explícitos, y `loading="lazy"` salvo en la portada.

## 7. Contenido

- **Personajes de Studio Ghibli:** no se dibujan ni se generan, ni siquiera en silueta y con ninguna skill. Solo se usan las fotos de `docs/referencias/carta-viva/imagenes/` y las que suba el equipo. La fachada real del local, con sus murales, es una foto del equipo.
- **Datos reales del servidor:** platos, precios, nombres y estado de la cocina. Con la cocina cerrada no hay botones para pedir, y aparece el mensaje con el enlace al horario en Google Maps.
- **Tono:** cálido, íntimo y contemplativo, con frases cortas. Se dice «entregas», nunca «domicilios» (ver `docs/contexto/NEGOCIO.md`).

## 8. Panel de administración

Tema claro y funcional, con Poppins, la tinta y un acento de la paleta. Sin animaciones de scroll: es una herramienta de trabajo.
