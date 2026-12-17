import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import {firebaseAuth as auth} from '../firebase';
import {
  ZAMANSIZ_ARCHIVE_JSON_SUFFIX,
  ZAMANSIZ_DRIVE_CAROUSEL_SUBFOLDER,
  ZAMANSIZ_DRIVE_ROOT_FOLDER,
  ZAMANSIZ_DRIVE_SCENES_SUBFOLDER,
  ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
  ZAMANSIZ_DRIVE_TARGET_FOLDER_URL,
  buildDriveArchiveAppProperties,
  buildDriveProjectFolderName,
  buildUniqueFreshDriveFolderName,
  buildUpdatedDriveFolderName,
  escapeDriveQueryValue,
  findMatchingDriveFileForUpdate,
  parseDriveArchiveAppProperties,
  parseDriveArchiveRecord,
  type DriveArchiveRecordPayload,
} from '../utils/googleDriveUtils';
import {
  deduplicateArchiveEntries,
  sanitizeSnapshotForCloud,
  slugifyArchiveFilename,
  type ArchivedTopicEntry,
  type ArchivedVideoSnapshot,
} from '../utils/videoArchiveDb';
import {parseApiJsonResponse} from '../utils/safeFetchJson';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  'https://www.googleapis.com/auth/youtube.upload',
] as const;

function createGoogleDriveProvider(options?: {
  loginHint?: string | null;
  forceConsent?: boolean;
}): GoogleAuthProvider {
  const driveProvider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    driveProvider.addScope(scope);
  }
  const customParams: Record<string, string> = {};
  if (options?.loginHint) {
    customParams.login_hint = options.loginHint;
  }
  if (options?.forceConsent) {
    customParams.prompt = 'consent';
  } else if (!options?.loginHint) {
    customParams.prompt = 'select_account';
  }
  if (Object.keys(customParams).length > 0) {
    driveProvider.setCustomParameters(customParams);
  }
  return driveProvider;
}

let isSigningIn = false;
// Store access token strictly in memory (never in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

type DriveAuthListener = (state: {
  user: User | null;
  accessToken: string | null;
}) => void;

const authListeners = new Set<DriveAuthListener>();

function notifyDriveAuthListeners(userOverride?: User | null): void {
  const snapshot = {
    user: userOverride !== undefined ? userOverride : auth.currentUser,
    accessToken: cachedAccessToken,
  };
  for (const listener of authListeners) {
    try {
      listener(snapshot);
    } catch {
      // ignore listener errors
    }
  }
}

export const subscribeGoogleDriveAuthChange = (
  listener: DriveAuthListener,
): (() => void) => {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
};

export const getCurrentGoogleDriveUser = (): User | null => auth.currentUser;

export const initGoogleDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void,
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
};

export const googleDriveSignIn = async (options?: {
  forceConsent?: boolean;
}): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const rememberedEmail = auth.currentUser?.email ?? null;
    // Skip forced consent screen unless explicitly requested (e.g. newly added YouTube scope);
    // pass login_hint so Google immediately picks the remembered account.
    let result = await signInWithPopup(
      auth,
      createGoogleDriveProvider({
        loginHint: rememberedEmail,
        forceConsent: Boolean(options?.forceConsent),
      }),
    );
    let credential = GoogleAuthProvider.credentialFromResult(result);

    // Fallback once with explicit consent only if Google omitted the OAuth token
    if (!credential?.accessToken && !options?.forceConsent) {
      result = await signInWithPopup(
        auth,
        createGoogleDriveProvider({
          loginHint: result.user.email ?? rememberedEmail,
          forceConsent: true,
        }),
      );
      credential = GoogleAuthProvider.credentialFromResult(result);
    }

    if (!credential?.accessToken) {
      throw new Error(
        'Google hesap erişim izni alınamadı. Lütfen izin ekranında gerekli izinleri onaylayın.',
      );
    }
    cachedAccessToken = credential.accessToken;
    notifyDriveAuthListeners(result.user);
    return {user: result.user, accessToken: cachedAccessToken};
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as {code?: unknown}).code ?? '')
        : '';
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google giriş penceresi tamamlanmadan kapatıldı.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'Tarayıcı açılır pencereyi engelledi. Lütfen bu site için açılır pencerelere (pop-up) izin verip tekrar deneyin.',
      );
    }
    if (code === 'auth/unauthorized-domain') {
      const host =
        typeof window !== 'undefined' ? window.location.hostname : '';
      throw new Error(
        `Bu adres (${host}) Google girişi için henüz yetkili değil. Sayfayı yenileyip tekrar deneyin veya Firebase Console > Authentication > Authorized domains listesine ekleyin.`,
      );
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleDriveAccessToken = (): string | null => cachedAccessToken;

export const clearGoogleDriveAccessToken = (): void => {
  cachedAccessToken = null;
  notifyDriveAuthListeners();
};

export const logoutGoogleDrive = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
  notifyDriveAuthListeners(null);
};

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
  appProperties?: Record<string, string>;
  /** Populated for project subfolders when a `.zamansiz.json` file exists inside */
  projectJsonFileId?: string;
  projectJsonFileName?: string;
}

