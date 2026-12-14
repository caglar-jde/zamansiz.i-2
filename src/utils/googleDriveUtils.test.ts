import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
  buildDriveArchiveAppProperties,
  buildDriveProjectFolderName,
  escapeDriveQueryValue,
  formatDriveFileSize,
  parseDriveArchiveAppProperties,
  parseDriveArchiveRecord,
  parseSavedDriveProject,
  sanitizeDriveEntryName,
  truncateUtf8Bytes,
} from './googleDriveUtils';

test('sanitizeDriveEntryName strips illegal path characters and enforces length limit', () => {
  assert.equal(
    sanitizeDriveEntryName('  Kintsugi: Kırılan / Yerlerden * Altın  '),
    'Kintsugi Kırılan Yerlerden Altın',
  );
  assert.equal(sanitizeDriveEntryName('///   '), 'Proje');
  assert.equal(sanitizeDriveEntryName('a'.repeat(120)).length, 90);
});

test('buildDriveProjectFolderName creates readable project + date subfolder names and scopes to target folder ID', () => {
  assert.equal(
    ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
    '1APSnx_-qHKh_2BgVuQCqy2ZiLBLt21Bg',
  );
  assert.equal(
    buildDriveProjectFolderName('Aynı Çatı Altında: Yabancı Olmak', '2026-12-12T10:00:00.000Z'),
    'Aynı Çatı Altında Yabancı Olmak - 2026-12-12',
  );
  assert.equal(
    buildDriveProjectFolderName('   ', '2026-12-12T10:00:00.000Z'),
    'Reel - 2026-12-12',
  );
  assert.ok(
    buildDriveProjectFolderName('A'.repeat(120), '2026-12-12T10:00:00.000Z').length <= 90,
  );
});

test('escapeDriveQueryValue escapes single quotes and backslashes for Drive query API', () => {
  assert.equal(
    escapeDriveQueryValue("Zamansız'ı \\ Stüdyo"),
    "Zamansız\\'ı \\\\ Stüdyo",
  );
});

test('formatDriveFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatDriveFileSize(0), '—');
  assert.equal(formatDriveFileSize(512), '512 B');
  assert.equal(formatDriveFileSize(2048), '2.0 KB');
  assert.equal(formatDriveFileSize(3 * 1024 * 1024), '3.0 MB');
});

test('parseSavedDriveProject validates valid JSON project exports and rejects malformed inputs', () => {
  assert.equal(parseSavedDriveProject(null), null);
  assert.equal(parseSavedDriveProject({videoTitle: 'Empty', scenes: []}), null);

  const parsed = parseSavedDriveProject({
    videoTitle: 'Kintsugi Sanatı',
    topicInput: 'Kintsugi',
    scenes: [
      {
        id: 1,
        title: 'Giriş',
        caption: 'Kırık olan değerlidir.',
        voiceover: 'Kırık yerlerden ışık sızar.',
      },
    ],
    reelsCaption: 'Kısa açıklama',
    carouselCaption: 'Post açıklaması',
    hashtagsLine: '#zamansizi #kintsugi',
  });

  assert.ok(parsed);
  assert.equal(parsed?.videoTitle, 'Kintsugi Sanatı');
  assert.equal(parsed?.scenes.length, 1);
  assert.equal(parsed?.hashtagsLine, '#zamansizi #kintsugi');
});

test('truncateUtf8Bytes strictly respects UTF-8 byte budget for Turkish multi-byte characters', () => {
  const longTurkish =
    'Şükran, Özşefkat ve Gürültü Çağında İçe Dönüş Üzerine Derin Bir Felsefi Yolculuk Başlıyor';
  const truncated = truncateUtf8Bytes(longTurkish, 60);
  assert.ok(new TextEncoder().encode(truncated).length <= 60);
  assert.ok(truncated.length > 0);
});

