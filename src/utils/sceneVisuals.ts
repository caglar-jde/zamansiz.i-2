import {
  baseThemeOf,
  isThemeCategory,
  type CoreThemeCategory,
  type ThemeCategory,
} from './sketchRenderer';

export type SceneSetting =
  | 'minimal_paper'
  | 'tea_room'
  | 'mountain_path'
  | 'arch_study'
  | 'city_dusk'
  | 'quiet_water'
  | 'misty_forest'
  | 'rainy_window'
  | 'open_threshold';

export type SceneMood = 'quiet' | 'tense' | 'luminous' | 'melancholic';

export interface SceneVisualSpec {
  setting: SceneSetting;
  settingLabel: string;
  pose: string;
  prop: string;
  companion: boolean;
  mood: SceneMood;
  symbolLabel: string;
}

export const ALLOWED_SCENE_SETTINGS: ReadonlySet<SceneSetting> = new Set([
  'minimal_paper',
  'tea_room',
  'mountain_path',
  'arch_study',
  'city_dusk',
  'quiet_water',
  'misty_forest',
  'rainy_window',
  'open_threshold',
]);

export const ALLOWED_SCENE_POSES: ReadonlySet<string> = new Set([
  'standing_holding',
  'standing_contemplating',
  'sitting_looking',
  'sitting_hunched',
  'kneeling_mending',
  'desk_creating',
  'walking_contemplating',
  'looking_up_light',
  'arms_open_release',
]);

export const ALLOWED_SCENE_PROPS: ReadonlySet<string> = new Set([
  'compass_needle',
  'lighthouse_beam',
  'balance_scale',
  'key_threshold',
  'paper_boat',
  'mask_truth',
  'mountain_flag',
  'heart_thread',
  'hourglass',
  'book_pages',
  'mirror_reflection',
  'lantern_light',
  'candle_flame',
  'phone_glow',
  'tea_bowl',
  'flower_bloom',
  'bridge_path',
  'boulder_hill',
  'sun_leaves',
  'thought_tangle',
  'umbrella_rain',
  'open_bird',
  'bowl_whole',
  'bowl_broken',
  'bowl_gold',
]);

/**
 * Props that belong in the scene environment (horizon, sky, ground, or above the character)
 * rather than cradled directly inside the stick-figure's hands.
 */
export const ENVIRONMENTAL_SCENE_PROPS: ReadonlySet<string> = new Set([
  'boulder_hill',
  'lighthouse_beam',
  'bridge_path',
  'mountain_flag',
  'sun_leaves',
  'open_bird',
  'thought_tangle',
]);

export function isEnvironmentalProp(prop: string): boolean {
  return ENVIRONMENTAL_SCENE_PROPS.has(prop);
}

export const SCENE_SETTING_LABELS: Record<SceneSetting, string> = {
  minimal_paper: 'Sade Kâğıt & Odak',
  tea_room: 'Çay & Karşılıklı Sohbet',
  mountain_path: 'Ufuk & Yolculuk',
  arch_study: 'Kemer & İçsel Işık',
  city_dusk: 'Şehir Alacakaranlığı',
  quiet_water: 'Dingin Su & Yansıma',
  misty_forest: 'Sisli Koruluk',
  rainy_window: 'Yağmurlu Pencere',
  open_threshold: 'Açık Eşik & Yeni Ufuk',
};

export const SCENE_PROP_LABELS: Record<string, string> = {
  compass_needle: 'Pusula & Yön',
  lighthouse_beam: 'Deniz Feneri',
  balance_scale: 'Denge Terazisi',
  key_threshold: 'Anahtar & Yeni Kapı',
  paper_boat: 'Kâğıt Gemi',
  mask_truth: 'Maske & Gerçek Yüz',
  mountain_flag: 'Zirve & Hedef',
  heart_thread: 'Bağ & Kırmızı İp',
  hourglass: 'Kum Saati (Zaman)',
  book_pages: 'Açık Kitap',
  mirror_reflection: 'Ayna & İçsel Yansıma',
  lantern_light: 'Yol Feneri',
  candle_flame: 'Yanan Mum',
  phone_glow: 'Telefon & Bildirim',
  tea_bowl: 'Sıcak Çay Fincanı',
  flower_bloom: 'Filizlenen Çiçek',
  bridge_path: 'Geçiş Köprüsü',
  boulder_hill: 'Taş & Yokuş (Yük)',
  sun_leaves: 'Güneş & Yaprak',
  thought_tangle: 'Zihin Düğümü',
  umbrella_rain: 'Şemsiye & Yağmur',
  open_bird: 'Özgür Kuşlar',
  bowl_whole: 'Kusursuz Kâse',
  bowl_broken: 'Kırık Parçalar',
  bowl_gold: 'Altınla Onarılan Kâse',
};

export const SCENE_POSE_LABELS: Record<string, string> = {
  standing_holding: 'Ayakta & Tutan',
  standing_contemplating: 'Ayakta & İzleyen',
  sitting_looking: 'Oturup Düşünen',
  sitting_hunched: 'Kapanmış & Ağırlaşan',
  kneeling_mending: 'Diz Çöküp Onaran',
  desk_creating: 'Masada Üreten',
  walking_contemplating: 'Yürüyen & Sorgulayan',
  looking_up_light: 'Işığa Bakan',
  arms_open_release: 'Kollarını Açan & Özgürleşen',
};

export interface PropRecommendation {
  prop: string;
  label: string;
  reason: string;
}

function normalizeTr(text: string): string {
  return (text || '').toLocaleLowerCase('tr-TR');
}

function isKintsugiOrCeramicContext(text: string): boolean {
  return /(kintsugi|seramik|porselen|k[âa]se|çömlek|altın tozu|altınla onar|kırık parça|çatlakları altın|kırıldığın yer|broken bowl|pottery|ceramic)/.test(
    text,
  );
}

/**
 * Automatically infers the most fitting ThemeCategory (color atmosphere & music mood)
 * directly from the story topic and scene texts.
 */
