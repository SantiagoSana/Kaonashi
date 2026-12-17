// "Compartir mi plato": a 1080 × 1920 story image drawn in the browser. No external service:
// the fonts are the ones the page already loaded, the photo comes from our own /images folder.

export interface DatosImagen {
  nombre: string;
  frase: string;
  /** Decorative Japanese shown large when there is no photo: a category title from the printed menu. */
  kanji?: string;
  /** Same-origin photo URL (public/images/menu). */
  foto?: string;
  marca: string;
  url: string;
}

const ANCHO = 1080;
const ALTO = 1920;
const TITULO = "'Zen Old Mincho', 'Noto Serif JP', Georgia, serif";
const TEXTO = "'Zen Maru Gothic', system-ui, sans-serif";

/** Linterna colors, read from the page's tokens so the image never drifts from the design. */
function colores() {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string, respaldo: string) => css.getPropertyValue(n).trim() || respaldo;
  return {
    laca: v('--color-laca', '#1F1A16'),
    madera: v('--color-madera', '#2B241E'),
    shoji: v('--color-shoji', '#F1E7D3'),
    vapor: v('--color-vapor', '#B9AA92'),
    linterna: v('--color-linterna', '#E2A24A'),
    bronce: v('--color-bronce', '#A88456'),
  };
}

/** Splits text into lines that fit `ancho`; works for spaced languages and for Japanese. */
function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const partes = /\s/.test(texto) ? texto.split(/(\s+)/) : Array.from(texto);
  const out: string[] = [];
  let actual = '';
  for (const parte of partes) {
    const prueba = actual + parte;
    if (ctx.measureText(prueba.trim()).width > ancho && actual.trim()) {
      out.push(actual.trim());
      actual = parte.trimStart();
    } else actual = prueba;
  }
  if (actual.trim()) out.push(actual.trim());
  return out;
}

function escribir(ctx: CanvasRenderingContext2D, texto: string, y: number, ancho: number, alto: number) {
  const ls = lineas(ctx, texto, ancho);
  ls.forEach((l, i) => ctx.fillText(l, ANCHO / 2, y + i * alto));
  return y + ls.length * alto;
}

function rectRedondo(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function cargarFoto(src: string): Promise<HTMLImageElement | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

export async function crearImagenQuiz(d: DatosImagen): Promise<Blob> {
  const c = colores();
  // Make sure the glyphs we need are loaded before drawing (Google Fonts serves them in subsets).
  const todo = `${d.nombre}${d.frase}${d.kanji || ''}${d.marca}Kaonashiカオナシ`;
  await Promise.all([
    document.fonts.load(`600 96px ${TITULO}`, todo),
    document.fonts.load(`500 52px ${TEXTO}`, todo),
    document.fonts.load(`700 40px ${TEXTO}`, todo),
  ]).catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.width = ANCHO;
  canvas.height = ALTO;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Lacquer and a warm lantern light behind the dish.
  ctx.fillStyle = c.laca;
  ctx.fillRect(0, 0, ANCHO, ALTO);
  const luz = ctx.createRadialGradient(ANCHO / 2, 760, 40, ANCHO / 2, 760, 760);
  luz.addColorStop(0, hexAlfa(c.linterna, 0.3));
  luz.addColorStop(1, hexAlfa(c.linterna, 0));
  ctx.fillStyle = luz;
  ctx.fillRect(0, 0, ANCHO, ALTO);

  // Brand at the top.
  ctx.fillStyle = c.shoji;
  ctx.font = `600 64px ${TITULO}`;
  ctx.fillText('Kaonashi', ANCHO / 2, 210);
  ctx.fillStyle = c.vapor;
  ctx.font = `600 40px ${TITULO}`;
  ctx.fillText('カオナシ', ANCHO / 2, 270);

  // The dish: framed photo, or a large quiet kanji when there is none.
  const foto = d.foto ? await cargarFoto(d.foto) : null;
  let y: number;
  if (foto) {
    const w = 760;
    const h = 570;
    const x = (ANCHO - w) / 2;
    const top = 400;
    ctx.save();
    rectRedondo(ctx, x, top, w, h, 36);
    ctx.clip();
    const escala = Math.max(w / foto.naturalWidth, h / foto.naturalHeight);
    const fw = foto.naturalWidth * escala;
    const fh = foto.naturalHeight * escala;
    ctx.drawImage(foto, x + (w - fw) / 2, top + (h - fh) / 2, fw, fh);
    ctx.restore();
    ctx.strokeStyle = c.bronce;
    ctx.lineWidth = 4;
    rectRedondo(ctx, x, top, w, h, 36);
    ctx.stroke();
    y = top + h + 150;
  } else {
    ctx.fillStyle = c.vapor;
    ctx.font = `600 220px ${TITULO}`;
    ctx.fillText((d.kanji || 'カオナシ').slice(0, 4), ANCHO / 2, 800);
    y = 1040;
  }

  // Name and phrase.
  ctx.fillStyle = c.shoji;
  ctx.font = `600 88px ${TITULO}`;
  y = escribir(ctx, d.nombre, y, 920, 104);
  ctx.fillStyle = c.linterna;
  ctx.fillRect(ANCHO / 2 - 60, y + 6, 120, 4);
  ctx.fillStyle = c.shoji;
  ctx.font = `500 50px ${TEXTO}`;
  escribir(ctx, d.frase, y + 110, 880, 76);

  // Closing line and the link to the quiz.
  ctx.fillStyle = c.shoji;
  ctx.font = `700 44px ${TEXTO}`;
  ctx.fillText(d.marca, ANCHO / 2, 1740);
  ctx.fillStyle = c.vapor;
  ctx.font = `500 36px ${TEXTO}`;
  ctx.fillText(d.url.replace(/^https?:\/\//, ''), ANCHO / 2, 1800);

  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('toBlob'))), 'image/png'));
}

function hexAlfa(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Opens the phone's share sheet with the image (Instagram Stories is one tap from there).
 * Without file sharing (most desktops) it downloads the PNG instead.
 */
export async function compartirImagen(blob: Blob, texto: string): Promise<'compartida' | 'descargada' | 'cancelada'> {
  const archivo = new File([blob], 'kaonashi-eres-lo-que-comes.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo], text: texto });
      return 'compartida';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelada';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = archivo.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'descargada';
}