export class DriveUnauthorizedError extends Error {
  constructor(message = 'Google Drive oturumunun süresi dolmuş.') {
    super(message);
    this.name = 'DriveUnauthorizedError';
  }
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const resp = await fetch(url, {...init, headers});
  if (resp.status === 401) {
    cachedAccessToken = null;
    notifyDriveAuthListeners();
    throw new DriveUnauthorizedError(
      'Google Drive oturumunun süresi dolmuş. Lütfen yeniden Google ile giriş yapın.',
    );
  }
  return resp;
}

export async function findDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string,
): Promise<string | null> {
  const escapedName = escapeDriveQueryValue(folderName);
  const resolvedParent = parentId || ZAMANSIZ_DRIVE_TARGET_FOLDER_ID;
  const parentClause = ` and '${escapeDriveQueryValue(resolvedParent)}' in parents`;
  const q = `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentClause}`;

  const searchUrl = new URL('https://www.googleapis.com/drive/v3/files');
  searchUrl.searchParams.set('q', q);
  searchUrl.searchParams.set('fields', 'files(id,name)');
  searchUrl.searchParams.set('pageSize', '1');
  searchUrl.searchParams.set('supportsAllDrives', 'true');
  searchUrl.searchParams.set('includeItemsFromAllDrives', 'true');

  const searchResp = await driveFetch(searchUrl.toString(), accessToken);
  const searchData = await parseApiJsonResponse<{
    files?: Array<{id: string; name: string}>;
    error?: {message?: string};
  }>(searchResp, 'Google Drive klasörü sorgulanamadı.');
  if (!searchResp.ok) {
    throw new Error(
      searchData.error?.message || 'Google Drive klasörü sorgulanamadı.',
    );
  }
  return searchData.files?.[0]?.id ?? null;
}

export async function ensureDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string,
): Promise<string> {
  const resolvedParent = parentId || ZAMANSIZ_DRIVE_TARGET_FOLDER_ID;
  const existingId = await findDriveFolder(
    accessToken,
    folderName,
    resolvedParent,
  );
  if (existingId) {
    return existingId;
  }

  const createResp = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name&supportsAllDrives=true',
    accessToken,
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [resolvedParent],
      }),
    },
  );
  const created = await parseApiJsonResponse<{
    id?: string;
    error?: {message?: string};
  }>(createResp, 'Google Drive klasörü oluşturulamadı.');
  if (!createResp.ok || !created.id) {
    throw new Error(
      created.error?.message || 'Google Drive klasörü oluşturulamadı.',
    );
  }
  return created.id;
}

export async function ensureDriveArchiveFolder(
  _accessToken: string,
): Promise<{rootFolderId: string; archiveFolderId: string}> {
  return {
    rootFolderId: ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
    archiveFolderId: ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
  };
}

/**
 * Ensures a dedicated per-project folder inside the fixed Zamansız'ı root folder:
 * `Zamansızı / <Proje Adı> - YYYY-MM-DD`
 */
export async function ensureDriveProjectFolder(
  accessToken: string,
  projectTitle: string,
  dateIso?: string,
): Promise<{folderId: string; folderName: string; folderLink: string}> {
  const folderName = buildDriveProjectFolderName(projectTitle, dateIso);
  const folderId = await ensureDriveFolder(
    accessToken,
    folderName,
    ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
  );
  return {
    folderId,
    folderName,
    folderLink: `https://drive.google.com/drive/folders/${folderId}`,
  };
}

/**
 * Lists direct non-trashed children inside a specific Google Drive folder.
 */
export async function listDriveFolderChildren(
  accessToken: string,
  folderId: string,
): Promise<DriveFileItem[]> {
  const listUrl = new URL('https://www.googleapis.com/drive/v3/files');
  listUrl.searchParams.set(
    'q',
    `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`,
  );
  listUrl.searchParams.set(
    'fields',
    'files(id,name,mimeType,size,modifiedTime,webViewLink,parents)',
  );
  listUrl.searchParams.set('orderBy', 'modifiedTime desc');
  listUrl.searchParams.set('pageSize', '100');
  listUrl.searchParams.set('supportsAllDrives', 'true');
  listUrl.searchParams.set('includeItemsFromAllDrives', 'true');

  const resp = await driveFetch(listUrl.toString(), accessToken);
  const data = await parseApiJsonResponse<{
    files?: DriveFileItem[];
    error?: {message?: string};
  }>(resp, 'Google Drive klasör içeriği okunamadı.');
  if (!resp.ok) {
    throw new Error(
      data.error?.message || 'Google Drive klasör içeriği okunamadı.',
    );
  }
  return data.files ?? [];
}

