import type {CarouselAngleId} from './carouselAngles';
import type {OutputLanguageMode} from './carouselRenderer';
import type {MusicGenre} from './darkwaveSynth';
import type {SceneMood, SceneSetting} from './sceneVisuals';
import {isThemeCategory, type ThemeCategory, type VisualDensity} from './sketchRenderer';

export const STUDIO_DRAFT_STORAGE_KEY = 'zamansizi_studio_draft_v1';

export interface StudioDraftScene {
  id: number;
  code: string;
  title: string;
  timecode: string;
  durationSec: number;
  caption: string;
  captionSecondary?: string;
  voiceover: string;
  carouselHeadline?: string;
  carouselSummary?: string;
  motionNote: string;
  moodColor: string;
  setting?: SceneSetting;
  pose?: string;
  prop?: string;
  companion?: boolean;
  mood?: SceneMood;
}

export interface StudioDraftState {
  version: 1;
  savedAt: string;
  topicInput: string;
  videoTitle: string;
  videoSubtitle: string;
  category: ThemeCategory;
  visualDensity: VisualDensity;
  languageMode: OutputLanguageMode;
  wizardStep: 1 | 2 | 3 | 4;
  includeIntroOutro: boolean;
  includeIntro?: boolean;
  includeOutro?: boolean;
  outroDurationSec: 6 | 8.5 | 11;
  musicGenre: MusicGenre;
  musicEnabled: boolean;
  musicVolume: number;
  scenePauseSec: number;
  synthBpm: number;
  synthCutoff: number;
  includeDrums: boolean;
  selectedPresetId: string;
  voiceEnabled: boolean;
  voiceVolume: number;
  whisperFinalScene: boolean;
  customReelsCaption: string;
  customCarouselCaption: string;
  customHashtagsText: string;
  customReflectionQuestion: string;
  carouselAngle: CarouselAngleId;
  carouselCoverOverride: {title: string; subtitle: string} | null;
  scenes: StudioDraftScene[];
}

const VALID_DENSITIES = new Set<VisualDensity>([
  'dynamic',
  'single',
  'lino_woodcut',
  'cinematic_horizon',
]);

const VALID_OUTRO_DURATIONS = new Set<number>([6, 8.5, 11]);
const VALID_WIZARD_STEPS = new Set<number>([1, 2, 3, 4]);

