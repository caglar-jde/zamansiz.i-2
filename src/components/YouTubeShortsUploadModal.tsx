import {useEffect, useState} from 'react';
import {
  CalendarClock,
  Check,
  ExternalLink,
  LogOut,
  RefreshCw,
  Upload,
  UserRoundCheck,
  X,
  Youtube,
} from 'lucide-react';
import {
  YOUTUBE_MAX_TITLE_LENGTH,
  buildDefaultYouTubeShortsTitle,
  type YouTubePrivacyStatus,
  type YouTubeShortsUploadMetadataInput,
  type YouTubeShortsUploadResult,
} from '../services/youtubeShortsUpload';

interface YouTubeShortsUploadModalProps {
  isOpen: boolean;
  defaultTitle: string;
  defaultDescription: string;
  hashtags: string[];
  language: 'tr' | 'en' | 'bilingual';
  connectedEmail: string | null;
  connectedDisplayName: string | null;
  driveEmail: string | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  isSigningOut: boolean;
  uploadPhase: 'idle' | 'rendering' | 'uploading' | 'done';
  uploadProgress: number;
  uploadError: string | null;
  needsReconsent: boolean;
  uploadResult: YouTubeShortsUploadResult | null;
  onClose: () => void;
  onSignIn: (options?: {
    selectAccount?: boolean;
    forceConsent?: boolean;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
  onConfirmUpload: (metadata: YouTubeShortsUploadMetadataInput) => Promise<void>;
}

function getDefaultScheduleLocalValue(): string {
  const target = new Date(Date.now() + 2 * 60 * 60 * 1000);
  target.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

function GoogleLogoSvg() {
  return (
    <svg viewBox="0 0 48 48" className="h-4 w-4 shrink-0" aria-hidden="true">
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
    </svg>
  );
}

export function YouTubeShortsUploadModal({
  isOpen,
  defaultTitle,
  defaultDescription,
  hashtags,
  language,
  connectedEmail,
  connectedDisplayName,
  driveEmail,
  hasAccessToken,
  isSigningIn,
  isSigningOut,
  uploadPhase,
  uploadProgress,
  uploadError,
  needsReconsent,
  uploadResult,
  onClose,
  onSignIn,
  onSignOut,
  onConfirmUpload,
}: YouTubeShortsUploadModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [privacyStatus, setPrivacyStatus] =
    useState<YouTubePrivacyStatus>('private');
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleLocal, setScheduleLocal] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTitle(buildDefaultYouTubeShortsTitle(defaultTitle));
    const trimmedDesc = defaultDescription.trim();
    setDescription(
      /#shorts\b/i.test(trimmedDesc)
        ? trimmedDesc
        : trimmedDesc
          ? `${trimmedDesc}\n\n#Shorts`
          : '#Shorts',
    );
    setPrivacyStatus('private');
    setScheduleEnabled(false);
    setScheduleLocal(getDefaultScheduleLocalValue());
  }, [isOpen, defaultTitle, defaultDescription]);

  if (!isOpen) return null;

  const isBusy = uploadPhase === 'rendering' || uploadPhase === 'uploading';
  const isAuthBusy = isSigningIn || isSigningOut;
  const scheduleIso =
    scheduleEnabled && scheduleLocal
      ? new Date(scheduleLocal).toISOString()
      : undefined;
  const isScheduleValid =
    !scheduleEnabled ||
    (Boolean(scheduleIso) && Date.parse(scheduleIso!) > Date.now() + 60_000);
  const isDifferentFromDrive = Boolean(
    connectedEmail &&
      driveEmail &&
      connectedEmail.toLowerCase() !== driveEmail.toLowerCase(),
  );

  const canUploadWithSavedAccount = Boolean(connectedEmail);

