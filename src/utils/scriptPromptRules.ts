import type {
  NarrativeLens,
  PreviousVideoMemoryItem,
} from './contentOriginality';

export type ScriptHookStyle = 'question' | 'philosopher_quote' | 'confrontation';

/**
 * Cache version for `/api/generate-script`.
 * Bump whenever the prompt strategy changes so stale cached scripts are bypassed.
 */
export const SCRIPT_PROMPT_VERSION = 16;

export const ANTI_REPETITION_AND_DEPTH_RULES = [
  'TEKRARSIZ SENARYO, ÖZGÜN BAŞLIK VE DERİNLİK KURALLARI (ÇOK ÖNEMLİ):',
  '- HER VİDEO TEK SEFERLİK ÖZGÜN BİR ESER GİBİ YAZILIR: Aynı konuya yakın başka videolar olsa bile ne başlığı ne açılış cümlesi ne örneği ne de final vuruşu daha önceki videolara benzeyemez.',
  '- BAYAT VE TEKRARLAYAN METAFOR YASAĞI: Konu özellikle o kavramı istemedikçe şu aşırı kullanılmış yapay zekâ kalıplarını ASLA kullanma: "maske takmak", "gölge benlik", "sessiz çığlık", "fırtınada liman", "kırık ayna", "kalabalıkta yalnızlık", "herkesin alkışı", "yorgun ruh", "içindeki boşluk", "sahte gülümseme". Bunun yerine gerçek hayattan, gözle görülür, beklenmedik ve taze gözlemler kur.',
  '- ÖZGÜN VE AYIRT EDİCİ BAŞLIK ("videoTitle"): Jenerik ve birbirine benzeyen başlıklar ("Sessizliğin Gücü", "Yalancı Huzurun Bedeli", "Kendini Bulmak", "Zamanı Harcamak" gibi) YASAK. Başlık, bu senaryonun seçtiği ÖZGÜN BAKIŞ AÇISINI ve somut gerilimini yansıtan, önceki videolardan ilk bakışta ayrılan, 3–6 kelimelik keskin bir isim olsun.',
  '- SOYUT VAAZ DEĞİL, SOMUT SAHNE VE PSİKOLOJİK KESKİNLİK: Her sahne izleyicinin zihninde gerçek bir sahne, net bir davranış veya keskin bir iç görü canlandırsın. Birbirinin eş anlamlısı cümleleri 5 sahneye yayarak aynı fikri döndürme; her sahne hikâyeyi yeni bir bilgiye, yeni bir katmana taşısın.',
].join('\n');

export function buildPreviousVideosAvoidanceRule(options: {
  similarVideos?: PreviousVideoMemoryItem[];
  recentVideos?: PreviousVideoMemoryItem[];
  narrativeLens?: NarrativeLens;
  isEnglish?: boolean;
}): string {
  const {similarVideos = [], recentVideos = [], narrativeLens, isEnglish} =
    options;
  const blocks: string[] = [];

  if (narrativeLens) {
    blocks.push(narrativeLens.directiveTr);
  }

  if (similarVideos.length > 0) {
    const similarLines = similarVideos.slice(0, 6).map((v, idx) => {
      const parts: string[] = [];
      if (v.title) parts.push(`Başlık: "${v.title}"`);
      if (v.topic && v.topic.toLowerCase() !== v.title.toLowerCase()) {
        parts.push(`Konu: "${v.topic}"`);
      }
      if (v.openingLine) {
        parts.push(`Açılış: "${v.openingLine.slice(0, 140)}"`);
      }
      if (v.keyLines && v.keyLines.length > 0) {
        parts.push(
          `Kullanılan satırlar: ${v.keyLines
            .slice(0, 3)
            .map((l) => `"${l.slice(0, 90)}"`)
            .join(' / ')}`,
        );
      }
      return `  ${idx + 1}. ${parts.join(' | ')}`;
    });

    blocks.push(
      [
        'BENZER KONUDA DAHA ÖNCE ÜRETİLMİŞ VİDEOLAR VAR — TAM FARKLILAŞMA ZORUNLULUĞU (KRİTİK):',
        'Aşağıdaki videolar kullanıcı tarafından daha önce üretildi. Yeni üreteceğin senaryonun hem "videoTitle" ve "subtitle" başlıkları HEM DE 5 sahnenin tamamı (açılış kancası, temel argüman, somut yaşam örneği, metafor, duygusal dönüm noktası ve final cümlesi) bu videolardan TAMAMEN FARKLI olmak zorundadır:',
        ...similarLines,
        '- YASAK: Yukarıdaki başlıkların aynısını, benzer kelimelerle yeniden yazılmış hâlini veya aynı fikrin farklı kelimelerle tekrarını KESİNLİKLE yazma.',
        '- ZORUNLU: Konunun tamamen dokunulmamış başka bir katmanına, ters bir açıya veya bambaşka bir somut insan hikâyesine/örneğine odaklan; izleyici iki videoyu arka arkaya izlese "ikisi bambaşka, ikisi de çok özgün" desin.',
      ].join('\n'),
    );
  }

  const similarTitles = new Set(
    similarVideos.map((v) => v.title.toLowerCase()),
  );
  const otherRecent = recentVideos
    .filter((v) => v.title && !similarTitles.has(v.title.toLowerCase()))
    .slice(0, 18);

  if (otherRecent.length > 0) {
    blocks.push(
      [
        isEnglish
          ? 'PREVIOUSLY CREATED VIDEOS IN THIS CHANNEL (DO NOT REPEAT THESE TITLES, HOOKS, OR ANGLES):'
          : 'KANALDA DAHA ÖNCE ÜRETİLEN DİĞER VİDEOLAR (BU BAŞLIKLARI, KANCALARI VE ANLATIM KALIPLARINI TEKRARLAMA):',
        ...otherRecent.map(
          (v) =>
            `- "${v.title}"${v.openingLine ? ` (Açılış: "${v.openingLine.slice(0, 90)}")` : ''}`,
        ),
      ].join('\n'),
    );
  }

  return blocks.filter(Boolean).join('\n\n');
}

