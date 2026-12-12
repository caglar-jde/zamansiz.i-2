import type {ThemeCategory} from './sketchRenderer';

/**
 * Story topic picker: the user first picks ONE main topic (Felsefe, Psikoloji, ...),
 * then only that main topic's story topics are shown. Each main topic maps to one of
 * the 4 visual themes (ThemeCategory) the scene renderer knows.
 *
 * "Popüler" is the one mixed main topic: it shows the stories with the highest expected
 * performance picked from ALL other main topics, each labelled with its own main topic.
 */

export type MainTopicId =
  | 'populer'
  | 'felsefe'
  | 'stoacilik'
  | 'varolus'
  | 'psikoloji'
  | 'sosyal_deneyler'
  | 'iliskiler'
  | 'yalnizlik'
  | 'aile'
  | 'hayat'
  | 'japon'
  | 'dogu'
  | 'tarih';

export interface MainTopic {
  id: MainTopicId;
  labelTr: string;
  labelEn: string;
  /** Visual theme used for the scenes of a story under this main topic */
  theme: ThemeCategory;
  /** One-line hint shown under the main topic chips */
  hintTr: string;
  /** What the story generator should focus on (Turkish prompt text) */
  promptFocus: string;
  /** True only for "Popüler": its stories come from all other main topics */
  mixed?: boolean;
}

export const POPULAR_MAIN_TOPIC: MainTopicId = 'populer';
export const DEFAULT_MAIN_TOPIC: MainTopicId = POPULAR_MAIN_TOPIC;