export function inferThemeCategoryFromContent(params: {
  topic?: string;
  scenes?: Array<{title?: string; caption?: string; voiceover?: string}>;
  explicitCategory?: string;
  fallback?: ThemeCategory;
}): ThemeCategory {
  const topicNorm = normalizeTr(params.topic ?? '');
  const scenesNorm = normalizeTr(
    (params.scenes ?? [])
      .map((s) => `${s.title ?? ''} ${s.caption ?? ''} ${s.voiceover ?? ''}`)
      .join(' '),
  );

  const rules: Array<{
    category: ThemeCategory;
    strong: RegExp;
    medium: RegExp;
  }> = [
    {
      category: 'japon',
      strong:
        /(kintsugi|wabi[\s-]?sabi|ikigai|ichigo|kaizen|shoganai|komorebi|shinrin|mono no aware|japon|samuray|zen\b|çay seremonisi)/g,
      medium: /(seramik|altın tozu|kusursuzluk|sadeliğin|doğal akış)/g,
    },
    {
      category: 'stoacilik',
      strong:
        /(stoac|marcus aurelius|seneca|epiktetos|epictetus|amor fati|memento mori|premeditatio|kontrol edemediğin|irade disiplini)/g,
      medium: /(metanet|tahammül|sükunet|soğukkanlı|kaderini sev|ölümü hatırla)/g,
    },
    {
      category: 'varolus',
      strong:
        /(varoluş|anlamsız|absürt|sisifos|camus|sartre|kierkegaard|nietzsche|viktor frankl|ölüm korkusu|neden yaşıyoruz|hayatın anlamı|boşluk hissi)/g,
      medium: /(hiçlik|yazgı|özgür irade|kendini yarat|büyük boşluk)/g,
    },
    {
      category: 'sosyal_deneyler',
      strong:
        /(sosyal deney|deneyde|psikoloji deneyi|milgram|stanford|asch|bystander|seyirci etkisi|kafes|maymun|plasebo|pavlov|harlow|araştırmacılar)/g,
      medium: /(kalabalık psikolojisi|sürü psikolojisi|itaat|gözlemci|katılımcı)/g,
    },
    {
      category: 'aile',
      strong:
        /(çocukluk|anne\b|baba\b|ebeveyn|aile|büyürken|küçükken|çocukken|evde öğrendi|baba yarası|anne yarası|kardeş|yuva)/g,
      medium: /(çocuk|büyümek|geçmişin izi|evlat|sofra)/g,
    },
    {
      category: 'yalnizlik',
      strong:
        /(yalnızlık|yalnız kal|kimsesiz|tek başına|kalabalıkta yalnız|anlaşılmamak|sessiz oda|sessizce uzaklaş|kendi başına kal)/g,
      medium: /(yalnız|sessizlik|tenha|kimse bilmiyor|içine kapan)/g,
    },
    {
      category: 'iliskiler',
      strong:
        /(ilişki|sevgili|partner|aşk\b|terk edil|aldat|bağlanma|sınır koy|toksik|narsist|duygusal ihmal|aynı çatı|evlilik|sevgi dili|veda et)/g,
      medium: /(karşındaki|sevdiğin|insanlara hayır|onaylanma|kırgınlık|empati|mesafe|affet)/g,
    },
    {
      category: 'psikoloji',
      strong:
        /(aşırı düşün|overthinking|kaygı|anksiyete|zihinsel yorgunluk|tükenmişlik|burnout|travma|bilinçaltı|savunma mekanizma|dopamin|erteleme|özgüven|impostor|depresyon|stres|maske tak|iyiyim demek|bastırılmış)/g,
      medium: /(zihin|beyin|duygu|korku|panik|huzursuz|suçluluk|utanç|gölge benlik|ego|yorgun|dikkat)/g,
    },
    {
      category: 'dogu',
      strong:
        /(lao tzu|tao|budizm|buda\b|buddha|mevlana|rumi|şems|tasavvuf|konfüçyüs|wu wei|karma|nirvana|su gibi ol|bambu)/g,
      medium: /(bilge|derviş|gönül|akışa bırak|nefes|dinginlik|tevekkül)/g,
    },
    {
      category: 'tarih',
      strong:
        /(tarih|antik yunan|roma|osmanlı|imparator|kral|savaş|filozof diyojen|iskender|sokratesin savunması|yüzyıl|efsane|kütüphane)/g,
      medium: /(eski çağ|kadim|hükümdar|meydan|saray|destan)/g,
    },
    {
      category: 'filozof',
      strong:
        /(felsefe|filozof|platon|sokrates|aristoteles|schopenhauer|spinoza|kant|jung|dostoyevski|kafka|mağara alegorisi|hakikat)/g,
      medium: /(düşünür|bilgelik|sorgula|akıl|paradoks|gerçeklik|yanılsama)/g,
    },
    {
      category: 'hayat_dersi',
      strong:
        /(hayat dersi|zamanın değeri|geç kal|pişmanlık|olgunlaş|büyümek|cesaret|değişim|başlangıç|sabır|denge|öncelik)/g,
      medium: /(hayat|ömür|zaman|yolculuk|adım|karar|bırakmak|huzur)/g,
    },
  ];

  const scores = new Map<ThemeCategory, number>();
  for (const rule of rules) {
    const topicStrong = (topicNorm.match(rule.strong) ?? []).length;
    const topicMedium = (topicNorm.match(rule.medium) ?? []).length;
    const sceneStrong = (scenesNorm.match(rule.strong) ?? []).length;
    const sceneMedium = (scenesNorm.match(rule.medium) ?? []).length;
    const score = topicStrong * 4.5 + topicMedium * 1.6 + sceneStrong * 2.2 + sceneMedium * 0.7;
    scores.set(rule.category, score);
  }

  // Respect explicit AI suggestion as a moderate prior unless text strongly indicates another category
  if (params.explicitCategory && isThemeCategory(params.explicitCategory)) {
    const prev = scores.get(params.explicitCategory) ?? 0;
    scores.set(params.explicitCategory, prev + 2.4);
  }

  let bestCategory: ThemeCategory =
    params.explicitCategory && isThemeCategory(params.explicitCategory)
      ? params.explicitCategory
      : params.fallback && isThemeCategory(params.fallback)
        ? params.fallback
        : 'psikoloji';
  let bestScore = -1;

  for (const [cat, score] of scores.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestCategory = cat;
    }
  }

  if (bestScore <= 0.1) {
    return params.fallback && isThemeCategory(params.fallback)
      ? params.fallback
      : 'hayat_dersi';
  }

  return bestCategory;
}

