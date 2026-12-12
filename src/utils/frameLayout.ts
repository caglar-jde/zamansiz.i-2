/**
 * Shared 9:16 vertical frame layout contract for Zamansız'ı (@zamansiz.i).
 * Keeps chapter title, synced karaoke subtitles, and optional bilingual text
 * comfortably close to the visual stage while guaranteeing zero overlap with
 * scene backdrops, characters, props, or Instagram Reels UI chrome.
 */

export const REELS_FRAME_LAYOUT = {
  /** Logical canvas reference dimensions (scaled 1.5x to 1080x1920 on HD export) */
  REF_WIDTH: 720,
  REF_HEIGHT: 1280,

  /** Instagram Reels top UI danger zone ends at 13.5% (173px); text begins cleanly below it */
  TEXT_ZONE_TOP_RATIO: 0.142, // ~182px

  /** Hard lower ceiling for ALL upper typography (chapter + subtitle + gold rule + bilingual) */
  TEXT_ZONE_MAX_BOTTOM_RATIO: 0.365, // ~467px

  /** Hard upper ceiling for ALL visual artwork (settings, arches, suns, lanterns, characters, props) */
  VISUAL_ZONE_MIN_TOP_RATIO: 0.41, // ~525px (58px breathing buffer below text ceiling)

  /** Character ground baseline */
  GROUND_Y_RATIO: 0.78, // ~998px

  /**
   * @zamansiz.i handle: as low as it can sit and still be seen on Instagram Reels and
   * YouTube Shorts, i.e. right above the bottom 12.5% (240px of 1920) where the progress
   * bar, audio line and Shorts action bar live. Well clear of the ground line and feet.
   */
  BRAND_HANDLE_Y_RATIO: 0.868, // ~1111px centre (1667px on 1080x1920); text bottom lands on the 87.5% line

  /** Bottom strip of a 9:16 Reels/Shorts frame that the platform UI always covers */
  BOTTOM_UI_HARD_ZONE_RATIO: 0.125,

  /** Maximum Ken Burns + cross-dissolve upward shift tolerance around mid-frame */
  MAX_EXPORT_ZOOM: 1.045 * 1.04,
  MAX_EXPORT_UPWARD_PAN_PX: 10,
} as const;

/**
 * Returns the highest (minimum Y) pixel allowed for any illustration or backdrop element
 * so it can never intrude into the upper text zone.
 */
export function getVisualZoneMinTopY(height: number): number {
  return Math.round(height * REELS_FRAME_LAYOUT.VISUAL_ZONE_MIN_TOP_RATIO);
}

/**
 * Returns the lowest (maximum Y) pixel allowed for the upper typography block.
 */
export function getTextZoneMaxBottomY(height: number): number {
  return Math.round(height * REELS_FRAME_LAYOUT.TEXT_ZONE_MAX_BOTTOM_RATIO);
}

/**
 * Computes the worst-case shifted Y coordinate of a scene element under
 * maximum Ken Burns zoom and cross-dissolve pan (centered at height / 2).
 */
export function projectVisualTopUnderMaxMotion(
  visualTopY: number,
  height = REELS_FRAME_LAYOUT.REF_HEIGHT,
): number {
  const centerY = height / 2;
  return (
    centerY +
    (visualTopY - centerY) * REELS_FRAME_LAYOUT.MAX_EXPORT_ZOOM -
    REELS_FRAME_LAYOUT.MAX_EXPORT_UPWARD_PAN_PX
  );
}

export interface BoundedSubtitleFit {
  fontPx: number;
  lineHeight: number;
  maxMainLines: number;
  secondaryFontPx: number;
  secondaryLineHeight: number;
  maxSecondaryLines: number;
  ruleGapPx: number;
  ruleHeightPx: number;
  secondaryGapPx: number;
  totalHeightPx: number;
  bottomY: number;
}

const SUBTITLE_FONT_CANDIDATES: ReadonlyArray<{
  fontPx: number;
  lineHeight: number;
}> = [
  {fontPx: 38, lineHeight: 47},
  {fontPx: 34, lineHeight: 42},
  {fontPx: 30, lineHeight: 37},
  {fontPx: 26, lineHeight: 32},
];

/**
 * Picks the largest crisp serif subtitle size that fits strictly above `maxBottomY`
 * alongside the antique gold rule and optional bilingual secondary caption.
 */
