import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveSceneVisualPlan} from './sceneVisuals';

test('derives tea_room with companion and tea_bowl for Ichigo Ichie / tea scenes', () => {
  const spec = deriveSceneVisualPlan({
    topic: 'Ichigo Ichie: Bir Ömürde Yalnızca Bir Kez',
    title: 'Çay Seremonisi',
    caption: 'Japonlar her buluşmaya bir ömürde bir kez der.',
    voiceover: 'Çay ustası her misafiri o an bir daha gelmeyecekmiş gibi ağırlar.',
    category: 'hayat_dersi',
    sceneIndex: 0,
  });
  assert.equal(spec.setting, 'tea_room');
  assert.equal(spec.companion, true);
  assert.equal(spec.prop, 'tea_bowl');
});

test('derives city_dusk and phone_glow for modern digital burnout scenes', () => {
  const spec = deriveSceneVisualPlan({
    topic: 'Dijital Tükenmişlik',
    title: 'Bitmeyen Bildirimler',
    caption: 'Sofradayken bile telefon ekranındayız.',
    voiceover: 'Şehir gürültüsü ve bitmeyen ekran bildirimleri dikkatimizi bölüyor.',
    category: 'psikoloji',
    sceneIndex: 1,
  });
  assert.equal(spec.setting, 'city_dusk');
  assert.equal(spec.prop, 'phone_glow');
  assert.equal(spec.mood, 'tense');
});

test('derives arch_study and book_pages for Stoic philosophy scenes', () => {
  const spec = deriveSceneVisualPlan({
    topic: 'Seneca ve Zamanın Kısalığı',
    title: 'Zamanın Değeri',
    caption: 'Seneca bize zamanı boşa harcadığımızı söyler.',
    voiceover: 'Eski kitap sayfalarında yazan bu bilgelik bugün hâlâ geçerli.',
    category: 'filozof',
    sceneIndex: 0,
  });
  assert.equal(spec.setting, 'arch_study');
  assert.equal(spec.prop, 'book_pages');
});

test('respects explicit AI-generated visual metadata when valid', () => {
  const spec = deriveSceneVisualPlan({
    topic: 'Örnek Konu',
    category: 'hayat_dersi',
    sceneIndex: 2,
    explicitSetting: 'misty_forest',
    explicitPose: 'looking_up_light',
    explicitProp: 'candle_flame',
    explicitCompanion: true,
    explicitMood: 'luminous',
  });
  assert.equal(spec.setting, 'misty_forest');
  assert.equal(spec.pose, 'looking_up_light');
  assert.equal(spec.prop, 'candle_flame');
  assert.equal(spec.companion, true);
  assert.equal(spec.mood, 'luminous');
});

test('produces varied progressive settings across 5 generic scenes rather than static backdrop', () => {
  const settings = [0, 1, 2, 3, 4].map(
    (sceneIndex) =>
      deriveSceneVisualPlan({
        topic: 'Hayatta Anlam Arayışı',
        caption: 'Kısa bir cümle.',
        voiceover: 'Kısa bir anlatım.',
        category: 'hayat_dersi',
        sceneIndex,
      }).setting,
  );
  const unique = new Set(settings);
  assert.ok(unique.size >= 4, `Expected >=4 distinct settings across 5 scenes, got ${unique.size}`);
});

test('all selectable scene flow presets provide 5 distinct valid scene steps', async () => {
  const {
    SCENE_FLOW_PRESETS,
    ALLOWED_SCENE_SETTINGS,
    ALLOWED_SCENE_POSES,
    ALLOWED_SCENE_PROPS,
  } = await import('./sceneVisuals');

  const curated = SCENE_FLOW_PRESETS.filter((p) => p.id !== 'auto');
  assert.ok(curated.length >= 4);

  for (const preset of curated) {
    assert.equal(preset.steps?.length, 5, `${preset.id} must define 5 steps`);
    const uniqueSettings = new Set(preset.steps!.map((s) => s.setting));
    assert.ok(uniqueSettings.size >= 3, `${preset.id} should vary settings across 5 scenes`);
    for (const step of preset.steps!) {
      assert.ok(ALLOWED_SCENE_SETTINGS.has(step.setting));
      assert.ok(ALLOWED_SCENE_POSES.has(step.pose));
      assert.ok(ALLOWED_SCENE_PROPS.has(step.prop));
    }
  }
});

test('getRecommendedPropsForScene returns 5 unique scenario-linked symbols with reasons', async () => {
  const {getRecommendedPropsForScene, ALLOWED_SCENE_PROPS} = await import('./sceneVisuals');

  const digitalRecs = getRecommendedPropsForScene({
    topic: 'Dijital Tükenmişlik ve Dikkat Dağınıklığı',
    caption: 'Telefon bildirimleri zihnimizi yoruyor.',
    category: 'psikoloji',
  });
  assert.equal(digitalRecs.length, 5);
  assert.equal(new Set(digitalRecs.map((r) => r.prop)).size, 5);
  assert.ok(digitalRecs.every((r) => ALLOWED_SCENE_PROPS.has(r.prop) && r.reason.length > 0));
  assert.ok(digitalRecs.some((r) => r.prop === 'phone_glow'));
  assert.ok(digitalRecs.some((r) => r.prop === 'balance_scale'));

  const relationRecs = getRecommendedPropsForScene({
    topic: 'Sağlıklı Sınırlar ve Duygusal Bağ',
    caption: 'İnsanlarla gerçek bağ kurabilmek.',
    category: 'iliskiler',
  });
  assert.equal(relationRecs.length, 5);
  assert.ok(relationRecs.some((r) => r.prop === 'heart_thread'));
});