/**
 * Returns 4–5 logical, scenario-matched symbolic object recommendations for a given scene.
 */
export function getRecommendedPropsForScene(params: {
  topic: string;
  title?: string;
  caption?: string;
  voiceover?: string;
  category: ThemeCategory;
  sceneIndex?: number;
}): PropRecommendation[] {
  const combined = normalizeTr(
    `${params.topic} ${params.title ?? ''} ${params.caption ?? ''} ${params.voiceover ?? ''}`,
  );
  const picks: Array<{prop: string; reason: string}> = [];
  const pushUnique = (prop: string, reason: string) => {
    if (!ALLOWED_SCENE_PROPS.has(prop)) return;
    if (picks.some((p) => p.prop === prop)) return;
    picks.push({prop, reason});
  };

  if (isKintsugiOrCeramicContext(combined)) {
    pushUnique('bowl_gold', 'Onarım ve izlerin değeri');
    pushUnique('bowl_broken', 'Kırılma ve yüzleşme anı');
    pushUnique('flower_bloom', 'Yeniden filizlenme');
    pushUnique('key_threshold', 'Yeni başlangıç eşiği');
  }
  if (/(aşırı düşün|overthinking|kaygı|anksiyete|zihin|kafanın içi|düğüm|gürültü|yorgun|tüken|panik|stres)/.test(combined)) {
    pushUnique('thought_tangle', 'Zihindeki karmaşa ve yoğun düşünce');
    pushUnique('candle_flame', 'Sakinleşme ve içsel odak');
    pushUnique('balance_scale', 'Zihin ve enerji dengesi');
    pushUnique('open_bird', 'Zihni özgür bırakmak');
  }
  if (/(yağmur|hüzün|ağla|gözyaş|acı|yas|keder|soğuk|fırtına|rain|grief|tears)/.test(combined)) {
    pushUnique('umbrella_rain', 'Zor havada kendini korumak');
    pushUnique('lantern_light', 'Karanlıkta küçük bir ışık');
    pushUnique('paper_boat', 'Duyguyu akışa bırakmak');
  }
  if (/(zaman|saat|geç kal|ömür|acele|bekle|time|late|rush)/.test(combined)) {
    pushUnique('hourglass', 'Geçen zaman ve farkındalık');
    pushUnique('compass_needle', 'Doğru yönü bulmak');
    pushUnique('paper_boat', 'Akışa bırakmak');
  }
  if (/(telefon|ekran|bildirim|sosyal medya|dopamin|dikkat|phone|screen)/.test(combined)) {
    pushUnique('phone_glow', 'Dijital gürültü ve dikkat');
    pushUnique('candle_flame', 'Sakinleşme ve içsel odak');
    pushUnique('compass_needle', 'Kendi pusulana dönüş');
  }
  if (/(maske|sahte|rol|kıyas|başkaları|onay|gölge|ayna|kendin|iyiyim|mirror|mask|compare|shadow)/.test(combined)) {
    pushUnique('mask_truth', 'Toplumsal maskeyi indirmek');
    pushUnique('mirror_reflection', 'Kendinle dürüst yüzleşme');
    pushUnique('key_threshold', 'Özgürleşme kapısı');
  }
  if (/(ilişki|sevgi|yalnız|bağ|sınır|veda|insan|sohbet|dinle|partner|friend|love|boundary)/.test(combined)) {
    pushUnique('heart_thread', 'Görünmez duygusal bağ');
    pushUnique('tea_bowl', 'Samimi paylaşım anı');
    pushUnique('bridge_path', 'İki insan arasındaki köprü');
    pushUnique('balance_scale', 'Sağlıklı sınırlar ve denge');
  }
  if (/(filozof|stoac|seneca|marcus|platon|nietzsche|camus|sisifos|bilgelik|felsefe|kitap|philosoph|stoic)/.test(combined)) {
    pushUnique('book_pages', 'Kadim bilgelik ve düşünce');
    pushUnique('lighthouse_beam', 'Karanlıkta yol gösteren akıl');
    pushUnique('boulder_hill', 'İrade ve sabır sınavı');
    pushUnique('balance_scale', 'Stoacı içsel denge');
  }
  if (/(özgür|bırak|hafifle|rahatla|nefes al|huzur|ferahla|kurtul|kanat|kuş|freedom|release)/.test(combined)) {
    pushUnique('open_bird', 'Bırakmak ve hafifleme');
    pushUnique('key_threshold', 'Yeni bir kapı açmak');
    pushUnique('sun_leaves', 'Yeniden nefes ve tazelik');
  }
  if (/(yol|hedef|zirve|cesaret|değişim|karar|korku|adım|journey|courage|goal|change)/.test(combined)) {
    pushUnique('compass_needle', 'Yön ve kararlılık');
    pushUnique('mountain_flag', 'Adım adım zirveye çıkış');
    pushUnique('key_threshold', 'Yeni bir kapı açmak');
    pushUnique('lighthouse_beam', 'Belirsizlikte rehber ışık');
  }

  const byCategory: Record<CoreThemeCategory, Array<{prop: string; reason: string}>> = {
    hayat_dersi: [
      {prop: 'compass_needle', reason: 'Hayatta yön duygusu'},
      {prop: 'hourglass', reason: 'Zamanın kıymeti'},
      {prop: 'lighthouse_beam', reason: 'Zor anda rehber ışık'},
      {prop: 'key_threshold', reason: 'Farkındalık eşiği'},
      {prop: 'open_bird', reason: 'Hafifleme ve yeni ufuk'},
    ],
    filozof: [
      {prop: 'book_pages', reason: 'Felsefi derinlik'},
      {prop: 'balance_scale', reason: 'Akıl ve duygu dengesi'},
      {prop: 'lighthouse_beam', reason: 'Hakikat ve berraklık'},
      {prop: 'boulder_hill', reason: 'Dayanıklılık ve anlam'},
      {prop: 'lantern_light', reason: 'Arayış ve sorgulama'},
    ],
    psikoloji: [
      {prop: 'thought_tangle', reason: 'Zihin karmaşası ve yük'},
      {prop: 'mask_truth', reason: 'İçsel gerçeklik ve savunma'},
      {prop: 'mirror_reflection', reason: 'Öz farkındalık'},
      {prop: 'candle_flame', reason: 'Zihinsel dinginlik'},
      {prop: 'open_bird', reason: 'Duygusal özgürleşme'},
    ],
    iliskiler: [
      {prop: 'heart_thread', reason: 'Bağlanma ve yakınlık'},
      {prop: 'tea_bowl', reason: 'Birlikte anda kalmak'},
      {prop: 'bridge_path', reason: 'Empati ve iletişim'},
      {prop: 'umbrella_rain', reason: 'Mesafe ve korunma'},
      {prop: 'paper_boat', reason: 'Akışına bırakmak ve veda'},
    ],
  };

  for (const item of byCategory[baseThemeOf(params.category)]) {
    if (picks.length >= 5) break;
    pushUnique(item.prop, item.reason);
  }

  return picks.slice(0, 5).map((p) => ({
    prop: p.prop,
    label: SCENE_PROP_LABELS[p.prop] ?? p.prop,
    reason: p.reason,
  }));
}

