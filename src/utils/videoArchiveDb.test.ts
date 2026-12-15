import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatArchiveVideoSize,
  getArchivedVideoRecord,
  mergeLocalAndDriveArchiveEntries,
  sanitizeSnapshotForCloud,
  saveArchivedVideoRecord,
  slugifyArchiveFilename,
  type ArchivedTopicEntry,
  type ArchivedVideoSnapshot,
} from './videoArchiveDb';

test('formatArchiveVideoSize formats KB and MB cleanly for archive cards', () => {
  assert.equal(formatArchiveVideoSize(undefined), '');
  assert.equal(formatArchiveVideoSize(0), '');
  assert.equal(formatArchiveVideoSize(48_000), '47 KB');
  assert.equal(formatArchiveVideoSize(4.2 * 1024 * 1024), '4.2 MB');
});

test('slugifyArchiveFilename generates safe English ASCII filenames converting Turkish chars', () => {
  assert.equal(
    slugifyArchiveFilename('Kintsugi: Kırılan Yerlerden Altın!'),
    'kintsugi-kirilan-yerlerden-altin',
  );
  assert.equal(
    slugifyArchiveFilename('Şükran, Özşefkat ve Gürültü Çağında İçe Dönüş'),
    'sukran-ozsefkat-ve-gurultu-caginda-ice-donus',
  );
  assert.equal(slugifyArchiveFilename('///'), 'zamansiz-video');
});

test('IndexedDB archive helpers fail gracefully in Node environment without crashing', async () => {
  const saved = await saveArchivedVideoRecord({
    id: 'test-1',
    savedAt: new Date().toISOString(),
  });
  assert.equal(saved, false);
  const loaded = await getArchivedVideoRecord('test-1');
  assert.equal(loaded, null);
});

test('sanitizeSnapshotForCloud strips ephemeral blob: URLs while preserving data: voiceovers', () => {
  const snapshot = {
    topic: 'Aynaya Bakmak',
    videoTitle: 'Aynaya Bakmak',
    videoSubtitle: '',
    category: 'psikoloji',
    visualDensity: 'dynamic',
    languageMode: 'tr',
    includeIntroOutro: true,
    outroDurationSec: 8.5,
    musicGenre: 'ambient',
    musicEnabled: true,
    musicVolume: 0.3,
    synthBpm: 80,
    synthCutoff: 1200,
    includeDrums: false,
    selectedPresetId: 'adam',
    voiceEnabled: true,
    voiceVolume: 1,
    customReelsCaption: '',
    customCarouselCaption: '',
    customHashtagsText: '',
    customReflectionQuestion: '',
    scenes: [],
    sceneAudios: {
      1: 'data:audio/mpeg;base64,SUQz',
      2: 'blob:http://localhost:3000/ephemeral-id',
      3: '  data:audio/wav;base64,UklGR  ',
    },
  } as unknown as ArchivedVideoSnapshot;

  const cleaned = sanitizeSnapshotForCloud(snapshot);
  assert.deepEqual(cleaned.sceneAudios, {
    1: 'data:audio/mpeg;base64,SUQz',
    3: 'data:audio/wav;base64,UklGR',
  });
});

test('mergeLocalAndDriveArchiveEntries deduplicates by id and sorts newest-first', () => {
  const local: ArchivedTopicEntry[] = [
    {
      id: '100',
      topic: 'Yerel Video',
      category: 'hayat_dersi',
      visualDensity: 'dynamic',
      exportedAt: '2026-12-10T10:00:00.000Z',
      hasVideoBlob: true,
      hasSnapshot: true,
      syncedToDrive: false,
    },
    {
      id: '200',
      topic: 'Paylaşılan Video',
      category: 'filozof',
      visualDensity: 'dynamic',
      exportedAt: '2026-12-11T10:00:00.000Z',
      hasVideoBlob: true,
      hasSnapshot: true,
      syncedToDrive: false,
    },
  ];
  const drive: ArchivedTopicEntry[] = [
    {
      id: '200',
      topic: 'Paylaşılan Video',
      category: 'filozof',
      visualDensity: 'dynamic',
      exportedAt: '2026-12-11T10:00:00.000Z',
      hasVideoBlob: false,
      hasSnapshot: true,
      syncedToDrive: true,
      driveSnapshotFileId: 'snap-200',
      driveVideoFileId: 'vid-200',
    },
    {
      id: '300',
      topic: 'Başka Cihazdan Drive Videosu',
      category: 'psikoloji',
      visualDensity: 'dynamic',
      exportedAt: '2026-12-12T10:00:00.000Z',
      hasVideoBlob: false,
      hasSnapshot: true,
      syncedToDrive: true,
      driveSnapshotFileId: 'snap-300',
      driveVideoFileId: 'vid-300',
    },
  ];

  const merged = mergeLocalAndDriveArchiveEntries(local, drive);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].id, '300');
  assert.equal(merged[1].id, '200');
  assert.equal(merged[1].hasVideoBlob, true);
  assert.equal(merged[1].syncedToDrive, true);
  assert.equal(merged[1].driveVideoFileId, 'vid-200');
  assert.equal(merged[2].id, '100');
  assert.equal(merged[2].syncedToDrive, false);
});

