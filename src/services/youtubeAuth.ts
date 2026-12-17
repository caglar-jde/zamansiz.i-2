import {getApps, initializeApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const YOUTUBE_UPLOAD_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
] as const;

const YOUTUBE_FIREBASE_APP_NAME = 'youtube-shorts-auth';

// Dedicated secondary Firebase Auth instance so users can sign into, switch,
// and sign out of a DIFFERENT Google/YouTube account without ever affecting
// their Google Drive or Firestore Archive session on the primary app instance.
const youtubeFirebaseApp =
  getApps().find((app) => app.name === YOUTUBE_FIREBASE_APP_NAME) ??
  initializeApp(firebaseConfig, YOUTUBE_FIREBASE_APP_NAME);

export const youtubeFirebaseAuth = getAuth(youtubeFirebaseApp);

void setPersistence(youtubeFirebaseAuth, browserLocalPersistence).catch(() => {
  // Ignore persistence errors in restricted embedded contexts
});

function createYouTubeAuthProvider(options?: {
  loginHint?: string | null;
  selectAccount?: boolean;
  forceConsent?: boolean;
}): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of YOUTUBE_UPLOAD_SCOPES) {
    provider.addScope(scope);
  }

  const selectAccount = Boolean(options?.selectAccount);
  const forceConsent = Boolean(options?.forceConsent);

  const customParams: Record<string, string> = {};
  if (!selectAccount && options?.loginHint) {
    customParams.login_hint = options.loginHint;
  }

  if (selectAccount && forceConsent) {
    customParams.prompt = 'select_account consent';
  } else if (selectAccount) {
    customParams.prompt = 'select_account';
  } else if (forceConsent) {
    customParams.prompt = 'consent';
  } else if (!options?.loginHint) {
    customParams.prompt = 'select_account';
  }

  if (Object.keys(customParams).length > 0) {
    provider.setCustomParameters(customParams);
  }

  return provider;
}

let isSigningIn = false;
// Store YouTube OAuth access token strictly in memory (never localStorage/sessionStorage)
let cachedYouTubeAccessToken: string | null = null;

export interface YouTubeAuthState {
  user: User | null;
  accessToken: string | null;
}

type YouTubeAuthListener = (state: YouTubeAuthState) => void;

const listeners = new Set<YouTubeAuthListener>();

function notifyListeners(userOverride?: User | null): void {
  const snapshot: YouTubeAuthState = {
    user: userOverride !== undefined ? userOverride : youtubeFirebaseAuth.currentUser,
    accessToken: cachedYouTubeAccessToken,
  };
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // ignore listener errors
    }
  }
}

export const subscribeYouTubeAuthChange = (
  listener: YouTubeAuthListener,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getCurrentYouTubeUser = (): User | null =>
  youtubeFirebaseAuth.currentUser;

export const getYouTubeAccessToken = (): string | null =>
  cachedYouTubeAccessToken;

export const initYouTubeAuth = (
  onChange: (state: YouTubeAuthState) => void,
): (() => void) => {
  return onAuthStateChanged(youtubeFirebaseAuth, (user: User | null) => {
    if (!user) {
      cachedYouTubeAccessToken = null;
      onChange({user: null, accessToken: null});
      return;
    }
    if (cachedYouTubeAccessToken) {
      onChange({user, accessToken: cachedYouTubeAccessToken});
    } else if (!isSigningIn) {
      cachedYouTubeAccessToken = null;
      onChange({user, accessToken: null});
    }
  });
};

export const youtubeSignIn = async (options?: {
  /** When true, forces the Google account chooser. Defaults to false when a YouTube account is already remembered. */
  selectAccount?: boolean;
  /** When true, forces the consent screen. Defaults to false so remembered accounts don't get prompted every time. */
  forceConsent?: boolean;
}): Promise<{user: User; accessToken: string}> => {
  const rememberedEmail = youtubeFirebaseAuth.currentUser?.email ?? null;
  const selectAccount = options?.selectAccount ?? !rememberedEmail;
  const forceConsent = options?.forceConsent ?? false;

  try {
    isSigningIn = true;
    let result = await signInWithPopup(
      youtubeFirebaseAuth,
      createYouTubeAuthProvider({
        loginHint: selectAccount ? null : rememberedEmail,
        selectAccount,
        forceConsent,
      }),
    );
    let credential = GoogleAuthProvider.credentialFromResult(result);

    if (!credential?.accessToken && !forceConsent) {
      result = await signInWithPopup(
        youtubeFirebaseAuth,
        createYouTubeAuthProvider({
          loginHint: result.user.email ?? rememberedEmail,
          selectAccount: false,
          forceConsent: true,
        }),
      );
      credential = GoogleAuthProvider.credentialFromResult(result);
    }

    if (!credential?.accessToken) {
      throw new Error(
        'YouTube hesap erişim izni alınamadı. Lütfen izin ekranında YouTube yükleme iznini onaylayın.',
      );
    }

    cachedYouTubeAccessToken = credential.accessToken;
    notifyListeners(result.user);
    return {user: result.user, accessToken: cachedYouTubeAccessToken};
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as {code?: unknown}).code ?? '')
        : '';
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('YouTube giriş penceresi tamamlanmadan kapatıldı.');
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
        `Bu adres (${host}) Google girişi için henüz yetkili değil. Firebase Console > Authentication > Authorized domains listesine ekleyin.`,
      );
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const clearYouTubeAccessToken = (): void => {
  cachedYouTubeAccessToken = null;
  notifyListeners();
};

export const logoutYouTube = async (): Promise<void> => {
  const tokenToRevoke = cachedYouTubeAccessToken;
  cachedYouTubeAccessToken = null;

  if (tokenToRevoke && typeof fetch === 'function') {
    // Best-effort token revocation so the previous YouTube OAuth token is immediately invalidated
    void fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      },
    ).catch(() => {
      // Ignore network/CORS revocation failures; local signOut still completes
    });
  }

  await youtubeFirebaseAuth.signOut();
  notifyListeners(null);
};