export type SceneFlowPresetId =
  | 'auto'
  | 'nature_journey'
  | 'city_solitude'
  | 'wisdom_chamber'
  | 'dialogue_empathy';

export interface SceneFlowStepPreset {
  setting: SceneSetting;
  pose: string;
  prop: string;
  companion: boolean;
  mood: SceneMood;
}

export interface SceneFlowPreset {
  id: SceneFlowPresetId;
  label: string;
  description: string;
  steps?: SceneFlowStepPreset[];
}

export const SCENE_FLOW_PRESETS: SceneFlowPreset[] = [
  {
    id: 'auto',
    label: 'Senaryoya Özel (Otomatik)',
    description: 'Her sahnenin metnine ve konusuna göre farklı mekânlar üretir',
  },
  {
    id: 'nature_journey',
    label: 'Doğa & Ufuk Yolculuğu',
    description: 'Sisli koruluk, dingin göl yansıması ve gün doğumu dağ yolu',
    steps: [
      {setting: 'misty_forest', pose: 'standing_holding', prop: 'lantern_light', companion: false, mood: 'quiet'},
      {setting: 'quiet_water', pose: 'sitting_looking', prop: 'mirror_reflection', companion: false, mood: 'melancholic'},
      {setting: 'mountain_path', pose: 'walking_contemplating', prop: 'boulder_hill', companion: false, mood: 'tense'},
      {setting: 'misty_forest', pose: 'kneeling_mending', prop: 'flower_bloom', companion: false, mood: 'quiet'},
      {setting: 'open_threshold', pose: 'arms_open_release', prop: 'open_bird', companion: false, mood: 'luminous'},
    ],
  },
  {
    id: 'city_solitude',
    label: 'Şehir & Modern Yalnızlık',
    description: 'Gece silüeti, yağmurlu pencere, ekran ışığı ve içsel arınma',
    steps: [
      {setting: 'city_dusk', pose: 'standing_holding', prop: 'phone_glow', companion: false, mood: 'tense'},
      {setting: 'rainy_window', pose: 'sitting_hunched', prop: 'thought_tangle', companion: false, mood: 'melancholic'},
      {setting: 'quiet_water', pose: 'sitting_looking', prop: 'mirror_reflection', companion: false, mood: 'melancholic'},
      {setting: 'arch_study', pose: 'desk_creating', prop: 'candle_flame', companion: false, mood: 'quiet'},
      {setting: 'open_threshold', pose: 'arms_open_release', prop: 'open_bird', companion: false, mood: 'luminous'},
    ],
  },
  {
    id: 'wisdom_chamber',
    label: 'Bilgelik & İç Mekân',
    description: 'Kemerli çalışma odası, kitaplar, yanan mum ve altın ışık',
    steps: [
      {setting: 'arch_study', pose: 'sitting_looking', prop: 'book_pages', companion: false, mood: 'quiet'},
      {setting: 'minimal_paper', pose: 'standing_holding', prop: 'hourglass', companion: false, mood: 'tense'},
      {setting: 'arch_study', pose: 'sitting_hunched', prop: 'candle_flame', companion: false, mood: 'melancholic'},
      {setting: 'tea_room', pose: 'desk_creating', prop: 'balance_scale', companion: false, mood: 'quiet'},
      {setting: 'open_threshold', pose: 'looking_up_light', prop: 'sun_leaves', companion: false, mood: 'luminous'},
    ],
  },
  {
    id: 'dialogue_empathy',
    label: 'İki Figür & Sohbet',
    description: 'Çay odası, karşılıklı paylaşım, köprü ve birlikte yürüyüş',
    steps: [
      {setting: 'tea_room', pose: 'sitting_looking', prop: 'tea_bowl', companion: true, mood: 'quiet'},
      {setting: 'city_dusk', pose: 'walking_contemplating', prop: 'bridge_path', companion: true, mood: 'tense'},
      {setting: 'rainy_window', pose: 'sitting_looking', prop: 'heart_thread', companion: true, mood: 'melancholic'},
      {setting: 'tea_room', pose: 'sitting_looking', prop: 'candle_flame', companion: true, mood: 'luminous'},
      {setting: 'open_threshold', pose: 'looking_up_light', prop: 'flower_bloom', companion: true, mood: 'luminous'},
    ],
  },
];