/**
 * Always creates a brand-new project subfolder stamped with today's date inside
 * `ZAMANSIZ_DRIVE_TARGET_FOLDER_ID` (appending `(2)`, `(3)` if needed so older
 * versions saved on the same day are preserved untouched).
 */
export async function createFreshDriveProjectFolder(
  accessToken: string,
  projectTitle: string,
  dateIso?: string,
): Promise<{folderId: string; folderName: string; folderLink: string}> {
  let existingNames: string[] = [];
  try {
    const children = await listDriveFolderChildren(
      accessToken,
      ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
    );
    existingNames = children
      .filter((f) => f.mimeType === 'application/vnd.google-apps.folder')
      .map((f) => f.name);
  } catch (err) {
    if (err instanceof DriveUnauthorizedError) throw err;
  }

  const folderName = buildUniqueFreshDriveFolderName(
    projectTitle,
    existingNames,
    dateIso ?? new Date().toISOString(),
  );

  const createResp = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name&supportsAllDrives=true',
    accessToken,
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [ZAMANSIZ_DRIVE_TARGET_FOLDER_ID],
      }),
    },
  );
  const created = await parseApiJsonResponse<{
    id?: string;
    name?: string;
    error?: {message?: string};
  }>(createResp, 'Google Drive yeni proje klasörü oluşturulamadı.');
  if (!createResp.ok || !created.id) {
    throw new Error(
      created.error?.message || 'Google Drive yeni proje klasörü oluşturulamadı.',
    );
  }
  return {
    folderId: created.id,
    folderName: created.name || folderName,
    folderLink: `https://drive.google.com/drive/folders/${created.id}`,
  };
}

/**
 * Renames an existing Google Drive folder (or file) in-place via HTTP PATCH.
 */
export async function renameDriveFolder(
  accessToken: string,
  folderId: string,
  newName: string,
): Promise<{id: string; name: string; webViewLink?: string}> {
  const resp = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?supportsAllDrives=true&fields=id,name,webViewLink`,
    accessToken,
    {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({name: newName}),
    },
  );
  const data = await parseApiJsonResponse<{
    id?: string;
    name?: string;
    webViewLink?: string;
    error?: {message?: string};
  }>(resp, 'Google Drive klasör adı güncellenemedi.');
  if (!resp.ok || !data.id) {
    throw new Error(
      data.error?.message || 'Google Drive klasör adı güncellenemedi.',
    );
  }
  return {
    id: data.id,
    name: data.name || newName,
    webViewLink: data.webViewLink,
  };
}

/**
 * Updates an existing project subfolder's name inside `ZAMANSIZ_DRIVE_TARGET_FOLDER_ID`
 * to match the latest project title and date (`<Başlık> - YYYY-MM-DD`), skipping
 * redundant PATCH calls when the folder already has that exact name.
 */
export async function renameDriveProjectFolder(
  accessToken: string,
  folderId: string,
  projectTitle: string,
  dateIso?: string,
): Promise<{folderId: string; folderName: string; folderLink: string}> {
  let siblingFolders: Array<{id: string; name: string}> = [];
  try {
    const children = await listDriveFolderChildren(
      accessToken,
      ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
    );
    siblingFolders = children
      .filter((f) => f.mimeType === 'application/vnd.google-apps.folder')
      .map((f) => ({id: f.id, name: f.name}));
  } catch (err) {
    if (err instanceof DriveUnauthorizedError) throw err;
  }

  const desiredName = buildUpdatedDriveFolderName(
    projectTitle,
    siblingFolders,
    folderId,
    dateIso ?? new Date().toISOString(),
  );
  const currentEntry = siblingFolders.find((f) => f.id === folderId);
  if (currentEntry && currentEntry.name === desiredName) {
    return {
      folderId,
      folderName: currentEntry.name,
      folderLink: `https://drive.google.com/drive/folders/${folderId}`,
    };
  }

  const renamed = await renameDriveFolder(accessToken, folderId, desiredName);
  return {
    folderId: renamed.id,
    folderName: renamed.name,
    folderLink:
      renamed.webViewLink ||
      `https://drive.google.com/drive/folders/${renamed.id}`,
  };
}

