export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_LABELS = ['31', '62', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'] as const;
export const EQ_BAND_NAMES = [
  'Саб-бас, 31 Гц',
  'Бас, 62 Гц',
  'Низкие, 125 Гц',
  'Нижняя середина, 250 Гц',
  'Середина, 500 Гц',
  'Средняя середина, 1 кГц',
  'Верхняя середина, 2 кГц',
  'Присутствие, 4 кГц',
  'Ясность, 8 кГц',
  'Воздух, 16 кГц',
] as const;

export const EQ_MIN_GAIN = -12;
export const EQ_MAX_GAIN = 12;
export const EQ_MIN_PREAMP = -12;
export const EQ_MAX_PREAMP = 6;

export type EqCategory = 'base' | 'genre' | 'tone';

export interface EqPreset {
  id: string;
  name: string;
  style: string;
  description: string;
  bands: number[];
  preamp: number;
  category: EqCategory;
}

export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'horizon',
    name: 'Horizon',
    style: 'Фирменный · универсальный',
    description: 'Плотный тёмный низ, собранная середина и прохладный воздух сверху. Фирменная подпись Horizon.',
    bands: [2.5, 2.0, 1.2, 0.4, -0.4, 0, 0.8, 1.8, 2.4, 2.0],
    preamp: -1.5,
    category: 'base',
  },
  {
    id: 'flat',
    name: 'Flat',
    style: 'Нейтральный · эталон',
    description: 'Сигнал без окрашивания. Честная точка отсчёта, если хочется услышать исходник как есть.',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    preamp: 0,
    category: 'base',
  },
  {
    id: 'night',
    name: 'Night Drive',
    style: 'Ночной · приглушённый',
    description: 'Тёплый низ и мягкие, притемнённые верха. Для поздних часов, наушников и тихой громкости.',
    bands: [3.0, 2.5, 1.5, 0.2, -0.4, -0.8, -1.2, -1.8, -2.2, -2.2],
    preamp: -1.0,
    category: 'base',
  },
  {
    id: 'rock',
    name: 'Rock',
    style: 'Рок · панч и драйв',
    description: 'Атакующий низ, подчёркнутая середина и яркие тарелки. Гитары и бочка звучат плотнее и злее.',
    bands: [4.5, 3.5, 2.0, 0, -1.5, -0.5, 1.5, 3.0, 4.5, 4.0],
    preamp: -2.5,
    category: 'genre',
  },
  {
    id: 'metal',
    name: 'Metal',
    style: 'Метал · тяжёлый низ',
    description: 'Максимальная атака низа, вырезанная грязь в нижней середине и агрессивный верх для риффов.',
    bands: [5.0, 4.5, 2.5, -0.5, -2.5, -1.5, 1.0, 3.5, 5.0, 5.0],
    preamp: -3.5,
    category: 'genre',
  },
  {
    id: 'pop',
    name: 'Pop',
    style: 'Поп · яркая середина',
    description: 'Чистый вокал, мягкий низ и искрящийся верх. Песня звучит ближе, громче и светлее.',
    bands: [-1.0, 0.5, 2.5, 3.0, 2.5, 1.0, 0, 0.5, 1.5, 2.0],
    preamp: -1.5,
    category: 'genre',
  },
  {
    id: 'hiphop',
    name: 'Hip-Hop',
    style: 'Хип-хоп · глубокий саб',
    description: 'Глубокий саб-бас и плотный кик, ровная середина, чтобы бит и речитатив не спорили друг с другом.',
    bands: [6.5, 5.5, 3.5, 1.5, -0.5, 0, 1.0, 2.0, 2.5, 1.5],
    preamp: -3.5,
    category: 'genre',
  },
  {
    id: 'electronic',
    name: 'Electronic',
    style: 'Электроника · клуб',
    description: 'Быстрый, упругий низ и широкий синтетический верх. Для танцевальной музыки и длинных билдов.',
    bands: [5.0, 4.0, 2.5, 0.5, -1.0, 0.5, 2.0, 3.5, 4.5, 4.0],
    preamp: -3.0,
    category: 'genre',
  },
  {
    id: 'synthwave',
    name: 'Synthwave',
    style: 'Synthwave · неон после полуночи',
    description: 'Тёплый аналоговый низ, широкие пэды и светящийся верх. Сделано для ночных поездок и ретроволн.',
    bands: [5.0, 4.0, 2.5, 1.0, 0, 0.5, 2.0, 3.0, 4.5, 4.5],
    preamp: -3.0,
    category: 'genre',
  },
  {
    id: 'lofi',
    name: 'Lo-Fi',
    style: 'Lo-Fi · тёплая пыль',
    description: 'Приглушённый верх, мягкий тёплый низ и уютная «пыль» на пластинке. Для учёбы, дождя и позднего кофе.',
    bands: [4.0, 3.0, 1.5, -0.5, -1.5, -2.0, -2.5, -2.0, -2.5, -3.0],
    preamp: -1.0,
    category: 'genre',
  },
  {
    id: 'ambient',
    name: 'Ambient',
    style: 'Эмбиент · глубина и воздух',
    description: 'Плавный тёплый низ, чистые высокие и ощущение пространства. Для длинных пейзажей и медитаций.',
    bands: [3.0, 2.5, 1.5, 0.5, 0, 1.0, 2.0, 3.0, 3.5, 3.0],
    preamp: -2.0,
    category: 'genre',
  },
  {
    id: 'jazz',
    name: 'Jazz',
    style: 'Джаз · тёплый деревянный звук',
    description: 'Мягкий контур контрабаса, читаемые духовые и натуральный верх. Тёплый клубный баланс.',
    bands: [3.0, 2.5, 1.5, 0.5, 0, -0.5, 0.5, 2.0, 3.0, 3.0],
    preamp: -1.5,
    category: 'genre',
  },
  {
    id: 'classical',
    name: 'Classical',
    style: 'Классика · сцена и динамика',
    description: 'Ровный естественный тон, чуть прибранный низ и больше воздуха для струнных и большого зала.',
    bands: [2.5, 2.0, 1.0, 0, 0, -0.5, -1.0, 0, 2.0, 3.0],
    preamp: -1.5,
    category: 'genre',
  },
  {
    id: 'acoustic',
    name: 'Acoustic',
    style: 'Акустика · живой звук',
    description: 'Подчёркнутая атака струн и тёплый корпус. Для гитары, фортепиано и камерных записей.',
    bands: [2.0, 1.5, 0.5, 1.0, 1.5, 2.0, 2.0, 2.5, 2.0, 1.5],
    preamp: -1.5,
    category: 'genre',
  },
  {
    id: 'vocal',
    name: 'Vocal',
    style: 'Вокал · разборчивость',
    description: 'Срезает бубнение в низах и выводит голос вперёд — для вокала, подкастов и записей с микрофона.',
    bands: [-2.0, -2.0, -1.0, 1.0, 3.0, 4.5, 4.0, 2.0, 0.5, -1.0],
    preamp: -2.0,
    category: 'genre',
  },
  {
    id: 'rnb',
    name: 'R&B / Soul',
    style: 'R&B · бархат и грув',
    description: 'Тёплый округлый саб, мягкий вокал и сдержанный верх. Бархатная подложка для соул-грува.',
    bands: [4.0, 3.5, 2.0, 1.0, 0, 0.5, 1.0, 1.5, 2.0, 1.5],
    preamp: -2.5,
    category: 'genre',
  },
  {
    id: 'podcast',
    name: 'Podcast',
    style: 'Речь · подкаст и аудиокниги',
    description: 'Убирает гул и резкость, вычищает голос и добавляет разборчивости. Долгие разговоры без усталости.',
    bands: [-4.0, -5.0, -3.0, -1.0, 1.5, 3.5, 4.5, 4.0, 2.0, 0],
    preamp: -1.5,
    category: 'genre',
  },
  {
    id: 'bass',
    name: 'Bass Boost',
    style: 'Тон · бас-буст',
    description: 'Максимальный саб и плотный нижний регистр. Для басовых партий, клубной музыки и проверки сабвуфера.',
    bands: [8.0, 7.0, 5.0, 2.0, 0, 0, 0, 0, 0, 0],
    preamp: -5.0,
    category: 'tone',
  },
  {
    id: 'treble',
    name: 'Treble Boost',
    style: 'Тон · яркие верха',
    description: 'Добавляет воздуха и блеска, не трогая низ. Для тёмных наушников и приглушённых записей.',
    bands: [0, 0, 0, 0, 0, 1.0, 2.5, 4.5, 6.5, 7.5],
    preamp: -1.5,
    category: 'tone',
  },
];