test('buildDriveArchiveAppProperties and parseDriveArchiveAppProperties round-trip cleanly within Drive 124-byte limit', () => {
  const props = buildDriveArchiveAppProperties({
    id: '1735000000000',
    topic: 'Aynaya Baktığında Gördüğün Kişi Gerçekten Sen Misin?',
    videoTitle: 'Aynaya Baktığında Gördüğün Kişi',
    category: 'psikoloji',
    visualDensity: 'dynamic',
    exportedAt: '2026-12-12T10:00:00.000Z',
    videoSizeBytes: 5_242_880,
    driveVideoFileId: 'video-file-123',
  });

  const encoder = new TextEncoder();
  for (const [k, v] of Object.entries(props)) {
    assert.ok(
      encoder.encode(k).length + encoder.encode(v).length <= 124,
      `appProperty ${k} exceeded Drive 124-byte limit`,
    );
  }

  const parsed = parseDriveArchiveAppProperties(
    {
      id: 'snap-file-456',
      name: 'aynaya-baktiginda.archive.json',
      appProperties: props,
    },
    'folder-789',
  );
  assert.ok(parsed);
  assert.equal(parsed?.id, '1735000000000');
  assert.equal(parsed?.category, 'psikoloji');
  assert.equal(parsed?.syncedToDrive, true);
  assert.equal(parsed?.driveSnapshotFileId, 'snap-file-456');
  assert.equal(parsed?.driveVideoFileId, 'video-file-123');
  assert.equal(parsed?.driveFolderId, 'folder-789');
  assert.equal(parsed?.videoSizeBytes, 5_242_880);
});

test('parseDriveArchiveRecord validates archive JSON payloads', () => {
  assert.equal(parseDriveArchiveRecord(null), null);
  assert.equal(parseDriveArchiveRecord({entry: {}}), null);

  const parsed = parseDriveArchiveRecord({
    version: 1,
    entry: {
      id: 'entry-1',
      topic: 'Kintsugi',
      videoTitle: 'Kintsugi Sanatı',
      category: 'filozof',
      visualDensity: 'dynamic',
      exportedAt: '2026-12-12T10:00:00.000Z',
      videoSizeBytes: 4_100_000,
    },
    snapshot: {
      topic: 'Kintsugi',
      videoTitle: 'Kintsugi Sanatı',
      scenes: [{id: 1, caption: 'Kırık olan değerlidir.', voiceover: 'Test'}],
    },
  });

  assert.ok(parsed);
  assert.equal(parsed?.entry.id, 'entry-1');
  assert.equal(parsed?.entry.syncedToDrive, true);
  assert.equal(parsed?.snapshot?.scenes.length, 1);
});

test('buildUniqueFreshDriveFolderName stamps today date and appends counter if already exists', async () => {
  const {buildUniqueFreshDriveFolderName} = await import('./googleDriveUtils');
  assert.equal(
    buildUniqueFreshDriveFolderName(
      'Kintsugi Sanatı',
      ['Kintsugi Sanatı - 2026-12-10'],
      '2026-12-14T10:00:00.000Z',
    ),
    'Kintsugi Sanatı - 2026-12-14',
  );
  assert.equal(
    buildUniqueFreshDriveFolderName(
      'Kintsugi Sanatı',
      ['Kintsugi Sanatı - 2026-12-14', 'Kintsugi Sanatı - 2026-12-14 (2)'],
      '2026-12-14T15:30:00.000Z',
    ),
    'Kintsugi Sanatı - 2026-12-14 (3)',
  );
});