export function parseStudioDraft(raw: unknown): StudioDraftState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 || !Array.isArray(obj.scenes) || obj.scenes.length === 0) {
    return null;
  }

  const scenes: StudioDraftScene[] = [];
  for (let i = 0; i < obj.scenes.length; i += 1) {
    const item = obj.scenes[i];
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    scenes.push({
      id: typeof s.id === 'number' && Number.isFinite(s.id) ? s.id : i + 1,
      code: typeof s.code === 'string' ? s.code : `0${i + 1}/05`,
      title: typeof s.title === 'string' ? s.title : `Sahne ${i + 1}`,
      timecode: typeof s.timecode === 'string' ? s.timecode : '',
      durationSec:
        typeof s.durationSec === 'number' &&
        Number.isFinite(s.durationSec) &&
        s.durationSec > 0
          ? s.durationSec
          : 6,
      caption: typeof s.caption === 'string' ? s.caption : '',
      captionSecondary:
        typeof s.captionSecondary === 'string' ? s.captionSecondary : undefined,
      voiceover: typeof s.voiceover === 'string' ? s.voiceover : '',
      carouselHeadline:
        typeof s.carouselHeadline === 'string' ? s.carouselHeadline : undefined,
      carouselSummary:
        typeof s.carouselSummary === 'string' ? s.carouselSummary : undefined,
      motionNote: typeof s.motionNote === 'string' ? s.motionNote : '',
      moodColor: typeof s.moodColor === 'string' ? s.moodColor : '#B8893A',
      setting: typeof s.setting === 'string' ? (s.setting as SceneSetting) : undefined,
      pose: typeof s.pose === 'string' ? s.pose : undefined,
      prop: typeof s.prop === 'string' ? s.prop : undefined,
      companion: typeof s.companion === 'boolean' ? s.companion : undefined,
      mood: typeof s.mood === 'string' ? (s.mood as SceneMood) : undefined,
    });
  }

  if (scenes.length === 0) return null;

  const category = isThemeCategory(obj.category)
    ? (obj.category as ThemeCategory)
    : 'hayat_dersi';
  const visualDensity = VALID_DENSITIES.has(obj.visualDensity as VisualDensity)
    ? (obj.visualDensity as VisualDensity)
    : 'dynamic';
  const wizardStep = VALID_WIZARD_STEPS.has(Number(obj.wizardStep))
    ? (Number(obj.wizardStep) as 1 | 2 | 3 | 4)
    : 1;
  const outroDurationSec = VALID_OUTRO_DURATIONS.has(Number(obj.outroDurationSec))
    ? (Number(obj.outroDurationSec) as 6 | 8.5 | 11)
    : 8.5;

  const rawCover = obj.carouselCoverOverride;
  const carouselCoverOverride =
    rawCover &&
    typeof rawCover === 'object' &&
    typeof (rawCover as {title?: unknown}).title === 'string'
      ? {
          title: (rawCover as {title: string}).title,
          subtitle:
            typeof (rawCover as {subtitle?: unknown}).subtitle === 'string'
              ? (rawCover as {subtitle: string}).subtitle
              : '',
        }
      : null;

  return {
    version: 1,
    savedAt:
      typeof obj.savedAt === 'string' && obj.savedAt
        ? obj.savedAt
        : new Date().toISOString(),
    topicInput: typeof obj.topicInput === 'string' ? obj.topicInput : '',
    videoTitle: typeof obj.videoTitle === 'string' ? obj.videoTitle : '',
    videoSubtitle: typeof obj.videoSubtitle === 'string' ? obj.videoSubtitle : '',
    category,
    visualDensity,
    languageMode:
      obj.languageMode === 'en' || obj.languageMode === 'bilingual'
        ? obj.languageMode
        : 'tr',
    wizardStep,
    includeIntroOutro:
      typeof obj.includeIntroOutro === 'boolean' ? obj.includeIntroOutro : false,
    includeIntro:
      typeof obj.includeIntro === 'boolean'
        ? obj.includeIntro
        : typeof obj.includeIntroOutro === 'boolean'
          ? obj.includeIntroOutro
          : false,
    includeOutro:
      typeof obj.includeOutro === 'boolean'
        ? obj.includeOutro
        : typeof obj.includeIntroOutro === 'boolean'
          ? obj.includeIntroOutro
          : true,
    outroDurationSec,
    musicGenre: (typeof obj.musicGenre === 'string'
      ? obj.musicGenre
      : 'ambient') as MusicGenre,
    musicEnabled: typeof obj.musicEnabled === 'boolean' ? obj.musicEnabled : true,
    musicVolume:
      typeof obj.musicVolume === 'number' && Number.isFinite(obj.musicVolume)
        ? Math.max(0, Math.min(1, obj.musicVolume))
        : 0.13,
    scenePauseSec:
      typeof obj.scenePauseSec === 'number' && Number.isFinite(obj.scenePauseSec)
        ? Math.max(0.15, Math.min(1.5, obj.scenePauseSec))
        : 0.55,
    synthBpm:
      typeof obj.synthBpm === 'number' && Number.isFinite(obj.synthBpm)
        ? obj.synthBpm
        : 76,
    synthCutoff:
      typeof obj.synthCutoff === 'number' && Number.isFinite(obj.synthCutoff)
        ? obj.synthCutoff
        : 1200,
    includeDrums: typeof obj.includeDrums === 'boolean' ? obj.includeDrums : false,
    selectedPresetId:
      typeof obj.selectedPresetId === 'string' ? obj.selectedPresetId : '',
    voiceEnabled: typeof obj.voiceEnabled === 'boolean' ? obj.voiceEnabled : true,
    voiceVolume:
      typeof obj.voiceVolume === 'number' && Number.isFinite(obj.voiceVolume)
        ? Math.max(0, Math.min(2, obj.voiceVolume))
        : 1,
    whisperFinalScene:
      typeof obj.whisperFinalScene === 'boolean' ? obj.whisperFinalScene : true,
    customReelsCaption:
      typeof obj.customReelsCaption === 'string' ? obj.customReelsCaption : '',
    customCarouselCaption:
      typeof obj.customCarouselCaption === 'string'
        ? obj.customCarouselCaption
        : '',
    customHashtagsText:
      typeof obj.customHashtagsText === 'string' ? obj.customHashtagsText : '',
    customReflectionQuestion:
      typeof obj.customReflectionQuestion === 'string'
        ? obj.customReflectionQuestion
        : '',
    carouselAngle: (typeof obj.carouselAngle === 'string'
      ? obj.carouselAngle
      : 'deep_dive') as CarouselAngleId,
    carouselCoverOverride,
    scenes,
  };
}

export function loadStudioDraft(): StudioDraftState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STUDIO_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return parseStudioDraft(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveStudioDraft(draft: StudioDraftState): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(STUDIO_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearStudioDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STUDIO_DRAFT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function hasCustomDraftContent(
  draft: StudioDraftState,
  defaultTopic: string,
  defaultFirstVoiceover: string,
): boolean {
  const norm = (v: string) => v.trim().toLocaleLowerCase('tr-TR');
  if (draft.topicInput.trim() && norm(draft.topicInput) !== norm(defaultTopic)) {
    return true;
  }
  if (
    draft.scenes[0]?.voiceover.trim() &&
    norm(draft.scenes[0].voiceover) !== norm(defaultFirstVoiceover)
  ) {
    return true;
  }
  if (
    draft.customReelsCaption.trim() ||
    draft.customCarouselCaption.trim() ||
    draft.customHashtagsText.trim() ||
    draft.customReflectionQuestion.trim()
  ) {
    return true;
  }
  return draft.wizardStep > 1;
}