export const MAIN_TOPICS: MainTopic[] = [
  {
    id: 'populer',
    labelTr: 'Popüler',
    labelEn: 'Popular',
    // Nominal only: each popular story carries the theme of its own main topic
    theme: 'hayat_dersi',
    hintTr:
      'Tüm ana konular içinden şu an izlenme, kaydetme ve paylaşım performansı en yüksek beklenen konular (Gemini tahmini).',
    promptFocus:
      'Popüler seçki: aşağıdaki ana konuların TAMAMI arasından, şu an Reels, Shorts ve TikTok\'ta izlenme, izlenme süresi, kaydetme ve paylaşım performansı en yüksek olacağını öngördüğün hikâye konuları.',
    mixed: true,
  },
  {
    id: 'felsefe',
    labelTr: 'Felsefe',
    labelEn: 'Philosophy',
    theme: 'filozof',
    hintTr: 'Sokrates, Platon, Diyojen, Schopenhauer: büyük fikirler ve filozofların hayatından anlar.',
    promptFocus:
      'Felsefe: filozofların hayatından gerçek anekdotlar ve büyük fikirler (Sokrates, Platon, Aristoteles, Diyojen, Schopenhauer, Spinoza, Kant vb.). Her hikaye tek bir filozof veya tek bir fikir etrafında dönsün ve günümüz insanına bağlansın. Stoacılık ve varoluşçuluğa ağırlık verme, onların kendi ana konuları var.',
  },
  {
    id: 'stoacilik',
    labelTr: 'Stoacılık',
    labelEn: 'Stoicism',
    theme: 'stoacilik',
    hintTr: 'Marcus Aurelius, Seneca, Epiktetos: kontrol, zaman ve dinginlik.',
    promptFocus:
      'Stoacılık: Marcus Aurelius, Seneca, Epiktetos, Zenon ve stoacı kavramlar (memento mori, amor fati, kontrol ikilemi, premeditatio malorum). Her hikaye tek bir stoacı ya da tek bir stoacı ilke etrafında dönsün.',
  },
  {
    id: 'varolus',
    labelTr: 'Varoluş & Anlam',
    labelEn: 'Existence & Meaning',
    theme: 'varolus',
    hintTr: 'Camus, Nietzsche, Kierkegaard, Sartre: anlamsızlık, özgürlük ve seçim.',
    promptFocus:
      'Varoluşçuluk ve anlam arayışı: Camus (absürt, Sisifos), Nietzsche, Kierkegaard, Sartre, Dostoyevski; anlamsızlık hissi, özgürlüğün ağırlığı, seçim kaygısı, boşluk duygusu.',
  },
  {
    id: 'psikoloji',
    labelTr: 'Psikoloji',
    labelEn: 'Psychology',
    theme: 'psikoloji',
    hintTr: 'Tükenmişlik, aşırı düşünme, dopamin, Jung ve gölge benlik.',
    promptFocus:
      'Psikoloji: tükenmişlik, aşırı düşünme, dopamin ve dikkat, kıyaslama, kaygı, bilişsel tuzaklar, savunma mekanizmaları, Jung ve gölge benlik, travma ve iyileşme. Deney anlatıları "Sosyal Deneyler" ana konusunda; burada iç dünyaya odaklan.',
  },
  {
    id: 'sosyal_deneyler',
    labelTr: 'Sosyal Deneyler',
    labelEn: 'Social Experiments',
    theme: 'sosyal_deneyler',
    hintTr: 'Milgram, Asch, Marshmallow, Universe 25: insanı anlatan gerçek deneyler.',
    promptFocus:
      'Gerçekte yapılmış ünlü psikoloji ve sosyal bilim deneyleri (Milgram, Asch uyum deneyi, Stanford hapishane, Marshmallow testi, Universe 25 fare cenneti, Harlow maymunları, seyirci etkisi, Rat Park vb.). Her hikaye tek bir deneyi anlatsın ve sonucunu bugünün insanına bağlasın. Deneyin adını ve gerçek sonucunu doğru ver.',
  },
  {
    id: 'iliskiler',
    labelTr: 'İlişkiler',
    labelEn: 'Relationships',
    theme: 'iliskiler',
    hintTr: 'Bağlanma, sınırlar, sessiz kopuşlar ve sevgi sandığımız alışkanlıklar.',
    promptFocus:
      'Romantik ilişkiler ve yakın ilişkiler: bağlanma biçimleri, sınır koyma, sessiz kopuşlar, belirsiz ilişkiler, bırakamamak, sevgi ile alışkanlık farkı, kıskançlık, güven.',
  },
  {
    id: 'yalnizlik',
    labelTr: 'Yalnızlık',
    labelEn: 'Loneliness',
    theme: 'yalnizlik',
    hintTr: 'Kalabalıkta yalnızlık, sosyal yorgunluk ve kendi kendine kalabilmek.',
    promptFocus:
      'Modern yalnızlık: kalabalık içinde yalnızlık, sosyal yorgunluk, mesajlara cevap verememek, arkadaşlıkların sessizce bitmesi, yalnız kalmak ile yalnızlık arasındaki fark, kendi kendine yetebilmek.',
  },
  {
    id: 'aile',
    labelTr: 'Aile & Çocukluk',
    labelEn: 'Family & Childhood',
    theme: 'aile',
    hintTr: 'Anne, baba, kardeş ve çocuklukta öğrenilen sessizlikler.',
    promptFocus:
      'Aile ve çocukluk: anne ve babayla söylenemeyenler, ebeveynlerin görünmeyen fedakârlıkları, çocuklukta öğrenilen davranışların yetişkinlikteki izleri, ailenin güçlü olanı olmak, kardeşlik, büyüyünce anne babayı anlamak.',
  },
  {
    id: 'hayat',
    labelTr: 'Hayat Dersleri',
    labelEn: 'Life Lessons',
    theme: 'hayat_dersi',
    hintTr: 'Zaman, hayır diyebilmek, yavaşlamak ve kendini seçmek.',
    promptFocus:
      'Hayat dersleri: zaman farkındalığı, geç kalmışlık hissi, hayır diyebilmek, insanları memnun etme alışkanlığı, yavaşlamak, sadeleşmek, kendini seçmek, küçük alışkanlıkların büyük etkisi.',
  },
  {
    id: 'japon',
    labelTr: 'Japon Kavramları',
    labelEn: 'Japanese Concepts',
    theme: 'japon',
    hintTr: 'Ikigai, wabi-sabi, ichigo ichie ve Japon atasözleri.',
    promptFocus:
      'Japon atasözleri ve Japon yaşam kavramları (ikigai, kintsugi, wabi-sabi, mono no aware, ichigo ichie, komorebi, oubaitori, shinrin-yoku, kaizen, gaman, mottainai, yūgen, shoganai, ma, "Nanakorobi yaoki" gibi atasözleri). Her hikaye tek bir Japon kavramını veya atasözünü merkeze alsın, kavramın Japonca adını başlıkta geçirsin ve onu günümüz insanının hayatına bağlasın.',
  },
  {
    id: 'dogu',
    labelTr: 'Doğu Bilgeliği',
    labelEn: 'Eastern Wisdom',
    theme: 'dogu',
    hintTr: 'Zen hikâyeleri, Tao, Buda ve Mevlana: sade ama derin öğretiler.',
    promptFocus:
      'Doğu bilgeliği: Zen hikâyeleri ve koanlar, Tao Te Ching, Buda\'nın öğretileri ve benzetmeleri, Mevlana ve Şems, Yunus Emre, Konfüçyüs. Her hikaye tek bir öğreti, benzetme ya da kısa hikâye etrafında dönsün. Kaynağı belirsiz alıntıları kesin bir kişiye mal etme.',
  },
  {
    id: 'tarih',
    labelTr: 'Tarihten Hikâyeler',
    labelEn: 'Stories from History',
    theme: 'tarih',
    hintTr: 'Gerçek insanların gerçek anları: sadakat, direnç ve anlam.',
    promptFocus:
      'Tarihten gerçek ve doğrulanabilir insan hikâyeleri: sadakat, direnç, kayıp, geç gelen takdir, anlam bulma (ör. Viktor Frankl, Hachiko, Van Gogh, Diyojen ile İskender). Her hikaye tek bir gerçek kişi veya olay etrafında dönsün; uydurma ayrıntı ekleme.',
  },
];

