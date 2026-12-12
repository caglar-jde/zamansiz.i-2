import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findUndecodedScenes,
  isAacOutputPlausible,
  isMobileWebBrowser,
  measurePeak,
  SILENCE_PEAK_THRESHOLD,
} from './exportAudioGuards';

test('phones and tablets take the server ffmpeg audio path', () => {
  assert.ok(
    isMobileWebBrowser(
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
    ),
  );
  assert.ok(
    isMobileWebBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    ),
  );
  // iPadOS reports a desktop Mac UA but has touch points
  assert.ok(
    isMobileWebBrowser(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
      'MacIntel',
      5,
    ),
  );
  assert.ok(
    !isMobileWebBrowser(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      'Win32',
      0,
    ),
  );
});

test('measurePeak finds the loudest sample across channels', () => {
  const left = new Float32Array(1000);
  const right = new Float32Array(1000);
  right[500] = -0.42;
  assert.equal(measurePeak([left, right]), Math.fround(0.42));
  assert.ok(measurePeak([new Float32Array(48000)]) < SILENCE_PEAK_THRESHOLD);
});

test('AAC output that is far too small for real audio is rejected', () => {
  // 40 s of music at 128 kbps is ~640 KB; a broken encoder's silent frames are a few KB
  assert.ok(isAacOutputPlausible(640_000, 40, 0.5));
  assert.ok(!isAacOutputPlausible(9_000, 40, 0.5));
  // A genuinely silent mix is not the encoder's fault
  assert.ok(isAacOutputPlausible(9_000, 40, 0));
});

test('scenes with a voice clip that failed to decode are reported (1-based)', () => {
  const report = findUndecodedScenes(
    ['data:audio/mpeg;base64,AAA', undefined, 'data:audio/wav;base64,BBB', 'data:x'],
    [{}, null, null, {}],
  );
  assert.deepEqual(report.failedScenes, [3]);
});
