import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIRECT_HOOK_OPENING_RULES,
  NARRATIVE_COHERENCE_RULES,
  RETENTION_ESCALATION_RULES,
  SCRIPT_PROMPT_VERSION,
  VISUAL_STAGING_PROMPT_RULES,
  buildAllHookOptionsInstructions,
  buildHookStyleInstruction,
  buildSceneRevisionContinuityRule,
  buildSceneRoleRule,
} from './scriptPromptRules.ts';

test('SCRIPT_PROMPT_VERSION is bumped past v12 to invalidate legacy cached scripts', () => {
  assert.ok(SCRIPT_PROMPT_VERSION >= 13);
});

test('VISUAL_STAGING_PROMPT_RULES covers automatic suggestedCategory, new settings/poses/props, and Kintsugi bowl guard', () => {
  assert.match(VISUAL_STAGING_PROMPT_RULES, /suggestedCategory/);
  assert.match(VISUAL_STAGING_PROMPT_RULES, /rainy_window/);
  assert.match(VISUAL_STAGING_PROMPT_RULES, /open_threshold/);
  assert.match(VISUAL_STAGING_PROMPT_RULES, /sitting_hunched/);
  assert.match(VISUAL_STAGING_PROMPT_RULES, /arms_open_release/);
  assert.match(VISUAL_STAGING_PROMPT_RULES, /thought_tangle/);
  assert.match(VISUAL_STAGING_PROMPT_RULES, /umbrella_rain/);
  assert.match(VISUAL_STAGING_PROMPT_RULES, /open_bird/);
  assert.match(VISUAL_STAGING_PROMPT_RULES, /KATI KURAL/);
});

test('NARRATIVE_COHERENCE_RULES enforces single-thread logic, cause-effect flow, and natural spoken Turkish', () => {
  assert.match(NARRATIVE_COHERENCE_RULES, /TEK ÇEKİRDEK FİKİR/);
  assert.match(NARRATIVE_COHERENCE_RULES, /NEDEN-SONUÇ BAĞI/);
  assert.match(NARRATIVE_COHERENCE_RULES, /ZORLAMA METAFOR YASAĞI/);
  assert.match(NARRATIVE_COHERENCE_RULES, /SESLENDİRMEYE UYGUN/);
});

test('DIRECT_HOOK_OPENING_RULES enforces 0.0s cold-open impact and bans slow cliché openings', () => {
  assert.match(DIRECT_HOOK_OPENING_RULES, /0\.0 SANİYE/);
  assert.match(DIRECT_HOOK_OPENING_RULES, /İlk 3–6 kelime/);
  assert.match(DIRECT_HOOK_OPENING_RULES, /Hiç düşündün mü/);
  assert.match(DIRECT_HOOK_OPENING_RULES, /Sahne 2/);
});

test('RETENTION_ESCALATION_RULES keeps every scene (2–5) engaging while preserving narrative continuity', () => {
  assert.match(RETENTION_ESCALATION_RULES, /ORTADA DÜŞÜŞ YOK/);
  assert.match(RETENTION_ESCALATION_RULES, /BİR ÖNCEKİNDEN DOĞUP/);
  assert.match(RETENTION_ESCALATION_RULES, /Sahne 1/);
  assert.match(RETENTION_ESCALATION_RULES, /Sahne 2/);
  assert.match(RETENTION_ESCALATION_RULES, /Sahne 3/);
  assert.match(RETENTION_ESCALATION_RULES, /Sahne 4/);
  assert.match(RETENTION_ESCALATION_RULES, /Sahne 5/);
  assert.match(RETENTION_ESCALATION_RULES, /6–10 kelimelik/);
  assert.match(RETENTION_ESCALATION_RULES, /2–4 kelimelik/);
});

test('buildHookStyleInstruction produces distinct high-impact instructions for all 3 hook styles', () => {
  const question = buildHookStyleInstruction('question');
  const quote = buildHookStyleInstruction('philosopher_quote');
  const confrontation = buildHookStyleInstruction('confrontation');

  assert.match(question, /MERAK SORUSU/);
  assert.match(question, /Hiç düşündün mü/);

  assert.match(quote, /FİLOZOF ALINTISI/);
  assert.match(quote, /Seneca/);

  assert.match(confrontation, /YÜZLEŞME/);
  assert.match(confrontation, /Sahne 2/);

  assert.notEqual(question, quote);
  assert.notEqual(question, confrontation);
  assert.notEqual(quote, confrontation);
});

test('buildSceneRoleRule returns tailored high-tension instructions for all 5 scenes', () => {
  const s1 = buildSceneRoleRule(0, 'confrontation');
  const s2 = buildSceneRoleRule(1, 'question');
  const s3 = buildSceneRoleRule(2, 'question');
  const s4 = buildSceneRoleRule(3, 'question');
  const s5 = buildSceneRoleRule(4, 'question');

  assert.match(s1, /0\.0 SANİYE/);
  assert.match(s1, /yüzleşme/i);
  assert.match(s2, /SAHNE 2 ROLÜ/);
  assert.match(s2, /pasif bir açıklama YAZMA/);
  assert.match(s3, /SAHNE 3 ROLÜ/);
  assert.match(s3, /KIRILMA ZİRVESİ/);
  assert.match(s4, /SAHNE 4 ROLÜ/);
  assert.match(s4, /SESSİZ DÖNÜŞÜM/);
  assert.match(s5, /SAHNE 5 ROLÜ/);
  assert.match(s5, /2–4 kelimelik/);
});

test('buildSceneRevisionContinuityRule anchors a revised middle scene to both neighbor scenes', () => {
  const scenes = [
    {voiceover: 'Sürekli güçlü görünmeye çalışmak seni içten içe tüketiyor.'},
    {voiceover: 'Eski zayıf sahne.'},
    {voiceover: 'Kimseye yorgunum diyemediğin için kendi içinde yalnızlaşıyorsun.'},
  ];
  const rule = buildSceneRevisionContinuityRule(1, scenes);
  assert.match(rule, /ÖNCEKİ SAHNE \(Sahne 1\)/);
  assert.match(rule, /Sürekli güçlü görünmeye çalışmak/);
  assert.match(rule, /SONRAKİ SAHNE \(Sahne 3\)/);
  assert.match(rule, /Kimseye yorgunum diyemediğin/);
  assert.match(rule, /TEK BİR PARAGRAF/);

  const firstRule = buildSceneRevisionContinuityRule(0, scenes);
  assert.doesNotMatch(firstRule, /ÖNCEKİ SAHNE/);
  assert.match(firstRule, /SONRAKİ SAHNE \(Sahne 2\)/);
});

test('buildAllHookOptionsInstructions covers all 3 styles and bridges directly into Scene 2 when provided', () => {
  const instructions = buildAllHookOptionsInstructions(
    'Çünkü herkesi memnun ederken kendi sesini kısarsın.',
  );
  assert.match(instructions, /style: "question"/);
  assert.match(instructions, /style: "philosopher_quote"/);
  assert.match(instructions, /style: "confrontation"/);
  assert.match(instructions, /Çünkü herkesi memnun ederken kendi sesini kısarsın\./);
});
