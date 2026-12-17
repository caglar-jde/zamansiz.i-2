/**
 * Shared content originality, near-duplicate topic detection, and
 * narrative lens rotation helpers used by both client and server.
 *
 * Ensures previously created video topics, titles, and scripts do not
 * resurface as duplicates, and forces completely distinct titles,
 * angles, metaphors, and beats whenever a similar theme is explored.
 */

export interface PreviousVideoMemoryItem {
  title: string;
  topic?: string;
  category?: string;
  openingLine?: string;
  keyLines?: string[];
  lensId?: string;
  createdAt?: string;
}

export interface NarrativeLens {
  id: string;
  labelTr: string;
  directiveTr: string;
}

export const NARRATIVE_LENSES: NarrativeLens[] = [
  {
    id: 'micro_daily_moment',
    labelTr: 'Mikro Günlük An',
    directiveTr:
      'ANLATIM MERCEĞİ (MİKRO GÜNLÜK AN): Soyut felsefe dersi vermek yerine, herkesin gün içinde sessizce yaşadığı somut bir mikro anla (ör. bir mesajı yazıp silmek, odada ışık kapanınca gelen düşünce, kalabalık masada susmak) aç ve büyük gerçeği o tek somut sahnenin içinden çıkar.',
  },
  {
    id: 'counter_intuitive_inversion',
    labelTr: 'Tersine Çevrilmiş Gerçek',
    directiveTr:
      'ANLATIM MERCEĞİ (TERSİNE ÇEVRİLMİŞ GERÇEK): Herkesin doğru sandığı yaygın bir varsayımı 0. saniyede ters yüz et. "Kusur sandığın şey aslında bir savunma; huzur sandığın şey aslında bir erteleme" gibi şaşırtıcı ama tamamen mantıklı bir bakış açısı kur.',
  },
  {
    id: 'real_anecdote_spark',
    labelTr: 'Gerçek Olay / Düşünür Kırılması',
    directiveTr:
      'ANLATIM MERCEĞİ (GERÇEK ANEKDOT & FİKİR): Konuyla doğrudan örtüşen gerçek bir tarihî an, filozof tavrı veya psikolojik bulgu üzerinden somut bir sahne kur (uydurma bilgi eklemeden); ardından bunu tek hamlede bugünün insanının kendi hayatına çevir.',
  },
  {
    id: 'silent_dialogue',
    labelTr: 'Söylenmeyen İç Diyalog',
    directiveTr:
      'ANLATIM MERCEĞİ (SÖYLENMEYEN İÇ DİYALOG): İnsanın başkalarına söylediği cümle ile kendi içinde sustuğu gerçek arasındaki sessiz çatışmayı anlat. "İyiyim dediğin an", "önemli değil diye geçiştirdiğin an" gibi insani çelişkiler üzerinden derinleş.',
  },
  {
    id: 'behavioral_paradox',
    labelTr: 'Davranışsal Psikoloji Çelişkisi',
    directiveTr:
      'ANLATIM MERCEĞİ (PSİKOLOJİK ÇELİŞKİ): İnsanın bilerek kaçtığı şeye nasıl kendi eliyle yaklaştığını veya en çok korktuğu duyguyu nasıl alışkanlığa çevirdiğini berrak bir neden-sonuç zinciriyle (vaaz vermeden, teşhis koyar gibi) çöz.',
  },
  {
    id: 'cost_of_delay',
    labelTr: 'Zaman & Sessiz Bedel',
    directiveTr:
      'ANLATIM MERCEĞİ (ZAMAN VE SESSİZ BEDEL): Konuyu dramatik bir patlama üzerinden değil, yıllara yayılan sessiz aşınma ve fark edilmeyen küçük tavizlerin toplam bedeli üzerinden kur; finalde zihni berraklaştıran tek bir karar eşiği bırak.',
  },
  {
    id: 'concrete_object_mirror',
    labelTr: 'Somut Nesne Aynası',
    directiveTr:
      'ANLATIM MERCEĞİ (SOMUT NESNE AYNASI): Klişe olmayan, konuya özgü tek bir gündelik nesne veya mekân detayı seç (ör. yarım kalan defter, soğuyan çay, eşikteki anahtar, kısık ekran ışığı) ve 5 sahnelik duygu yolculuğunu bu somut iz üzerinden ör.',
  },
  {
    id: 'quiet_boundary_shift',
    labelTr: 'Olgun Sınır & Bakış Değişimi',
    directiveTr:
      'ANLATIM MERCEĞİ (OLGUN SINIR VE BAKIŞ DEĞİŞİMİ): Öfke, suçlama veya şikâyet dilinden uzak dur; insanın başkasını değiştirmeye çalışmayı bırakıp kendi ağırlık merkezine döndüğü o sakin, vakur kırılma anını anlat.',
  },
];