export const VISUAL_STAGING_PROMPT_RULES = [
  'SAHNE BAZLI OTOMATİK GÖRSEL, ÇÖP ADAM ANİMASYONU VE RENK ATMOSFERİ YÖNETİMİ (ÇOK ÖNEMLİ):',
  '- Görselleri rastgele veya süs olsun diye seçme; her sahnenin metnindeki somut duygu, eylem ve sembolle %100 mantıklı ve anlamlı biçimde eşleştir.',
  '- "suggestedCategory" (Videonun otomatik renk atmosferi ve teması): Hikâyenin asıl alanına göre ŞU 12 DEĞERDEN EN UYGUN TEK BİRİNİ seç: filozof, stoacilik, varolus, psikoloji, sosyal_deneyler, iliskiler, yalnizlik, aile, hayat_dersi, japon, dogu, tarih.',
  '- "setting" (Sahne mekânı — 5 sahne boyunca arka arkaya aynı mekânı TEKRARLAMA, görsel yolculuk kur):',
  '  • minimal_paper (sade odak, tekil güçlü kavram), tea_room (karşılıklı sohbet, aile, samimiyet, çay), mountain_path (mücadele, yolculuk, tırmanış, hedef), arch_study (felsefe, kitap, bilgelik, derin düşünce), city_dusk (kalabalık, telefon, modern yorgunluk, hız), quiet_water (içsel yüzleşme, ayna, sessizlik, geçmiş), misty_forest (sabır, doğa, iyileşme, büyüme), rainy_window (yalnızlık, hüzün, gece kaygısı, aşırı düşünme, yas), open_threshold (bırakmak, özgürleşme, yeni karar, aydınlık final).',
  '- "pose" (Çöp adam karakter duruşu ve animasyonu — metnin duygusuna birebir uyumlu olsun):',
  '  • standing_holding (elinde somut küçük obje tutan: fener, kum saati, maske, telefon, ayna, anahtar, şemsiye), standing_contemplating (manzara/ufuk/köprü/fener/dağ gibi büyük sembolleri sakin biçimde izleyen), sitting_looking (oturup düşünen/sohbet eden), sitting_hunched (dizlerini kendine çekip kapanmış — aşırı düşünme, kaygı, yorgunluk, hüzün, çöküş), kneeling_mending (diz çöküp kırık parçayı onaran), desk_creating (masada yazan/çizen/üreten), walking_contemplating (yolda/şehirde/yağmurda yürüyen), looking_up_light (yukarıdaki ışığa/umuda bakan), arms_open_release (kollarını açıp hafifleyen, özgürleşen final duruşu).',
  '- "prop" (Sembolik obje — 5 sahnede aynı objeyi TEKRARLAMA; sahnedeki somut anlama göre seç):',
  '  • thought_tangle (aşırı düşünme, kaygı, zihin gürültüsü, stres), umbrella_rain (yağmur, hüzün, gözyaşı, zor anda korunma), open_bird (bırakmak, özgürlük, hafifleme, huzur), phone_glow (telefon, bildirim, dijital tükenmişlik), mask_truth (maske takmak, "iyiyim" demek, rol yapmak, bastırma), mirror_reflection (kendinle yüzleşme, gölge, öz farkındalık), hourglass (zaman, geç kalmak, ömür, erteleme), compass_needle (yön arayışı, karar, kaybolma), balance_scale (sınır koymak, denge, bedel), key_threshold (yeni kapı, çıkış, karar eşiği), heart_thread (sevgi, bağlanma, ilişki, kırgınlık), tea_bowl (sohbet, sıcaklık, birlikte olma), bridge_path (iki insan arası mesafe/köprü, empati), book_pages (felsefe, bilgelik, öğrenme), lantern_light (karanlıkta arayış), candle_flame (sakin odak, öfke/tükenme, gece), lighthouse_beam (belirsizlikte rehber ışık), boulder_hill (ağır yük, Sisifos, yokuş), paper_boat (akışa bırakmak, veda), mountain_flag (zirve, cesaret), flower_bloom (iyileşme, filizlenme, sabır), sun_leaves (sabah ışığı, tazelik).',
  '  • KATI KURAL: bowl_whole, bowl_broken, bowl_gold objelerini YALNIZCA konu gerçekten Kintsugi / seramik kâse / kırılıp altınla onarılma üzerindeyse seç; psikoloji, aşırı düşünme, ilişki veya başka konularda ASLA kâse seçme!',
  '- "companion": Sahnede gerçekten iki insan (ilişki, sohbet, mesafe, aile, veda, sınır) varsa true; içsel/bireysel sahnelerde false.',
  '- "mood": Sahnenin ışık ve duygu tonuna göre quiet, tense, melancholic veya luminous.',
].join('\n');

