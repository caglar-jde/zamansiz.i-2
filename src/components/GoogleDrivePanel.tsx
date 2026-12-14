import {useCallback, useEffect, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Layers,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  DriveUnauthorizedError,
  clearGoogleDriveAccessToken,
  createFreshDriveProjectFolder,
  deleteDriveFileById,
  downloadDriveFileText,
  ensureDriveFolder,
  getGoogleDriveAccessToken,
  googleDriveSignIn,
  initGoogleDriveAuth,
  listDriveFolderChildren,
  listStudioDriveFiles,
  loadDriveArchiveSnapshot,
  logoutGoogleDrive,
  renameDriveProjectFolder,
  subscribeGoogleDriveAuthChange,
  upsertBlobToDrive,
  type DriveFileItem,
} from '../services/googleDriveAuth';
import {
  ZAMANSIZ_ARCHIVE_JSON_SUFFIX,
  ZAMANSIZ_DRIVE_CAROUSEL_SUBFOLDER,
  ZAMANSIZ_DRIVE_ROOT_FOLDER,
  ZAMANSIZ_DRIVE_SCENES_SUBFOLDER,
  ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
  ZAMANSIZ_DRIVE_TARGET_FOLDER_URL,
  findMatchingDriveFileForUpdate,
  formatDriveFileSize,
  parseSavedDriveProject,
  type ActiveDriveProjectContext,
  type SavedDriveProjectPayload,
} from '../utils/googleDriveUtils';
import {sanitizeSceneAudiosMap} from '../utils/videoArchiveDb';
import {toEnglishAsciiSlug} from '../utils/filenameUtils';
import {
  buildCarouselZipFilename,
  createAssetsZipBlob,
} from '../utils/batchDownloader';

interface GoogleDrivePanelProps {
  videoTitle: string;
  videoSubtitle: string;
  topicInput: string;
  topicFilenameSlug: string;
  category: string;
  selectedPresetId?: string;
  sceneAudios?: Record<number, string>;
  scenes: Array<{
    id: number;
    title: string;
    caption: string;
    captionSecondary?: string;
    voiceover: string;
    durationSec: number;
    image?: string;
    carouselHeadline?: string;
    carouselSummary?: string;
  }>;
  carouselSlides: Array<{id: string; dataUrl: string}>;
  reelsCaption: string;
  carouselCaption: string;
  hashtagsLine: string;
  reflectionQuestion: string;
  onRenderReelsBlob: (onProgress: (pct: number) => void) => Promise<Blob>;
  onLoadProjectFromDrive: (
    project: SavedDriveProjectPayload,
    driveContext?: ActiveDriveProjectContext,
  ) => void;
  activeDriveProject: ActiveDriveProjectContext | null;
  onActiveDriveProjectChange: (next: ActiveDriveProjectContext | null) => void;
  onDriveProjectUpdated?: (info: {
    folderId: string;
    folderName: string;
    archiveEntryId?: string;
    updatedAt: string;
    videoSizeBytes?: number;
  }) => void;
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const resp = await fetch(dataUrl);
  return resp.blob();
}

