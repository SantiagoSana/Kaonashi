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

## La carta (`carta.html`, página /menu)

Es la referencia para /menu, con el sistema Ensō. Usa los mismos colores, tipografías, papel washi, sellos y botones de la portada. Los platos y precios del prototipo salen de la carta impresa 2026-I, pero en la app deben venir del servidor.

- **Cabecera fija** con la marca, «Mi cuenta» y el botón «Tu pedido · N». Debajo, la barra fija de capítulos: kanji bermellón y nombre. El capítulo activo lleva una línea de tinta abajo. En el celular la barra se desplaza de lado.
- **Introducción**: «nuestra carta», con la etiqueta «la carta · menú 2026-I» y la frase de la casa.
- **Cada capítulo** abre con su sello, «capítulo 0N», el nombre en Cormorant y una línea de descripción.
- **Capítulos con foto por plato** (entradas, ramen, especiales): cuadrícula de 3 columnas en escritorio y 2 en celular. Cada plato lleva la foto recortada sobre el papel con sombra suave, el nombre, el kanji de la carta impresa (si lo tiene), la descripción, el precio y el botón. Ramen muestra además los tres niveles de picante.
- **Capítulos en lista** (rituales, sushi, mochis y bebidas calientes): una foto de referencia a la izquierda, fija al bajar en escritorio, y las filas con nombre, descripción, precio y botón. Los rituales se agrupan en para 1, para 2 y para 4, con 一名様, 二名様 y 四名様, y las bebidas calientes con ホットドリンク.
- **Bebidas**: foto arriba y dos columnas de filas compactas: nombre, línea de puntos, precio y botón redondo «+» de 48 px.
- **Plato sin foto**: el ensō de tinta con el kanji del capítulo y «foto en camino» en cursiva. Nada de cajas blancas.
- **Botones**: «Agregar» para un precio fijo; «Elegir» y «desde $…» cuando hay variantes (proteína, tamaño, clásico o tempura, rellenos). Un plato ya agregado muestra el contador «− 1 +».
- **En el celular**, una barra flotante abajo: «N platos · $total» y «Ver pedido». En escritorio no aparece; ahí está el botón de la cabecera.
- **Pie**: «Los pagos con tarjeta requieren un ajuste del 4 %.», la dirección y el teléfono.
- **Movimiento**: solo al pasar el mouse (el plato sube y gira un poco). Es una pantalla para pedir rápido, sin animaciones de scroll.
- **Accesibilidad**: todos los botones miden 48 px o más, tienen nombre accesible («Agregar gyozas nausicaä») y muestran el foco como un anillo violeta.