export const NARRATIVE_COHERENCE_RULES = [
  'KONU BÜTÜNLÜĞÜ, MANTIK ZİNCİRİ VE DOĞAL TÜRKÇE KURALI (EN YÜKSEK ÖNCELİK):',
  '- TEK ÇEKİRDEK FİKİR: 5 sahne, birbirinden kopuk 5 özlü söz veya alakasız aforizma kartı DEĞİLDİR. Baştan sona TEK bir insanın tek bir konuyu mantıklı, akıcı ve derin biçimde anlattığı 5 parçalı tek bir bütün konuşma yaz.',
  '- NEDEN-SONUÇ BAĞI (1 → 2 → 3 → 4 → 5): Her sahne, bir önceki sahnenin bıraktığı cümleyi ve düşünceyi doğrudan devam ettirmek zorundadır. Sahne 2, Sahne 1\'in açtığı konudan bambaşka bir konuya veya ilgisiz yeni bir benzetmeye ASLA atlayamaz. 5 sahne art arda sesli okunduğunda tek bir kusursuz paragraf gibi akmalıdır.',
  '- ANLAŞILIR VE MANTIKLI TÜRKÇE (ZORLAMA METAFOR YASAĞI): Her cümle ilk dinleyişte sade, mantıklı ve gerçek hayatta karşılığı olan bir anlam vermelidir. Anlamsız edebiyat parçalaması, kopuk sürreal benzetmeler, bozuk neden-sonuç ilişkisi, devrik/yapay söz dizimi ve sadece "derin görünsün" diye yazılmış muğlak kelime yığınları KESİNLİKLE YASAKTIR.',
  '- SESLENDİRMEYE UYGUN KONUŞMA DİLİ: Metin gözle okumak için değil, kulakla dinlemek için yazılır. Kısa, nefes alan, vurgusu açık ve telaffuzu pürüzsüz doğal Türkçe cümleler kur; konu özellikle bir düşünür/kavram adı içermiyorsa gereksiz yabancı/İngilizce kelimeler kullanma.',
].join('\n');

export const DIRECT_HOOK_OPENING_RULES = [
  'DİREKT KANCAYLA AÇILIŞ KURALI (0.0 SANİYE — İNTRO YOK):',
  '- Video intro veya kapak beklemeden DOĞRUDAN Sahne 1\'in ilk kelimesiyle başlıyor. İlk 3–6 kelime izleyicinin parmağını ekranda durduracak kadar çarpıcı, net ve konunun tam kalbine giren bir cümle olmalıdır.',
  '- Isınma cümlesi, genel giriş, "Hiç düşündün mü...", "Hayatta bazen...", "Birçok insan...", "Bize hep ... öğretildi" gibi yavaş ve klişe açılışlar KESİNLİKLE YASAKTIR.',
  '- Sahne 1 yalnızca şaşırtmak için kopuk bir cümle kurmasın; konunun asıl gerilimini sade ve keskin biçimde açsın ki Sahne 2 bu cümleyi doğal biçimde devam ettirebilsin.',
].join('\n');