test('findMatchingDriveFileForUpdate matches existing files by ID, exact name, suffix, or slot prefix', async () => {
  const {findMatchingDriveFileForUpdate} = await import('./googleDriveUtils');
  const files = [
    {id: 'f-folder', name: 'Sahneler', mimeType: 'application/vnd.google-apps.folder'},
    {id: 'f-json', name: 'eski-baslik.zamansiz.json', mimeType: 'application/json'},
    {id: 'f-txt', name: 'eski-baslik-captions.txt', mimeType: 'text/plain'},
    {id: 'f-mp4', name: 'eski-baslik.mp4', mimeType: 'video/mp4'},
    {id: 'f-scene1', name: '01-eski-sahne.png', mimeType: 'image/png'},
  ];

  assert.equal(
    findMatchingDriveFileForUpdate(files, {preferredFileId: 'f-json'}),
    'f-json',
  );
  assert.equal(
    findMatchingDriveFileForUpdate(files, {suffix: '-captions.txt'}),
    'f-txt',
  );
  assert.equal(
    findMatchingDriveFileForUpdate(files, {suffix: '.mp4'}),
    'f-mp4',
  );
  assert.equal(
    findMatchingDriveFileForUpdate(files, {slotRegex: /^01-.*\.png$/i}),
    'f-scene1',
  );
  assert.equal(
    findMatchingDriveFileForUpdate(files, {exactName: 'Sahneler'}),
    undefined,
  );
});

test('buildUpdatedDriveFolderName updates title & date in-place without colliding with itself', async () => {
  const {buildUpdatedDriveFolderName} = await import('./googleDriveUtils');
  const siblings = [
    {id: 'folder-current', name: 'Eski Başlık - 2026-12-10'},
    {id: 'folder-other', name: 'Yeni Başlık - 2026-12-14'},
  ];

  // Renaming to a fresh title + today date when no OTHER folder uses that name
  assert.equal(
    buildUpdatedDriveFolderName(
      'Altın Kırıklar',
      siblings,
      'folder-current',
      '2026-12-14T12:00:00.000Z',
    ),
    'Altın Kırıklar - 2026-12-14',
  );

  // Updating the SAME folder again on the same day keeps its exact name (no "(2)")
  assert.equal(
    buildUpdatedDriveFolderName(
      'Yeni Başlık',
      siblings,
      'folder-other',
      '2026-12-14T12:00:00.000Z',
    ),
    'Yeni Başlık - 2026-12-14',
  );

  // Renaming to a name already used by a DIFFERENT folder appends "(2)"
  assert.equal(
    buildUpdatedDriveFolderName(
      'Yeni Başlık',
      siblings,
      'folder-current',
      '2026-12-14T12:00:00.000Z',
    ),
    'Yeni Başlık - 2026-12-14 (2)',
  );
});

test('parseSavedDriveProject preserves portable sceneAudios and selectedPresetId while stripping blob: URLs', () => {
  const parsed = parseSavedDriveProject({
    videoTitle: 'Kintsugi Sanatı',
    topicInput: 'Kintsugi',
    selectedPresetId: 'elevenlabs_custom',
    scenes: [
      {id: 1, caption: 'Bir', voiceover: 'Birinci sahne'},
      {id: 2, caption: 'İki', voiceover: 'İkinci sahne'},
    ],
    sceneAudios: {
      1: 'data:audio/mpeg;base64,SUQz',
      2: 'blob:http://localhost:3000/temp',
    },
    reelsCaption: '',
    carouselCaption: '',
    hashtagsLine: '',
  });

  assert.ok(parsed);
  assert.equal(parsed?.selectedPresetId, 'elevenlabs_custom');
  assert.deepEqual(parsed?.sceneAudios, {
    1: 'data:audio/mpeg;base64,SUQz',
  });
});

test('parseDriveArchiveAppProperties prefers newer file.modifiedTime over older appProperties.exportedAt', () => {
  const parsed = parseDriveArchiveAppProperties(
    {
      id: 'snap-1',
      name: 'zamanin-iflasi.archive.json',
      modifiedTime: '2026-12-14T11:10:00.000Z',
      appProperties: {
        kind: 'zamansiz_archive_v1',
        archiveId: 'entry-1',
        topic: 'Zamanın İflâsı',
        category: 'filozof',
        visualDensity: 'dynamic',
        exportedAt: '2026-12-13T09:00:00.000Z',
      },
    },
    'folder-1',
  );

  assert.ok(parsed);
  assert.equal(parsed?.exportedAt, '2026-12-14T11:10:00.000Z');
});