const MAIN_TOPIC_BY_ID = new Map<MainTopicId, MainTopic>(MAIN_TOPICS.map((m) => [m.id, m]));

/** Main topics that own stories (everything except the mixed "Popüler"). */
export type ContentMainTopicId = Exclude<MainTopicId, 'populer'>;
export const CONTENT_MAIN_TOPICS = MAIN_TOPICS.filter((m) => !m.mixed);

export function isMainTopicId(value: unknown): value is MainTopicId {
  return typeof value === 'string' && MAIN_TOPIC_BY_ID.has(value as MainTopicId);
}

export function isContentMainTopicId(value: unknown): value is ContentMainTopicId {
  return isMainTopicId(value) && !getMainTopic(value).mixed;
}

export function getMainTopic(id: MainTopicId): MainTopic {
  return MAIN_TOPIC_BY_ID.get(id) ?? MAIN_TOPIC_BY_ID.get(DEFAULT_MAIN_TOPIC)!;
}

export interface StoryTopic {
  id: string;
  /** The story's own main topic (never "populer") */
  mainTopic: ContentMainTopicId;
  topic: string;
  shortLabel: string;
  category: ThemeCategory;
  trendReason: string;
  trendTag: string;
}

type CuratedSeed = {topic: string; shortLabel: string; trendReason: string; trendTag: string};