export function GoogleDrivePanel({
  videoTitle,
  videoSubtitle,
  topicInput,
  topicFilenameSlug,
  category,
  selectedPresetId,
  sceneAudios,
  scenes,
  carouselSlides,
  reelsCaption,
  carouselCaption,
  hashtagsLine,
  reflectionQuestion,
  onRenderReelsBlob,
  onLoadProjectFromDrive,
  activeDriveProject,
  onActiveDriveProjectChange,
  onDriveProjectUpdated,
}: GoogleDrivePanelProps) {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [targetFolderName, setTargetFolderName] = useState<string>(
    ZAMANSIZ_DRIVE_ROOT_FOLDER,
  );
  const [targetFolderLink, setTargetFolderLink] = useState<string>(
    ZAMANSIZ_DRIVE_TARGET_FOLDER_URL,
  );
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [uploadMode, setUploadMode] = useState<
    'idle' | 'pack' | 'pack-update' | 'reels' | 'reels-update' | 'load' | 'delete'
  >('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
    folderLink?: string;
  } | null>(null);

  // Explicit confirmation modal state before any destructive Drive delete
  const [pendingDeleteFile, setPendingDeleteFile] =
    useState<DriveFileItem | null>(null);

  const loadFiles = useCallback(async (explicitToken?: string | null) => {
    const token = explicitToken ?? getGoogleDriveAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    setIsLoadingFiles(true);
    try {
      const {files, rootFolderName, rootFolderLink} =
        await listStudioDriveFiles(token);
      setDriveFiles(files);
      setTargetFolderName(rootFolderName);
      setTargetFolderLink(rootFolderLink);
      setNeedsAuth(false);
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        clearGoogleDriveAccessToken();
        setNeedsAuth(true);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Google Drive dosyaları yüklenemedi.',
      );
    } finally {
      setIsLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribeAuth = initGoogleDriveAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setNeedsAuth(false);
        void loadFiles(token);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setNeedsAuth(true);
      },
    );
    const unsubscribeShared = subscribeGoogleDriveAuthChange(
      ({user: nextUser, accessToken}) => {
        setUser(nextUser);
        if (nextUser && accessToken) {
          setNeedsAuth(false);
          void loadFiles(accessToken);
        } else {
          setNeedsAuth(true);
          setDriveFiles([]);
        }
      },
    );
    return () => {
      unsubscribeAuth();
      unsubscribeShared();
    };
  }, [loadFiles]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setErrorMsg(null);
    setSuccessInfo(null);
    try {
      const result = await googleDriveSignIn();
      setUser(result.user);
      setNeedsAuth(false);
      await loadFiles(result.accessToken);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Google ile giriş tamamlanamadı.',
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    setErrorMsg(null);
    setSuccessInfo(null);
    await logoutGoogleDrive();
    setUser(null);
    setDriveFiles([]);
    setNeedsAuth(true);
  };

  const asciiTopicSlug = toEnglishAsciiSlug(
    topicFilenameSlug || videoTitle || topicInput,
    'zamansiz-icerik',
  );

  const uploadSceneFramesToSubfolder = async (
    token: string,
    projectFolderId: string,
    updateInPlace: boolean,
  ): Promise<number> => {
    const frames = scenes.filter(
      (s) =>
        typeof s.image === 'string' &&
        (s.image.startsWith('data:image/') ||
          s.image.startsWith('http://') ||
          s.image.startsWith('https://') ||
          s.image.startsWith('/')),
    );
    if (frames.length === 0) return 0;

    const scenesSubfolderId = await ensureDriveFolder(
      token,
      ZAMANSIZ_DRIVE_SCENES_SUBFOLDER,
      projectFolderId,
    );
    const existingSceneFiles = updateInPlace
      ? await listDriveFolderChildren(token, scenesSubfolderId).catch(() => [])
      : [];
    let uploadedCount = 0;
    for (let i = 0; i < frames.length; i += 1) {
      const sc = frames[i];
      setStatusMessage(
        `Sahne görselleri ${updateInPlace ? 'güncelleniyor' : 'yükleniyor'} (${i + 1}/${frames.length})...`,
      );
      const blob = await dataUrlToBlob(sc.image!);
      const slot = String(i + 1).padStart(2, '0');
      const sceneSlug = toEnglishAsciiSlug(sc.title || `sahne-${i + 1}`, `sahne-${i + 1}`);
      const filename = `${slot}-${sceneSlug}.png`;
      const existingFileId = updateInPlace
        ? findMatchingDriveFileForUpdate(existingSceneFiles, {
            exactName: filename,
            slotRegex: new RegExp(`^${slot}-.*\\.png$`, 'i'),
          })
        : undefined;
      await upsertBlobToDrive(token, {
        existingFileId,
        name: filename,
        mimeType: blob.type || 'image/png',
        blob,
        parentFolderId: scenesSubfolderId,
      });
      uploadedCount += 1;
    }
    return uploadedCount;
  };

  const handleSavePackToDrive = async (mode: 'create' | 'update' = 'create') => {
    const token = getGoogleDriveAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    const isUpdate = mode === 'update' && Boolean(activeDriveProject?.folderId);
    setErrorMsg(null);
    setSuccessInfo(null);
    setUploadMode(isUpdate ? 'pack-update' : 'pack');
    setStatusMessage(
      isUpdate
        ? `"${activeDriveProject!.folderName}" klasöründeki mevcut proje güncelleniyor...`
        : "Google Drive'da güncel tarihli yeni proje klasörü açılıyor...",
    );

    try {
      const targetFolder = isUpdate
        ? await renameDriveProjectFolder(
            token,
            activeDriveProject!.folderId,
            videoTitle || topicInput || 'Reel',
            new Date().toISOString(),
          )
        : await createFreshDriveProjectFolder(
            token,
            videoTitle || topicInput || 'Reel',
            new Date().toISOString(),
          );
      const {folderId, folderName, folderLink} = targetFolder;

      const existingRootFiles = isUpdate
        ? await listDriveFolderChildren(token, folderId).catch(() => [])
        : [];

      // 1. Save or update editable Zamansız'ı project snapshot JSON (including portable voiceover audios)
      setStatusMessage(
        isUpdate
          ? 'Proje senaryo ve ses dosyası Drive’da güncelleniyor...'
          : 'Proje senaryo ve ses dosyası Drive’a yükleniyor...',
      );
      const portableSceneAudios = sanitizeSceneAudiosMap(sceneAudios);
      const projectPayload: SavedDriveProjectPayload = {
        version: 1,
        savedAt: new Date().toISOString(),
        videoTitle,
        videoSubtitle,
        topicInput,
        category,
        selectedPresetId,
        scenes: scenes.map((s) => ({
          id: s.id,
          title: s.title,
          caption: s.caption,
          captionSecondary: s.captionSecondary,
          voiceover: s.voiceover,
          durationSec: s.durationSec,
          carouselHeadline: s.carouselHeadline,
          carouselSummary: s.carouselSummary,
        })),
        sceneAudios:
          Object.keys(portableSceneAudios).length > 0
            ? portableSceneAudios
            : undefined,
        reelsCaption,
        carouselCaption,
        hashtagsLine,
        reflectionQuestion,
      };
      const existingJsonId = isUpdate
        ? findMatchingDriveFileForUpdate(existingRootFiles, {
            preferredFileId: activeDriveProject?.projectJsonFileId,
            suffix: '.zamansiz.json',
          })
        : undefined;
      const savedJsonFile = await upsertBlobToDrive(token, {
        existingFileId: existingJsonId,
        name: `${asciiTopicSlug}.zamansiz.json`,
        mimeType: 'application/json',
        blob: new Blob([JSON.stringify(projectPayload, null, 2)], {
          type: 'application/json',
        }),
        parentFolderId: folderId,
      });

      // 2. Save or update Social Captions & Hashtags TXT
      setStatusMessage(
        isUpdate
          ? 'Paylaşım açıklamaları ve hashtagler güncelleniyor...'
          : 'Paylaşım açıklamaları ve hashtagler yükleniyor...',
      );
      const copyDocument = [
        `KONU: ${videoTitle}`,
        '',
        '=== REELS AÇIKLAMASI ===',
        reelsCaption.trim(),
        '',
        '=== KAYDIRMALI POST (CAROUSEL) AÇIKLAMASI ===',
        carouselCaption.trim(),
        '',
        '=== HASHTAGLER ===',
        hashtagsLine.trim(),
      ].join('\n');

      const existingCaptionsId = isUpdate
        ? findMatchingDriveFileForUpdate(existingRootFiles, {
            suffix: '-captions.txt',
          })
        : undefined;
      await upsertBlobToDrive(token, {
        existingFileId: existingCaptionsId,
        name: `${asciiTopicSlug}-captions.txt`,
        mimeType: 'text/plain',
        blob: new Blob([copyDocument], {type: 'text/plain;charset=utf-8'}),
        parentFolderId: folderId,
      });

      // 3. Upload or update rendered Scene PNGs into `<Proje - Tarih> / Sahneler/`
      const uploadedScenesCount = await uploadSceneFramesToSubfolder(
        token,
        folderId,
        isUpdate,
      );

      // 4. Upload or update numbered 4:5 Carousel PNG slides + ZIP into `<Proje - Tarih> / 4x5 Post/`
      const slideAssets: Array<{filename: string; source: Blob}> = [];
      if (carouselSlides.length > 0) {
        const carouselSubfolderId = await ensureDriveFolder(
          token,
          ZAMANSIZ_DRIVE_CAROUSEL_SUBFOLDER,
          folderId,
        );
        const existingCarouselFiles = isUpdate
          ? await listDriveFolderChildren(token, carouselSubfolderId).catch(
              () => [],
            )
          : [];
        for (let i = 0; i < carouselSlides.length; i += 1) {
          const slide = carouselSlides[i];
          setStatusMessage(
            `4:5 Post slaytları ${isUpdate ? 'güncelleniyor' : 'yükleniyor'} (${i + 1}/${carouselSlides.length})...`,
          );
          const slideBlob = await dataUrlToBlob(slide.dataUrl);
          const slot = String(i + 1).padStart(2, '0');
          const slideFilename = `${asciiTopicSlug}-${slot}-${toEnglishAsciiSlug(String(slide.id), `slide-${i + 1}`)}.png`;
          slideAssets.push({filename: slideFilename, source: slideBlob});
          const existingSlideId = isUpdate
            ? findMatchingDriveFileForUpdate(existingCarouselFiles, {
                exactName: slideFilename,
                slotRegex: new RegExp(`-${slot}-.*\\.png$`, 'i'),
              })
            : undefined;
          await upsertBlobToDrive(token, {
            existingFileId: existingSlideId,
            name: slideFilename,
            mimeType: 'image/png',
            blob: slideBlob,
            parentFolderId: carouselSubfolderId,
          });
        }

        setStatusMessage(
          isUpdate
            ? 'Slayt paketi (.zip) Drive’da güncelleniyor...'
            : 'Mobil tek tıkla indirme için slayt paketi (.zip) yükleniyor...',
        );
        const zipBlob = await createAssetsZipBlob(slideAssets);
        const existingZipId = isUpdate
          ? findMatchingDriveFileForUpdate(existingCarouselFiles, {
              suffix: '.zip',
            })
          : undefined;
        await upsertBlobToDrive(token, {
          existingFileId: existingZipId,
          name: buildCarouselZipFilename(asciiTopicSlug),
          mimeType: 'application/zip',
          blob: zipBlob,
          parentFolderId: carouselSubfolderId,
        });
      }

      const updatedAtIso = new Date().toISOString();
      onActiveDriveProjectChange({
        folderId,
        folderName,
        folderLink,
        projectJsonFileId: savedJsonFile.id,
        archiveEntryId: isUpdate ? activeDriveProject?.archiveEntryId : undefined,
        originalTitle: videoTitle || topicInput || folderName,
        loadedAt: updatedAtIso,
      });
      if (isUpdate) {
        onDriveProjectUpdated?.({
          folderId,
          folderName,
          archiveEntryId: activeDriveProject?.archiveEntryId,
          updatedAt: updatedAtIso,
        });
      }

      setSuccessInfo({
        message: isUpdate
          ? `"${targetFolderName} / ${folderName}" klasöründeki mevcut proje (senaryo, ${uploadedScenesCount} sahne görseli ve ${carouselSlides.length} slaytlık 4:5 Post) güncellendi.`
          : `Güncel tarihle yeni "${targetFolderName} / ${folderName}" klasörüne senaryo, ${uploadedScenesCount} sahne görseli ve ${carouselSlides.length} slaytlık 4:5 Post sıfırdan kaydedildi.`,
        folderLink,
      });
      await loadFiles(token);
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        setNeedsAuth(true);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Paket Google Drive’a kaydedilemedi.',
      );
    } finally {
      setUploadMode('idle');
      setStatusMessage('');
    }
  };

  const handleSaveReelsToDrive = async (mode: 'create' | 'update' = 'create') => {
    const token = getGoogleDriveAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    const isUpdate = mode === 'update' && Boolean(activeDriveProject?.folderId);
    setErrorMsg(null);
    setSuccessInfo(null);
    setUploadMode(isUpdate ? 'reels-update' : 'reels');
    setStatusMessage('Reels videosu ses ve müzikle dışa aktarılıyor (%0)...');

    try {
      const videoBlob = await onRenderReelsBlob((pct) => {
        setStatusMessage(
          `Reels videosu ses ve müzikle hazırlanıyor (%${Math.round(pct)})...`,
        );
      });

      setStatusMessage(
        isUpdate
          ? `"${activeDriveProject!.folderName}" klasöründeki video güncelleniyor...`
          : "Reels videosu (.mp4) güncel tarihli yeni klasöre yükleniyor...",
      );
      const targetFolder = isUpdate
        ? await renameDriveProjectFolder(
            token,
            activeDriveProject!.folderId,
            videoTitle || topicInput || 'Reel',
            new Date().toISOString(),
          )
        : await createFreshDriveProjectFolder(
            token,
            videoTitle || topicInput || 'Reel',
            new Date().toISOString(),
          );
      const {folderId, folderName, folderLink} = targetFolder;

      const existingRootFiles = isUpdate
        ? await listDriveFolderChildren(token, folderId).catch(() => [])
        : [];
      const existingVideoId = isUpdate
        ? findMatchingDriveFileForUpdate(existingRootFiles, {suffix: '.mp4'})
        : undefined;

      const uploaded = await upsertBlobToDrive(token, {
        existingFileId: existingVideoId,
        name: `${asciiTopicSlug}.mp4`,
        mimeType: videoBlob.type || 'video/mp4',
        blob: videoBlob,
        parentFolderId: folderId,
      });

      const uploadedScenesCount = await uploadSceneFramesToSubfolder(
        token,
        folderId,
        isUpdate,
      );

      const updatedAtIso = new Date().toISOString();
      onActiveDriveProjectChange({
        folderId,
        folderName,
        folderLink,
        projectJsonFileId: isUpdate
          ? activeDriveProject?.projectJsonFileId
          : undefined,
        archiveEntryId: isUpdate ? activeDriveProject?.archiveEntryId : undefined,
        originalTitle: videoTitle || topicInput || folderName,
        loadedAt: updatedAtIso,
      });
      if (isUpdate) {
        onDriveProjectUpdated?.({
          folderId,
          folderName,
          archiveEntryId: activeDriveProject?.archiveEntryId,
          updatedAt: updatedAtIso,
          videoSizeBytes: videoBlob.size,
        });
      }

      setSuccessInfo({
        message: isUpdate
          ? `"${targetFolderName} / ${folderName}" klasöründeki "${uploaded.name}" videosu ve ${uploadedScenesCount} sahne görseli güncellendi.`
          : `"${uploaded.name}" ve ${uploadedScenesCount} sahne görseli güncel tarihli yeni "${targetFolderName} / ${folderName}" klasörüne kaydedildi.`,
        folderLink,
      });
      await loadFiles(token);
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        setNeedsAuth(true);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Reels videosu Google Drive’a yüklenemedi.',
      );
    } finally {
      setUploadMode('idle');
      setStatusMessage('');
    }
  };

  const handleLoadProjectFile = async (
    fileId: string,
    displayName: string,
    sourceItem?: DriveFileItem,
  ) => {
    const token = getGoogleDriveAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    setErrorMsg(null);
    setSuccessInfo(null);
    setUploadMode('load');
    setStatusMessage(`"${displayName}" Google Drive'dan okunuyor...`);

    try {
      const rawText = await downloadDriveFileText(token, fileId);
      const parsedJson = JSON.parse(rawText) as unknown;
      const project = parseSavedDriveProject(parsedJson);
      if (!project) {
        throw new Error(
          'Seçilen dosya geçerli bir Zamansız’ı proje dosyası formatında değil.',
        );
      }

      const isFolderSource =
        sourceItem?.mimeType === 'application/vnd.google-apps.folder';
      const parentFolderId = isFolderSource
        ? sourceItem.id
        : sourceItem?.parents?.[0] &&
            sourceItem.parents[0] !== ZAMANSIZ_DRIVE_TARGET_FOLDER_ID
          ? sourceItem.parents[0]
          : undefined;
      // If this older .zamansiz.json doesn't embed sceneAudios yet, recover them
      // from a sibling .archive.json in the same Drive folder so editing never re-spends TTS credits.
      const existingAudios = sanitizeSceneAudiosMap(project.sceneAudios);
      const missingAnyAudio = project.scenes.some(
        (sc) => sc.voiceover.trim().length > 0 && !existingAudios[sc.id],
      );
      if (missingAnyAudio && parentFolderId) {
        try {
          const siblingFiles = await listDriveFolderChildren(
            token,
            parentFolderId,
          );
          const archiveFileId = findMatchingDriveFileForUpdate(siblingFiles, {
            suffix: ZAMANSIZ_ARCHIVE_JSON_SUFFIX,
          });
          if (archiveFileId) {
            const archivePayload = await loadDriveArchiveSnapshot(
              token,
              archiveFileId,
            );
            const archiveAudios = sanitizeSceneAudiosMap(
              archivePayload?.snapshot?.sceneAudios,
            );
            if (Object.keys(archiveAudios).length > 0) {
              const archiveScenes = archivePayload?.snapshot?.scenes ?? [];
              const mergedAudios: Record<number, string> = {...existingAudios};
              for (const sc of project.scenes) {
                if (mergedAudios[sc.id]) continue;
                const trimmed = sc.voiceover.trim();
                if (!trimmed) continue;
                const sameId = archiveScenes.find((a) => a.id === sc.id);
                if (
                  sameId &&
                  sameId.voiceover.trim() === trimmed &&
                  archiveAudios[sameId.id]
                ) {
                  mergedAudios[sc.id] = archiveAudios[sameId.id];
                } else {
                  const sameText = archiveScenes.find(
                    (a) =>
                      a.voiceover.trim() === trimmed &&
                      Boolean(archiveAudios[a.id]),
                  );
                  if (sameText) {
                    mergedAudios[sc.id] = archiveAudios[sameText.id];
                  }
                }
              }
              if (Object.keys(mergedAudios).length > 0) {
                project.sceneAudios = mergedAudios;
              }
            }
            if (
              !project.selectedPresetId &&
              archivePayload?.snapshot?.selectedPresetId
            ) {
              project.selectedPresetId =
                archivePayload.snapshot.selectedPresetId;
            }
          }
        } catch (err) {
          if (err instanceof DriveUnauthorizedError) throw err;
          // Non-fatal: proceed with loaded .zamansiz.json
        }
      }

      const driveContext: ActiveDriveProjectContext | undefined = parentFolderId
        ? {
            folderId: parentFolderId,
            folderName: isFolderSource
              ? sourceItem!.name
              : project.videoTitle || displayName,
            folderLink:
              (isFolderSource ? sourceItem?.webViewLink : undefined) ||
              `https://drive.google.com/drive/folders/${parentFolderId}`,
            projectJsonFileId: fileId,
            originalTitle: project.videoTitle,
            loadedAt: new Date().toISOString(),
          }
        : undefined;

      onLoadProjectFromDrive(project, driveContext);
      const restoredAudioCount = Object.keys(
        sanitizeSceneAudiosMap(project.sceneAudios),
      ).length;
      setSuccessInfo({
        message: driveContext
          ? `"${project.videoTitle}" projesi${restoredAudioCount > 0 ? ` (${restoredAudioCount} mevcut sahne sesiyle — kredi harcanmadan)` : ''} stüdyoya yüklendi. Düzenleme sonrası "Drive'da Güncelle" ile mevcut klasörü güncelleyebilir veya "Drive'a Yeni Kaydet" ile güncel tarihli yeni kopya oluşturabilirsin.`
          : `"${project.videoTitle}" projesi Google Drive'dan stüdyoya yüklendi.`,
        folderLink: driveContext?.folderLink,
      });
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        setNeedsAuth(true);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Proje Google Drive’dan yüklenemedi.',
      );
    } finally {
      setUploadMode('idle');
      setStatusMessage('');
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!pendingDeleteFile) return;
    const token = getGoogleDriveAccessToken();
    if (!token) {
      setPendingDeleteFile(null);
      setNeedsAuth(true);
      return;
    }

    const target = pendingDeleteFile;
    setErrorMsg(null);
    setSuccessInfo(null);
    setUploadMode('delete');
    setStatusMessage(`"${target.name}" Google Drive'dan siliniyor...`);

    try {
      await deleteDriveFileById(token, target.id);
      setPendingDeleteFile(null);
      setSuccessInfo({
        message: `"${target.name}" Google Drive hesabınızdan silindi.`,
      });
      await loadFiles(token);
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        setNeedsAuth(true);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Dosya Google Drive’dan silinemedi.',
      );
      setPendingDeleteFile(null);
    } finally {
      setUploadMode('idle');
      setStatusMessage('');
    }
  };

  return (
    <div
      id="google-drive-arsiv"
      className="mt-8 rounded-2xl border border-[#221F1C]/15 bg-white p-6"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#B8893A]">
            <HardDrive className="h-3.5 w-3.5" />
            <span>Google Drive Bulut Yedekleme &amp; Senaryo Arşivi</span>
          </div>
          <h3 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#221F1C]">
            Google Drive ile İçerikleri Kaydet ve Yönet
          </h3>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[#3D3832]">
            Yalnızca belirlenen{' '}
            <a
              href={targetFolderLink}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#221F1C] underline decoration-[#B8893A]/60 underline-offset-2 hover:text-[#946C28]"
            >
              {targetFolderName}
            </a>{' '}
            klasörü okunur; her video, sahne görselleri ({ZAMANSIZ_DRIVE_SCENES_SUBFOLDER}/) ve 4:5 postlar kendi{' '}
            <strong className="font-medium text-[#221F1C]">
              Proje Adı - Tarih
            </strong>{' '}
            alt klasörüne yedeklenir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {needsAuth ? (
            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoggingIn}
              className="gsi-material-button inline-flex items-center gap-2.5 rounded-lg border border-[#221F1C]/20 bg-white px-4 py-2 text-xs font-medium text-[#221F1C] shadow-xs hover:bg-[#F5F0E6] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span className="gsi-material-button-icon flex h-4 w-4 items-center justify-center shrink-0">
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  style={{display: 'block'}}
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
              </span>
              <span className="gsi-material-button-contents">
                {isLoggingIn ? 'Bağlanıyor...' : 'Sign in with Google'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLogout}
              disabled={uploadMode !== 'idle'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#221F1C]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#3D3832] hover:bg-[#F5F0E6] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Google Oturumunu Kapat</span>
            </button>
          )}
        </div>
      </div>

      {!needsAuth && user && (
        <div className="mt-5 space-y-5">
          {/* Connected Account & Upload Actions */}
          <div className="rounded-xl border border-[#221F1C]/12 bg-[#F5F0E6] p-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || user.email || 'Google'}
                    className="h-9 w-9 rounded-full border border-[#221F1C]/20 object-cover"
                  />
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#221F1C]/20 bg-white text-xs font-semibold text-[#221F1C]">
                    {(user.displayName || user.email || 'G').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-[#221F1C]">
                    {user.displayName || 'Google Drive Hesabı'}
                  </p>
                  <p className="text-[11px] text-[#3D3832]">{user.email}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void loadFiles()}
                disabled={isLoadingFiles || uploadMode !== 'idle'}
                className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#221F1C]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#221F1C] hover:bg-[#EBE4D6] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`}
                />
                <span>Drive Listesini Yenile</span>
              </button>
            </div>

            {activeDriveProject && (
              <div className="mt-4 rounded-xl border border-[#B8893A]/45 bg-amber-50/75 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-amber-900">
                      Drive&apos;dan Açılan Mevcut Proje
                    </p>
                    <p className="mt-0.5 truncate text-xs font-medium text-[#221F1C]">
                      {activeDriveProject.folderName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={activeDriveProject.folderLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-amber-700/30 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-950 hover:bg-amber-100/60"
                    >
                      <span>Klasörü Aç</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onActiveDriveProjectChange(null)}
                      disabled={uploadMode !== 'idle'}
                      title="Mevcut Drive klasörü bağlantısını kaldır"
                      className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                      <span>Bağlantıyı Kaldır</span>
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => void handleSavePackToDrive('update')}
                    disabled={uploadMode !== 'idle'}
                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-800 bg-amber-800 px-4 py-3 text-left text-white hover:bg-amber-900 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <RefreshCw className="h-3.5 w-3.5 text-amber-200" />
                        <span>Drive&apos;da Güncelle (Mevcut Veriyi Üzerine Yaz)</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-amber-100/90">
                        Senaryo, sahneler ve {carouselSlides.length} slaytlık 4:5 Postu mevcut klasörde günceller
                      </p>
                    </div>
                    {uploadMode === 'pack-update' && (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-200 shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSaveReelsToDrive('update')}
                    disabled={uploadMode !== 'idle'}
                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-700/60 bg-white px-4 py-3 text-left text-amber-950 hover:bg-amber-50 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Film className="h-3.5 w-3.5 text-amber-800" />
                        <span>Reels Videosunu (.mp4) Drive&apos;da Güncelle</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-600">
                        Güncel videoyu mevcut klasördeki .mp4 dosyasının üzerine yazar
                      </p>
                    </div>
                    {uploadMode === 'reels-update' && (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-800 shrink-0" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#221F1C]/12 pt-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void handleSavePackToDrive('create')}
                disabled={uploadMode !== 'idle'}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#221F1C] bg-[#221F1C] px-4 py-3 text-left text-[#F5F0E6] hover:bg-[#3D3832] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    {activeDriveProject ? (
                      <FolderPlus className="h-3.5 w-3.5 text-[#B8893A]" />
                    ) : (
                      <Layers className="h-3.5 w-3.5 text-[#B8893A]" />
                    )}
                    <span>
                      {activeDriveProject
                        ? "Drive'a Kaydet (Sıfırdan · Güncel Tarih)"
                        : "Kaydırmalı Post + Senaryoyu Drive'a Kaydet"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#F5F0E6]/75">
                    {activeDriveProject
                      ? `Bugünün tarihiyle yeni klasör açar; ${carouselSlides.length} slayt, ZIP ve senaryoyu sıfırdan kaydeder`
                      : `${carouselSlides.length} PNG slayt + toplu ZIP paketi + yeniden açılabilir proje dosyası`}
                  </p>
                </div>
                {uploadMode === 'pack' && (
                  <Loader2 className="h-4 w-4 animate-spin text-[#B8893A] shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleSaveReelsToDrive('create')}
                disabled={uploadMode !== 'idle'}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#221F1C]/20 bg-white px-4 py-3 text-left text-[#221F1C] hover:border-[#B8893A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <Film className="h-3.5 w-3.5 text-[#B8893A]" />
                    <span>
                      {activeDriveProject
                        ? "Reels (.mp4) Yeni Klasöre Kaydet (Güncel Tarih)"
                        : "Reels Videosunu (.mp4) Drive'a Yedekle"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#3D3832]">
                    {activeDriveProject
                      ? 'Mevcut klasöre dokunmadan bugünün tarihiyle yeni klasöre .mp4 olarak kaydeder'
                      : 'Videoyu seçili anlatıcı sesi & müzikle üretip doğrudan klasöre yükler'}
                  </p>
                </div>
                {uploadMode === 'reels' && (
                  <Loader2 className="h-4 w-4 animate-spin text-[#B8893A] shrink-0" />
                )}
              </button>
            </div>
          </div>

          {/* Scoped Drive Folder Contents (ONLY inside targetFolderId) */}
          <div className="rounded-xl border border-[#221F1C]/15 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <FolderOpen className="h-4 w-4 text-[#B8893A]" />
                <h4 className="text-xs font-semibold text-[#221F1C]">
                  {targetFolderName} · Proje Klasörleri
                </h4>
              </div>
              <div className="flex items-center gap-2.5">
                <a
                  href={targetFolderLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#946C28] hover:underline"
                >
                  <span>Ana Klasörü Aç</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <span className="font-mono text-[11px] text-[#3D3832]">
                  {driveFiles.length} öğe
                </span>
              </div>
            </div>

            {isLoadingFiles ? (
              <div className="mt-4 flex items-center gap-2 text-xs text-[#3D3832]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8893A]" />
                <span>Hedef klasör içeriği okunuyor...</span>
              </div>
            ) : driveFiles.length === 0 ? (
              <p className="mt-3 text-xs text-[#3D3832]">
                Bu klasörde henüz yedeklenmiş proje yok. Yukarıdaki düğmelerle
                mevcut videoyu, sahneleri ve 4:5 postu proje adıyla alt klasör
                açarak kaydedebilirsin.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#221F1C]/10">
                {driveFiles.slice(0, 20).map((file) => {
                  const isFolder =
                    file.mimeType === 'application/vnd.google-apps.folder';
                  const isZamansizProject = file.name.endsWith('.zamansiz.json');
                  const loadableProjectId = isZamansizProject
                    ? file.id
                    : file.projectJsonFileId;

                    const isCurrentlyEditing =
                      Boolean(activeDriveProject?.folderId) &&
                      (file.id === activeDriveProject?.folderId ||
                        (loadableProjectId &&
                          loadableProjectId ===
                            activeDriveProject?.projectJsonFileId));

                    return (
                      <div
                        key={file.id}
                        className={`flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center ${
                          isCurrentlyEditing
                            ? '-mx-2 rounded-lg bg-amber-50/70 px-2'
                            : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-xs font-medium text-stone-900">
                              {file.name}
                            </p>
                            {isCurrentlyEditing && (
                              <span className="shrink-0 font-mono text-[10px] font-semibold text-amber-800">
                                · Düzenleniyor
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-[10px] text-stone-500">
                            {isFolder
                              ? 'Proje Klasörü'
                              : formatDriveFileSize(file.size)}{' '}
                            {file.modifiedTime
                              ? `· ${new Date(file.modifiedTime).toLocaleDateString('tr-TR')}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {loadableProjectId && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleLoadProjectFile(
                                  loadableProjectId,
                                  file.projectJsonFileName || file.name,
                                  file,
                                )
                              }
                              disabled={uploadMode !== 'idle'}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-700 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                            >
                              <Download className="h-3 w-3" />
                              <span>Stüdyoya Yükle</span>
                            </button>
                          )}
                        {(file.webViewLink || isFolder) && (
                          <a
                            href={
                              file.webViewLink ||
                              `https://drive.google.com/drive/folders/${file.id}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-[#FAF7F0] px-2.5 py-1 text-[11px] font-medium text-stone-800 hover:bg-stone-100"
                          >
                            <span>Aç</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {!isFolder && (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteFile(file)}
                            disabled={uploadMode !== 'idle'}
                            title="Google Drive'dan Sil"
                            className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-red-700 hover:border-red-300 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Sil</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Progress / Error / Confirmation Banners */}
      {uploadMode !== 'idle' && statusMessage && (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          <Loader2 className="h-4 w-4 animate-spin shrink-0 text-amber-800" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-xs leading-relaxed text-red-900"
        >
          {errorMsg}
        </div>
      )}

      {successInfo && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{successInfo.message}</span>
          </div>
          {successInfo.folderLink && (
            <a
              href={successInfo.folderLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-emerald-900 underline underline-offset-2 hover:text-emerald-700"
            >
              <span>Drive&apos;da Aç</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Explicit Confirmation Modal Before Deleting Any File From User's Drive */}
      {pendingDeleteFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-delete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-red-50 text-red-700 shrink-0">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div>
                <h4
                  id="drive-delete-title"
                  className="font-display text-lg font-semibold text-stone-950"
                >
                  Google Drive Dosyasını Sil
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                  <strong className="font-semibold text-stone-900">
                    {pendingDeleteFile.name}
                  </strong>{' '}
                  dosyasını Google Drive hesabınızdan kalıcı olarak silmek
                  istediğinize emin misiniz? Bu işlem geri alınamaz.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteFile(null)}
                disabled={uploadMode === 'delete'}
                className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteFile()}
                disabled={uploadMode === 'delete'}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                {uploadMode === 'delete' && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>Evet, Sil</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