interface ScoredCandidate<T extends string> {
  value: T;
  score: number;
}

function pickBestCandidate<T extends string>(
  candidates: ScoredCandidate<T>[],
  avoidSet?: ReadonlySet<string>,
  avoidLast?: string,
): T {
  const sorted = [...candidates].sort((a, b) => {
    const aPenalty =
      (avoidSet?.has(a.value) ? 5.5 : 0) + (avoidLast === a.value ? 8.5 : 0);
    const bPenalty =
      (avoidSet?.has(b.value) ? 5.5 : 0) + (avoidLast === b.value ? 8.5 : 0);
    return b.score - bPenalty - (a.score - aPenalty);
  });
  return sorted[0].value;
}

function scoreSettingsForScene(
  sceneText: string,
  fullText: string,
  category: ThemeCategory,
  idx: number,
  explicitSetting?: string,
): ScoredCandidate<SceneSetting>[] {
  const scores = new Map<SceneSetting, number>();
  const add = (s: SceneSetting, pts: number) => {
    scores.set(s, (scores.get(s) ?? 0) + pts);
  };

  // Initialize all allowed settings with tiny baseline
  for (const s of ALLOWED_SCENE_SETTINGS) {
    scores.set(s, 0.1);
  }

  // Concrete scene text signals (highest priority)
  if (/(yağmur|pencere|gece|uykusuz|hüzün|ağla|gözyaş|yalnız oda|evde|duvar|tavan|içine kapan|keder|yas|bunaldı|daraldı|rain|window|insomnia|grief)/.test(sceneText)) {
    add('rainy_window', 6.2);
  }
  if (/(telefon|ekran|bildirim|şehir|kalabalık|koştur|sosyal medya|dopamin|hız|gürültü|sokak|trafik|iş yer|ofis|phone|screen|city|rush|crowd)/.test(sceneText)) {
    add('city_dusk', 6.0);
  }
  if (/(çay|sofra|misafir|buluşma|ichigo|kahve|otur|sohbet|masada|aynı çatı|evlilik|aile|yemek|tea|table|guest|dinner)/.test(sceneText)) {
    add('tea_room', 5.8);
  }
  if (/(ayna|yansıma|su\b|deniz|göl|kıyı|sessiz|hatıra|geçmiş|yüzleş|derinlik|durgun|dalg|mirror|water|lake|reflect|memory|silence)/.test(sceneText)) {
    add('quiet_water', 5.6);
  }
  if (/(dağ|tepe|zirve|yol|yürü|sisifos|yokuş|tırman|uzak|adım|yük|ağır|mountain|path|hill|walk|journey|climb)/.test(sceneText)) {
    add('mountain_path', 5.6);
  }
  if (/(orman|ağaç|çiçek|tohum|yaprak|sabır|doğa|mevsim|filiz|bahar|kök|bambu|forest|tree|flower|bloom|nature|patience)/.test(sceneText)) {
    add('misty_forest', 5.6);
  }
  if (/(filozof|kitap|seneca|platon|marcus|stoac|nietzsche|camus|jung|schopenhauer|epiktetos|bilgelik|mum|felsefe|kütüphane|çalışma|yazı|book|philosoph|wisdom|candle)/.test(sceneText)) {
    add('arch_study', 5.4);
  }
  if (/(kapı|eşik|özgür|bırak|yeni başlangıç|ufuk|çıkış|hafifle|ferahla|kurtul|nefes al|aydınlık|sabah|door|threshold|freedom|let go|dawn|release)/.test(sceneText)) {
    add('open_threshold', 6.0);
  }
  if (/(maske|iyiyim|sahte|rol yap|herkese)/.test(sceneText)) {
    add('minimal_paper', 4.6);
    add('city_dusk', 3.4);
  } else if (/(aşırı düşün|kaygı|zihin|kafa|düğüm|karmaşa|bastır)/.test(sceneText)) {
    add('rainy_window', 3.4);
    add('minimal_paper', 2.6);
    add('city_dusk', 2.2);
  }

  // Topic context gentle cues
  if (/(ichigo|çay seremonisi|sofra)/.test(fullText) && idx !== 4) {
    add('tea_room', 2.5);
  }
  if (idx === 4) {
    // Closing scenes tend to open up toward horizon, threshold, or nature
    add('open_threshold', 2.2);
    add('mountain_path', 1.4);
    add('misty_forest', 1.2);
  }

  // Progressive 5-scene arc tailored by category so every story naturally evolves across 5 beats
  const categoryArcs: Record<CoreThemeCategory, SceneSetting[]> = {
    hayat_dersi: [
      'minimal_paper',
      'city_dusk',
      'quiet_water',
      'arch_study',
      'open_threshold',
    ],
    filozof: [
      'arch_study',
      'mountain_path',
      'quiet_water',
      'arch_study',
      'open_threshold',
    ],
    psikoloji: [
      'rainy_window',
      'city_dusk',
      'quiet_water',
      'arch_study',
      'open_threshold',
    ],
    iliskiler: [
      'tea_room',
      'rainy_window',
      'quiet_water',
      'tea_room',
      'open_threshold',
    ],
  };
  const arcSetting = categoryArcs[baseThemeOf(category)][idx];
  add(arcSetting, 2.4);

  // Give AI explicitSetting a balanced weight (helps when text is abstract, but loses to strong concrete text signals)
  if (explicitSetting && ALLOWED_SCENE_SETTINGS.has(explicitSetting as SceneSetting)) {
    add(explicitSetting as SceneSetting, 3.6);
  }

  return Array.from(scores.entries()).map(([value, score]) => ({value, score}));
}