test('hasUsableSceneAudios detects missing or ephemeral blob audios and accepts complete portable audios', async () => {
  const {hasUsableSceneAudios} = await import('./videoArchiveDb');
  const base = {
    topic: 'Test',
    videoTitle: 'Test',
    videoSubtitle: '',
    category: 'hayat_dersi',
    visualDensity: 'dynamic',
    languageMode: 'tr',
    includeIntroOutro: false,
    outroDurationSec: 8.5,
    musicGenre: 'ambient',
    musicEnabled: true,
    musicVolume: 0.2,
    synthBpm: 80,
    synthCutoff: 1200,
    includeDrums: false,
    selectedPresetId: 'adam',
    voiceEnabled: true,
    voiceVolume: 1,
    customReelsCaption: '',
    customCarouselCaption: '',
    customHashtagsText: '',
    customReflectionQuestion: '',
    scenes: [
      {id: 1, code: 'S1', title: '1', timecode: '', durationSec: 5, caption: 'A', voiceover: 'Birinci sahne', motionNote: '', moodColor: '#000'},
      {id: 2, code: 'S2', title: '2', timecode: '', durationSec: 5, caption: 'B', voiceover: 'İkinci sahne', motionNote: '', moodColor: '#000'},
    ],
  } as unknown as ArchivedVideoSnapshot;

  assert.equal(hasUsableSceneAudios(base), false);
  assert.equal(
    hasUsableSceneAudios({
      ...base,
      sceneAudios: {1: 'data:audio/mpeg;base64,AAA', 2: 'blob:http://localhost/dead'},
    }),
    false,
  );
  assert.equal(
    hasUsableSceneAudios({
      ...base,
      sceneAudios: {
        1: 'data:audio/mpeg;base64,AAA',
        2: 'data:audio/wav;base64,BBB',
      },
    }),
    true,
  );
  assert.equal(hasUsableSceneAudios({...base, voiceEnabled: false}), true);
});

test('mergeRestoredSnapshotAudios recovers Drive sceneAudios into an audio-less Firestore snapshot only for matching voiceovers', async () => {
  const {mergeRestoredSnapshotAudios} = await import('./videoArchiveDb');
  const firestoreSnap = {
    topic: 'Test',
    videoTitle: 'Test',
    videoSubtitle: '',
    category: 'hayat_dersi',
    visualDensity: 'dynamic',
    languageMode: 'tr',
    includeIntroOutro: false,
    outroDurationSec: 8.5,
    musicGenre: 'ambient',
    musicEnabled: true,
    musicVolume: 0.2,
    synthBpm: 80,
    synthCutoff: 1200,
    includeDrums: false,
    selectedPresetId: 'adam',
    voiceEnabled: true,
    voiceVolume: 1,
    customReelsCaption: '',
    customCarouselCaption: '',
    customHashtagsText: '',
    customReflectionQuestion: '',
    scenes: [
      {id: 1, code: 'S1', title: '1', timecode: '', durationSec: 5, caption: 'A', voiceover: 'Aynı metin', motionNote: '', moodColor: '#000'},
      {id: 2, code: 'S2', title: '2', timecode: '', durationSec: 5, caption: 'B', voiceover: 'Değişmiş metin', motionNote: '', moodColor: '#000'},
    ],
  } as unknown as ArchivedVideoSnapshot;

  const driveSnap = {
    ...firestoreSnap,
    scenes: [
      {id: 1, code: 'S1', title: '1', timecode: '', durationSec: 5, caption: 'A', voiceover: 'Aynı metin', motionNote: '', moodColor: '#000'},
      {id: 2, code: 'S2', title: '2', timecode: '', durationSec: 5, caption: 'B', voiceover: 'Eski metin', motionNote: '', moodColor: '#000'},
    ],
    sceneAudios: {
      1: 'data:audio/mpeg;base64,SUQz',
      2: 'data:audio/mpeg;base64,OLD',
    },
  } as unknown as ArchivedVideoSnapshot;

  const merged = mergeRestoredSnapshotAudios(firestoreSnap, driveSnap);
  assert.deepEqual(merged.sceneAudios, {
    1: 'data:audio/mpeg;base64,SUQz',
  });
});