export async function uploadBlobToDrive(
  accessToken: string,
  options: {
    name: string;
    mimeType: string;
    blob: Blob;
    parentFolderId: string;
    appProperties?: Record<string, string>;
  },
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: options.name,
    mimeType: options.mimeType,
    parents: [options.parentFolderId],
  };
  if (options.appProperties) {
    metadata.appProperties = options.appProperties;
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], {type: 'application/json'}),
  );
  form.append('file', options.blob, options.name);

  const resp = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents,appProperties',
    accessToken,
    {
      method: 'POST',
      body: form,
    },
  );
  const data = await parseApiJsonResponse<
    DriveFileItem & {
      error?: {message?: string};
    }
  >(resp, `"${options.name}" dosyası Drive'a yüklenemedi.`);
  if (!resp.ok || !data.id) {
    throw new Error(
      data.error?.message || `"${options.name}" dosyası Drive'a yüklenemedi.`,
    );
  }
  return data;
}

/**
 * Overwrites an existing file's content and metadata in-place on Google Drive
 * (HTTP PATCH) so updating a project never creates duplicate files.
 */
export async function updateBlobInDrive(
  accessToken: string,
  options: {
    fileId: string;
    name: string;
    mimeType: string;
    blob: Blob;
    appProperties?: Record<string, string>;
  },
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: options.name,
    mimeType: options.mimeType,
  };
  if (options.appProperties) {
    metadata.appProperties = options.appProperties;
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], {type: 'application/json'}),
  );
  form.append('file', options.blob, options.name);

  const resp = await driveFetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(options.fileId)}?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents,appProperties`,
    accessToken,
    {
      method: 'PATCH',
      body: form,
    },
  );
  const data = await parseApiJsonResponse<
    DriveFileItem & {
      error?: {message?: string};
    }
  >(resp, `"${options.name}" dosyası Drive'da güncellenemedi.`);
  if (!resp.ok || !data.id) {
    throw new Error(
      data.error?.message || `"${options.name}" dosyası Drive'da güncellenemedi.`,
    );
  }
  return data;
}

/**
 * Updates an existing Drive file in-place when `existingFileId` is given,
 * otherwise uploads a new file into `parentFolderId`.
 */
export async function upsertBlobToDrive(
  accessToken: string,
  options: {
    existingFileId?: string;
    name: string;
    mimeType: string;
    blob: Blob;
    parentFolderId: string;
    appProperties?: Record<string, string>;
  },
): Promise<DriveFileItem> {
  if (options.existingFileId) {
    return updateBlobInDrive(accessToken, {
      fileId: options.existingFileId,
      name: options.name,
      mimeType: options.mimeType,
      blob: options.blob,
      appProperties: options.appProperties,
    });
  }
  return uploadBlobToDrive(accessToken, {
    name: options.name,
    mimeType: options.mimeType,
    blob: options.blob,
    parentFolderId: options.parentFolderId,
    appProperties: options.appProperties,
  });
}

/**
 * Lists ONLY the contents inside the dedicated target folder
 * (`ZAMANSIZ_DRIVE_TARGET_FOLDER_ID`) — never lists or scans other folders in Drive.
 * Also attaches reloadable `.zamansiz.json` file IDs found inside direct project subfolders.
 */