export function computeBoundedSubtitleLayout(params: {
  startY: number;
  maxBottomY: number;
  hasSecondary: boolean;
  measureMainLineCount: (fontPx: number) => number;
  measureSecondaryLineCount?: (fontPx: number) => number;
}): BoundedSubtitleFit {
  const {
    startY,
    maxBottomY,
    hasSecondary,
    measureMainLineCount,
    measureSecondaryLineCount,
  } = params;

  const availableH = Math.max(64, maxBottomY - startY);
  const ruleGapPx = 9;
  const ruleHeightPx = 3;
  const ruleBlockH = ruleGapPx + ruleHeightPx + 4;
  const secondaryGapPx = hasSecondary ? 7 : 0;

  const evalSecondary = (fontPx: number, lineHeight: number, maxLines: number) => {
    if (!hasSecondary) return {lines: 0, height: 0};
    const raw = measureSecondaryLineCount ? measureSecondaryLineCount(fontPx) : 1;
    const lines = Math.max(1, Math.min(maxLines, raw));
    return {lines, height: secondaryGapPx + lines * lineHeight};
  };

  // First pass: prefer 3 main lines + up to 2 secondary lines at the largest fitting size
  for (const candidate of SUBTITLE_FONT_CANDIDATES) {
    const rawMain = Math.max(1, measureMainLineCount(candidate.fontPx));
    const mainLines = Math.min(3, rawMain);
    const secFontPx = candidate.fontPx >= 34 ? 21 : 19;
    const secLineH = candidate.fontPx >= 34 ? 27 : 24;
    const sec = evalSecondary(secFontPx, secLineH, 2);
    const totalH = mainLines * candidate.lineHeight + ruleBlockH + sec.height;

    if (rawMain <= 3 && totalH <= availableH) {
      return {
        fontPx: candidate.fontPx,
        lineHeight: candidate.lineHeight,
        maxMainLines: 3,
        secondaryFontPx: secFontPx,
        secondaryLineHeight: secLineH,
        maxSecondaryLines: 2,
        ruleGapPx,
        ruleHeightPx,
        secondaryGapPx,
        totalHeightPx: totalH,
        bottomY: startY + totalH,
      };
    }
  }

  // Second pass: if text is unusually dense or bilingual, allow 3-line clamp at smaller sizes
  for (const candidate of SUBTITLE_FONT_CANDIDATES) {
    const mainLines = Math.max(1, Math.min(3, measureMainLineCount(candidate.fontPx)));
    const secFontPx = 19;
    const secLineH = 24;
    for (const maxSec of hasSecondary ? [2, 1] : [0]) {
      const sec = evalSecondary(secFontPx, secLineH, maxSec);
      const totalH = mainLines * candidate.lineHeight + ruleBlockH + sec.height;
      if (totalH <= availableH) {
        return {
          fontPx: candidate.fontPx,
          lineHeight: candidate.lineHeight,
          maxMainLines: 3,
          secondaryFontPx: secFontPx,
          secondaryLineHeight: secLineH,
          maxSecondaryLines: maxSec,
          ruleGapPx,
          ruleHeightPx,
          secondaryGapPx,
          totalHeightPx: totalH,
          bottomY: startY + totalH,
        };
      }
    }
  }

  // Guaranteed fallback: clamp main lines to 2 + 1 secondary line at smallest size so bottomY <= maxBottomY
  const fallback = SUBTITLE_FONT_CANDIDATES[SUBTITLE_FONT_CANDIDATES.length - 1];
  const secFontPx = 18;
  const secLineH = 22;
  const sec = evalSecondary(secFontPx, secLineH, 1);
  const mainLines = Math.max(
    1,
    Math.min(
      2,
      Math.floor((availableH - ruleBlockH - sec.height) / fallback.lineHeight) || 1,
    ),
  );
  const totalH = mainLines * fallback.lineHeight + ruleBlockH + sec.height;

  return {
    fontPx: fallback.fontPx,
    lineHeight: fallback.lineHeight,
    maxMainLines: mainLines,
    secondaryFontPx: secFontPx,
    secondaryLineHeight: secLineH,
    maxSecondaryLines: hasSecondary ? 1 : 0,
    ruleGapPx,
    ruleHeightPx,
    secondaryGapPx,
    totalHeightPx: totalH,
    bottomY: Math.min(maxBottomY, startY + totalH),
  };
}