function scorePropsForScene(
  sceneText: string,
  fullText: string,
  category: ThemeCategory,
  idx: number,
  explicitProp?: string,
): ScoredCandidate<string>[] {
  const scores = new Map<string, number>();
  const add = (p: string, pts: number) => {
    scores.set(p, (scores.get(p) ?? 0) + pts);
  };

  for (const p of ALLOWED_SCENE_PROPS) {
    scores.set(p, 0.1);
  }

  const allowKintsugi = isKintsugiOrCeramicContext(fullText);

  // Concrete semantic prop signals directly from THIS scene's text
  if (allowKintsugi && /(kintsugi|altınla|altın toz|onarım|gold|mend)/.test(sceneText)) {
    add('bowl_gold', 8.5);
  }
  if (allowKintsugi && /(kırıl|çatlak|parça|düşür|broken|shatter|crack)/.test(sceneText)) {
    add('bowl_broken', 8.2);
  }
  if (allowKintsugi && /(kusursuz|sağlam|k[âa]se|kintsugi)/.test(sceneText)) {
    add('bowl_whole', 7.5);
  }

  if (/(aşırı düşün|overthinking|kafanın içi|zihin gürültü|düşünce düğüm|kaygı|anksiyete|vesvese|senaryo kur|kafanda|zihinsel yorgun|stres|bunal|panik|overthink|anxiety|spiral)/.test(sceneText)) {
    add('thought_tangle', 8.2);
  }
  if (/(yağmur|fırtına|gözyaş|ağla|hüzün|keder|yas|ıslan|koru|şemsiye|rain|storm|tears|grief|umbrella)/.test(sceneText)) {
    add('umbrella_rain', 7.8);
  }
  if (/(özgür|bırak|salıver|hafifle|kurtul|kanat|kuş|uç|nefes al|ferahla|rahatla|serbest|freedom|bird|release|let go)/.test(sceneText)) {
    add('open_bird', 7.6);
  }
  if (/(telefon|ekran|bildirim|sosyal medya|dopamin|kaydır|mesaj|phone|screen|scroll|notification)/.test(sceneText)) {
    add('phone_glow', 9.5);
  }
  if (/(çay|sofra|fincan|misafir|ichigo|kahve|tea|cup)/.test(sceneText)) {
    add('tea_bowl', 8.8);
  }
  if (/(kitap|sayfa|oku|yaz|günlük|not|felsefe|seneca|platon|marcus|stoac|book|page|read|philosoph)/.test(sceneText)) {
    add('book_pages', 8.0);
  }
  if (/(zaman|saat|geç kal|ömür|dakika|bekle|yaşlan|vakit|yıllar|ertele|time|clock|hourglass|late|years)/.test(sceneText)) {
    add('hourglass', 7.6);
  }
  if (/(mum|öfke|ateş|karanlık|gece|alev|yan|tüken|ışık yak|candle|flame|anger|dark|burn)/.test(sceneText)) {
    add('candle_flame', 7.2);
  }
  if (/(maske|sahte|rol yap|iyiyim de|gülümseme|sakla|gizle|başkalarına|görünmek|mask|pretend|fake|hide)/.test(sceneText)) {
    add('mask_truth', 8.4);
  }
  if (/(pusula|yön|kaybol|karar|seçim|kararsız|nereye|yolunu|compass|direction|lost|decide)/.test(sceneText)) {
    add('compass_needle', 7.5);
  }
  if (/(denge|terazi|ölçü|sınır|hayır de|adil|eşit|bedel|karşılık|balance|scale|boundary)/.test(sceneText)) {
    add('balance_scale', 7.6);
  }
  if (/(anahtar|kapı|kilit|başlangıç|açmak|eşik|çıkış|key|door|unlock|threshold)/.test(sceneText)) {
    add('key_threshold', 7.5);
  }
  if (/(fener|rehber|deniz feneri|umut ışığı|karanlıkta yol|yol göster|lighthouse|beacon)/.test(sceneText)) {
    add('lighthouse_beam', 7.4);
  }
  if (/(sevgi|bağ|kalp|ilişki|yakınlık|sevmek|duygu|özlem|kırgın|love|bond|heart|connect)/.test(sceneText)) {
    add('heart_thread', 7.6);
  }
  if (/(gemi|akış|sürüklen|nehir|dalga|veda|uzaklaş|bırakmak|boat|drift|flow|farewell)/.test(sceneText)) {
    add('paper_boat', 7.2);
  }
  if (/(zirve|hedef|cesaret|başarı|tırman|mücadele|zafer|summit|goal|peak|courage)/.test(sceneText)) {
    add('mountain_flag', 7.2);
  }
  if (/(ayna|yansıma|kendin|gölge|yüzleş|içine bak|kim olduğun|fark et|mirror|shadow|self|reflect)/.test(sceneText)) {
    add('mirror_reflection', 7.8);
  }
  if (/(yük|taş|sisifos|ağırlık|omuz|taşı|yokuş|dağ|yorul|ezil|boulder|weight|burden|heavy)/.test(sceneText)) {
    add('boulder_hill', 7.6);
  }
  if (/(köprü|geçiş|mesafe|iki kişi|arada|yaklaş|uzak|anlayış|empati|bridge|cross|distance)/.test(sceneText)) {
    add('bridge_path', 7.2);
  }
  if (/(çiçek|filiz|tohum|büyü|bahar|umut|iyileş|yeniden doğ|yeşer|flower|bloom|grow|heal)/.test(sceneText)) {
    add('flower_bloom', 7.4);
  }
  if (/(güneş|yaprak|sabah|ışık|doğa|aydın|huzur|sakin|sun|leaf|dawn|peace)/.test(sceneText)) {
    add('sun_leaves', 6.8);
  }
  if (/(arayış|fener|karanlık|gece yürü|yol bul|yalnız yürü|lantern|search)/.test(sceneText)) {
    add('lantern_light', 6.4);
  }

  // Category-tailored progressive default arc (gentle tie-breaker so concrete text motifs always win)
  const defaultArcByCore: Record<CoreThemeCategory, string[]> = {
    psikoloji: [
      'thought_tangle',
      'mask_truth',
      'mirror_reflection',
      'candle_flame',
      'open_bird',
    ],
    iliskiler: [
      'heart_thread',
      'umbrella_rain',
      'bridge_path',
      'tea_bowl',
      'paper_boat',
    ],
    filozof: [
      'book_pages',
      'boulder_hill',
      'balance_scale',
      'lighthouse_beam',
      'sun_leaves',
    ],
    hayat_dersi: [
      'hourglass',
      'compass_needle',
      'mirror_reflection',
      'key_threshold',
      'open_bird',
    ],
  };
  const arcProp = defaultArcByCore[baseThemeOf(category)][idx];
  add(arcProp, 1.2);

  // Strict guard: NEVER let AI's explicitProp force a Kintsugi ceramic bowl onto an unrelated story!
  const isBowlProp =
    explicitProp === 'bowl_whole' ||
    explicitProp === 'bowl_broken' ||
    explicitProp === 'bowl_gold';

  if (
    explicitProp &&
    ALLOWED_SCENE_PROPS.has(explicitProp) &&
    (!isBowlProp || allowKintsugi)
  ) {
    // Give AI's suggestion solid weight when it's allowed, while concrete text signals (7-8+) still win if AI drifted
    add(explicitProp, 4.4);
  }

  // Penalize bowl props on non-Kintsugi stories so they never leak in
  if (!allowKintsugi) {
    scores.set('bowl_whole', -10);
    scores.set('bowl_broken', -10);
    scores.set('bowl_gold', -10);
  }

  return Array.from(scores.entries()).map(([value, score]) => ({value, score}));
}