export const RETENTION_ESCALATION_RULES = [
  'SAHNE 2–5 İZLENME TUTUCULUK VE KESİNTİSİZ TIRMANIŞ (ORTADA DÜŞÜŞ YOK):',
  '- Sahne 1 ne kadar net ve etkiliyse Sahne 2, 3, 4 ve 5 de AYNI duygusal yoğunluk ve berraklık seviyesinde ilerlemelidir. Hiçbir sahne boş geçiş dolgusu gibi sönükleşmesin, ama vurucu olmak uğruna mantık ve konu bağını da ASLA koparmasın.',
  '- HER SAHNE BİR ÖNCEKİNDEN DOĞUP BİR SONRAKİNE AKSIN: Her cümle önceki sahnenin açtığı soruyu, gerilimi veya duyguyu bir adım derine taşısın ve sonraki sahneyi mantıksal olarak hazırlasın (Sahne 1 → 2 → 3 → 4 → 5 kesintisiz tırmanış).',
  '- SOYUT VAAZ DEĞİL, SOMUT İNSAN GERÇEĞİ: Kavramı dışarıdan anlatma; izleyicinin günlük hayatında gerçekten yaşadığı somut bir duruma, anlaşılır bir çelişkiye veya kendine itiraf edemediği bir duyguya doğrudan ayna tut ("sen").',
  '- KLİŞE VE DOLGU YASAĞI: "Aslında", "çünkü çoğu zaman", "unutma ki", "demektir", "bir şeydir", "hayatında", "kendini sev", "güçlü ol", "her şey geçer", "bir gün anlayacaksın" gibi ucuz kişisel gelişim klişelerini ve dolgu ifadelerini ASLA kullanma.',
  '- DRAMATİK TIRMANIŞ MİMARİSİ:',
  '  • Sahne 1 (0–3 sn · Soğuk Açılış Kancası): İlk 3–6 kelimede parmağı durduran, konunun tam merkezine giren net ve sarsıcı açılış.',
  '  • Sahne 2 (Gerilimi Derinleştir · Gizli Bedel): Sahne 1\'in açtığı aynı konuyu doğrudan devam ettir; izleyicinin bu yüzden her gün fark etmeden ödediği somut bedeli veya sessiz alışkanlığı net biçimde göster.',
  '  • Sahne 3 (Maskeyi Düşür · Kırılma Zirvesi): Aynı meselenin en keskin yüzleşme noktası. Kendine söylenen bahaneyi veya gerçek nedeni tek hamlede ortaya koy; izleyicide "tam beni anlatıyor" hissi uyandır.',
  '  • Sahne 4 (Çerçeveyi Kır · Sessiz Dönüşüm): Aynı konuya sade, mantıklı ama beklenmedik bir bakış açısı getir; vaaz vermeden izleyicinin zihninde berrak bir farkındalık yarat.',
  '  • Sahne 5 (Fısıldanan Final Darbesi · Kaydetme & Tekrar İzleme Etkisi): Toplam 10–14 kelime. Sıradan özet veya teselli YASAK. İlk kısım 6–10 kelimelik sakin ve net bir kurulum olsun; ardından nokta (.) veya uzun tire (—) ile ayrılan 2–4 kelimelik SON KRİTİK İFADE alçak sesle fısıldandığında Sahne 1\'in açtığı düğümü mantıklı ve unutulmaz biçimde çözen bir darbe gibi bitsin.',
].join('\n');