const STOPWORDS = new Set([
  // Turkish stopwords & filler words common in titles
  've',
  'ile',
  'bir',
  'bu',
  'su',
  'o',
  'da',
  'de',
  'ki',
  'mi',
  'mu',
  'ne',
  'ya',
  'ama',
  'fakat',
  'lakin',
  'ancak',
  'icin',
  'gibi',
  'kadar',
  'gore',
  'daha',
  'en',
  'cok',
  'az',
  'her',
  'hic',
  'hep',
  'bazen',
  'neden',
  'nicin',
  'nasil',
  'kim',
  'kime',
  'kimi',
  'sey',
  'seyi',
  'seyler',
  'seyleri',
  'olan',
  'olmak',
  'olur',
  'oldu',
  'degil',
  'var',
  'yok',
  'sen',
  'seni',
  'senin',
  'sana',
  'sende',
  'biz',
  'bizi',
  'bizim',
  'insan',
  'insani',
  'insanlar',
  'hayat',
  'hayatin',
  'hayatta',
  'gercek',
  'sessiz',
  'gizli',
  'bedel',
  'bedeli',
  'gucu',
  'sanati',
  'dersi',
  'hikaye',
  'video',
  // English stopwords
  'the',
  'and',
  'for',
  'that',
  'this',
  'with',
  'from',
  'your',
  'you',
  'why',
  'how',
  'what',
  'when',
  'who',
  'are',
  'was',
  'were',
  'have',
  'has',
  'not',
  'but',
  'into',
  'about',
  'power',
  'art',
  'truth',
  'hidden',
  'quiet',
  'silent',
]);