test('mergeLocalAndDriveArchiveEntries keeps the newer exportedAt when an entry was updated today', () => {
  const local: ArchivedTopicEntry[] = [
    {
      id: 'entry-updated',
      topic: 'Zamanın İflâsı',
      category: 'filozof',
      visualDensity: 'dynamic',
      exportedAt: '2026-12-14T11:15:00.000Z',
      hasVideoBlob: true,
      hasSnapshot: true,
      syncedToDrive: true,
    },
  ];
  const staleRemote: ArchivedTopicEntry[] = [
    {
      id: 'entry-updated',
      topic: 'Zamanın İflâsı',
      category: 'filozof',
      visualDensity: 'dynamic',
      exportedAt: '2026-12-13T10:00:00.000Z',
      hasVideoBlob: false,
      hasSnapshot: true,
      syncedToDrive: true,
    },
  ];

  const merged = mergeLocalAndDriveArchiveEntries(local, staleRemote);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].exportedAt, '2026-12-14T11:15:00.000Z');
});

test('mergeLocalAndDriveArchiveEntries collapses duplicates sharing the same Drive project folder or exact same-day backup', async () => {
  const {
    deduplicateArchiveEntries,
    findMatchingArchiveEntry,
    findRedundantCloudArchiveIds,
  } = await import('./videoArchiveDb');

  const first: ArchivedTopicEntry = {
    id: '1797111000001',
    topic: "Sürekli 'İyiyim' Demek Ruhunu Nasıl Sessizce Çürütür?",
    videoTitle: 'Sessiz Çürüme',
    category: 'tarih',
    visualDensity: 'dynamic',
    exportedAt: '2026-12-15T18:00:00.000Z',
    published: true,
    videoSizeBytes: 13_421_772,
    syncedToCloud: true,
    syncedToDrive: true,
    driveFolderId: 'folder-sessiz-1',
    driveSnapshotFileId: 'snap-1',
    driveVideoFileId: 'vid-1',
  };
  const sameFolderDup: ArchivedTopicEntry = {
    ...first,
    id: '1797111999999',
    exportedAt: '2026-12-15T18:05:00.000Z',
    driveSnapshotFileId: 'snap-2',
    driveVideoFileId: 'vid-2',
  };
  const sameDayExactDup: ArchivedTopicEntry = {
    ...first,
    id: '1797112888888',
    exportedAt: '2026-12-15T18:10:00.000Z',
    driveFolderId: 'folder-sessiz-2',
    driveSnapshotFileId: 'snap-3',
    driveVideoFileId: 'vid-3',
  };
  const distinctProject: ArchivedTopicEntry = {
    id: '1797113000000',
    topic: 'Zamanı gerçekten yaşıyor musun?',
    videoTitle: 'Zamanın İflâsı',
    category: 'stoacilik',
    visualDensity: 'dynamic',
    exportedAt: '2026-12-15T18:12:00.000Z',
    videoSizeBytes: 24_431_820,
    syncedToCloud: true,
    syncedToDrive: true,
    driveFolderId: 'folder-zaman',
  };

  const deduped = deduplicateArchiveEntries([
    first,
    sameFolderDup,
    sameDayExactDup,
    distinctProject,
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped.filter((e) => e.videoTitle === 'Sessiz Çürüme').length, 1);
  assert.equal(
    deduped.find((e) => e.videoTitle === 'Sessiz Çürüme')?.published,
    true,
  );

  assert.ok(findMatchingArchiveEntry([first], sameFolderDup));
  assert.ok(findMatchingArchiveEntry([first], sameDayExactDup));
  assert.equal(findMatchingArchiveEntry([first], distinctProject), undefined);

  const redundant = findRedundantCloudArchiveIds([
    first,
    sameFolderDup,
    sameDayExactDup,
    distinctProject,
  ]);
  assert.equal(redundant.length, 2);
  assert.ok(!redundant.includes(distinctProject.id));
});


