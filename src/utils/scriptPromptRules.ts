export type ScriptHookStyle = 'question' | 'philosopher_quote' | 'confrontation';

/**
 * Cache version for `/api/generate-script`.
 * Bump whenever the prompt strategy changes so stale cached scripts are bypassed.
 */
export const SCRIPT_PROMPT_VERSION = 11;

export const DIRECT_HOOK_OPENING_RULES = [
  'DİREKT KANCAYLA AÇILIŞ KURALI (0.0 SANİYE — İNTRO YOK):',
  '- Video artık intro veya kapak beklemeden DOĞRUDAN Sahne 1\'in ilk kelimesiyle başlıyor. İlk 3–6 kelime izleyicinin parmağını ekranda donduracak kadar çarpıcı, alışılmadık ve can alıcı olmak zorundadır.',
  '- Isınma cümlesi, genel giriş, "Hiç düşündün mü...", "Hayatta bazen...", "Birçok insan...", "Bize hep ... öğretildi" gibi yavaş ve klişe açılışlar KESİNLİKLE YASAKTIR.',
  '- Sahne 1 yalnızca dikkat çekmekle kalmasın; izleyicinin zihninde açık bir gerilim veya merak boşluğu bıraksın ki Sahne 2\'yi duymadan videoyu geçemesin.',
].join('\n');

export const RETENTION_ESCALATION_RULES = [
  'SAHNE 2–5 İZLENME TUTUCULUK VE ETKİ ZİNCİRİ (ORTADA DÜŞÜŞ YOK):',
  '- Sahne 1 ne kadar can alıcıysa Sahne 2, 3, 4 ve 5 de AYNI duygusal gerilim ve vuruculuk seviyesinde olmak zorundadır. Hiçbir sahne "açıklama, özet veya geçiş dolgusu" gibi sönükleşemez.',
  '- HER SAHNE KENDİ İÇİNDE MİNİ BİR KANCA TAŞISIN: Her cümle önceki sahnenin açtığı yarayı veya merakı bir adım derine taşısın ve bir sonraki sahneyi zorunlu kılsın (Sahne 1 → 2 → 3 → 4 → 5 kesintisiz tırmanış).',
  '- SOYUT VAAZ DEĞİL, SOMUT İNSAN ANI: Kavramı dışarıdan anlatma; izleyicinin günlük hayatında sessizce yaşadığı somut bir ana, keskin bir zıtlığa veya kendine itiraf edemediği bir duyguya doğrudan ayna tut ("sen").',
  '- KLİŞE VE DOLGU YASAĞI: "Aslında", "çünkü çoğu zaman", "unutma ki", "demektir", "bir şeydir", "hayatında", "kendini sev", "güçlü ol", "her şey geçer", "bir gün anlayacaksın" gibi ucuz kişisel gelişim klişelerini ve dolgu ifadelerini ASLA kullanma.',
  '- DRAMATİK TIRMANIŞ MİMARİSİ:',
  '  • Sahne 1 (0–3 sn · Soğuk Açılış Kancası): İlk 3–6 kelimede parmağı durduran sarsıcı açılış; çıplak bir çelişki, gizli bir gerçek veya kaçınılmaz bir soru ile merak döngüsünü açar.',
  '  • Sahne 2 (Gerilimi Derinleştir · Gizli Bedel): Sahne 1\'i yumuşatıp açıklama; tam tersine gerilimi büyüt. İzleyicinin bugün fark etmeden ödediği sessiz bedeli veya tekrar ettiği görünmez alışkanlığı somut bir darbeyle göster.',
  '  • Sahne 3 (Maskeyi Düşür · Kırılma Zirvesi): Senaryonun en keskin yüzleşme noktası. Kendine söylenen bahaneyi veya illüzyonu tek hamlede soy; izleyicide "tam beni anlatıyor" hissi uyandır.',
  '  • Sahne 4 (Çerçeveyi Kır · Sessiz Dönüşüm): Beklenmedik, sade ve akılda kalıcı bir perspektif kırılması yarat; vaaz vermeden izleyicinin zihninde sessiz bir şimşek çaktır.',
  '  • Sahne 5 (Fısıldanan Final Darbesi · Kaydetme & Tekrar İzleme Etkisi): Toplam 10–14 kelime. Sıradan özet veya teselli YASAK. İlk kısım 6–10 kelimelik sakin, cerrahi bir kurulum olsun; ardından nokta (.) veya uzun tire (—) ile ayrılan 2–4 kelimelik SON KRİTİK İFADE alçak sesle fısıldandığında nefesi kesen, kaydetmeye değer ve Sahne 1\'e duygusal yankı yapan unutulmaz bir darbe gibi bitsin.',
].join('\n');