export async function listStudioDriveFiles(accessToken: string): Promise<{
  rootFolderId: string;
  rootFolderName: string;
  rootFolderLink: string;
  files: DriveFileItem[];
}> {
  let rootFolderName = ZAMANSIZ_DRIVE_ROOT_FOLDER;
  let rootFolderLink = ZAMANSIZ_DRIVE_TARGET_FOLDER_URL;

  try {
    const metaResp = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(ZAMANSIZ_DRIVE_TARGET_FOLDER_ID)}?fields=id,name,webViewLink&supportsAllDrives=true`,
      accessToken,
    );
    if (metaResp.ok) {
      const metaJson = (await metaResp.json()) as {
        name?: string;
        webViewLink?: string;
      };
      if (metaJson.name?.trim()) {
        rootFolderName = metaJson.name.trim();
      }
      if (metaJson.webViewLink?.trim()) {
        rootFolderLink = metaJson.webViewLink.trim();
      }
    }
  } catch (err) {
    if (err instanceof DriveUnauthorizedError) throw err;
    // Keep default folder display name if metadata fetch fails
  }

  const listUrl = new URL('https://www.googleapis.com/drive/v3/files');
  const query = `'${escapeDriveQueryValue(ZAMANSIZ_DRIVE_TARGET_FOLDER_ID)}' in parents and trashed = false`;
  listUrl.searchParams.set('q', query);
  listUrl.searchParams.set(
    'fields',
    'files(id,name,mimeType,size,modifiedTime,webViewLink,parents)',
  );
  listUrl.searchParams.set('orderBy', 'modifiedTime desc');
  listUrl.searchParams.set('pageSize', '50');
  listUrl.searchParams.set('supportsAllDrives', 'true');
  listUrl.searchParams.set('includeItemsFromAllDrives', 'true');

  const filesResp = await driveFetch(listUrl.toString(), accessToken);
  const filesJson = await parseApiJsonResponse<{
    files?: DriveFileItem[];
    error?: {message?: string};
  }>(filesResp, 'Google Drive hedef klasör içeriği alınamadı.');
  if (!filesResp.ok) {
    throw new Error(
      filesJson.error?.message ||
        'Belirlenen Google Drive klasörüne erişilemedi. Bu klasöre erişim izniniz olan Google hesabıyla giriş yaptığınızdan emin olun.',
    );
  }

  const items = filesJson.files ?? [];
  const childFolderIds = items
    .filter((f) => f.mimeType === 'application/vnd.google-apps.folder')
    .map((f) => f.id)
    .slice(0, 25);

  if (childFolderIds.length > 0) {
    try {
      const parentClauses = childFolderIds
        .map((id) => `'${escapeDriveQueryValue(id)}' in parents`)
        .join(' or ');
      const projUrl = new URL('https://www.googleapis.com/drive/v3/files');
      projUrl.searchParams.set(
        'q',
        `(${parentClauses}) and name contains '.zamansiz.json' and trashed = false`,
      );
      projUrl.searchParams.set('fields', 'files(id,name,parents)');
      projUrl.searchParams.set('pageSize', '50');
      projUrl.searchParams.set('supportsAllDrives', 'true');
      projUrl.searchParams.set('includeItemsFromAllDrives', 'true');

      const projResp = await driveFetch(projUrl.toString(), accessToken);
      if (projResp.ok) {
        const projData = (await projResp.json()) as {
          files?: Array<{id: string; name: string; parents?: string[]}>;
        };
        const byParent = new Map<string, {id: string; name: string}>();
        for (const pf of projData.files ?? []) {
          const parentId = pf.parents?.[0];
          if (parentId && !byParent.has(parentId)) {
            byParent.set(parentId, {id: pf.id, name: pf.name});
          }
        }
        for (const item of items) {
          const match = byParent.get(item.id);
          if (match) {
            item.projectJsonFileId = match.id;
            item.projectJsonFileName = match.name;
          }
        }
      }
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) throw err;
    }
  }

  return {
    rootFolderId: ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
    rootFolderName,
    rootFolderLink,
    files: items,
  };
}

export async function downloadDriveFileText(
  accessToken: string,
  fileId: string,
): Promise<string> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const resp = await driveFetch(url, accessToken);
  if (!resp.ok) {
    throw new Error('Seçilen dosya Google Drive üzerinden indirilemedi.');
  }
  return resp.text();
}

export async function downloadDriveFileBlob(
  accessToken: string,
  fileId: string,
): Promise<Blob> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const resp = await driveFetch(url, accessToken);
  if (!resp.ok) {
    throw new Error('Video dosyası Google Drive üzerinden indirilemedi.');
  }
  const rawBlob = await resp.blob();
  if (
    !rawBlob.type ||
    rawBlob.type === 'application/octet-stream' ||
    rawBlob.type === 'binary/octet-stream'
  ) {
    return new Blob([rawBlob], {type: 'video/mp4'});
  }
  return rawBlob;
}

export async function deleteDriveFileById(
  accessToken: string,
  fileId: string,
): Promise<void> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`;
  const resp = await driveFetch(url, accessToken, {method: 'DELETE'});
  if (!resp.ok && resp.status !== 204 && resp.status !== 404) {
    const data = (await resp.json().catch(() => ({}))) as {
      error?: {message?: string};
    };
    throw new Error(
      data.error?.message || 'Dosya Google Drive üzerinden silinemedi.',
    );
  }
}

/**
 * Saves an archived video (MP4 blob, rendered scene PNGs under `Sahneler/`,
 * optional 4:5 carousel ZIP under `4x5 Post/`, and full studio snapshot JSON)
 * into a dedicated per-project subfolder inside `ZAMANSIZ_DRIVE_TARGET_FOLDER_ID`:
 *   `Zamansızı / <Proje Adı> - YYYY-MM-DD / ...`
 */
