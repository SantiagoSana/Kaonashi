// KAONASHI — Colombian public holidays, computed from the law so any year can be generated.
// Ley 51 de 1983 ("Ley Emiliani") moves most holidays to the next Monday; Easter dates follow the Gregorian computus.
// The result is only a starting point: it is stored in a table that the admin can correct (add or remove days).

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

function addDays(y: number, m: number, d: number, n: number): [number, number, number] {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
}

/** Next Monday, or the same day when it already is one. */
function toMonday(y: number, m: number, d: number): [number, number, number] {
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 1 ? [y, m, d] : addDays(y, m, d, (8 - dow) % 7);
}

/** Easter Sunday (anonymous Gregorian algorithm). */
export function easterSunday(y: number): [number, number, number] {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return [y, month, day];
}

export function colombianHolidays(year: number): { date: string; name: string }[] {
  const out: { date: string; name: string }[] = [];
  const fixed = (m: number, d: number, name: string) => out.push({ date: iso(year, m, d), name });
  const moved = (m: number, d: number, name: string) => out.push({ date: iso(...toMonday(year, m, d)), name });
  const [ey, em, ed] = easterSunday(year);
  const easter = (n: number, name: string, monday = false) => {
    const day = addDays(ey, em, ed, n);
    out.push({ date: iso(...(monday ? toMonday(...day) : day)), name });
  };

  fixed(1, 1, 'Año Nuevo');
  moved(1, 6, 'Día de los Reyes Magos');
  moved(3, 19, 'Día de San José');
  easter(-3, 'Jueves Santo');
  easter(-2, 'Viernes Santo');
  fixed(5, 1, 'Día del Trabajo');
  easter(39, 'Ascensión del Señor', true);
  easter(60, 'Corpus Christi', true);
  easter(68, 'Sagrado Corazón de Jesús', true);
  moved(6, 29, 'San Pedro y San Pablo');
  // Ley 2578 de 2026: new national holiday, moved to Monday like the others.
  if (year >= 2026) moved(7, 9, 'Nuestra Señora del Rosario de Chiquinquirá');
  fixed(7, 20, 'Día de la Independencia');
  fixed(8, 7, 'Batalla de Boyacá');
  moved(8, 15, 'Asunción de la Virgen');
  moved(10, 12, 'Día de la Raza');
  moved(11, 1, 'Todos los Santos');
  moved(11, 11, 'Independencia de Cartagena');
  fixed(12, 8, 'Inmaculada Concepción');
  fixed(12, 25, 'Navidad');
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
