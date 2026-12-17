// KAONASHI BASE DATA (§13) — the real restaurant: one location, the 2026-I menu.
// Source: docs/contexto/NEGOCIO.md (carta 2026-I, Google Maps listing of 4 Dec 2026).
// Costs and inventory are estimates for the demo analytics, not figures from the business.
import {
  Branch,
  StaffUser,
  Customer,
  MenuItem,
  MenuModifier,
  ModifierGroup,
  InventoryItem,
  Campaign,
  Touchpoint,
  QrCode,
  Coupon,
  Order,
  StatsDaily,
  DistributionLog,
  CostEntry,
  Reservation,
  DishCategory,
  RestaurantSettings,
} from '../types';
import { DELIVERY_POLICY_VERSION } from '../delivery';
import { hashPassword } from '../security/password';
import { computeQrSignature } from '../qr';

export const KAONASHI_CONTACT = {
  address: 'Dg. 61 Sur # 68A-03 Sur, Bogotá',
  phone: '319 397 8815',
  whatsapp: '573193978815',
  instagram: 'kaonashi_co',
  mapsUrl: 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA',
  geo: { lat: 4.5914543, lng: -74.1587213 },
};

type L3 = { es: string; en: string; ja: string };

// ---------- Modifier groups (the choices the menu itself offers) ----------
const G = {
  spice: { id: 'spice', label: { es: 'Picante del caldo', en: 'Broth heat', ja: 'スープの辛さ' }, min: 1, max: 1 },
  style: { id: 'style', label: { es: 'Preparación', en: 'Style', ja: '仕立て' }, min: 1, max: 1 },
  protein: { id: 'protein', label: { es: 'Proteína', en: 'Protein', ja: 'お肉' }, min: 1, max: 1 },
  portion: { id: 'portion', label: { es: 'Porción', en: 'Portion', ja: '量' }, min: 1, max: 1 },
  roll: { id: 'roll', label: { es: 'Rollo', en: 'Roll', ja: '巻き' }, min: 1, max: 1 },
  filling: { id: 'filling', label: { es: 'Rellenos (hasta 2)', en: 'Fillings (up to 2)', ja: '餡（2種まで）' }, min: 1, max: 2 },
  brew: { id: 'brew', label: { es: 'Para la jarrita', en: 'For the jug', ja: 'ジャグの中身' }, min: 1, max: 1 },
  flavor: { id: 'flavor', label: { es: 'Sabor', en: 'Flavor', ja: '味' }, min: 1, max: 1 },
} satisfies Record<string, ModifierGroup>;

const m = (group: string, id: string, name: string, priceMinor = 0): MenuModifier => ({ id: `${group}_${id}`, name, priceMinor, group });
const SPICE = [m('spice', 'low', 'Bajo'), m('spice', 'mid', 'Medio'), m('spice', 'high', 'Alto')];
const STYLE = [m('style', 'classic', 'Clásico'), m('style', 'tempura', 'Tempura', 5000)];
const PORK_CHICKEN = [m('protein', 'pork', 'Cerdo'), m('protein', 'chicken', 'Pollo')];
const ROLL = [m('roll', 'calcifer', 'Calcifer maki'), m('roll', 'boh', 'Boh maki')];
const MOCHI = [
  m('filling', 'strawberry', 'Fresas con crema de chocolate'),
  m('filling', 'blackberry', 'Cheesecake de mora'),
  m('filling', 'arequipe', 'Arequipe con queso crema'),
  m('filling', 'berries', 'Frutos del bosque con queso crema'),
  m('filling', 'passion', 'Maracuyá y mango con queso crema'),
];

interface DishSpec {
  id: string;
  category: DishCategory;
  names: L3 & { romaji?: string };
  descriptions: L3;
  ghibli?: L3;
  ingredients: string[];
  allergens: string[];
  price: number;
  hue: number;
  motif?: string;
  dietary?: string[];
  spiceLevel?: number;
  isRaw?: boolean;
  isAlcohol?: boolean;
  serves?: number;
  isNew?: boolean;
  groups?: ModifierGroup[];
  modifiers?: MenuModifier[];
}

const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function dish(d: DishSpec): MenuItem {
  return {
    id: d.id,
    slug: slugify(d.names.es),
    category: d.category,
    names: d.names,
    descriptions: d.descriptions,
    ghibli: d.ghibli,
    ingredients: d.ingredients,
    allergens: d.allergens,
    dietary: d.dietary || [],
    spiceLevel: d.spiceLevel || 0,
    isRaw: Boolean(d.isRaw),
    isAlcohol: Boolean(d.isAlcohol),
    price: d.price,
    cost: Math.round((d.price * (d.category === 'drinks' ? 0.28 : 0.33)) / 100) * 100, // estimate
    art: { hue: d.hue, motif: d.motif || 'seigaiha' },
    available: true,
    serves: d.serves,
    isNew: d.isNew,
    modifierGroups: d.groups,
    modifiers: d.modifiers,
  };
}

// Real dish photos (public/images/menu). Dishes without one show a plain sheet with their name (FotoPlato).
export const DISH_PHOTOS: Record<string, string> = {
  dish_gyozas_nausicaa: '/images/menu/gyozas-nausicaa.webp',
  dish_alitas_howl: '/images/menu/alitas-howl.webp',
  dish_calcifer_maki: '/images/menu/calcifer-maki.webp',
  dish_nabo_maki: '/images/menu/nabo-maki.webp',
  ramen_mononoke: '/images/menu/ramen-mononoke.webp',
  ramen_chihiro: '/images/menu/ramen-chihiro.webp',
  dish_arroz_porco_rosso: '/images/menu/arroz-porco-rosso.webp',
  dish_totoro_bao: '/images/menu/totoro-bao.webp',
  retail_cafe_kaonashi: '/images/menu/cafe-kaonashi.webp',
};

const RAMEN_BASE = ['Caldo tonkotsu-miso', 'Fideos artesanales', 'Shiitake', 'Naruto', 'Alga nori', 'Nitamago', 'Vegetales'];
const RAMEN_ALLERGENS = ['gluten', 'soy', 'egg', 'fish'];

/** Default operating settings ("Tiempos humanos" policy). Editable afterwards from the panel. */
export function defaultRestaurantSettings(restaurantId: string): RestaurantSettings {
  return {
    id: restaurantId, restaurantId, kitchenOpen: true, origin: KAONASHI_CONTACT.geo,
    nearRadiusM: 800, nearFeeMinor: 2000, waitMinutes: 10, maxDistanceM: null,
    deliveryPolicyVersion: DELIVERY_POLICY_VERSION, taxRate: 0, updatedAt: new Date().toISOString(), updatedBy: 'seed',
  };
}

