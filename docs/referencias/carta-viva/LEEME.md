# Prototipo «Ensō»

Referencia visual aprobada para el sitio de clientes de Kaonashi (reemplaza a «La carta que cobra vida»). Ábrelo en Chrome con doble clic en `index.html` y baja con el scroll.

- Los movimientos usan animaciones de CSS ligadas al scroll (`animation-timeline: view()` / `scroll()`), sin librerías. Si el navegador no las soporta, la página queda completa y quieta.
- Con «reducir movimiento» activado en el sistema, no se mueve nada.
- Las fotos de platos salen de la carta impresa Menú 2026-I (vienen recortadas, sin fondo). La fachada es una foto del local.

## Concepto

Sobrio y editorial, como una carta japonesa fina: papel washi, tinta sumi, un sello bermellón y mucho aire. El hilo conductor es el **ensō**, el círculo zen pintado a pincel, que evoca el cuenco, el plato y la mesa compartida. Se dibuja solo con el scroll alrededor de los platos principales. Los colores salen de Kaonashi: negro, blanco hueso y violeta.

Sin cielos, nubes, colinas, hojas ni luciérnagas. Sin dibujos ni siluetas de personajes.

## Sistema visual

| Rol | Valor |
| :--- | :--- |
| Sumi (tinta: secciones oscuras, textos) | #141414 |
| Washi (papel, fondo claro con textura `imagenes/washi.webp`, en mosaico de 768 px) | #F1EBE1 |
| Hueso (fondo claro liso, texto sobre oscuro) | #FAF6EF |
| Violeta Kaonashi (palabras en cursiva) | #5B3F73 |
| Noche violeta (juego) | degradado #47355A → #2A2034 → #1C1624 |
| Bermellón (sello y kanji de capítulo) | #B8322A |
| Oro viejo (filetes de 1 px) | #A8894F |
| Texto secundario sobre washi | #57524B |

Tipografías (Google Fonts):
- Cormorant Garamond 300/400/500, con cursiva: títulos, nombres de platos en minúscula y precios, siempre con `font-variant-numeric: lining-nums`.
- Poppins 300/400: textos y botones.
- Josefin Sans 400: etiquetas cortas en mayúscula muy espaciadas (0.34em); la marca va en 300.
- Shippori Mincho 500/700: kanji y katakana.

## Piezas

- **Ensō**: `imagenes/enso-tinta.webp` (sobre washi) y `imagenes/enso-hueso.webp` (sobre oscuro). Se «pinta» con una máscara `conic-gradient` que anima una propiedad registrada `--a` de 0deg a 360deg, desde 32deg, en el sentido del pincel.
- **Sello**: rectángulo bermellón con el kanji del capítulo en vertical (`writing-mode: vertical-rl`) y girado -3deg.
- **Platos**: recortados sobre el papel, con sombra suave (`drop-shadow`). Al entrar, el cuenco gira y se asienta.
- **Botones**: píldora de 48 px con borde de 1 px. Al pasar el mouse se rellenan.
- **Animaciones**: entradas suaves (opacidad y 44 px hacia arriba), zoom de la portada, kanji 拉麺 en paralaje, vapor sobre el ramen, foto de la fachada que se acerca dentro del arco. Solo `transform`, `opacity` y la máscara.

## La carta en la portada: «nuestra carta»

Reemplaza la cuadrícula de capítulos. Título «nuestra carta», con la etiqueta «siete capítulos» y el texto «Selecciona un capítulo para ver sus platos y precios.». Es una bandeja redonda con los 7 capítulos alrededor, uno por plato, y un panel al lado (debajo en el celular).

- **Al tocar un plato**, la bandeja gira (1,15 s, `cubic-bezier(.65,0,.25,1)`) hasta dejarlo arriba, junto a la marca bermellón. Ese plato crece a 1,34×.
- **En el centro** aparece el kanji del capítulo (Shippori Mincho), su nombre y «04 / 07», y el ensō de tinta se vuelve a pintar a pincel (1,2 s) en cada cambio.
- **En el panel** salen el sello del capítulo, que cae «estampado», el nombre, una línea de texto, tres platos con su precio y el botón «ver los N platos», que lleva a ese capítulo en /menu. Debajo de todo está el enlace «ver toda la carta · 39 platos».
- **Al abrir** la página arranca seleccionado el ramen.
- **Accesibilidad**: los 7 platos son un grupo de radios nativos (`role="radiogroup"`). Se recorren con las flechas del teclado y el foco se ve como un anillo violeta. Con «reducir movimiento» la bandeja cambia sin girar y el ensō sale completo.
- **Cómo está hecho en el prototipo**: solo CSS. Cada radio fija `--giro` (propiedad registrada con `@property`, así se puede animar) con `:has(#capN:checked)`. Cada plato se ubica con `rotate(ang + giro) translateY(-34.5cqi) rotate(-(ang + giro))`, para que gire alrededor sin ladearse. En React se puede hacer igual con un estado; si conviene, que gire por el camino más corto.
- **Datos**: los platos, precios y conteos del prototipo salen de la carta impresa. En la app deben venir del servidor, igual que el resto de la carta.

## La carta (`carta.html`)

Ese archivo todavía tiene el estilo anterior. Úsalo solo para la estructura de /menu (barra de capítulos, cuadrícula de platos, placeholder «foto en camino»). Los colores, las tipografías y el fondo van con el sistema Ensō de arriba.