/** Fold Turkish diacritics to ASCII lowercase for robust comparison. */
export function foldTurkishAscii(input: string): string {
  return String(input ?? '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/i̇/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts meaningful stem-like tokens from a Turkish or English title/topic.
 * Prefix truncation (5 chars for words >= 6 chars) handles Turkish agglutinative
 * suffixes (e.g. "yalnizlik" / "yalnizligin" -> "yalni", "dusunmek" / "dusunme" -> "dusun").
 */
export function extractTopicStems(text: string): string[] {
  const folded = foldTurkishAscii(text);
  if (!folded) return [];
  const rawTokens = folded.split(' ').filter((tok) => tok.length >= 3);
  const stems: string[] = [];
  const seen = new Set<string>();
  for (const tok of rawTokens) {
    if (STOPWORDS.has(tok)) continue;
    const stem = tok.length >= 6 ? tok.slice(0, 5) : tok;
    if (stem.length < 3 || STOPWORDS.has(stem)) continue;
    if (!seen.has(stem)) {
      seen.add(stem);
      stems.push(stem);
    }
  }
  return stems;
}

/**
 * Returns a similarity score between 0 and 1 for two topics/titles.
 * Combines exact/substring containment with Jaccard + Overlap coefficient on stems.
 */
export function computeTopicSimilarity(a: string, b: string): number {
  const fa = foldTurkishAscii(a);
  const fb = foldTurkishAscii(b);
  if (!fa || !fb) return 0;
  if (fa === fb) return 1;
  if (
    fa.length >= 10 &&
    fb.length >= 10 &&
    (fa.includes(fb) || fb.includes(fa))
  ) {
    return 0.92;
  }

  const stemsA = extractTopicStems(fa);
  const stemsB = extractTopicStems(fb);
  if (stemsA.length === 0 || stemsB.length === 0) return 0;

  const setB = new Set(stemsB);
  let shared = 0;
  for (const s of stemsA) {
    if (setB.has(s)) {
      shared += 1;
    } else {
      // Soft prefix match for stem length variations (min 4 chars)
      for (const bStem of stemsB) {
        if (
          s.length >= 4 &&
          bStem.length >= 4 &&
          (s.startsWith(bStem) || bStem.startsWith(s))
        ) {
          shared += 0.85;
          break;
        }
      }
    }
  }

  if (shared <= 0) return 0;
  const minLen = Math.min(stemsA.length, stemsB.length);
  const unionLen = stemsA.length + stemsB.length - Math.min(shared, minLen);
  const jaccard = unionLen > 0 ? shared / unionLen : 0;
  const overlap = minLen > 0 ? shared / minLen : 0;

  // If 2+ distinct meaningful stems match in short titles, weight overlap strongly
  if (shared >= 2 && minLen <= 4) {
    return Math.min(1, overlap * 0.72 + jaccard * 0.28);
  }
  return Math.min(1, jaccard * 0.55 + overlap * 0.45);
}

/**
 * Checks whether a candidate topic is an exact or near-duplicate of any
 * previously created/excluded topic or video title.
 */
export function isNearDuplicateTopic(
  candidate: string,
  existingList: Iterable<string>,
  threshold = 0.52,
): boolean {
  const cleanCandidate = String(candidate ?? '').trim();
  if (!cleanCandidate) return false;
  for (const existing of existingList) {
    if (!existing) continue;
    if (computeTopicSimilarity(cleanCandidate, existing) >= threshold) {
      return true;
    }
  }
  return false;
}

/**
 * Finds previously created videos that are thematically close to `targetTopic`
 * so the script generator can explicitly diverge in BOTH title and content.
 */
export function findSimilarPreviousVideos(
  targetTopic: string,
  previousVideos: PreviousVideoMemoryItem[],
  options?: {threshold?: number; maxMatches?: number},
): Array<PreviousVideoMemoryItem & {similarity: number}> {
  const cleanTarget = String(targetTopic ?? '').trim();
  if (!cleanTarget || !Array.isArray(previousVideos) || previousVideos.length === 0) {
    return [];
  }
  const threshold = options?.threshold ?? 0.3;
  const maxMatches = options?.maxMatches ?? 6;

  const scored: Array<PreviousVideoMemoryItem & {similarity: number}> = [];
  for (const item of previousVideos) {
    const titleScore = item.title
      ? computeTopicSimilarity(cleanTarget, item.title)
      : 0;
    const topicScore = item.topic
      ? computeTopicSimilarity(cleanTarget, item.topic)
      : 0;
    const openingScore = item.openingLine
      ? computeTopicSimilarity(cleanTarget, item.openingLine) * 0.85
      : 0;
    const best = Math.max(titleScore, topicScore, openingScore);
    if (best >= threshold) {
      scored.push({...item, similarity: best});
    }
  }

  return scored
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, maxMatches);
}

/**
 * Picks a narrative lens that hasn't been used recently so consecutive videos
 * rotate storytelling structure instead of repeating the same template.
 */
export function pickFreshNarrativeLens(
  recentLensIds: string[] = [],
  preferredLensId?: string,
): NarrativeLens {
  if (preferredLensId) {
    const exact = NARRATIVE_LENSES.find((l) => l.id === preferredLensId);
    if (exact) return exact;
  }
  const recentSet = new Set(recentLensIds.filter(Boolean).slice(0, 5));
  const freshPool = NARRATIVE_LENSES.filter((l) => !recentSet.has(l.id));
  const pool = freshPool.length > 0 ? freshPool : NARRATIVE_LENSES;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] ?? NARRATIVE_LENSES[0];
}