export async function saveArchiveEntryToDrive(
  accessToken: string,
  params: {
    entry: ArchivedTopicEntry;
    snapshot?: ArchivedVideoSnapshot;
    videoBlob?: Blob;
    carouselZipBlob?: Blob;
    sceneFrames?: Array<{code: string; title?: string; dataUrl: string}>;
    /** `'create'` forces a brand-new dated folder; `'update'` reuses & overwrites existing folder files in-place. */
    mode?: 'update' | 'create';
  },
): Promise<ArchivedTopicEntry> {
  const isFreshCreate = params.mode === 'create';
  const reuseExistingProjectFolder =
    !isFreshCreate &&
    params.entry.driveFolderId &&
    params.entry.driveFolderId !== ZAMANSIZ_DRIVE_TARGET_FOLDER_ID
      ? params.entry.driveFolderId
      : null;

  const projectTitleForFolder = params.entry.videoTitle || params.entry.topic;
  let projectFolderId: string;
  let projectFolderName: string;

  if (reuseExistingProjectFolder) {
    const renamed = await renameDriveProjectFolder(
      accessToken,
      reuseExistingProjectFolder,
      projectTitleForFolder,
      new Date().toISOString(),
    ).catch((err) => {
      if (err instanceof DriveUnauthorizedError) throw err;
      return {
        folderId: reuseExistingProjectFolder,
        folderName: buildDriveProjectFolderName(
          projectTitleForFolder,
          new Date().toISOString(),
        ),
        folderLink: `https://drive.google.com/drive/folders/${reuseExistingProjectFolder}`,
      };
    });
    projectFolderId = renamed.folderId;
    projectFolderName = renamed.folderName;
  } else {
    const createdOrExisting = await (isFreshCreate
      ? createFreshDriveProjectFolder(
          accessToken,
          projectTitleForFolder,
          params.entry.exportedAt,
        )
      : ensureDriveProjectFolder(
          accessToken,
          projectTitleForFolder,
          params.entry.exportedAt,
        ));
    projectFolderId = createdOrExisting.folderId;
    projectFolderName = createdOrExisting.folderName;
  }

  const shouldOverwriteExistingFiles = !isFreshCreate;
  const existingRootChildren = shouldOverwriteExistingFiles
    ? await listDriveFolderChildren(accessToken, projectFolderId).catch(() => [])
    : [];

  const slug = slugifyArchiveFilename(params.entry.videoTitle || params.entry.topic);
  const safeId = params.entry.id.replace(/[^a-zA-Z0-9_-]/g, '') || `${Date.now()}`;

  let driveVideoFileId = isFreshCreate ? undefined : params.entry.driveVideoFileId;
  let driveVideoWebViewLink = isFreshCreate
    ? undefined
    : params.entry.driveVideoWebViewLink;
  let videoSizeBytes = params.entry.videoSizeBytes;
  let driveCarouselZipFileId = isFreshCreate
    ? undefined
    : params.entry.driveCarouselZipFileId;
  let driveCarouselZipWebViewLink = isFreshCreate
    ? undefined
    : params.entry.driveCarouselZipWebViewLink;

  if (params.videoBlob && params.videoBlob.size > 0) {
    const isWebm = params.videoBlob.type.toLowerCase().includes('webm');
    const ext = isWebm ? 'webm' : 'mp4';
    const mimeType = isWebm ? 'video/webm' : 'video/mp4';
    const existingVideoId = shouldOverwriteExistingFiles
      ? findMatchingDriveFileForUpdate(existingRootChildren, {
          preferredFileId: params.entry.driveVideoFileId,
          suffix: `.${ext}`,
        })
      : undefined;
    const uploadedVideo = await upsertBlobToDrive(accessToken, {
      existingFileId: existingVideoId,
      name: `${slug}-${safeId}.${ext}`,
      mimeType,
      blob: params.videoBlob,
      parentFolderId: projectFolderId,
    });
    driveVideoFileId = uploadedVideo.id;
    driveVideoWebViewLink =
      uploadedVideo.webViewLink ||
      `https://drive.google.com/file/d/${uploadedVideo.id}/view`;
    videoSizeBytes = params.videoBlob.size;
  }

  // Save rendered scene PNGs inside `<Proje Adı> - Tarih / Sahneler/` subfolder
  const validSceneFrames = (params.sceneFrames ?? []).filter(
    (frame) =>
      typeof frame.dataUrl === 'string' &&
      (frame.dataUrl.startsWith('data:image/') ||
        frame.dataUrl.startsWith('http://') ||
        frame.dataUrl.startsWith('https://') ||
        frame.dataUrl.startsWith('/')),
  );
  if (validSceneFrames.length > 0) {
    try {
      const scenesSubfolderId = await ensureDriveFolder(
        accessToken,
        ZAMANSIZ_DRIVE_SCENES_SUBFOLDER,
        projectFolderId,
      );
      const existingSceneFiles = shouldOverwriteExistingFiles
        ? await listDriveFolderChildren(accessToken, scenesSubfolderId).catch(
            () => [],
          )
        : [];
      for (let i = 0; i < validSceneFrames.length; i += 1) {
        const frame = validSceneFrames[i];
        const imgResp = await fetch(frame.dataUrl);
        if (!imgResp.ok) continue;
        const imgBlob = await imgResp.blob();
        const sceneSlug = slugifyArchiveFilename(
          frame.title || `sahne-${i + 1}`,
        );
        const slot = String(i + 1).padStart(2, '0');
        const filename = `${slot}-${sceneSlug}.png`;
        const existingSceneId = shouldOverwriteExistingFiles
          ? findMatchingDriveFileForUpdate(existingSceneFiles, {
              exactName: filename,
              slotRegex: new RegExp(`^${slot}-.*\\.png$`, 'i'),
            })
          : undefined;
        await upsertBlobToDrive(accessToken, {
          existingFileId: existingSceneId,
          name: filename,
          mimeType: imgBlob.type || 'image/png',
          blob: imgBlob,
          parentFolderId: scenesSubfolderId,
        });
      }
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) throw err;
      // Non-fatal: continue saving main video & archive JSON
    }
  }

  if (params.carouselZipBlob && params.carouselZipBlob.size > 0) {
    const carouselSubfolderId = await ensureDriveFolder(
      accessToken,
      ZAMANSIZ_DRIVE_CAROUSEL_SUBFOLDER,
      projectFolderId,
    );
    const existingCarouselFiles = shouldOverwriteExistingFiles
      ? await listDriveFolderChildren(accessToken, carouselSubfolderId).catch(
          () => [],
        )
      : [];
    const existingZipId = shouldOverwriteExistingFiles
      ? findMatchingDriveFileForUpdate(existingCarouselFiles, {
          preferredFileId: params.entry.driveCarouselZipFileId,
          suffix: '.zip',
        })
      : undefined;
    const uploadedCarousel = await upsertBlobToDrive(accessToken, {
      existingFileId: existingZipId,
      name: `${slug}-${safeId}-carousel-4x5.zip`,
      mimeType: 'application/zip',
      blob: params.carouselZipBlob,
      parentFolderId: carouselSubfolderId,
    });
    driveCarouselZipFileId = uploadedCarousel.id;
    driveCarouselZipWebViewLink =
      uploadedCarousel.webViewLink ||
      `https://drive.google.com/file/d/${uploadedCarousel.id}/view`;
  }

  const syncedEntry: ArchivedTopicEntry = {
    ...params.entry,
    hasSnapshot: Boolean(params.snapshot || params.entry.hasSnapshot),
    hasCarouselZip: Boolean(
      params.entry.hasCarouselZip || driveCarouselZipFileId,
    ),
    videoSizeBytes,
    syncedToDrive: true,
    driveFolderId: projectFolderId,
    driveFolderName: projectFolderName,
    driveVideoFileId,
    driveVideoWebViewLink,
    driveCarouselZipFileId,
    driveCarouselZipWebViewLink,
  };

  const payload: DriveArchiveRecordPayload = {
    version: 1,
    entry: syncedEntry,
    snapshot: params.snapshot
      ? sanitizeSnapshotForCloud(params.snapshot)
      : undefined,
  };

  const jsonBlob = new Blob([JSON.stringify(payload)], {
    type: 'application/json',
  });
  const existingSnapshotId = shouldOverwriteExistingFiles
    ? findMatchingDriveFileForUpdate(existingRootChildren, {
        preferredFileId: params.entry.driveSnapshotFileId,
        suffix: ZAMANSIZ_ARCHIVE_JSON_SUFFIX,
      })
    : undefined;
  const uploadedSnapshot = await upsertBlobToDrive(accessToken, {
    existingFileId: existingSnapshotId,
    name: `${slug}-${safeId}${ZAMANSIZ_ARCHIVE_JSON_SUFFIX}`,
    mimeType: 'application/json',
    blob: jsonBlob,
    parentFolderId: projectFolderId,
    appProperties: buildDriveArchiveAppProperties(syncedEntry),
  });

  return {
    ...syncedEntry,
    driveSnapshotFileId: uploadedSnapshot.id,
  };
}