export function buildHookStyleInstruction(hookStyle: ScriptHookStyle): string {
  if (hookStyle === 'philosopher_quote') {
    return [
      'SAHNE 1 GİRİŞ KANCASI (ÜNLÜ FİLOZOF ALINTISI — DİREKT VURUŞ):',
      '- "Ünlü filozof ... şöyle demiştir" gibi akademik veya yavaş girizgâhlar YASAK. Doğrudan vurucu bir alıntının özüyle (Seneca, Marcus Aurelius, Nietzsche, Camus, Schopenhauer, Epiktetos, Jung, Mevlana, Dostoyevski vb.) 0. saniyede gir ve konunun bugünkü yarasına bıçak gibi bağla.',
      '- Alıntı ile Sahne 2 arasında sıfır kopukluk olsun; izleyici ikinci cümleyi duymadan duramasın.',
    ].join('\n');
  }

  if (hookStyle === 'confrontation') {
    return [
      'SAHNE 1 GİRİŞ KANCASI (SERT AMA EMPATİK YÜZLEŞME — DİREKT VURUŞ):',
      '- İlk nefeste izleyicinin kendine bile itiraf edemediği sessiz bir savunmayı veya çelişkiyi çıplak, yargılamayan ama göğse oturan tek bir vuruşla açığa çıkar.',
      '- Klişe azarlama veya üstten konuşma olmasın; "bunu tam benim için söylemiş" dedirten keskin bir ayna kur ve Sahne 2\'ye gerilimle bağla.',
    ].join('\n');
  }

  return [
    'SAHNE 1 GİRİŞ KANCASI (CAN ALICI MERAK SORUSU — DİREKT VURUŞ):',
    '- "Hiç düşündün mü..." gibi zayıf sorular YASAK. İlk 3–6 kelimede izleyicinin gizli bir hissini veya çelişkisini yakalayan, cevap vermeden geçemeyeceği kadar keskin ve kişisel bir soruyla açıl.',
    '- Soru zihinde açık bir gerilim bıraksın ve Sahne 2 bu gerilimi daha da derinleştirerek devam etsin.',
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
        ? '- Akademik girizgâh olmadan, konuyla ve Sahne 2 ile birebir örtüşen keskin bir filozof/düşünür alıntısıyla doğrudan vur ve açık bir gerilimle Sahne 2\'ye bağla.'
        : hookStyle === 'confrontation'
          ? '- İzleyicinin kendine sakladığı sessiz bir gerçeği veya çelişkiyi ilk nefeste açığa çıkaran, yargılamayan ama sarsıcı bir yüzleşme cümlesiyle açıl ve Sahne 2\'ye gerilimle bağla.'
          : '- "Hiç düşündün mü" gibi klişeler olmadan, izleyicinin gizli bir duygusuna doğrudan dokunan ve cevabını duymadan geçemeyeceği keskin bir soruyla açıl.',
      '- Uzunluk: 10–14 kelime, 1–2 keskin cümle.',
    ].join('\n');
  }

  if (sceneIndex === 1) {
    return 'SAHNE 2 ROLÜ (GERİLİMİ BÜYÜT · GİZLİ BEDEL): Sahne 1\'in etkisini düşüren pasif bir açıklama YAZMA. Tam tersine kancanın açtığı gerilimi bir kademe daha keskinleştir; izleyicinin her gün fark etmeden ödediği sessiz bedeli somut bir imge veya keskin bir zıtlıkla yüzüne tut ve Sahne 3\'e baskı kurarak bağla.';
  }

  if (sceneIndex === 2) {
    return 'SAHNE 3 ROLÜ (MASKEYİ DÜŞÜR · KIRILMA ZİRVESİ): Videonun duygusal zirvesini yaz. İzleyicinin kendine söylediği bahaneyi veya illüzyonu tek vuruşta soy; dolgusuz, çıplak ve "tam beni anlatıyor" dedirten bir kırılma anı kur.';
  }

  if (sceneIndex === 3) {
    return 'SAHNE 4 ROLÜ (ÇERÇEVEYİ KIR · SESSİZ DÖNÜŞÜM): Finalden hemen önce bakış açısını beklenmedik biçimde tersine çeviren, akıl satmayan ama zihinde sessiz bir şimşek çaktıran keskin bir farkındalık eşiği kur. Sahne 5\'in darbesine nefes tutturacak gerilimle zemin hazırla.';
  }

  return 'SAHNE 5 ROLÜ (FISILDANAN FİNAL DARBESİ · KAYDETME & DÖNGÜ ETKİSİ): Toplam 10–14 kelime olsun. Sıradan özet veya ucuz teselli YASAK. İlk kısım 6–10 kelimelik sakin ve cerrahi bir kurulum olsun; ardından nokta (.) veya uzun tire (—) ile ayrılan 2–4 kelimelik SON KRİTİK İFADE alçak sesle fısıldandığında nefesi kesen, kaydetmeye değer ve Sahne 1\'e duygusal yankı yapan unutulmaz bir darbe gibi bitsin.';
}

export function buildAllHookOptionsInstructions(): string {
  return [
    '1. style: "question" -> "Hiç düşündün mü" gibi yumuşak kalıplar olmadan; ilk 3–6 kelimede izleyicinin gizli bir hissini yakalayan, cevabını duymadan kaydıramayacağı can alıcı ve kişisel bir soru. Sahne 2\'ye gerilimle bağlansın.',
    '2. style: "philosopher_quote" -> Akademik girizgâh olmadan; bu konuyla birebir örtüşen gerçek bir filozof/düşünür sözünün en keskin özü (Seneca, Camus, Schopenhauer, Marcus Aurelius, Jung, Nietzsche, Epiktetos, Mevlana, Dostoyevski vb.) + bugünün yarasına dokunan vurucu bağ. Sahne 2\'ye kusursuz aksın.',
    '3. style: "confrontation" -> İlk nefeste izleyicinin kendine sakladığı sessiz bir illüzyonu veya çelişkiyi çıplak ama empatik biçimde açığa çıkaran, parmağı ekranda donduran sarsıcı yüzleşme cümlesi. Sahne 2\'ye kesintisiz aksın.',
  ].join('\n');
}