/** Ready-made story topics: shown while live suggestions load, or if Gemini is unavailable. */
const CURATED_STORIES_TR: Record<ContentMainTopicId, CuratedSeed[]> = {
  felsefe: [
    {
      topic: "Diyojen'in Feneri: Gündüz Gözüyle İnsan Aramak",
      shortLabel: 'Diyojen',
      trendReason: 'Yapaylık çağında samimiyet arayışını bir filozofun meydan okumasıyla anlatıyor.',
      trendTag: 'Derin Etki',
    },
    {
      topic: "Platon'un Mağarası: Ekrandaki Gölgeleri Gerçek Sanmak",
      shortLabel: 'Mağara Alegorisi',
      trendReason: 'Sosyal medya akışını 2400 yıllık bir alegoriyle açıklaması izleyiciyi durduruyor.',
      trendTag: 'Viral Kanca',
    },
    {
      topic: 'Sokrates Neden Hiçbir Şey Bilmediğini Söyledi?',
      shortLabel: 'Sokrates',
      trendReason: 'Herkesin her şeyi bildiği bir çağda bilmediğini kabul etmenin gücünü anlatıyor.',
      trendTag: 'Merak Kancası',
    },
    {
      topic: "Schopenhauer'ın Kirpi İkilemi: Yakınlaştıkça Neden Acıtıyoruz?",
      shortLabel: 'Kirpi İkilemi',
      trendReason: 'Yakınlık ile mesafe arasındaki gerilimi tek bir benzetmeyle anlattığı için çok kaydediliyor.',
      trendTag: 'Yüksek Kaydetme',
    },
  ],
  stoacilik: [
    {
      topic: 'Seneca: Ömür Kısa Değil, Biz Harcıyoruz',
      shortLabel: 'Zaman Yanılgısı',
      trendReason: 'Stoacı zaman farkındalığı izleyiciyi durdurup düşündürdüğü için sürekli paylaşılıyor.',
      trendTag: 'Stoacı Hit',
    },
    {
      topic: "Marcus Aurelius'un Sabah Sırrı: Kontrol Edemediğini Bırakmak",
      shortLabel: 'Kontrol İkilemi',
      trendReason: 'Belirsizlik kaygısı yaşayanlara bir imparatorun günlüğünden sakin bir cevap veriyor.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Epiktetos: Bir Köleden Öğrenilen Özgürlük',
      shortLabel: 'Epiktetos',
      trendReason: 'Özgürlüğü dış koşullarda değil zihinde arayan çarpıcı bir hayat hikâyesi.',
      trendTag: 'Derin Etki',
    },
    {
      topic: 'Memento Mori: Öleceğini Hatırlamak Hayatı Neden Güzelleştirir?',
      shortLabel: 'Memento Mori',
      trendReason: 'Ölüm farkındalığını korku yerine bir uyanış olarak anlatan içerikler yoğun yorum alıyor.',
      trendTag: 'Gündem',
    },
  ],
  varolus: [
    {
      topic: "Sisifos'u Mutlu Düşünmek: Camus ve Anlamsızlıkla Barışmak",
      shortLabel: 'Absürt',
      trendReason: 'Her gün aynı taşı iten modern çalışana Camus\'nün beklenmedik cevabı çok paylaşılıyor.',
      trendTag: 'Derin Etki',
    },
    {
      topic: 'Nietzsche: Seni Öldürmeyen Şey Aslında Ne Yapıyor?',
      shortLabel: 'Nietzsche',
      trendReason: 'Klişeleşmiş bir sözün gerçek anlamını açması merak uyandırıyor.',
      trendTag: 'Viral Kanca',
    },
    {
      topic: 'Kierkegaard: Seçim Yapamamanın Baş Dönmesi',
      shortLabel: 'Seçim Kaygısı',
      trendReason: 'Sonsuz seçenek karşısında donup kalan kuşağın en çok kaydettiği varoluş temalarından.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Hiçbir Şey Hissetmediğin O Pazar Akşamları',
      shortLabel: 'Boşluk Hissi',
      trendReason: 'Adı konmamış bir boşluk duygusunu tarif ettiği için "tam beni anlatıyor" yorumları alıyor.',
      trendTag: 'Gündem',
    },
  ],
  psikoloji: [
    {
      topic: 'Sessizce Tükenen Güçlü İnsanların Yükü',
      shortLabel: 'Sessiz Tükeniş',
      trendReason: 'Herkese yetişip kimseye yük olmayanların iç dünyasını anlattığı için en çok kaydedilenlerden.',
      trendTag: 'En Popüler',
    },
    {
      topic: 'Carl Jung: Reddettiğin Her Şey Gölgen Olur',
      shortLabel: 'Gölge Benlik',
      trendReason: 'Jung psikolojisi ve gölge benlik videoları yüksek yorum ve paylaşım alıyor.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Hiçbir Şeyden Zevk Alamamanın Dopaminle İlgisi',
      shortLabel: 'Dopamin',
      trendReason: 'Sürekli uyarana maruz kalan zihnin neden tatmin olamadığını sade bir dille açıklıyor.',
      trendTag: 'Gündem',
    },
    {
      topic: 'Aşırı Düşünmek: Zihnin Seni Koruma Biçimi Mi?',
      shortLabel: 'Aşırı Düşünme',
      trendReason: 'Aşırı düşünmeyi suçlamak yerine anlamaya çalışan bakış açısı yoğun ilgi görüyor.',
      trendTag: 'Viral Kanca',
    },
  ],
  sosyal_deneyler: [
    {
      topic: 'Milgram Deneyi: Sıradan İnsanlar Emirle Ne Kadar İleri Gider?',
      shortLabel: 'Milgram',
      trendReason: 'İtaatin karanlık yüzünü gösteren deney her yeni kuşakta yeniden şaşkınlık yaratıyor.',
      trendTag: 'Derin Etki',
    },
    {
      topic: 'Asch Deneyi: Kalabalık Yanılıyorsa Sen de Yanılır Mısın?',
      shortLabel: 'Uyum Baskısı',
      trendReason: 'Sosyal medyadaki sürü davranışını 1950\'lerden bir deneyle açıklaması çok paylaşılıyor.',
      trendTag: 'Viral Kanca',
    },
    {
      topic: 'Marshmallow Testi: Beklemeyi Bilen Çocuklara Ne Oldu?',
      shortLabel: 'Marshmallow',
      trendReason: 'Anında haz çağında sabrın değerini merak uyandıran bir deneyle anlatıyor.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Universe 25: Her Şeye Sahip Olan Fareler Neden Çöktü?',
      shortLabel: 'Fare Cenneti',
      trendReason: 'Bolluk içinde anlamını yitiren bir toplumun hikâyesi modern insana ayna tutuyor.',
      trendTag: 'Gündem',
    },
  ],
  iliskiler: [
    {
      topic: 'Doğru İnsanı Beklerken Yanlış Bağlarda Kaybolmak',
      shortLabel: 'Bağlanma Tuzağı',
      trendReason: 'Modern ilişkilerdeki belirsizlik ve yarım kalmışlık hissi yüksek paylaşım getiriyor.',
      trendTag: 'Viral İlişkiler',
    },
    {
      topic: 'Seni Yoran İlişkiyi Neden Hâlâ Bırakamıyorsun?',
      shortLabel: 'Bırakamamak',
      trendReason: 'Bitmesi gereken ama bitmeyen ilişkileri anlatan içerikler çok etiketleniyor.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Sınır Koyduğunda Yanında Kim Kalıyor?',
      shortLabel: 'Sınır Koymak',
      trendReason: 'Sınır koymanın ilişkileri nasıl ayıkladığını anlatan sorular yoğun yorum alıyor.',
      trendTag: 'Merak Kancası',
    },
    {
      topic: 'Sessiz Kopuş: Kavga Etmeden Biten İlişkiler',
      shortLabel: 'Sessiz Kopuş',
      trendReason: 'Gürültüsüz biten ilişkilerin adını koyduğu için "biz de böyleydik" yorumları getiriyor.',
      trendTag: 'Gündem',
    },
  ],
  yalnizlik: [
    {
      topic: 'Kalabalığın İçinde Kendine Yabancılaşmak',
      shortLabel: 'Kalabalıkta Yalnız',
      trendReason: 'Hiç yalnız olmayıp yine de yalnız hissetmenin çelişkisini anlatıyor.',
      trendTag: 'Derin Etki',
    },
    {
      topic: 'Kimseye Anlatamadığın O Ağır Sessizlik',
      shortLabel: 'Ağır Sessizlik',
      trendReason: 'Paylaşılamayan duyguları anlatan içerikler yüksek kaydetme alıyor.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Yalnız Kalmak ile Yalnızlık Arasındaki İnce Çizgi',
      shortLabel: 'İnce Çizgi',
      trendReason: 'Kendi kendine yetebilmeyi yalnızlıktan ayıran bakış açısı çok paylaşılıyor.',
      trendTag: 'Gündem',
    },
    {
      topic: 'Mesajlara Cevap Vermeye Gücü Kalmayanlar',
      shortLabel: 'Sosyal Yorgunluk',
      trendReason: 'Sosyal yorgunluğu suçluluk duymadan anlatması izleyicide güçlü bir tanınma hissi yaratıyor.',
      trendTag: 'Viral Kanca',
    },
  ],
  aile: [
    {
      topic: 'Hiç Şikâyet Etmeyen Annenin Görünmeyen Yorgunluğu',
      shortLabel: 'Annenin Yükü',
      trendReason: 'Sessiz fedakârlığı görünür kılan aile hikâyeleri en çok paylaşılan içerikler arasında.',
      trendTag: 'Derin Etki',
    },
    {
      topic: 'Babanla Hiç Kuramadığın O Cümle',
      shortLabel: 'Söylenemeyen',
      trendReason: 'Baba ile söylenemeyenleri anlatan içerikler yoğun duygusal yorum alıyor.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Çocukken Öğrendiğin Sessizlik Bugün Seni Nasıl Yönetiyor?',
      shortLabel: 'Çocukluk İzi',
      trendReason: 'Yetişkin davranışlarının çocuklukla bağını kurması merak ve tanınma uyandırıyor.',
      trendTag: 'Merak Kancası',
    },
    {
      topic: 'Ailede Herkesin Güçlü Olanı Olmak',
      shortLabel: 'Güçlü Olan',
      trendReason: 'Ailenin yükünü taşıyan kişinin yorgunluğunu anlattığı için çok etiketleniyor.',
      trendTag: 'Gündem',
    },
  ],
  hayat: [
    {
      topic: 'İnsanları Memnun Etme Hastalığından Çıkış',
      shortLabel: 'Hayır Diyebilmek',
      trendReason: 'İyi görünmek uğruna kendinden vazgeçmeyi anlatan içerikler kaydetme rekoru kırıyor.',
      trendTag: 'Çok Kaydedilen',
    },
    {
      topic: 'Gürültülü Dünyada Kendini Duyabilme Sanatı',
      shortLabel: 'İçsel Sessizlik',
      trendReason: 'Dijital kalabalık çağında yavaşlama ve içe dönüş temaları çok aranıyor.',
      trendTag: 'Gündem',
    },
    {
      topic: 'Sürekli Bir Şeylere Geç Kalmış Gibi Hissetmek',
      shortLabel: 'Geç Kalmışlık',
      trendReason: 'Başarı baskısı hisseden genç kuşakta en çok kaydedilen hislerden birini anlatıyor.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Küçük Bir Alışkanlığın Hayatını Sessizce Değiştirmesi',
      shortLabel: 'Küçük Adımlar',
      trendReason: 'Büyük değişim yerine küçük adımları anlatan içerikler umut verdiği için paylaşılıyor.',
      trendTag: 'Viral Kanca',
    },
  ],
  japon: [
    {
      topic: 'Ikigai: Sabah Seni Yataktan Kaldıran Şey',
      shortLabel: 'Ikigai',
      trendReason: 'Anlam ve tükenmişlik arasında sıkışan kuşağın en çok kaydettiği Japon yaşam felsefesi.',
      trendTag: 'Japon Bilgeliği',
    },
    {
      topic: 'Nanakorobi Yaoki: Yedi Kez Düş, Sekiz Kez Kalk',
      shortLabel: 'Nanakorobi Yaoki',
      trendReason: 'Başarısızlıktan sonra yeniden kalkmayı anlatan bu atasözü motivasyon içeriklerinde çok paylaşılıyor.',
      trendTag: 'Japon Atasözü',
    },
    {
      topic: 'Wabi-Sabi: Kusurlu Olanın Sessiz Güzelliği',
      shortLabel: 'Wabi-Sabi',
      trendReason: 'Mükemmeliyetçilik yorgunluğuna karşı kusuru kabul etmeyi öğreten kavram yüksek kaydetme alıyor.',
      trendTag: 'Japon Bilgeliği',
    },
    {
      topic: 'Ichigo Ichie: Bu An Bir Daha Asla Gelmeyecek',
      shortLabel: 'Ichigo Ichie',
      trendReason: 'Ekran başında kaçırılan anlara dair farkındalık yaratan bu kavram duygusal yorumlar topluyor.',
      trendTag: 'Derin Etki',
    },
  ],
  dogu: [
    {
      topic: "Zen'de Dolu Fincan: Öğrenmek İçin Önce Boşalmak",
      shortLabel: 'Dolu Fincan',
      trendReason: 'Her şeyi bildiğini sanan zihne kısa bir Zen hikâyesiyle ayna tutuyor.',
      trendTag: 'Derin Etki',
    },
    {
      topic: 'Tao: Su Gibi Olmak, Zorlamadan Akmak',
      shortLabel: 'Su Gibi',
      trendReason: 'Sürekli zorlayan modern insana Tao\'nun yumuşaklık öğretisi rahatlatıcı geliyor.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: "Buda'nın İkinci Ok Benzetmesi: Acıya Eklediğimiz Acı",
      shortLabel: 'İkinci Ok',
      trendReason: 'Acıyı büyüten iç sesimizi tek bir benzetmeyle anlattığı için çok paylaşılıyor.',
      trendTag: 'Viral Kanca',
    },
    {
      topic: 'Mevlana ve Şems: Bir Karşılaşmanın Bir Hayatı Değiştirmesi',
      shortLabel: 'Mevlana ve Şems',
      trendReason: 'Hayatı değiştiren karşılaşmalar temasıyla en çok kaydedilen Doğu hikâyelerinden.',
      trendTag: 'Gündem',
    },
  ],
  tarih: [
    {
      topic: 'Viktor Frankl: Toplama Kampında Anlam Bulan Adam',
      shortLabel: 'Viktor Frankl',
      trendReason: 'En karanlık koşulda bile anlam bulunabileceğini gösteren gerçek bir hayat.',
      trendTag: 'Derin Etki',
    },
    {
      topic: "Diyojen ve İskender: 'Gölge Etme, Başka İhsan İstemem'",
      shortLabel: 'Diyojen ve İskender',
      trendReason: 'Gücün karşısında hiçbir şeye ihtiyaç duymamanın özgürlüğünü anlatan meşhur karşılaşma.',
      trendTag: 'Yüksek Kaydetme',
    },
    {
      topic: 'Van Gogh: Hayattayken Anlaşılmayan Bir Dahi',
      shortLabel: 'Van Gogh',
      trendReason: 'Takdir görmeden üretmeye devam etmenin hikâyesi yaratıcı insanlarda güçlü yankı buluyor.',
      trendTag: 'Viral Kanca',
    },
    {
      topic: "Hachiko: Yıllarca İstasyonda Bekleyen Sadakat",
      shortLabel: 'Hachiko',
      trendReason: 'Sadakatin en saf hâlini anlatan gerçek hikâye her paylaşıldığında yeniden duygulandırıyor.',
      trendTag: 'Gündem',
    },
  ],
};