export function buildHookStyleInstruction(hookStyle: ScriptHookStyle): string {
  if (hookStyle === 'philosopher_quote') {
    return [
      'SAHNE 1 GİRİŞ KANCASI (ÜNLÜ FİLOZOF ALINTISI — DİREKT VURUŞ):',
      '- "Ünlü filozof ... şöyle demiştir" gibi akademik veya yavaş girizgâhlar YASAK. Doğrudan konuyla birebir örtüşen gerçek bir filozof/düşünür sözünün özüyle (Seneca, Marcus Aurelius, Nietzsche, Camus, Schopenhauer, Epiktetos, Jung, Mevlana, Dostoyevski vb.) 0. saniyede gir ve bugünün somut gerçeğine bağla.',
      '- Alıntı ile Sahne 2 arasında sıfır mantık kopukluğu olsun; Sahne 2 bu alıntıyı doğrudan açıp devam ettirsin.',
    ].join('\n');
  }

  if (hookStyle === 'confrontation') {
    return [
      'SAHNE 1 GİRİŞ KANCASI (SERT AMA EMPATİK YÜZLEŞME — DİREKT VURUŞ):',
      '- İlk nefeste izleyicinin günlük hayatında yaşadığı ama kendine bile itiraf edemediği somut bir savunmayı veya çelişkiyi sade, anlaşılır ve göğse oturan tek bir vuruşla açığa çıkar.',
      '- Klişe azarlama veya muğlak edebiyat olmasın; "bunu tam benim için söylemiş" dedirten net bir ayna kur ve Sahne 2\'ye doğrudan bağla.',
    ].join('\n');
  }

  return [
    'SAHNE 1 GİRİŞ KANCASI (CAN ALICI MERAK SORUSU — DİREKT VURUŞ):',
    '- "Hiç düşündün mü..." gibi zayıf sorular YASAK. İlk 3–6 kelimede izleyicinin gerçek bir hissini veya çelişkisini yakalayan, sade ama cevabını duymadan geçemeyeceği keskin bir soruyla açıl.',
    '- Soru zihinde açık ve anlaşılır bir merak bıraksın; Sahne 2 bu sorunun doğrudan devamı olsun.',
  ].join('\n');
}

export function buildSceneRoleRule(
  sceneIndex: number,
  hookStyle: ScriptHookStyle,
): string {
  if (sceneIndex === 0) {
    return [
      'SAHNE 1 ROLÜ (0.0 SANİYE DİREKT SOĞUK AÇILIŞ KANCASI):',
      '- Video intro olmadan doğrudan bu sahnenin ilk kelimesiyle açılır. İlk 3–6 kelime parmağı ekranda dondurmalı; ısınma veya genel giriş YASAK.',
      hookStyle === 'philosopher_quote'
        ? '- Akademik girizgâh olmadan, konuyla ve Sahne 2 ile birebir örtüşen keskin bir filozof/düşünür alıntısıyla doğrudan vur ve mantıklı bir köprüyle Sahne 2\'ye bağla.'
        : hookStyle === 'confrontation'
          ? '- İzleyicinin kendine sakladığı somut bir gerçeği veya çelişkiyi ilk nefeste açığa çıkaran, anlaşılır ama sarsıcı bir yüzleşme cümlesiyle açıl ve Sahne 2\'ye doğrudan bağla.'
          : '- "Hiç düşündün mü" gibi klişeler olmadan, izleyicinin gerçek bir duygusuna doğrudan dokunan ve Sahne 2\'nin cevaplayacağı keskin bir soruyla açıl.',
      '- Uzunluk: 10–14 kelime, 1–2 kısa ve net cümle.',
    ].join('\n');
  }

  if (sceneIndex === 1) {
    return 'SAHNE 2 ROLÜ (GERİLİMİ BÜYÜT · GİZLİ BEDEL): Sahne 1\'in açtığı konuyu ve cümle akışını doğrudan devam ettir; pasif bir açıklama YAZMA, konu dışına da çıkma. Sahne 1\'deki durumun izleyicinin hayatında yarattığı somut bedeli veya sessiz alışkanlığı net biçimde göster ve Sahne 3\'e doğal bir geçiş kur.';
  }

  if (sceneIndex === 2) {
    return 'SAHNE 3 ROLÜ (MASKEYİ DÜŞÜR · KIRILMA ZİRVESİ): Sahne 2\'nin tam devamı olarak videonun en net yüzleşme zirvesini yaz. Aynı konudaki bahaneyi veya gizli gerçeği sade, anlaşılır ve "tam beni anlatıyor" dedirten bir kırılma cümlesiyle ortaya koy; Sahne 4\'e mantıklı bir zemin bırak.';
  }

  if (sceneIndex === 3) {
    return 'SAHNE 4 ROLÜ (ÇERÇEVEYİ KIR · SESSİZ DÖNÜŞÜM): Sahne 3\'ün yüzleşmesinden doğal olarak doğan, aynı konuya berrak ve beklenmedik bir bakış açısı kazandıran farkındalık eşiğini yaz. Yeni bir konu veya kopuk metafor açma; Sahne 5\'in final cümlesine pürüzsüz zemin hazırla.';
  }

  return 'SAHNE 5 ROLÜ (FISILDANAN FİNAL DARBESİ · KAYDETME & DÖNGÜ ETKİSİ): Toplam 10–14 kelime olsun. Sıradan özet veya ucuz teselli YASAK. Sahne 4\'ün doğrudan sonucu olarak ilk kısım 6–10 kelimelik sakin ve net bir kurulum olsun; ardından nokta (.) veya uzun tire (—) ile ayrılan 2–4 kelimelik SON KRİTİK İFADE alçak sesle fısıldandığında Sahne 1\'deki meseleyi akılda kalıcı biçimde kapatan bir darbe gibi bitsin.';
}

