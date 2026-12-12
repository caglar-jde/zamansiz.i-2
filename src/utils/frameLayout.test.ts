import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBoundedSubtitleLayout,
  getTextZoneMaxBottomY,
  getVisualZoneMinTopY,
  projectVisualTopUnderMaxMotion,
  REELS_FRAME_LAYOUT,
} from './frameLayout';

test('9:16 vertical safe zones keep text, illustrations, and Reels chrome cleanly separated', () => {
  const H = REELS_FRAME_LAYOUT.REF_HEIGHT;
  const textTop = Math.round(H * REELS_FRAME_LAYOUT.TEXT_ZONE_TOP_RATIO);
  const textBottom = getTextZoneMaxBottomY(H);
  const visualTop = getVisualZoneMinTopY(H);
  const visualTopUnderMaxZoom = projectVisualTopUnderMaxMotion(visualTop, H);
  const groundY = Math.round(H * REELS_FRAME_LAYOUT.GROUND_Y_RATIO);
  const handleY = Math.round(H * REELS_FRAME_LAYOUT.BRAND_HANDLE_Y_RATIO);

  // Stay below Instagram Reels 13.5% top danger zone
  assert.ok(textTop > H * 0.135);
  // Strict breathing gap between text ceiling and illustration ceiling even at max zoom + pan
  assert.ok(visualTop > textBottom);
  assert.ok(
    visualTopUnderMaxZoom - textBottom >= 30,
    `Expected >= 30px breathing gap under max motion, got ${visualTopUnderMaxZoom - textBottom}px`,
  );
  // Handle sits cleanly below groundY and above the Reels/Shorts bottom UI strip
  assert.ok(handleY > groundY + 30);
  // Handle text (17px mono, middle baseline) must clear the ground line even at worst-case zoom (cross-dissolve peak)
  const groundUnderMaxZoom = H / 2 + (groundY + 6 - H / 2) * REELS_FRAME_LAYOUT.MAX_EXPORT_ZOOM;
  assert.ok(
    handleY - 9 - groundUnderMaxZoom >= 10,
    `Expected >= 10px gap between zoomed ground and handle, got ${handleY - 9 - groundUnderMaxZoom}px`,
  );
  // Handle text bottom stays visible above the Reels/Shorts bottom UI strip
  assert.ok(handleY + 9 <= H * (1 - REELS_FRAME_LAYOUT.BOTTOM_UI_HARD_ZONE_RATIO));
  // ...and sits in the lower part of the frame (not floating up by the character's feet)
  assert.ok(handleY >= H * 0.86);
});

test('computeBoundedSubtitleLayout keeps normal 2-line captions at full 38px serif size', () => {
  const maxBottomY = getTextZoneMaxBottomY(REELS_FRAME_LAYOUT.REF_HEIGHT);
  const fit = computeBoundedSubtitleLayout({
    startY: 234,
    maxBottomY,
    hasSecondary: false,
    measureMainLineCount: () => 2,
  });

  assert.equal(fit.fontPx, 38);
  assert.equal(fit.maxMainLines, 3);
  assert.ok(fit.bottomY <= maxBottomY);
});

test('computeBoundedSubtitleLayout steps down font size so 3-line bilingual text never crosses ceiling', () => {
  const maxBottomY = getTextZoneMaxBottomY(REELS_FRAME_LAYOUT.REF_HEIGHT);
  // Worst-case 2-line chapter title pushes headline start to 250px
  const fit = computeBoundedSubtitleLayout({
    startY: 250,
    maxBottomY,
    hasSecondary: true,
    measureMainLineCount: (fontPx) => (fontPx >= 34 ? 4 : 3),
    measureSecondaryLineCount: () => 2,
  });

  assert.ok(fit.fontPx < 38);
  assert.ok(
    fit.bottomY <= maxBottomY,
    `Expected bottomY (${fit.bottomY}) <= maxBottomY (${maxBottomY})`,
  );
});

test('computeBoundedSubtitleLayout enforces ceiling even under extreme text density', () => {
  const maxBottomY = getTextZoneMaxBottomY(REELS_FRAME_LAYOUT.REF_HEIGHT);
  const fit = computeBoundedSubtitleLayout({
    startY: 260,
    maxBottomY,
    hasSecondary: true,
    measureMainLineCount: () => 6,
    measureSecondaryLineCount: () => 4,
  });

  assert.ok(fit.bottomY <= maxBottomY);
  assert.ok(fit.maxMainLines >= 1 && fit.maxMainLines <= 3);
});