const CURATED_STORIES_EN: Partial<Record<ContentMainTopicId, CuratedSeed[]>> = {
  felsefe: [
    {
      topic: "Plato's Cave: Mistaking the Shadows on Your Screen for Reality",
      shortLabel: "Plato's Cave",
      trendReason: 'Explains the social media feed with a 2,400-year-old allegory.',
      trendTag: 'Viral Hook',
    },
  ],
  stoacilik: [
    {
      topic: 'Seneca: Life Is Long If You Know How to Use It',
      shortLabel: 'Spent Time',
      trendReason: 'Timeless Stoic clarity on wasted attention performs consistently well.',
      trendTag: 'Stoic Classic',
    },
  ],
  psikoloji: [
    {
      topic: 'The Quiet Exhaustion of Always Being the Strong One',
      shortLabel: 'Quiet Burnout',
      trendReason: 'Resonates deeply with high-functioning people who hide overwhelm.',
      trendTag: 'Most Saved',
    },
    {
      topic: 'Carl Jung: What You Resist Becomes Your Shadow',
      shortLabel: 'Shadow Self',
      trendReason: 'Jungian shadow work triggers strong self-reflection comments.',
      trendTag: 'Deep Impact',
    },
  ],
  iliskiler: [
    {
      topic: 'Confusing Emotional Intensity With Real Love',
      shortLabel: 'Attachment Traps',
      trendReason: 'Modern attachment dynamics are top trending relationship topics.',
      trendTag: 'Viral Hook',
    },
  ],
  hayat: [
    {
      topic: 'Breaking the Habit of Over-Explaining Yourself',
      shortLabel: 'Quiet Boundaries',
      trendReason: 'Short reminders about self-respect earn strong bookmark rates.',
      trendTag: 'Top Saves',
    },
  ],
  japon: [
    {
      topic: 'Ikigai: The Reason You Get Out of Bed',
      shortLabel: 'Ikigai',
      trendReason: 'A Japanese philosophy of purpose for a burnt-out generation.',
      trendTag: 'Japanese Wisdom',
    },
    {
      topic: 'Wabi-Sabi: The Quiet Beauty of Imperfection',
      shortLabel: 'Wabi-Sabi',
      trendReason: 'An antidote to perfectionism fatigue that earns high saves.',
      trendTag: 'Japanese Wisdom',
    },
  ],
};