export function getMenuItems(): MenuItem[] {
  const items: MenuItem[] = [
    // ---------------- ENTRADAS 前菜 ----------------
    dish({
      id: 'dish_gyozas_nausicaa', category: 'starters', hue: 32, motif: 'kaze',
      names: { es: 'Gyozas Nausicaä', en: 'Nausicaä Gyozas', ja: 'ナウシカ餃子', romaji: 'Nausika Gyōza' },
      descriptions: {
        es: '5 empanaditas japonesas doradas al sartén, rellenas de cerdo, camarón y especias. Suaves por dentro, con un borde apenas crujiente.',
        en: 'Five pan-golden Japanese dumplings filled with pork, shrimp and spices. Soft inside, with a barely crisp edge.',
        ja: '豚肉と海老、香辛料を包み、フライパンで焼き上げた餃子5個。中はやわらかく、縁はほんのりパリッと。',
      },
      ghibli: { es: 'Nausicaä del Valle del Viento', en: 'Nausicaä of the Valley of the Wind', ja: '風の谷のナウシカ' },
      ingredients: ['Cerdo', 'Camarón', 'Especias', 'Masa de trigo'],
      allergens: ['gluten', 'crustaceans', 'soy'],
      price: 20900,
    }),
    dish({
      id: 'dish_rabas_fujimoto', category: 'starters', hue: 195, motif: 'nami',
      names: { es: 'Rabas Fujimoto', en: 'Fujimoto Fried Squid', ja: '藤本のイカフライ', romaji: 'Fujimoto no Ika Furai' },
      descriptions: {
        es: '5 anillos de calamar y 5 camarones rebozados. El frescor del mar en una textura ligera.',
        en: 'Five squid rings and five battered shrimp. The freshness of the sea in a light, airy coat.',
        ja: 'イカリング5個と衣をまとった海老5尾。軽やかな食感に海の爽やかさ。',
      },
      ghibli: { es: 'Fujimoto, el hechicero del mar de Ponyo', en: 'Fujimoto, the sea wizard from Ponyo', ja: '崖の上のポニョ・フジモト' },
      ingredients: ['Calamar', 'Camarón', 'Rebozado'],
      allergens: ['gluten', 'crustaceans', 'molluscs', 'egg'],
      price: 22900,
    }),
    dish({
      id: 'dish_alitas_howl', category: 'starters', hue: 18, motif: 'hoshi',
      names: { es: 'Alitas Howl', en: 'Howl Wings', ja: 'ハウルの手羽先', romaji: 'Hauru no Tebasaki' },
      descriptions: {
        es: 'Alitas jugosas en salsa agridulce artesanal, entre dulzura y carácter, con papas rústicas doradas.',
        en: 'Juicy wings in a house-made sweet-and-sour glaze, balancing sweetness and character, with golden rustic potatoes.',
        ja: '自家製甘酢だれをまとったジューシーな手羽先。甘さと力強さの間に、黄金色の皮付きポテトを添えて。',
      },
      ghibli: { es: 'El castillo ambulante', en: "Howl's Moving Castle", ja: 'ハウルの動く城' },
      ingredients: ['Alitas de pollo', 'Salsa agridulce artesanal', 'Papas rústicas'],
      allergens: ['soy', 'gluten'],
      price: 20900,
      groups: [G.portion],
      modifiers: [m('portion', '8', '8 unidades'), m('portion', '16', '16 unidades', 19000)],
    }),

    // ---------------- RITUALES COMPARTIDOS 共の儀 ----------------
    dish({
      id: 'combo_sushi_gyozas', category: 'sharing', hue: 25, motif: 'tomoe', serves: 1,
      names: { es: 'Sushi & Gyozas', en: 'Sushi & Gyozas', ja: '寿司と餃子', romaji: 'Sushi to Gyōza' },
      descriptions: {
        es: 'Un Calcifer o Boh maki, mitad tempura y mitad clásico; gyozas Nausicaä doradas y una limonada natural.',
        en: 'A Calcifer or Boh maki, half tempura and half classic; golden Nausicaä gyozas and a natural lemonade.',
        ja: 'カルシファー巻きかボー巻き（半分天ぷら、半分クラシック）、ナウシカ餃子、レモネード。',
      },
      ingredients: ['Sushi (10 u)', 'Gyozas Nausicaä (5 u)', 'Limonada natural'],
      allergens: ['gluten', 'crustaceans', 'fish', 'dairy', 'egg', 'soy'],
      price: 59800, groups: [G.roll], modifiers: ROLL,
    }),
    dish({
      id: 'combo_mononoke_rabas', category: 'sharing', hue: 140, motif: 'tomoe', serves: 1,
      names: { es: 'Mononoke & Rabas Fujimoto', en: 'Mononoke & Fujimoto Squid', ja: 'もののけとイカフライ', romaji: 'Mononoke to Ika Furai' },
      descriptions: {
        es: 'Una combinación de carácter: un ramen Mononoke, una porción de rabas Fujimoto y una limonada natural.',
        en: 'A combination with character: a Mononoke ramen, a portion of Fujimoto squid and a natural lemonade.',
        ja: '力強い組み合わせ。もののけラーメン、藤本のイカフライ、レモネード。',
      },
      ingredients: ['Ramen Mononoke', 'Rabas Fujimoto', 'Limonada natural'],
      allergens: [...RAMEN_ALLERGENS, 'crustaceans', 'molluscs'],
      price: 63800, groups: [G.spice], modifiers: SPICE,
    }),
    dish({
      id: 'combo_porco_alitas', category: 'sharing', hue: 8, motif: 'tomoe', serves: 2,
      names: { es: 'Porco Rosso & Alitas Howl', en: 'Porco Rosso & Howl Wings', ja: '紅の豚とハウルの手羽先', romaji: 'Kurenai no Buta to Tebasaki' },
      descriptions: {
        es: 'Una caja de arroz Porco Rosso, alitas Howl (8 u) con papas rústicas y dos limonadas naturales.',
        en: 'A box of Porco Rosso rice, Howl wings (8) with rustic potatoes and two natural lemonades.',
        ja: '紅の豚ライス、ハウルの手羽先（8本）とポテト、レモネード2杯。',
      },
      ingredients: ['Arroz Porco Rosso', 'Alitas Howl (8 u)', 'Papas rústicas', '2 limonadas naturales'],
      allergens: ['crustaceans', 'molluscs', 'egg', 'soy', 'gluten'],
      price: 68800,
    }),
    dish({
      id: 'combo_totoro_alitas', category: 'sharing', hue: 100, motif: 'tomoe', serves: 2,
      names: { es: 'Totoro Bao & Alitas Howl', en: 'Totoro Bao & Howl Wings', ja: 'トトロバオとハウルの手羽先', romaji: 'Totoro Bao to Tebasaki' },
      descriptions: {
        es: 'Dos Totoro Bao de pollo o cerdo, alitas Howl (8 u) con papas rústicas, dos mochis artesanales y dos limonadas naturales.',
        en: 'Two chicken or pork Totoro Bao, Howl wings (8) with rustic potatoes, two handmade mochis and two natural lemonades.',
        ja: 'トトロバオ2個（鶏または豚）、手羽先8本とポテト、手作り餅2個、レモネード2杯。',
      },
      ingredients: ['2 Totoro Bao', 'Alitas Howl (8 u)', 'Papas rústicas', '2 mochis', '2 limonadas naturales'],
      allergens: ['gluten', 'dairy', 'egg', 'soy'],
      price: 85700, groups: [G.protein], modifiers: PORK_CHICKEN,
    }),
    dish({
      id: 'combo_sushi_kodama', category: 'sharing', hue: 120, motif: 'tomoe', serves: 2,
      names: { es: 'Sushi & Kodama', en: 'Sushi & Kodama', ja: '寿司と木霊', romaji: 'Sushi to Kodama' },
      descriptions: {
        es: 'Un Calcifer o Boh maki, mitad tempura y mitad clásico; dos ramen Kodama de pollo o cerdo y dos limonadas naturales.',
        en: 'A Calcifer or Boh maki, half tempura and half classic; two chicken or pork Kodama ramen and two natural lemonades.',
        ja: 'カルシファー巻きかボー巻き（半分天ぷら）、木霊ラーメン2杯（鶏または豚）、レモネード2杯。',
      },
      ingredients: ['Sushi (10 u)', '2 ramen Kodama', '2 limonadas naturales'],
      allergens: [...RAMEN_ALLERGENS, 'crustaceans', 'dairy'],
      price: 104700, groups: [G.roll, G.protein, G.spice], modifiers: [...ROLL, ...PORK_CHICKEN, ...SPICE],
    }),
    dish({
      id: 'combo_banquete_porco', category: 'sharing', hue: 4, motif: 'tomoe', serves: 4,
      names: { es: 'Banquete Porco Rosso', en: 'Porco Rosso Feast', ja: '紅の豚の宴', romaji: 'Kurenai no Buta no Utage' },
      descriptions: {
        es: 'Arroz Porco Rosso, alitas Howl (16 u), rabas Fujimoto, mochis artesanales (4 u) y cuatro limonadas naturales.',
        en: 'Porco Rosso rice, Howl wings (16), Fujimoto squid, handmade mochis (4) and four natural lemonades.',
        ja: '紅の豚ライス、手羽先16本、イカフライ、手作り餅4個、レモネード4杯。',
      },
      ingredients: ['Arroz Porco Rosso', 'Alitas Howl (16 u)', 'Rabas Fujimoto', 'Mochis (4 u)', '4 limonadas naturales'],
      allergens: ['crustaceans', 'molluscs', 'egg', 'soy', 'gluten', 'dairy'],
      price: 138600,
    }),
    dish({
      id: 'combo_ritual_kodama', category: 'sharing', hue: 130, motif: 'tomoe', serves: 4,
      names: { es: 'Ritual Kodama', en: 'Kodama Ritual', ja: '木霊の儀', romaji: 'Kodama no Gi' },
      descriptions: {
        es: 'Rabas Fujimoto, gyozas Nausicaä, cuatro ramen Kodama de pollo o cerdo, mochis artesanales (4 u) y cuatro limonadas naturales.',
        en: 'Fujimoto squid, Nausicaä gyozas, four chicken or pork Kodama ramen, handmade mochis (4) and four natural lemonades.',
        ja: 'イカフライ、ナウシカ餃子、木霊ラーメン4杯（鶏または豚）、手作り餅4個、レモネード4杯。',
      },
      ingredients: ['Rabas Fujimoto', 'Gyozas Nausicaä', '4 ramen Kodama', 'Mochis (4 u)', '4 limonadas naturales'],
      allergens: [...RAMEN_ALLERGENS, 'crustaceans', 'molluscs', 'dairy'],
      price: 202300, groups: [G.protein, G.spice], modifiers: [...PORK_CHICKEN, ...SPICE],
    }),

    // ---------------- SUSHI 寿司 (10 u) ----------------
    dish({
      id: 'dish_calcifer_maki', category: 'sushi', hue: 22, motif: 'hi',
      names: { es: 'Calcifer Maki', en: 'Calcifer Maki', ja: 'カルシファー巻き', romaji: 'Karushifā Maki' },
      descriptions: {
        es: '10 piezas. Camarones jugosos con el dulzor del mango, queso crema y rúcula, envueltos en palmito de cangrejo. Vibrante y balanceado.',
        en: 'Ten pieces. Juicy shrimp with sweet mango, cream cheese and arugula, wrapped in crab stick. Vibrant and balanced.',
        ja: '10貫。ジューシーな海老にマンゴーの甘み、クリームチーズ、ルッコラ。カニカマで包んだ鮮やかな一本。',
      },
      ghibli: { es: 'Calcifer, el demonio de fuego de El castillo ambulante', en: "Calcifer, the fire demon of Howl's Moving Castle", ja: 'ハウルの動く城・カルシファー' },
      ingredients: ['Camarón', 'Mango', 'Queso crema', 'Rúcula', 'Palmito de cangrejo', 'Arroz de sushi'],
      allergens: ['crustaceans', 'fish', 'dairy', 'gluten', 'soy'],
      price: 30900, groups: [G.style], modifiers: STYLE,
    }),
    dish({
      id: 'dish_boh_maki', category: 'sushi', hue: 340, motif: 'hi',
      names: { es: 'Boh Maki', en: 'Boh Maki', ja: 'ボー巻き', romaji: 'Bō Maki' },
      descriptions: {
        es: '10 piezas. Camarones delicados, palmito de cangrejo, aguacate y pepino con un toque de mayonesa japonesa. Fresco, con final cremoso.',
        en: 'Ten pieces. Delicate shrimp, crab stick, avocado and cucumber with a touch of Japanese mayo. Fresh, with a creamy finish.',
        ja: '10貫。海老、カニカマ、アボカド、きゅうりに日本のマヨネーズを少し。爽やかでクリーミーな余韻。',
      },
      ghibli: { es: 'Boh, el bebé de Yubaba en El viaje de Chihiro', en: "Boh, Yubaba's baby in Spirited Away", ja: '千と千尋の神隠し・坊' },
      ingredients: ['Camarón', 'Palmito de cangrejo', 'Aguacate', 'Pepino', 'Mayonesa japonesa', 'Arroz de sushi'],
      allergens: ['crustaceans', 'fish', 'egg', 'gluten', 'soy'],
      price: 30900, groups: [G.style], modifiers: STYLE,
    }),
    dish({
      id: 'dish_nabo_maki', category: 'sushi', hue: 12, motif: 'hi', isRaw: true,
      names: { es: 'Nabo Maki', en: 'Nabo Maki', ja: 'ナボ巻き', romaji: 'Nabo Maki' },
      descriptions: {
        es: '10 piezas. Salmón fresco con aguacate, pimentón, rúcula y queso crema. Suave y equilibrado, con sabores naturales.',
        en: 'Ten pieces. Fresh salmon with avocado, bell pepper, arugula and cream cheese. Gentle, balanced, natural.',
        ja: '10貫。新鮮なサーモン、アボカド、パプリカ、ルッコラ、クリームチーズ。やさしく自然な味わい。',
      },
      ghibli: { es: 'Cabeza de Nabo, el espantapájaros de El castillo ambulante', en: "Turnip Head, the scarecrow of Howl's Moving Castle", ja: 'ハウルの動く城・カブ' },
      ingredients: ['Salmón fresco', 'Aguacate', 'Pimentón', 'Rúcula', 'Queso crema', 'Arroz de sushi'],
      allergens: ['fish', 'dairy', 'gluten', 'soy'],
      price: 33500, groups: [G.style], modifiers: STYLE,
    }),
    dish({
      id: 'dish_haku_maki', category: 'sushi', hue: 210, motif: 'hi',
      names: { es: 'Haku Maki', en: 'Haku Maki', ja: 'ハク巻き', romaji: 'Haku Maki' },
      descriptions: {
        es: '10 piezas. Filete de atún, palmitos con queso azul, aguacate y albahaca. Fuerza marina y frescura aromática.',
        en: 'Ten pieces. Tuna fillet, hearts of palm with blue cheese, avocado and basil. Strength of the sea, aromatic freshness.',
        ja: '10貫。マグロ、ブルーチーズを合わせたパルミット、アボカド、バジル。海の力強さと香りの清涼感。',
      },
      ghibli: { es: 'Haku, el espíritu del río en El viaje de Chihiro', en: 'Haku, the river spirit of Spirited Away', ja: '千と千尋の神隠し・ハク' },
      ingredients: ['Atún', 'Palmitos', 'Queso azul', 'Aguacate', 'Albahaca', 'Arroz de sushi'],
      allergens: ['fish', 'dairy', 'gluten', 'soy'],
      price: 33500, groups: [G.style], modifiers: STYLE,
    }),

    // ---------------- RAMEN 拉麺 ----------------
    dish({
      id: 'ramen_kodama', category: 'ramen', hue: 110, motif: 'mori',
      names: { es: 'Ramen Kodama', en: 'Kodama Ramen', ja: '木霊ラーメン', romaji: 'Kodama Rāmen' },
      descriptions: {
        es: 'Tonkotsu-miso profundo con la proteína grillada que elijas. Un equilibrio reconfortante.',
        en: 'Deep tonkotsu-miso with the grilled protein of your choice. A comforting balance.',
        ja: '深い豚骨味噌に、お好みの焼いたお肉を。心ほどける味わい。',
      },
      ghibli: { es: 'Los kodama, espíritus del bosque de La princesa Mononoke', en: 'The kodama, forest spirits of Princess Mononoke', ja: 'もののけ姫・木霊' },
      ingredients: RAMEN_BASE,
      allergens: RAMEN_ALLERGENS,
      price: 30900,
      groups: [G.protein, G.spice],
      modifiers: [...PORK_CHICKEN, m('protein', 'beef', 'Res', 2000), ...SPICE],
    }),
    dish({
      id: 'ramen_mononoke', category: 'ramen', hue: 150, motif: 'mori',
      names: { es: 'Ramen Mononoke', en: 'Mononoke Ramen', ja: 'もののけラーメン', romaji: 'Mononoke Rāmen' },
      descriptions: {
        es: 'Tonkotsu-miso robusto que reúne res, cerdo y pollo grillados. Intenso y lleno de carácter.',
        en: 'Robust tonkotsu-miso bringing together grilled beef, pork and chicken. Intense and full of character.',
        ja: '牛・豚・鶏の焼いたお肉が集う力強い豚骨味噌。濃厚で個性豊か。',
      },
      ghibli: { es: 'La princesa Mononoke', en: 'Princess Mononoke', ja: 'もののけ姫' },
      ingredients: ['Res', 'Cerdo', 'Pollo', ...RAMEN_BASE],
      allergens: RAMEN_ALLERGENS,
      price: 37900, groups: [G.spice], modifiers: SPICE,
    }),
    dish({
      id: 'ramen_chihiro', category: 'ramen', hue: 190, motif: 'nami',
      names: { es: 'Ramen Chihiro', en: 'Chihiro Ramen', ja: '千尋ラーメン', romaji: 'Chihiro Rāmen' },
      descriptions: {
        es: 'Tonkotsu-miso con camarones y rabas tempura, fideos artesanales y notas marinas. Suave y envolvente en cada sorbo.',
        en: 'Tonkotsu-miso with tempura shrimp and squid, handmade noodles and notes of the sea. Gentle and enveloping.',
        ja: '天ぷらの海老とイカをのせた豚骨味噌。海の香りがやさしく包み込む一杯。',
      },
      ghibli: { es: 'Chihiro Ogino, El viaje de Chihiro', en: 'Chihiro Ogino, Spirited Away', ja: '千と千尋の神隠し・荻野千尋' },
      ingredients: ['Camarones tempura', 'Rabas tempura', ...RAMEN_BASE],
      allergens: [...RAMEN_ALLERGENS, 'crustaceans', 'molluscs'],
      price: 37900, groups: [G.spice], modifiers: SPICE,
    }),
    dish({
      id: 'ramen_kaonashi', category: 'ramen', hue: 270, motif: 'kao',
      names: { es: 'Ramen Kaonashi', en: 'Kaonashi Ramen', ja: 'カオナシラーメン', romaji: 'Kaonashi Rāmen' },
      descriptions: {
        es: 'Tonkotsu-miso con cerdo, pollo, camarones y rabas tempura, en un caldo aromático. Completo y lleno de matices.',
        en: 'Tonkotsu-miso with pork, chicken, tempura shrimp and squid in an aromatic broth. Complete and full of nuance.',
        ja: '豚、鶏、天ぷらの海老とイカを香り高いスープに。すべてが揃った奥深い一杯。',
      },
      ghibli: { es: 'Kaonashi (Sin Cara), El viaje de Chihiro', en: 'Kaonashi (No-Face), Spirited Away', ja: '千と千尋の神隠し・カオナシ' },
      ingredients: ['Cerdo', 'Pollo', 'Camarones tempura', 'Rabas tempura', ...RAMEN_BASE],
      allergens: [...RAMEN_ALLERGENS, 'crustaceans', 'molluscs'],
      price: 40900, groups: [G.spice], modifiers: SPICE,
    }),
    dish({
      id: 'ramen_porco_pagot', category: 'ramen', hue: 2, motif: 'yuuhi', isNew: true,
      names: { es: 'Porco Pagot – Chashu Aburi', en: 'Porco Pagot – Chashu Aburi', ja: 'ポルコ・パゴット 炙りチャーシュー', romaji: 'Poruko Pagotto Aburi Chāshū' },
      descriptions: {
        es: 'Como un vuelo al atardecer sobre el Adriático, este ramen se toma su tiempo. Panceta enrollada, braseada en el caldo, cortada en medallones y dorada al final: chashu aburi sobre tonkotsu-miso.',
        en: 'Like a sunset flight over the Adriatic, this ramen takes its time. Rolled pork belly braised in the broth, sliced into medallions and torched at the end: chashu aburi over tonkotsu-miso.',
        ja: 'アドリア海の夕暮れを飛ぶように、時間をかけた一杯。スープで煮込んだ巻きバラ肉を切り分け、最後に炙る。豚骨味噌に炙りチャーシュー。',
      },
      ghibli: { es: 'Marco Pagot, Porco Rosso', en: 'Marco Pagot, Porco Rosso', ja: '紅の豚・ポルコ' },
      ingredients: ['Panceta enrollada (chashu)', ...RAMEN_BASE],
      allergens: RAMEN_ALLERGENS,
      price: 41900, groups: [G.spice], modifiers: SPICE,
    }),

    // ---------------- ESPECIALES 特別 ----------------
    dish({
      id: 'dish_arroz_porco_rosso', category: 'specials', hue: 6, motif: 'yuuhi',
      names: { es: 'Arroz Porco Rosso', en: 'Porco Rosso Rice', ja: '紅の豚ライス', romaji: 'Kurenai no Buta Raisu' },
      descriptions: {
        es: 'Salteado generoso de camarón, calamar, pollo, cerdo, raíces y huevos de codorniz, con ciboulette y salsa agridulce de mango. Intenso y equilibrado.',
        en: 'A generous stir-fry of shrimp, squid, chicken, pork, roots and quail eggs, with chives and a sweet-and-sour mango sauce.',
        ja: '海老、イカ、鶏、豚、根菜、うずらの卵をたっぷり炒め、シブレットとマンゴーの甘酢ソースで。',
      },
      ghibli: { es: 'Porco Rosso', en: 'Porco Rosso', ja: '紅の豚' },
      ingredients: ['Arroz', 'Camarón', 'Calamar', 'Pollo', 'Cerdo', 'Raíces', 'Huevos de codorniz', 'Salsa agridulce de mango'],
      allergens: ['crustaceans', 'molluscs', 'egg', 'soy'],
      price: 40900,
    }),
    dish({
      id: 'dish_totoro_bao', category: 'specials', hue: 95, motif: 'mori', spiceLevel: 1,
      names: { es: 'Totoro Bao', en: 'Totoro Bao', ja: 'トトロバオ', romaji: 'Totoro Bao' },
      descriptions: {
        es: 'Pan bao al vapor, suave y esponjoso, con milanesa de cerdo o pollo, pepinillos, jalapeños, rúcula, cebolla, queso crema y salsa especial.',
        en: 'Soft steamed bao with a pork or chicken cutlet, pickles, jalapeños, arugula, onion, cream cheese and house sauce.',
        ja: 'ふんわり蒸したバオに豚または鶏のカツ、ピクルス、ハラペーニョ、ルッコラ、玉ねぎ、クリームチーズ、特製ソース。',
      },
      ghibli: { es: 'Mi vecino Totoro', en: 'My Neighbor Totoro', ja: 'となりのトトロ' },
      ingredients: ['Pan bao', 'Milanesa de cerdo o pollo', 'Pepinillos', 'Jalapeños', 'Rúcula', 'Cebolla', 'Queso crema'],
      allergens: ['gluten', 'dairy', 'egg'],
      price: 22900, groups: [G.protein], modifiers: PORK_CHICKEN,
    }),
    dish({
      id: 'dish_kimchi', category: 'specials', hue: 0, motif: 'seigaiha', spiceLevel: 1,
      names: { es: 'Kimchi artesanal (50 g)', en: 'House Kimchi (50 g)', ja: '手作りキムチ (50g)', romaji: 'Tezukuri Kimuchi' },
      descriptions: {
        es: 'Col china y vegetales fermentados con especias, hechos en casa. Intenso, ligeramente picante.',
        en: 'Napa cabbage and vegetables fermented with spices, made in house. Intense and slightly spicy.',
        ja: '白菜と野菜を香辛料で発酵させた自家製キムチ。力強く、ほんのり辛い。',
      },
      ingredients: ['Col china', 'Vegetales', 'Especias'],
      allergens: [],
      price: 4900,
    }),

    // ---------------- MOCHIS Y BEBIDAS CALIENTES 餅 ----------------
    dish({
      id: 'dish_mochis', category: 'desserts', hue: 330, motif: 'sakura',
      names: { es: 'Mochis (4 u)', en: 'Mochis (4)', ja: '餅 (4個)', romaji: 'Mochi' },
      descriptions: {
        es: 'Piezas suaves de arroz glutinoso, de textura aterciopelada. Elige hasta 2 rellenos.',
        en: 'Soft pieces of glutinous rice with a velvety texture. Choose up to two fillings.',
        ja: 'もち米のやわらかな生地、なめらかな口どけ。餡は2種までお選びください。',
      },
      ingredients: ['Arroz glutinoso', 'Rellenos a elección'],
      allergens: ['dairy', 'tree nuts'],
      price: 22900, groups: [G.filling], modifiers: MOCHI,
    }),
    dish({
      id: 'drink_jarrita', category: 'desserts', hue: 40, motif: 'yuge',
      names: { es: 'Jarrita para compartir', en: 'Jug to share', ja: '共有の一杯', romaji: 'Kyōyū no Ippai' },
      descriptions: {
        es: '4 tazas de té de hierbas y frutos, o de café. Para la sobremesa, sin prisa.',
        en: 'Four cups of herbal and fruit tea, or coffee. For lingering at the table.',
        ja: 'ハーブとフルーツのお茶、またはコーヒーを4杯分。ゆっくり語らう時間に。',
      },
      ingredients: ['Té de hierbas y frutos o café'],
      allergens: [],
      dietary: ['vegan', 'gluten-free'],
      price: 12900, groups: [G.brew], modifiers: [m('brew', 'tea', 'Té de hierbas y frutos'), m('brew', 'coffee', 'Café')],
    }),
    dish({
      id: 'retail_cafe_kaonashi', category: 'desserts', hue: 28, motif: 'yuge',
      names: { es: 'Café Kaonashi (500 g en grano)', en: 'Kaonashi Coffee (500 g beans)', ja: 'カオナシ珈琲 (豆500g)', romaji: 'Kaonashi Kōhī' },
      descriptions: {
        es: 'Granos seleccionados de una finca en Viotá, tostados de forma artesanal. Balanceado y aromático.',
        en: 'Selected beans from a farm in Viotá, roasted by hand. Balanced and aromatic.',
        ja: 'ビオタの農園から選んだ豆を手焙煎。バランスよく香り高い。',
      },
      ingredients: ['Café de Viotá'],
      allergens: [],
      dietary: ['vegan', 'gluten-free'],
      price: 36000,
    }),

    // ---------------- BEBIDAS 飲み物 ----------------
    ...([
      ['drink_limonada', 'Limonada natural', 'Natural lemonade', 'レモネード', 6400, 55],
      ['drink_limonada_coco', 'Limonada de coco', 'Coconut lemonade', 'ココナッツレモネード', 7400, 60],
      ['drink_limonada_hierbabuena', 'Limonada con hierbabuena', 'Mint lemonade', 'ミントレモネード', 7400, 120],
      ['drink_limonada_cerezada', 'Limonada cerezada', 'Cherry lemonade', 'チェリーレモネード', 8900, 350],
      ['drink_jugo_agua', 'Jugo natural en agua', 'Fresh juice (water)', '生ジュース（水）', 8400, 30],
      ['drink_jugo_leche', 'Jugo natural en leche', 'Fresh juice (milk)', '生ジュース（ミルク）', 9400, 35],
      ['drink_coca_cola', 'Coca-Cola 400 ml', 'Coca-Cola 400 ml', 'コカ・コーラ 400ml', 5000, 0],
      ['drink_te_hatsu', 'Té Hatsu', 'Hatsu tea', 'ハツ茶', 7500, 90],
      ['drink_soda_hatsu', 'Soda Hatsu', 'Hatsu soda', 'ハツソーダ', 5000, 160],
      ['drink_agua_gas', 'Agua con gas', 'Sparkling water', '炭酸水', 3500, 200],
      ['drink_agua', 'Agua natural', 'Still water', 'ミネラルウォーター', 3000, 205],
    ] as [string, string, string, string, number, number][]).map(([id, es, en, ja, price, hue]) =>
      dish({
        id, category: 'drinks', hue, motif: 'shizuku',
        names: { es, en, ja },
        descriptions: { es: '', en: '', ja: '' },
        ingredients: [],
        allergens: id === 'drink_jugo_leche' ? ['dairy'] : [],
        dietary: id === 'drink_jugo_leche' ? ['gluten-free'] : ['vegan', 'gluten-free'],
        price,
      })
    ),
    dish({
      id: 'drink_soda_arrietty', category: 'drinks', hue: 300, motif: 'shizuku',
      names: { es: 'Soda Arrietty con perlas', en: 'Arrietty Soda with pearls', ja: 'アリエッティのソーダ', romaji: 'Arietti no Sōda' },
      descriptions: {
        es: 'Soda con perlas moleculares: pequeñas, como el mundo de Arrietty.',
        en: "Soda with molecular pearls: tiny, like Arrietty's world.",
        ja: '分子ガストロノミーのパールを浮かべたソーダ。アリエッティの世界のように小さく。',
      },
      ghibli: { es: 'Arrietty y el mundo de los diminutos', en: 'The Secret World of Arrietty', ja: '借りぐらしのアリエッティ' },
      ingredients: ['Soda', 'Perlas moleculares'],
      allergens: [],
      dietary: ['gluten-free'],
      price: 14900, groups: [G.flavor],
      modifiers: [m('flavor', 'mango', 'Mango y maracuyá'), m('flavor', 'kiwi', 'Kiwi y feijoa'), m('flavor', 'berry', 'Mora y fresa')],
    }),
    dish({
      id: 'drink_corona', category: 'drinks', hue: 48, motif: 'shizuku', isAlcohol: true,
      names: { es: 'Cerveza Corona', en: 'Corona beer', ja: 'コロナビール' },
      descriptions: { es: '', en: '', ja: '' }, ingredients: [], allergens: ['gluten'], price: 10000,
    }),
    dish({
      id: 'drink_tsingtao', category: 'drinks', hue: 140, motif: 'shizuku', isAlcohol: true,
      names: { es: 'Cerveza Tsingtao', en: 'Tsingtao beer', ja: '青島ビール' },
      descriptions: { es: '', en: '', ja: '' }, ingredients: [], allergens: ['gluten'], price: 15000,
    }),
  ];
  return items.map((item, i) => ({ ...item, sortOrder: i, imageUrl: DISH_PHOTOS[item.id], ...(DISH_PHOTOS[item.id] ? { fondoFoto: 'claro' as const } : {}) }));
}