export const EQ_PRESET_BY_ID = new Map(EQ_PRESETS.map((preset) => [preset.id, preset]));
export const AUTO_FALLBACK_PRESET_ID = 'horizon';

export const EQ_CATEGORY_LABELS: Record<EqCategory, string> = {
  base: 'Универсальные',
  genre: 'Жанровые',
  tone: 'Тон и акценты',
};

const GENRE_RULES: Array<[RegExp, string]> = [
  [/synthwave|retrowave|synth.?pop|outrun|синтвейв/i, 'synthwave'],
  [/lo.?fi|chillhop|chill.?hop|лоу.?фай/i, 'lofi'],
  [/ambient|downtempo|chillout|new.?age|drone|эмбиент/i, 'ambient'],
  [/hip.?hop|rap\b|trap\b|grime|phonk|хип.?хоп|рэп/i, 'hiphop'],
  [/r&b|rnb|soul|funk|neo.?soul|соул/i, 'rnb'],
  [/metal|hardcore|metalcore|djent|punk|метал|панк/i, 'metal'],
  [/rock|grunge|indie.?rock|alternative|shoegaze|рок/i, 'rock'],
  [/electronic|electro|edm|house|techno|trance|dubstep|club|drum.?and.?bass|dnb|электрон/i, 'electronic'],
  [/jazz|blues|swing|bossa|джаз|блюз/i, 'jazz'],
  [/classical|orchestra|opera|baroque|soundtrack|score|neoclassical|классик|оркестр/i, 'classical'],
  [/acoustic|folk|country|singer.?songwriter|акуст|фолк/i, 'acoustic'],
  [/vocal|a.?cappella|choral|choir|вокал|хор/i, 'vocal'],
  [/podcast|speech|audiobook|spoken|lecture|voice|подкаст|аудиокниг|речь/i, 'podcast'],
  [/pop|dance.?pop|k.?pop|j.?pop|dream.?pop|indie.?pop|поп/i, 'pop'],
];