export function normalizeStoryKey(topic: string): string {
  return topic.trim().toLocaleLowerCase('tr-TR');
}

/** Ready-made "Popüler" picks: [main topic, index into that topic's Turkish seeds]. */
const POPULAR_PICKS_TR: Array<[ContentMainTopicId, number]> = [
  ['psikoloji', 0], // Sessizce Tükenen Güçlü İnsanların Yükü
  ['iliskiler', 3], // Sessiz Kopuş
  ['stoacilik', 0], // Seneca: Ömür Kısa Değil
  ['sosyal_deneyler', 3], // Universe 25
  ['yalnizlik', 3], // Mesajlara Cevap Vermeye Gücü Kalmayanlar
  ['japon', 0], // Ikigai
];

function seedToStory(
  mainTopic: ContentMainTopicId,
  seed: CuratedSeed,
  idx: number,
  idPrefix: string,
): StoryTopic {
  return {
    id: `curated-${idPrefix}-${mainTopic}-${idx}`,
    mainTopic,
    topic: seed.topic,
    shortLabel: seed.shortLabel,
    category: getMainTopic(mainTopic).theme,
    trendReason: seed.trendReason,
    trendTag: seed.trendTag,
  };
}

/** Ready-made story topics for ONE main topic (archived/used topics removed). */
export function getCuratedStoryTopics(options: {
  mainTopic: MainTopicId;
  languageMode: 'tr' | 'en' | 'bilingual';
  excludedTopicKeys?: Set<string>;
}): StoryTopic[] {
  const {mainTopic, languageMode, excludedTopicKeys} = options;
  const isEnglish = languageMode === 'en';
  let stories: StoryTopic[];

  if (mainTopic === POPULAR_MAIN_TOPIC) {
    stories = isEnglish
      ? CONTENT_MAIN_TOPICS.flatMap((m) => {
          const id = m.id as ContentMainTopicId;
          const first = CURATED_STORIES_EN[id]?.[0];
          return first ? [seedToStory(id, first, 0, 'populer')] : [];
        }).slice(0, 6)
      : POPULAR_PICKS_TR.map(([id, idx]) =>
          seedToStory(id, CURATED_STORIES_TR[id][idx], idx, 'populer'),
        );
  } else {
    const id = mainTopic as ContentMainTopicId;
    const seeds = isEnglish ? (CURATED_STORIES_EN[id] ?? []) : CURATED_STORIES_TR[id];
    stories = seeds.map((seed, idx) => seedToStory(id, seed, idx, id));
  }

  return stories.filter((s) => !excludedTopicKeys?.has(normalizeStoryKey(s.topic)));
}
