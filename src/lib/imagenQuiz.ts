// "Compartir mi plato": a 1080 × 1920 story image drawn in the browser. No external service:
// the fonts are the ones the page already loaded, the cut-outs come from our own /images/carta folder.

export interface DatosImagen {
  nombre: string;
  frase: string;
  /** Chapter title from the printed menu, set large behind the dishes (or alone when there is no cut-out). */
  kanji?: string;
  /** Same-origin cut-out URLs (public/images/carta), one to three. */
  recortes?: string[];
  marca: string;
  url: string;
}

const ANCHO = 1080;
const ALTO = 1920;
const MARCA = "'Josefin Sans', system-ui, sans-serif";
const TEXTO = "'Poppins', system-ui, sans-serif";
const KANJI = "'Zen Maru Gothic', sans-serif";

/** Carta viva colours, read from the page's tokens so the image never drifts from the design. */
function colores() {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string, respaldo: string) => css.getPropertyValue(n).trim() || respaldo;
  return {
    violeta: v('--color-violeta', '#6E4A86'),
    papel: v('--color-papel', '#FFFFFF'),
    niebla: v('--color-niebla', '#E9E6E1'),
    madera: v('--color-madera-clara', '#F4F1EC'),
    tinta: v('--color-tinta', '#161616'),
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

function escribir(ctx: CanvasRenderingContext2D, texto: string, x: number, y: number, ancho: number, alto: number) {
  const ls = lineas(ctx, texto, ancho);
  ls.forEach((l, i) => ctx.fillText(l, x, y + i * alto));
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

/** Letter spacing where the browser supports it on canvas (Chrome, Edge, Safari 17+). */
function espaciado(ctx: CanvasRenderingContext2D, valor: string) {
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = valor;
}

export async function crearImagenQuiz(d: DatosImagen): Promise<Blob> {
  const c = colores();
  // Make sure the glyphs we need are loaded before drawing (Google Fonts serves them in subsets).
  const todo = `${d.nombre}${d.frase}${d.marca}KAONASHI`;
  await Promise.all([
    document.fonts.load(`300 56px ${MARCA}`, todo.toUpperCase()),
    document.fonts.load(`300 84px ${TEXTO}`, todo),
    document.fonts.load(`400 46px ${TEXTO}`, todo),
    document.fonts.load(`700 300px ${KANJI}`, `${d.kanji || ''}カオナシ`),
  ]).catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.width = ANCHO;
  canvas.height = ALTO;
  const ctx = canvas.getContext('2d')!;
  ctx.textBaseline = 'alphabetic';

  // Violet ground, as the "¿qué plato eres hoy?" card.
  ctx.fillStyle = c.violeta;
  ctx.fillRect(0, 0, ANCHO, ALTO);

  // Brand: spaced capitals, the katakana under it.
  ctx.textAlign = 'center';
  ctx.fillStyle = c.papel;
  ctx.font = `300 56px ${MARCA}`;
  espaciado(ctx, '0.3em');
  ctx.fillText('KAONASHI', ANCHO / 2 + 8, 170);
  espaciado(ctx, '0px');
  ctx.font = `700 34px ${KANJI}`;
  ctx.fillText('カオナシ', ANCHO / 2, 230);

  // The dishes on light wood, the chapter kanji large behind them.
  const bx = 90;
  const by = 320;
  const bw = ANCHO - 180;
  const bh = 760;
  ctx.save();
  rectRedondo(ctx, bx, by, bw, bh, 72);
  ctx.fillStyle = c.madera;
  ctx.fill();
  ctx.clip();
  const fotos = (await Promise.all((d.recortes || []).slice(0, 3).map(cargarFoto))).filter((f): f is HTMLImageElement => !!f);
  ctx.fillStyle = c.violeta;
  ctx.globalAlpha = fotos.length ? 0.16 : 0.9;
  ctx.font = `700 ${fotos.length ? 300 : 260}px ${KANJI}`;
  ctx.textAlign = fotos.length ? 'right' : 'center';
  const kanji = (d.kanji || 'カオナシ').slice(0, 4);
  ctx.fillText(kanji, fotos.length ? bx + bw - 30 : ANCHO / 2, fotos.length ? by + 300 : by + bh / 2 + 90, bw - 60);
  ctx.globalAlpha = 1;
  if (fotos.length) {
    const hueco = (bw - 80) / fotos.length;
    fotos.forEach((f, i) => {
      const maxW = hueco - 20;
      const maxH = bh - 140;
      const k = Math.min(maxW / f.naturalWidth, maxH / f.naturalHeight);
      const w = f.naturalWidth * k;
      const h = f.naturalHeight * k;
      const x = bx + 40 + hueco * i + (hueco - w) / 2;
      const y = by + (bh - h) / 2 + (fotos.length > 1 && i === 1 ? 40 : 0);
      ctx.drawImage(f, x, y, w, h);
    });
  }
  ctx.restore();

  // Name (lowercase, as on the menu) and the phrase.
  ctx.textAlign = 'left';
  ctx.fillStyle = c.papel;
  ctx.font = `300 84px ${TEXTO}`;
  let y = escribir(ctx, d.nombre.toLocaleLowerCase(), bx, 1210, bw, 96);
  ctx.fillStyle = c.niebla;
  ctx.font = `400 44px ${TEXTO}`;
  escribir(ctx, d.frase, bx, y + 40, bw, 66);

  // Closing line and the link to the quiz.
  ctx.fillStyle = c.papel;
  ctx.font = `300 40px ${MARCA}`;
  espaciado(ctx, '0.3em');
  ctx.fillText(d.marca.toLocaleUpperCase(), bx, 1760);
  espaciado(ctx, '0px');
  ctx.fillStyle = c.niebla;
  ctx.font = `400 34px ${TEXTO}`;
  ctx.fillText(d.url.replace(/^https?:\/\//, ''), bx, 1820);

  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('toBlob'))), 'image/png'));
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