export function clampEqGain(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(EQ_MAX_GAIN, Math.max(EQ_MIN_GAIN, Math.round(value * 2) / 2));
}

export function clampEqPreamp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(EQ_MAX_PREAMP, Math.max(EQ_MIN_PREAMP, Math.round(value * 2) / 2));
}

export function normalizeEqBands(input: unknown, fallback: number[]): number[] {
  if (!Array.isArray(input) || input.length !== EQ_FREQUENCIES.length) return [...fallback];
  return input.map((value, index) =>
    typeof value === 'number' && Number.isFinite(value) ? clampEqGain(value) : clampEqGain(fallback[index] ?? 0),
  );
}

export function getEqPreset(id: string): EqPreset {
  return EQ_PRESET_BY_ID.get(id) ?? EQ_PRESET_BY_ID.get(AUTO_FALLBACK_PRESET_ID)!;
}

/** The best known preset for a genre tag. Unknown genres fall back to the Horizon signature. */
export function getPresetForGenre(genre: string | undefined): EqPreset {
  if (genre) {
    for (const [pattern, id] of GENRE_RULES) {
      if (pattern.test(genre)) {
        return EQ_PRESET_BY_ID.get(id) ?? EQ_PRESET_BY_ID.get(AUTO_FALLBACK_PRESET_ID)!;
      }
    }
  }
  return EQ_PRESET_BY_ID.get(AUTO_FALLBACK_PRESET_ID)!;
}

export function eqBandsEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (Math.abs(a[i] - b[i]) > 0.001) return false;
  }
  return true;
}