  const handleSubmit = async () => {
    if (
      isBusy ||
      isAuthBusy ||
      !canUploadWithSavedAccount ||
      !title.trim() ||
      !isScheduleValid
    ) {
      return;
    }
    await onConfirmUpload({
      title: title.trim(),
      description: description.trim(),
      hashtags,
      privacyStatus: scheduleEnabled ? 'private' : privacyStatus,
      publishAtIso: scheduleIso,
      madeForKids: false,
      language,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="yt-shorts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#221F1C]/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-stone-300 bg-[#FAF7F0] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-600 text-white shrink-0">
              <Youtube className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="yt-shorts-modal-title"
                className="font-display text-lg font-semibold text-stone-950"
              >
                YouTube Shorts&apos;a Yükle
              </h3>
              <p className="text-[11px] text-stone-600">
                Google Drive oturumundan bağımsız olarak istediğin YouTube hesabıyla giriş yapıp yükleyebilirsin.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Independent YouTube Account Card */}
        <div className="mt-4 rounded-xl border border-stone-200 bg-white px-3.5 py-3">
          {connectedEmail ? (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <UserRoundCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                  <p className="text-[11px] font-semibold text-emerald-800">
                    {hasAccessToken
                      ? 'YouTube Hesabı Bağlı'
                      : 'Kayıtlı YouTube Hesabı'}
                  </p>
                  {isDifferentFromDrive && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                      Drive&apos;dan farklı hesap
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs font-medium text-stone-900">
                  {connectedDisplayName
                    ? `${connectedDisplayName} (${connectedEmail})`
                    : connectedEmail}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isBusy || isAuthBusy}
                  onClick={() =>
                    void onSignIn({selectAccount: true, forceConsent: true})
                  }
                  className="rounded-lg border border-stone-300 bg-[#FAF7F0] px-2.5 py-1.5 text-[11px] font-medium text-stone-800 hover:border-stone-400 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
                >
                  {isSigningIn ? 'Açılıyor...' : 'Hesap Değiştir'}
                </button>
                <button
                  type="button"
                  disabled={isBusy || isAuthBusy}
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-800 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                  <span>{isSigningOut ? 'Çıkılıyor...' : 'Çıkış Yap'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-stone-900">
                    YouTube kanalının bağlı olduğu Google hesabını seç
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-stone-500">
                    Bir kez seçtiğin hesap kayıtlı kalır; istediğin zaman &ldquo;Hesap Değiştir&rdquo; ile değiştirebilirsin.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isAuthBusy || isBusy}
                  onClick={() =>
                    void onSignIn({selectAccount: true, forceConsent: false})
                  }
                  className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 shadow-xs hover:bg-stone-50 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  <GoogleLogoSvg />
                  <span>
                    {isSigningIn ? 'Açılıyor...' : "Google ile YouTube'a Bağlan"}
                  </span>
                </button>
              </div>
            </div>
          )}

          <p className="mt-2.5 border-t border-stone-100 pt-2 text-[11px] leading-relaxed text-stone-500">
            İpucu: Farklı bir Gmail ile giriş yaparken &ldquo;Erişim engellendi / Test modu&rdquo; uyarısı görürsen, Google Cloud Console &gt; OAuth consent screen &gt; <strong>Test users</strong> listesine o YouTube mail adresini eklemen yeterlidir.
          </p>
        </div>

        {/* Success View */}
        {uploadPhase === 'done' && uploadResult ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-5 w-5 text-emerald-700 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-emerald-950">
                    Video YouTube Shorts&apos;a yüklendi!
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-900">
                    “{uploadResult.title}” başarıyla{' '}
                    {connectedEmail ? (
                      <>
                        <strong>{connectedEmail}</strong> hesabındaki kanala
                      </>
                    ) : (
                      'kanalına'
                    )}{' '}
                    gönderildi (Durum:{' '}
                    <strong>
                      {uploadResult.privacyStatus === 'public'
                        ? 'Herkese Açık'
                        : uploadResult.privacyStatus === 'unlisted'
                          ? 'Liste Dışı'
                          : 'Gizli'}
                    </strong>
                    ). YouTube&apos;un video işlemesi 1–2 dakika sürebilir.
                  </p>
                </div>
              </div>

              <div className="mt-3.5 flex flex-wrap gap-2">
                <a
                  href={uploadResult.studioEditUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#221F1C] px-3.5 py-2 text-xs font-medium text-[#F5F0E6] hover:bg-[#3D3832]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>YouTube Studio&apos;da Aç</span>
                </a>
                <a
                  href={uploadResult.shortsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50"
                >
                  <Youtube className="h-3.5 w-3.5 text-red-600" />
                  <span>Shorts Bağlantısını Aç</span>
                </a>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Kapat
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Title */}
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="yt-shorts-title"
                  className="text-xs font-semibold text-stone-900"
                >
                  Shorts Başlığı
                </label>
                <span
                  className={`font-mono text-[10px] ${
                    title.length > YOUTUBE_MAX_TITLE_LENGTH
                      ? 'font-semibold text-red-700'
                      : 'text-stone-500'
                  }`}
                >
                  {title.length} / {YOUTUBE_MAX_TITLE_LENGTH}
                </span>
              </div>
              <input
                id="yt-shorts-title"
                type="text"
                maxLength={YOUTUBE_MAX_TITLE_LENGTH}
                disabled={isBusy}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 focus:border-amber-700 focus:outline-none disabled:opacity-60"
              />
            </div>

            {/* Description */}
            <div>
              <label
                htmlFor="yt-shorts-desc"
                className="text-xs font-semibold text-stone-900"
              >
                Açıklama ve Etiketler
              </label>
              <textarea
                id="yt-shorts-desc"
                rows={5}
                disabled={isBusy}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs leading-relaxed text-stone-800 focus:border-amber-700 focus:outline-none disabled:opacity-60"
              />
            </div>

            {/* Privacy & Schedule */}
            <div className="rounded-xl border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-semibold text-stone-900">
                Yayın Görünürlüğü
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    {id: 'private', label: 'Gizli (Önerilen)'},
                    {id: 'unlisted', label: 'Liste Dışı'},
                    {id: 'public', label: 'Herkese Açık'},
                  ] as Array<{id: YouTubePrivacyStatus; label: string}>
                ).map((opt) => {
                  const selected = !scheduleEnabled && privacyStatus === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setScheduleEnabled(false);
                        setPrivacyStatus(opt.id);
                      }}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#221F1C] bg-[#221F1C] text-[#F5F0E6]'
                          : 'border-stone-200 bg-[#FAF7F0] text-stone-700 hover:border-stone-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 border-t border-stone-100 pt-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isBusy}
                    checked={scheduleEnabled}
                    onChange={(e) => setScheduleEnabled(e.target.checked)}
                    className="h-3.5 w-3.5 accent-amber-700"
                  />
                  <CalendarClock className="h-3.5 w-3.5 text-amber-800" />
                  <span>İleri bir tarih ve saatte otomatik yayınla</span>
                </label>

                {scheduleEnabled && (
                  <div className="mt-2">
                    <input
                      type="datetime-local"
                      disabled={isBusy}
                      value={scheduleLocal}
                      onChange={(e) => setScheduleLocal(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-[#FAF7F0] px-3 py-1.5 text-xs text-stone-900 focus:border-amber-700 focus:outline-none"
                    />
                    {!isScheduleValid && (
                      <p className="mt-1 text-[11px] text-red-700">
                        Lütfen şu andan en az 2 dakika ileri bir tarih/saat seçin.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <p className="mt-2.5 text-[11px] leading-relaxed text-stone-500">
                Not: Google Cloud uygulaman YouTube resmi doğrulamasından (API audit) geçene kadar yüklenen videolar güvenlik gereği Gizli olarak açılır; YouTube Studio&apos;dan tek tıkla Herkese Açık yapabilirsin.
              </p>
            </div>

            {/* Live Progress */}
            {isBusy && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5">
                <div className="flex items-center justify-between text-xs font-medium text-amber-950">
                  <span className="inline-flex items-center gap-2">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-800" />
                    <span>
                      {uploadPhase === 'rendering'
                        ? '1/2 · 1080p MP4 video hazırlanıyor...'
                        : "2/2 · YouTube Shorts'a yükleniyor..."}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums">%{uploadProgress}</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-amber-200/70">
                  <div
                    className="h-full rounded-full bg-amber-700 transition-all duration-300"
                    style={{width: `${Math.max(4, Math.min(100, uploadProgress))}%`}}
                  />
                </div>
              </div>
            )}

            {/* Error Banner */}
            {uploadError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                <p className="leading-relaxed">{uploadError}</p>
                {needsReconsent && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isAuthBusy || isBusy}
                      onClick={() =>
                        void onSignIn({
                          selectAccount: !connectedEmail,
                          forceConsent: true,
                        })
                      }
                      className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 cursor-pointer"
                    >
                      YouTube İznini Yenile
                    </button>
                    {connectedEmail && (
                      <button
                        type="button"
                        disabled={isAuthBusy || isBusy}
                        onClick={() =>
                          void onSignIn({
                            selectAccount: true,
                            forceConsent: true,
                          })
                        }
                        className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100 cursor-pointer"
                      >
                        Farklı Hesap Seç
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Explicit Confirmation Footer */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-stone-200 pt-4">
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
              >
                Vazgeç
              </button>
              {canUploadWithSavedAccount ? (
                <button
                  type="button"
                  disabled={
                    isBusy || isAuthBusy || !title.trim() || !isScheduleValid
                  }
                  onClick={() => void handleSubmit()}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {isBusy
                      ? 'Yükleniyor...'
                      : "Onayla ve YouTube Shorts'a Yükle"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy || isAuthBusy}
                  onClick={() =>
                    void onSignIn({selectAccount: true, forceConsent: false})
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  <Youtube className="h-3.5 w-3.5" />
                  <span>
                    {isSigningIn
                      ? 'Google Penceresi Açılıyor...'
                      : 'Önce YouTube Hesabını Bağla'}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