function deriveHarmoniousPose(params: {
  sceneText: string;
  setting: SceneSetting;
  prop: string;
  mood: SceneMood;
  idx: number;
  explicitPose?: string;
  avoidLastPose?: string;
}): string {
  const {sceneText, setting, prop, mood, idx, explicitPose, avoidLastPose} = params;

  const isEnv = isEnvironmentalProp(prop);

  // Hard compatibility fixes first so the stick figure never looks physically awkward
  if (prop === 'bowl_broken' || /(diz çök|onar|topla|yapıştır|mend|kneel)/.test(sceneText)) {
    return 'kneeling_mending';
  }
  if (prop === 'umbrella_rain') {
    return avoidLastPose === 'walking_contemplating'
      ? 'standing_holding'
      : 'walking_contemplating';
  }
  if (prop === 'thought_tangle') {
    if (/(yürü|sokak|kalabalık|koş|kaç)/.test(sceneText) && avoidLastPose !== 'walking_contemplating') {
      return 'walking_contemplating';
    }
    return avoidLastPose === 'sitting_hunched' ? 'sitting_looking' : 'sitting_hunched';
  }
  if (prop === 'open_bird' && (idx === 4 || mood === 'luminous')) {
    return 'arms_open_release';
  }

  // Check if explicitPose is valid and physically sensible with this prop/setting
  if (explicitPose && ALLOWED_SCENE_POSES.has(explicitPose)) {
    const awkwardWithEnv = isEnv && explicitPose === 'standing_holding';
    const awkwardWithTea = setting === 'tea_room' && explicitPose === 'walking_contemplating';
    if (!awkwardWithEnv && !awkwardWithTea && explicitPose !== avoidLastPose) {
      return explicitPose;
    }
  }

  // Semantic pose inference from scene text & mood
  if (/(özgür|bırak|hafifle|nefes al|kurtul|kanat|kollarını aç|serbest|release|freedom)/.test(sceneText)) {
    return 'arms_open_release';
  }
  if (/(yorgun|tüken|çök|ağır|bunal|kaygı|keder|hüzün|yalnız|ağla|ezil|exhausted|overwhelm|sad|anxious)/.test(sceneText) && idx < 4) {
    return avoidLastPose === 'sitting_hunched' ? 'sitting_looking' : 'sitting_hunched';
  }
  if (setting === 'tea_room' || prop === 'tea_bowl' || prop === 'book_pages') {
    return idx === 3 ? 'desk_creating' : 'sitting_looking';
  }
  if (setting === 'rainy_window') {
    return mood === 'tense' || mood === 'melancholic' ? 'sitting_hunched' : 'sitting_looking';
  }
  if (setting === 'mountain_path' || setting === 'city_dusk' || prop === 'boulder_hill') {
    return avoidLastPose === 'walking_contemplating'
      ? 'standing_contemplating'
      : 'walking_contemplating';
  }
  if (idx === 4 || setting === 'open_threshold' || /(ışık|umut|gökyüzü|anlam|sabah|light|hope|sky)/.test(sceneText)) {
    return mood === 'luminous' && idx === 4 ? 'arms_open_release' : 'looking_up_light';
  }

  // If prop is environmental, prefer contemplating/walking over holding
  if (isEnv) {
    return avoidLastPose === 'standing_contemplating'
      ? 'walking_contemplating'
      : 'standing_contemplating';
  }

  const poseArc = [
    'standing_holding',
    'sitting_hunched',
    'sitting_looking',
    'desk_creating',
    'looking_up_light',
  ];
  const candidate = poseArc[idx];
  if (candidate === avoidLastPose) {
    return idx % 2 === 0 ? 'standing_contemplating' : 'walking_contemplating';
  }
  return candidate;
}