export function getSeedData() {
  const branches: Branch[] = [
    {
      id: 'branch_central',
      name: 'Kaonashi',
      slug: 'kaonashi',
      address: KAONASHI_CONTACT.address,
      timezone: 'America/Bogota',
      country: 'Colombia',
      currency: 'COP',
      taxRate: 0, // menu prices are final (confirmed by the owner); RestaurantSettings.taxRate is the live value
      taxMode: 'inclusive',
      // Snapshot of the Maps listing (4 Dec 2026). The app links to Maps for the live schedule.
      hours: 'Lun–Vie 17:00–21:00 · Sáb 13:00–21:00 · Dom 13:00–20:00',
      phone: KAONASHI_CONTACT.phone,
      whatsapp: KAONASHI_CONTACT.whatsapp,
      instagram: KAONASHI_CONTACT.instagram,
      mapsUrl: KAONASHI_CONTACT.mapsUrl,
      geo: KAONASHI_CONTACT.geo,
      isPopUp: false,
      attributionConsentMode: 'implied',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-12-04T00:00:00Z',
    },
  ];

  // Demo staff accounts (credentials documented in CLAUDE.md / README).
  const staffSpec: [string, string, string, StaffUser['role']][] = [
    ['user_sysmaster', 'kaonashi_sysmaster', 'Administración', 'sysmaster'],
    ['user_kitchen', 'itamae_lead', 'Cocina', 'kitchen_manager'],
    ['user_marketing', 'marketing_lead', 'Comunicación', 'marketing_manager'],
    ['user_ops', 'ops_lead', 'Operaciones', 'ops_subadmin'],
    ['user_reception', 'reception_lead', 'Recepción', 'reception'],
  ];
  const passwords: Record<string, string> = {
    sysmaster: 'KaonashiMaster2026!',
    kitchen_manager: 'ItamaeKitchen2026!',
    marketing_manager: 'BtlMarketing2026!',
    ops_subadmin: 'OpsLogistics2026!',
    reception: 'HostReception2026!',
  };
  const staffUsers: StaffUser[] = staffSpec.map(([id, username, name, role]) => {
    const p = hashPassword(passwords[role]);
    return {
      id, username, name, role,
      email: `${id.slice(5)}@kaonashi.internal`,
      branchIds: ['branch_central'],
      passwordHash: p.hash,
      salt: p.salt,
      totpEnabled: false,
      mfaRequired: false,
      googleLoginEnabled: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
  });

  const customers: Customer[] = [
    {
      id: 'cust_mia',
      emailNormalized: 'mia_guest@example.com',
      phoneNormalized: '+573001234567',
      name: 'Mia Larsson',
      authProviders: ['google'],
      googleSub: 'google_sub_mia_123',
      locale: 'es',
      displayCurrency: 'COP',
      dietaryFilters: [],
      allergens: [],
      createdAt: '2026-02-01T00:00:00Z',
      updatedAt: '2026-02-01T00:00:00Z',
    },
  ];

  const menuItems = getMenuItems();

  // Inventory (estimated quantities; the history generator recalculates stock from simulated sales).
  const inv = (id: string, sku: string, name: string, unit: string, unitCost: number, perishable: boolean, shelfLifeDays: number, supplier: string): InventoryItem => ({
    id, sku, name, unit, onHand: 10, parLevel: 5, unitCost, perishable, shelfLifeDays, supplier, lots: [],
  });
  const inventoryItems: InventoryItem[] = [
    inv('inv_broth', 'SKU-BROTH-TONKOTSU', 'Caldo tonkotsu-miso (base de la casa)', 'L', 9000, true, 3, 'Cocina Kaonashi'),
    inv('inv_noodles', 'SKU-NOODLES', 'Fideos artesanales', 'kg', 16000, true, 4, 'Proveedor local'),
    inv('inv_pork_belly', 'SKU-PORK-BELLY', 'Panceta de cerdo (chashu)', 'kg', 26000, true, 5, 'Proveedor local'),
    inv('inv_pork', 'SKU-PORK', 'Cerdo', 'kg', 22000, true, 5, 'Proveedor local'),
    inv('inv_chicken', 'SKU-CHICKEN', 'Pollo', 'kg', 15000, true, 4, 'Proveedor local'),
    inv('inv_beef', 'SKU-BEEF', 'Res', 'kg', 34000, true, 5, 'Proveedor local'),
    inv('inv_wings', 'SKU-WINGS', 'Alitas de pollo', 'kg', 14000, true, 4, 'Proveedor local'),
    inv('inv_shrimp', 'SKU-SHRIMP', 'Camarón', 'kg', 48000, true, 3, 'Proveedor local'),
    inv('inv_squid', 'SKU-SQUID', 'Calamar', 'kg', 38000, true, 3, 'Proveedor local'),
    inv('inv_salmon', 'SKU-SALMON', 'Salmón fresco', 'kg', 70000, true, 3, 'Proveedor local'),
    inv('inv_tuna', 'SKU-TUNA', 'Atún', 'kg', 52000, true, 3, 'Proveedor local'),
    inv('inv_rice', 'SKU-RICE-SUSHI', 'Arroz para sushi', 'kg', 9000, false, 180, 'Proveedor local'),
    inv('inv_glutinous', 'SKU-RICE-MOCHI', 'Harina de arroz glutinoso', 'kg', 14000, false, 120, 'Proveedor local'),
    inv('inv_eggs', 'SKU-NITAMAGO', 'Huevos (nitamago)', 'u', 600, true, 10, 'Proveedor local'),
    inv('inv_lemon', 'SKU-LEMON', 'Limón', 'kg', 5000, true, 10, 'Plaza de mercado'),
  ];

  // BTL pieces. The schedule QR, the menu QR on the table and the delivery-box card are
  // the business's own pieces; the neighbourhood flyer is an example kept for the demo.
  const campaigns: Campaign[] = [
    {
      id: 'camp_entregas', name: 'Un abrazo para llevar (tarjeta en la entrega)', slug: 'abrazo', objective: 'reactivation', status: 'active',
      startDate: '2026-09-01T00:00:00Z', endDate: '2027-03-31T23:59:59Z', budgetMinor: 600000, branchIds: ['branch_central'], languages: ['es', 'en'],
      fallbackDestination: '/menu', targetKpis: { scans: 400, leads: 120, orders: 80, roas: 6 }, targetCostPerOrder: 6000, floorCostPerOrder: 12000,
      createdAt: '2026-08-25T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
    },
    {
      id: 'camp_ritmo', name: 'Cada día tiene su ritmo (QR de horario)', slug: 'ritmo', objective: 'awareness', status: 'active',
      startDate: '2026-08-01T00:00:00Z', endDate: '2027-07-31T23:59:59Z', budgetMinor: 250000, branchIds: ['branch_central'], languages: ['es'],
      fallbackDestination: '/', targetKpis: { scans: 600, leads: 0, orders: 40, roas: 4 }, targetCostPerOrder: 5000, floorCostPerOrder: 10000,
      createdAt: '2026-07-25T00:00:00Z', updatedAt: '2026-08-01T00:00:00Z',
    },
    {
      id: 'camp_carta', name: 'La carta en tu mesa (QR de mesa)', slug: 'carta', objective: 'trial', status: 'active',
      startDate: '2026-08-01T00:00:00Z', endDate: '2027-07-31T23:59:59Z', budgetMinor: 300000, branchIds: ['branch_central'], languages: ['es', 'en', 'ja'],
      fallbackDestination: '/menu', targetKpis: { scans: 900, leads: 0, orders: 500, roas: 20 }, targetCostPerOrder: 1500, floorCostPerOrder: 4000,
      createdAt: '2026-07-25T00:00:00Z', updatedAt: '2026-08-01T00:00:00Z',
    },
    {
      id: 'camp_vecinos', name: 'Flyer para vecinos (ejemplo)', slug: 'vecinos', objective: 'lead_gen', status: 'ended',
      startDate: '2026-09-15T00:00:00Z', endDate: '2026-10-31T23:59:59Z', budgetMinor: 450000, branchIds: ['branch_central'], languages: ['es'],
      fallbackDestination: '/menu', targetKpis: { scans: 250, leads: 80, orders: 40, roas: 4 }, targetCostPerOrder: 9000, floorCostPerOrder: 15000,
      createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-10-31T00:00:00Z',
    },
  ];

  const touchpoints: Touchpoint[] = [];

  const coupons: Coupon[] = [
    {
      id: 'coup_abrazo', code: 'ABRAZO', campaignId: 'camp_entregas', type: 'free_item', value: 0, freeItemId: 'drink_limonada',
      minSubtotalMinor: 40000, perCustomerLimit: 1, totalCap: 300, redeemedCount: 0,
      validFrom: '2026-09-01T00:00:00Z', validTo: '2027-03-31T23:59:59Z', channels: ['online', 'in_person'], orderTypes: ['dine_in', 'takeaway', 'delivery'],
      stackable: false, stacksWithLoyalty: false, firstOrderOnly: false, requiresLead: true, status: 'active',
    },
    {
      id: 'coup_vecinos', code: 'VECINOS10', campaignId: 'camp_vecinos', type: 'percent', value: 1000, minSubtotalMinor: 50000,
      perCustomerLimit: 1, totalCap: 200, redeemedCount: 0,
      validFrom: '2026-09-15T00:00:00Z', validTo: '2026-10-31T23:59:59Z', channels: ['online', 'in_person'], orderTypes: ['dine_in', 'takeaway', 'delivery'],
      stackable: false, stacksWithLoyalty: false, firstOrderOnly: true, requiresLead: true, status: 'active',
    },
  ];

  // Stable short codes for printed pieces (the history generator reuses them).
  const qrCodes: QrCode[] = [
    ['qr_caja_01', 'ABRZ0001', 'tp_caja_entrega', 'camp_entregas', '/c/abrazo'],
    ['qr_ritmo_puerta', 'RTMO0001', 'tp_ritmo_puerta', 'camp_ritmo', '/?ver=horario'],
    ['qr_mesa_04', 'MESA0004', 'tp_mesa_04', 'camp_carta', '/menu'],
    ['qr_vecinos_01', 'VCNS0001', 'tp_flyer_vecinos', 'camp_vecinos', '/c/vecinos'],
  ].map(([id, shortCode, touchpointId, campaignId, destination]) => ({
    id, shortCode, touchpointId, campaignId, destination, fallbackDestination: '/menu',
    signature: computeQrSignature(shortCode, touchpointId),
    utm: { source: 'qr', medium: 'qr', campaign: campaignId.slice(5), content: touchpointId.slice(3) },
    validFrom: '2026-08-01T00:00:00Z', validTo: '2027-07-31T23:59:59Z', maxScans: 100000, scansCount: 0, status: 'active',
    design: { fgColor: '#1A0F0D', bgColor: '#F6E7CF', hasLogo: true, dots: true },
    createdAt: '2026-08-01T00:00:00Z', updatedAt: '2026-08-01T00:00:00Z',
  }));

  const today = new Date().toISOString().slice(0, 10);
  const resv = (id: string, timeSlot: string, partySize: number, tableId: string, name: string, phone: string, status: Reservation['status'], specialRequests?: string): Reservation => ({
    id, token: `tok_${id}`, branchId: 'branch_central', date: today, timeSlot, partySize, area: 'main_room', tableId,
    guestInfo: { name, email: '', phone, specialRequests },
    depositAmountMinor: 0, depositStatus: 'waived', status,
    createdAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(), updatedAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
  });
  const reservations: Reservation[] = [
    resv('res_001', '18:00', 6, 'mesa_grande', 'Laura Gómez', '+573105559812', 'confirmed', 'Cumpleaños de mi hija: le encanta Totoro.'),
    resv('res_002', '19:00', 2, 'mesa_3', 'Andrés Ramírez', '+573004443322', 'seated'),
    resv('res_003', '19:30', 4, 'mesa_5', 'Familia Castro', '+573159998877', 'confirmed', 'Una persona alérgica a mariscos.'),
  ];

  // Legacy collections kept for the in-memory datastore; the history generator builds the real ones.
  const distributionLogs: DistributionLog[] = [];
  const costEntries: CostEntry[] = [];
  const statsDaily: StatsDaily[] = [];
  const orders: Order[] = [];

  return {
    branches,
    staffUsers,
    customers,
    menuItems,
    inventoryItems,
    campaigns,
    touchpoints,
    coupons,
    qrCodes,
    distributionLogs,
    costEntries,
    statsDaily,
    orders,
    reservations,
  };
}