test('inferThemeCategoryFromContent automatically picks fitting ThemeCategory from Turkish topics', async () => {
  const {inferThemeCategoryFromContent} = await import('./sceneVisuals');

  assert.equal(
    inferThemeCategoryFromContent({
      topic: 'Sürekli Aşırı Düşünmekten Yorulan Zihin',
      scenes: [{voiceover: 'Kaygı ve zihinsel yorgunluk gece uyutmuyor.'}],
    }),
    'psikoloji',
  );
  assert.equal(
    inferThemeCategoryFromContent({
      topic: 'Kintsugi: Kırık Parçaları Altınla Onarmak',
    }),
    'japon',
  );
  assert.equal(
    inferThemeCategoryFromContent({
      topic: 'Marcus Aurelius ve Stoacı İrade Disiplini',
    }),
    'stoacilik',
  );
  assert.equal(
    inferThemeCategoryFromContent({
      topic: 'Çocuklukta Anne ve Baba İle Öğrendiğimiz Sessizlik',
    }),
    'aile',
  );
  assert.equal(
    inferThemeCategoryFromContent({
      topic: 'Kalabalıkta Yalnız Kalmak ve Anlaşılmamak',
    }),
    'yalnizlik',
  );
});

test('blocks Kintsugi ceramic bowls on unrelated topics even if AI explicitly suggests bowl_gold', () => {
  const spec = deriveSceneVisualPlan({
    topic: 'Sürekli Aşırı Düşünmek Neden Seni Tüketiyor?',
    caption: 'Kafanın içindeki bitmeyen senaryolar seni gece boyunca yoruyor.',
    voiceover: 'Kafanın içindeki bitmeyen senaryolar seni gece boyunca yoruyor.',
    category: 'psikoloji',
    sceneIndex: 1,
    explicitProp: 'bowl_gold',
  });
  assert.notEqual(spec.prop, 'bowl_gold');
  assert.notEqual(spec.prop, 'bowl_broken');
  assert.notEqual(spec.prop, 'bowl_whole');
  assert.equal(spec.prop, 'thought_tangle');
  assert.equal(spec.pose, 'sitting_hunched');
});

test('environmental props never pair with awkward standing_holding pose', () => {
  const spec = deriveSceneVisualPlan({
    topic: 'Hayatta Yön Bulmak',
    caption: 'Karanlıkta uzaktaki deniz feneri sana rehber ışığı olur.',
    voiceover: 'Karanlıkta uzaktaki deniz feneri sana rehber ışığı olur.',
    category: 'hayat_dersi',
    sceneIndex: 3,
    explicitProp: 'lighthouse_beam',
    explicitPose: 'standing_holding',
  });
  assert.equal(spec.prop, 'lighthouse_beam');
  assert.notEqual(spec.pose, 'standing_holding');
});

test('deriveStoryVisualPlans creates a 5-scene visual arc without repeating consecutive settings or props', async () => {
  const {deriveStoryVisualPlans} = await import('./sceneVisuals');

  const plans = deriveStoryVisualPlans({
    topic: 'Sürekli İyiyim Demek Seni Nasıl Sessizce Tüketiyor?',
    category: 'psikoloji',
    scenes: [
      {
        title: 'Sessiz Maske',
        voiceover: 'Herkese iyiyim diyerek taktığın maske seni içten içe yoruyor.',
      },
      {
        title: 'Gece Düğümü',
        voiceover: 'Gece pencereden yağmuru izlerken kafanın içindeki kaygı susmuyor.',
      },
      {
        title: 'Kendinle Yüzleşme',
        voiceover: 'Aynada gördüğün yorgun yüzle artık dürüstçe yüzleşme vakti.',
      },
      {
        title: 'Sınır ve Denge',
        voiceover: 'İnsanlara hayır diyebilmek bencilce değil, sağlıklı bir dengedir.',
      },
      {
        title: 'Özgür Nefes',
        voiceover: 'Yükü bıraktığın an zihnin hafifler ve yeniden özgürce nefes alırsın.',
      },
    ],
  });

  assert.equal(plans.length, 5);
  assert.equal(new Set(plans.map((p) => p.prop)).size, 5);
  for (let i = 1; i < plans.length; i++) {
    assert.notEqual(
      plans[i].setting,
      plans[i - 1].setting,
      `Scene ${i + 1} should not repeat Scene ${i}'s setting`,
    );
  }
  assert.equal(plans[0].prop, 'mask_truth');
  assert.equal(plans[4].prop, 'open_bird');
  assert.equal(plans[4].pose, 'arms_open_release');
});