export function deriveSceneVisualPlan(params: {
  topic: string;
  title?: string;
  caption?: string;
  voiceover?: string;
  category: ThemeCategory;
  sceneIndex: number;
  explicitSetting?: string;
  explicitPose?: string;
  explicitProp?: string;
  explicitCompanion?: boolean;
  explicitMood?: string;
  avoidProps?: ReadonlySet<string>;
  avoidSetting?: SceneSetting;
  avoidPose?: string;
}): SceneVisualSpec {
  const idx = Math.max(0, Math.min(4, params.sceneIndex));
  const sceneText = normalizeTr(
    `${params.title ?? ''} ${params.caption ?? ''} ${params.voiceover ?? ''}`,
  );
  const fullText = normalizeTr(`${params.topic} ${sceneText}`);

  // 1. Score & pick setting tightly matched to this scene's text (avoiding back-to-back repeats)
  const settingCandidates = scoreSettingsForScene(
    sceneText,
    fullText,
    params.category,
    idx,
    params.explicitSetting,
  );
  const setting = pickBestCandidate<SceneSetting>(
    settingCandidates,
    undefined,
    params.avoidSetting,
  );

  // 2. Companion figure presence (relationships, empathy, family, tea, dialogue, separation)
  const strongSoloSignals = /(tek başına|kimsesiz|kendi kendine|yalnız kal|kafanın içi|aşırı düşün|ayna|kendinle)/.test(
    sceneText,
  );
  const strongTwoPersonSignals = /(karşındak|birlikte|iki kişi|buluşma|misafir|sevgi|ilişki|dinle|sohbet|veda|sınır|aynı çatı|sevgili|partner|anne|baba|arkadaş|insanlar|together|partner|listen|friend|relationship|family)/.test(
    sceneText,
  );

  let companion = false;
  if (setting === 'tea_room') {
    companion = !strongSoloSignals;
  } else if (strongTwoPersonSignals) {
    companion = true;
  } else if (strongSoloSignals) {
    companion = false;
  } else if (typeof params.explicitCompanion === 'boolean') {
    companion = params.explicitCompanion;
  } else if (
    (baseThemeOf(params.category) === 'iliskiler' || params.category === 'aile') &&
    params.category !== 'yalnizlik' &&
    (idx === 0 || idx === 3)
  ) {
    companion = true;
  }

  // 3. Score & pick symbolic prop tightly matched to this scene's text (with Kintsugi guard & deduplication)
  const propCandidates = scorePropsForScene(
    sceneText,
    fullText,
    params.category,
    idx,
    params.explicitProp,
  );
  const prop = pickBestCandidate<string>(propCandidates, params.avoidProps);

  // 4. Lighting & emotional mood (matched to text semantics first, then narrative arc)
  let mood: SceneMood = 'quiet';
  if (
    /(özgür|huzur|umut|ışık|sabah|ferah|hafifle|iyileş|çiçek|filiz|güneş|anlam|altın|luminous|hope|peace|freedom)/.test(
      sceneText,
    ) ||
    idx === 4 ||
    prop === 'bowl_gold' ||
    prop === 'sun_leaves' ||
    prop === 'flower_bloom' ||
    prop === 'open_bird'
  ) {
    mood = 'luminous';
  } else if (
    /(kaygı|öfke|stres|panik|gürültü|telefon|bildirim|yük|baskı|zor|çatlak|kırıl|tüken|koştur|aşırı düşün|tense|anxiety|burnout|stress)/.test(
      sceneText,
    ) ||
    prop === 'bowl_broken' ||
    prop === 'phone_glow' ||
    prop === 'boulder_hill' ||
    prop === 'thought_tangle'
  ) {
    mood = 'tense';
  } else if (
    /(yalnız|hüzün|yağmur|ağla|özlem|veda|geçmiş|hatıra|sessiz|keder|boşluk|mesafe|kırgın|melancholic|lonely|grief|rain)/.test(
      sceneText,
    ) ||
    setting === 'rainy_window' ||
    setting === 'quiet_water' ||
    prop === 'umbrella_rain'
  ) {
    mood = 'melancholic';
  } else if (
    params.explicitMood === 'quiet' ||
    params.explicitMood === 'tense' ||
    params.explicitMood === 'luminous' ||
    params.explicitMood === 'melancholic'
  ) {
    mood = params.explicitMood;
  } else if (idx === 1) {
    mood = 'tense';
  } else if (idx === 2) {
    mood = 'melancholic';
  } else {
    mood = 'quiet';
  }

  // 5. Harmonious character pose (never awkwardly gripping an environmental prop!)
  const pose = deriveHarmoniousPose({
    sceneText,
    setting,
    prop,
    mood,
    idx,
    explicitPose: params.explicitPose,
    avoidLastPose: params.avoidPose,
  });

  return {
    setting,
    settingLabel: SCENE_SETTING_LABELS[setting],
    pose,
    prop,
    companion,
    mood,
    symbolLabel: SCENE_PROP_LABELS[prop] ?? 'Sembolik Obje',
  };
}

/**
 * Derives a cohesive, varied 5-scene visual plan across the entire story:
 * - Every scene's setting, prop, pose, companion, and mood directly reflects its narration text.
 * - Prevents consecutive duplicate settings/poses and repeated symbolic props so the 5 scenes
 *   form a genuine visual narrative arc from opening tension to closing clarity.
 */
export function deriveStoryVisualPlans(params: {
  topic: string;
  category: ThemeCategory;
  scenes: Array<{
    title?: string;
    caption?: string;
    voiceover?: string;
    setting?: string;
    pose?: string;
    prop?: string;
    companion?: boolean;
    mood?: string;
  }>;
  ignoreExplicit?: boolean;
}): SceneVisualSpec[] {
  const usedProps = new Set<string>();
  let prevSetting: SceneSetting | undefined;
  let prevPose: string | undefined;

  return params.scenes.map((scene, idx) => {
    const plan = deriveSceneVisualPlan({
      topic: params.topic,
      title: scene.title,
      caption: scene.caption,
      voiceover: scene.voiceover,
      category: params.category,
      sceneIndex: idx,
      explicitSetting: params.ignoreExplicit ? undefined : scene.setting,
      explicitPose: params.ignoreExplicit ? undefined : scene.pose,
      explicitProp: params.ignoreExplicit ? undefined : scene.prop,
      explicitCompanion: params.ignoreExplicit ? undefined : scene.companion,
      explicitMood: params.ignoreExplicit ? undefined : scene.mood,
      avoidProps: usedProps,
      avoidSetting: prevSetting,
      avoidPose: prevPose,
    });

    usedProps.add(plan.prop);
    prevSetting = plan.setting;
    prevPose = plan.pose;
    return plan;
  });
}