export function buildSceneRevisionContinuityRule(
  sceneIndex: number,
  scenes: Array<{title?: string; voiceover?: string; caption?: string}>,
): string {
  const prevScene = sceneIndex > 0 ? scenes[sceneIndex - 1] : null;
  const nextScene =
    sceneIndex >= 0 && sceneIndex < scenes.length - 1
      ? scenes[sceneIndex + 1]
      : null;

  const prevText = prevScene
    ? String(prevScene.voiceover ?? prevScene.caption ?? '').trim()
    : '';
  const nextText = nextScene
    ? String(nextScene.voiceover ?? nextScene.caption ?? '').trim()
    : '';

  const lines: string[] = [
    'REVİZE KONU BÜTÜNLÜĞÜ VE KÖPRÜ KURALI (KRİTİK):',
    '- Bu sahneyi tek başına duran alakasız bir slogan gibi YAZMA; diğer sahnelerin arasına tam oturan, mantıksal bütünlüğü kusursuz bir parça olarak yaz.',
  ];

  if (prevText) {
    lines.push(
      `- ÖNCEKİ SAHNE (Sahne ${sceneIndex}): "${prevText}" → Yazacağın yeni Sahne ${sceneIndex + 1}, bu cümlenin doğrudan devamı olmak zorundadır (aynı özne, aynı mesele, kopmayan neden-sonuç).`,
    );
  }
  if (nextText) {
    lines.push(
      `- SONRAKİ SAHNE (Sahne ${sceneIndex + 2}): "${nextText}" → Yazacağın yeni Sahne ${sceneIndex + 1}, bu sonraki cümleyi doğal ve mantıklı biçimde hazırlamak zorundadır.`,
    );
  }

  lines.push(
    '- KONTROL TESTİ: Önceki sahne + yeni yazdığın sahne + sonraki sahne art arda sesli okunduğunda TEK BİR PARAGRAF gibi akıcı, mantıklı ve çelişkisiz olmalıdır. Yeni bir konu açma, alakasız metafor uydurma.',
  );

  return lines.join('\n');
}

export function buildAllHookOptionsInstructions(scene2Text?: string): string {
  const cleanScene2 = String(scene2Text ?? '').trim();
  const scene2Bridge = cleanScene2
    ? ` (DİKKAT: Sahne 2 metni "${cleanScene2}" — üreteceğin her 3 kanca da doğrudan bu Sahne 2 cümlesinin önüne konduğunda %100 mantıklı ve kesintisiz akmak zorundadır.)`
    : '';

  return [
    `1. style: "question" -> "Hiç düşündün mü" gibi yumuşak kalıplar olmadan; ilk 3–6 kelimede izleyicinin gerçek bir hissini yakalayan, sade, anlaşılır ve cevabını duymadan kaydıramayacağı kişisel bir soru. Sahne 2'ye doğrudan ve mantıklı biçimde bağlansın.${scene2Bridge}`,
    `2. style: "philosopher_quote" -> Akademik girizgâh olmadan; bu konuyla birebir örtüşen gerçek bir filozof/düşünür sözünün en keskin özü (Seneca, Camus, Schopenhauer, Marcus Aurelius, Jung, Nietzsche, Epiktetos, Mevlana, Dostoyevski vb.) + bugünün somut gerçeğine vurucu bağ. Sahne 2'ye kusursuz aksın.${scene2Bridge}`,
    `3. style: "confrontation" -> İlk nefeste izleyicinin kendine sakladığı somut bir savunmayı veya çelişkiyi çıplak, anlaşılır ve empatik biçimde açığa çıkaran, parmağı ekranda donduran yüzleşme cümlesi. Sahne 2'ye kesintisiz aksın.${scene2Bridge}`,
  ].join('\n');
}