/**
 * Lists archived videos saved inside `ZAMANSIZ_DRIVE_TARGET_FOLDER_ID` and its
 * direct per-project subfolders (never scans outside the dedicated folder).
 */
export async function listDriveArchiveEntries(
  accessToken: string,
): Promise<{archiveFolderId: string; entries: ArchivedTopicEntry[]}> {
  const rootId = ZAMANSIZ_DRIVE_TARGET_FOLDER_ID;

  // 1. Find all direct project subfolders inside the dedicated root folder
  const foldersUrl = new URL('https://www.googleapis.com/drive/v3/files');
  foldersUrl.searchParams.set(
    'q',
    `'${escapeDriveQueryValue(rootId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  foldersUrl.searchParams.set('fields', 'files(id,name)');
  foldersUrl.searchParams.set('orderBy', 'modifiedTime desc');
  foldersUrl.searchParams.set('pageSize', '100');
  foldersUrl.searchParams.set('supportsAllDrives', 'true');
  foldersUrl.searchParams.set('includeItemsFromAllDrives', 'true');

  const foldersResp = await driveFetch(foldersUrl.toString(), accessToken);
  const foldersData = await parseApiJsonResponse<{
    files?: Array<{id: string; name: string}>;
    error?: {message?: string};
  }>(foldersResp, 'Google Drive hedef klasörüne erişilemedi.');
  if (!foldersResp.ok) {
    throw new Error(
      foldersData.error?.message || 'Google Drive hedef klasörüne erişilemedi.',
    );
  }

  const folderNameById = new Map<string, string>(
    (foldersData.files ?? []).map((f) => [f.id, f.name]),
  );
  const parentIdsToScan = [
    rootId,
    ...(foldersData.files ?? []).map((f) => f.id),
  ];

  // 2. Query `.archive.json` files inside the target folder and its direct project subfolders
  const files: DriveFileItem[] = [];
  const BATCH_SIZE = 20;
  for (let i = 0; i < parentIdsToScan.length; i += BATCH_SIZE) {
    const batch = parentIdsToScan.slice(i, i + BATCH_SIZE);
    const parentClauses = batch
      .map((id) => `'${escapeDriveQueryValue(id)}' in parents`)
      .join(' or ');
    const listUrl = new URL('https://www.googleapis.com/drive/v3/files');
    listUrl.searchParams.set(
      'q',
      `(${parentClauses}) and name contains '${escapeDriveQueryValue(ZAMANSIZ_ARCHIVE_JSON_SUFFIX)}' and trashed = false`,
    );
    listUrl.searchParams.set(
      'fields',
      'files(id,name,mimeType,size,modifiedTime,webViewLink,parents,appProperties)',
    );
    listUrl.searchParams.set('orderBy', 'modifiedTime desc');
    listUrl.searchParams.set('pageSize', '100');
    listUrl.searchParams.set('supportsAllDrives', 'true');
    listUrl.searchParams.set('includeItemsFromAllDrives', 'true');

    const resp = await driveFetch(listUrl.toString(), accessToken);
    const data = await parseApiJsonResponse<{
      files?: DriveFileItem[];
      error?: {message?: string};
    }>(resp, 'Google Drive arşiv listesi alınamadı.');
    if (!resp.ok) {
      throw new Error(
        data.error?.message || 'Google Drive arşiv listesi alınamadı.',
      );
    }
    if (data.files?.length) {
      files.push(...data.files);
    }
  }

  const entries: ArchivedTopicEntry[] = [];
  const fallbackFiles: DriveFileItem[] = [];

  for (const file of files) {
    const itemFolderId = file.parents?.[0] || rootId;
    const parsed = parseDriveArchiveAppProperties(file, itemFolderId);
    if (parsed) {
      const folderName = folderNameById.get(itemFolderId);
      entries.push(folderName ? {...parsed, driveFolderName: folderName} : parsed);
    } else {
      fallbackFiles.push(file);
    }
  }

  // Fallback for any `.archive.json` uploaded without appProperties
  for (const file of fallbackFiles.slice(0, 15)) {
    try {
      const text = await downloadDriveFileText(accessToken, file.id);
      const record = parseDriveArchiveRecord(JSON.parse(text));
      if (record) {
        const itemFolderId = file.parents?.[0] || rootId;
        entries.push({
          ...record.entry,
          syncedToDrive: true,
          driveFolderId: itemFolderId,
          driveFolderName: folderNameById.get(itemFolderId),
          driveSnapshotFileId: file.id,
        });
      }
    } catch {
      // skip unreadable archive file
    }
  }

  return {archiveFolderId: rootId, entries: deduplicateArchiveEntries(entries)};
}

export async function loadDriveArchiveSnapshot(
  accessToken: string,
  snapshotFileId: string,
): Promise<DriveArchiveRecordPayload | null> {
  const text = await downloadDriveFileText(accessToken, snapshotFileId);
  return parseDriveArchiveRecord(JSON.parse(text));
}

/**
 * Permanently deletes an archived video's snapshot and MP4 files from Google Drive.
 * Must ONLY be called after explicit user confirmation.
 */
export async function deleteDriveArchiveEntry(
  accessToken: string,
  entry: ArchivedTopicEntry,
): Promise<void> {
  const ids = [
    entry.driveSnapshotFileId,
    entry.driveVideoFileId,
    entry.driveCarouselZipFileId,
  ].filter((id): id is string => Boolean(id && id.trim()));
  for (const fileId of ids) {
    await deleteDriveFileById(accessToken, fileId);
  }
}
