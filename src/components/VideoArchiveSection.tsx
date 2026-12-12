import {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Cloud,
  CloudUpload,
  Download,
  ExternalLink,
  Film,
  HardDrive,
  Images,
  Loader2,
  LogOut,
  PenLine,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ZAMANSIZ_DRIVE_ROOT_FOLDER,
  ZAMANSIZ_DRIVE_TARGET_FOLDER_ID,
  ZAMANSIZ_DRIVE_TARGET_FOLDER_URL,
} from '../utils/googleDriveUtils';
import {THEME_PALETTES, type ThemeCategory} from '../utils/sketchRenderer';
import {
  formatArchiveVideoSize,
  type ArchivedTopicEntry,
} from '../utils/videoArchiveDb';

export type ArchiveBusyAction =
  | 'edit'
  | 'download'
  | 'carousel'
  | 'preview'
  | 'upload'
  | 'publish'
  | 'delete'
  | null;

type PublishFilter = 'all' | 'pending' | 'published';

const CATEGORY_FILTER_OPTIONS: Array<{id: 'all' | ThemeCategory; label: string}> = [
  {id: 'all', label: 'Tüm Kategoriler'},
  ...(Object.keys(THEME_PALETTES) as ThemeCategory[]).map((id) => ({
    id,
    label: THEME_PALETTES[id].label,
  })),
];

interface VideoArchiveSectionProps {
  entries: ArchivedTopicEntry[];
  busyEntryId: string | null;
  busyAction: ArchiveBusyAction;
  statusNote: string | null;
  previewVideo: {
    entry: ArchivedTopicEntry;
    url: string;
    isRepairing?: boolean;
    errorMsg?: string;
  } | null;
  driveUser: User | null;
  driveConnected: boolean;
  driveArchiveFolderId: string | null;
  isDriveLoggingIn: boolean;
  isDriveSyncing: boolean;
  isUploadingAllToDrive: boolean;
  driveError: string | null;
  onDriveSignIn: () => void;
  onDriveSignOut: () => void;
  onDriveRefresh: () => void;
  onUploadEntryToDrive: (entry: ArchivedTopicEntry) => void;
  onUploadAllLocalToDrive: () => void;
  onClosePreview: () => void;
  onPreviewVideoError?: () => void;
  onPreviewVideo: (entry: ArchivedTopicEntry) => void;
  onEditEntry: (entry: ArchivedTopicEntry) => void;
  onDownloadEntry: (entry: ArchivedTopicEntry) => void;
  onDownloadCarouselEntry: (entry: ArchivedTopicEntry) => void;
  onTogglePublished: (entry: ArchivedTopicEntry) => void;
  onRemoveEntry: (entry: ArchivedTopicEntry) => void;
}

export function VideoArchiveSection({
  entries,
  busyEntryId,
  busyAction,
  statusNote,
  previewVideo,
  driveUser,
  driveConnected,
  driveArchiveFolderId,
  isDriveLoggingIn,
  isDriveSyncing,
  isUploadingAllToDrive,
  driveError,
  onDriveSignIn,
  onDriveSignOut,
  onDriveRefresh,
  onUploadEntryToDrive,
  onUploadAllLocalToDrive,
  onClosePreview,
  onPreviewVideoError,
  onPreviewVideo,
  onEditEntry,
  onDownloadEntry,
  onDownloadCarouselEntry,
  onTogglePublished,
  onRemoveEntry,
}: VideoArchiveSectionProps) {
  const [confirmRemoveEntry, setConfirmRemoveEntry] =
    useState<ArchivedTopicEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ThemeCategory>('all');
  const [publishFilter, setPublishFilter] = useState<PublishFilter>('all');

  useEffect(() => {
    if (
      confirmRemoveEntry &&
      !entries.some((e) => e.id === confirmRemoveEntry.id)
    ) {
      setConfirmRemoveEntry(null);
    }
  }, [entries, confirmRemoveEntry]);

  const hasCloudSession = Boolean(driveUser);
  const notInDriveCount = entries.filter((e) => !e.syncedToDrive).length;
  const cloudSyncedCount = entries.filter((e) => e.syncedToCloud).length;
  const driveSyncedCount = entries.filter((e) => e.syncedToDrive).length;
  const publishedCount = entries.filter((e) => Boolean(e.published)).length;
  const pendingCount = entries.length - publishedCount;
  const isAnyBusy =
    busyEntryId !== null || isDriveSyncing || isUploadingAllToDrive;

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return entries.filter((entry) => {
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
        return false;
      }
      if (publishFilter === 'published' && !entry.published) {
        return false;
      }
      if (publishFilter === 'pending' && entry.published) {
        return false;
      }
      if (q) {
        const haystack = `${entry.videoTitle || ''} ${entry.topic || ''} ${
          THEME_PALETTES[entry.category]?.label || ''
        }`.toLocaleLowerCase('tr-TR');
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [entries, searchQuery, categoryFilter, publishFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'all' ||
    publishFilter !== 'all';

  return (
    <section
      id="arsiv"
      className="scroll-mt-20 border-b border-[#221F1C]/12 bg-[#F5F0E6] py-12"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-medium text-[#B8893A]">
              Kalıcı Bulut Arşivi &amp; Google Drive Yedekleme
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold tracking-tight text-[#221F1C]">
              Arşiv · Videolar ve 4:5 Postlar
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#3D3832]">
              Bir kez giriş yaptığında oturumun otomatik hatırlanır; videoların,
              sahne görsellerin ve 4:5 post serilerin yalnızca{' '}
              <a
                href={ZAMANSIZ_DRIVE_TARGET_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#221F1C] underline decoration-[#B8893A]/60 underline-offset-2 hover:text-[#946C28]"
              >
                {ZAMANSIZ_DRIVE_ROOT_FOLDER}
              </a>{' '}
              klasörü altında her proje için açılan{' '}
              <strong className="font-medium text-[#221F1C]">
                Proje Adı - Tarih
              </strong>{' '}
              alt klasöründe saklanır.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#221F1C]/15 bg-white/90 px-3 py-2 text-xs font-medium text-[#221F1C]">
              <Archive className="h-3.5 w-3.5 text-[#B8893A]" />
              <span className="font-mono tabular-nums">{entries.length}</span>
              <span>kayıt</span>
            </div>
            {entries.length > 0 && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-700/20 bg-emerald-50/80 px-3 py-2 text-xs font-medium text-emerald-900">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                <span className="font-mono tabular-nums">{publishedCount}</span>
                <span>paylaşıldı</span>
              </div>
            )}
          </div>
        </div>

        {/* Cloud Archive + Google Drive Sync Banner */}
        <div className="mt-6 rounded-2xl border border-[#221F1C]/15 bg-white/90 p-5">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5F0E6] text-[#B8893A] shrink-0">
                {hasCloudSession ? (
                  <Cloud className="h-4 w-4 text-emerald-700" />
                ) : (
                  <HardDrive className="h-4 w-4" />
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-[#221F1C]">
                  {hasCloudSession && driveConnected
                    ? 'Kalıcı Bulut Arşivi & Google Drive Aktif'
                    : hasCloudSession
                      ? 'Kalıcı Bulut Arşivi Aktif · Oturumun Hatırlanıyor'
                      : 'Kalıcı Bulut Arşivini ve Google Drive Yedeğini Aç'}
                </p>
                {hasCloudSession && driveUser ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-[#3D3832]">
                    Bağlı hesap:{' '}
                    <span className="font-medium text-[#221F1C]">
                      {driveUser.email || driveUser.displayName}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono text-[11px]">
                      {cloudSyncedCount}
                    </span>{' '}
                    kayıt bulutta
                    {driveSyncedCount > 0 ? (
                      <>
                        ,{' '}
                        <span className="font-mono text-[11px]">
                          {driveSyncedCount}
                        </span>{' '}
                        içerik Drive&apos;da
                      </>
                    ) : null}
                    .{' '}
                    {driveConnected
                      ? "Yeni videolar ve 4:5 post paketleri hem buluta hem Google Drive'a otomatik kaydedilir."
                      : "Yeniden giriş yapmana gerek yok; tüm projelerin otomatik yüklenir. Ham .mp4 ve .zip yedekleri için istersen tek tıkla Drive'ı bağlayabilirsin."}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs leading-relaxed text-[#3D3832]">
                    Google hesabınla bir kez giriş yaptığında oturumun kalıcı
                    olarak hatırlanır; uygulamayı kapatıp açtığında veya başka
                    cihazdan girdiğinde tekrar giriş sormadan tüm arşivin karşına
                    gelir.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!hasCloudSession ? (
                <button
                  type="button"
                  onClick={onDriveSignIn}
                  disabled={isDriveLoggingIn}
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
                    {isDriveLoggingIn ? 'Bağlanıyor...' : 'Sign in with Google'}
                  </span>
                </button>
              ) : (
                <>
                  {!driveConnected && (
                    <button
                      type="button"
                      onClick={onDriveSignIn}
                      disabled={isDriveLoggingIn || isAnyBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#221F1C] px-3 py-2 text-xs font-medium text-[#F5F0E6] hover:bg-[#3D3832] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isDriveLoggingIn ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8893A]" />
                      ) : (
                        <HardDrive className="h-3.5 w-3.5 text-[#B8893A]" />
                      )}
                      <span>
                        {isDriveLoggingIn
                          ? 'Bağlanıyor...'
                          : "Drive'ı Tek Tıkla Bağla"}
                      </span>
                    </button>
                  )}

                  {driveConnected && notInDriveCount > 0 && (
                    <button
                      type="button"
                      onClick={onUploadAllLocalToDrive}
                      disabled={isAnyBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#221F1C] px-3 py-2 text-xs font-medium text-[#F5F0E6] hover:bg-[#3D3832] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isUploadingAllToDrive ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8893A]" />
                      ) : (
                        <CloudUpload className="h-3.5 w-3.5 text-[#B8893A]" />
                      )}
                      <span>
                        {isUploadingAllToDrive
                          ? "Drive'a Yedekleniyor..."
                          : `Drive'a Yedekle (${notInDriveCount})`}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onDriveRefresh}
                    disabled={isAnyBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#221F1C]/20 bg-[#F5F0E6] px-3 py-2 text-xs font-medium text-[#221F1C] hover:border-[#B8893A] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-[#B8893A] ${isDriveSyncing ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {isDriveSyncing ? 'Yenileniyor...' : 'Arşivi Yenile'}
                    </span>
                  </button>

                  <a
                    href={`https://drive.google.com/drive/folders/${driveArchiveFolderId || ZAMANSIZ_DRIVE_TARGET_FOLDER_ID}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#221F1C]/20 bg-white px-3 py-2 text-xs font-medium text-[#221F1C] hover:border-[#B8893A] transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#B8893A]" />
                    <span>Drive Klasörü</span>
                  </a>

                  <button
                    type="button"
                    onClick={onDriveSignOut}
                    disabled={isAnyBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#221F1C]/15 bg-white px-3 py-2 text-xs font-medium text-[#3D3832] hover:bg-[#F5F0E6] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Çıkış</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {driveError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{driveError}</span>
            </div>
          )}
        </div>

        {/* Search, Category Filter & Publish Status Bar */}
        {entries.length > 0 && (
          <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-[#221F1C]/12 bg-white/75 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#3D3832]/65" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Arşivde başlık veya konu ara..."
                  aria-label="Arşivde başlık veya konu ara"
                  className="w-full rounded-lg border border-[#221F1C]/15 bg-white py-2 pr-8 pl-9 text-xs text-[#221F1C] placeholder:text-[#3D3832]/55 focus:border-[#B8893A] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Aramayı temizle"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#3D3832]/65 hover:text-[#221F1C] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="inline-flex items-center gap-1 rounded-lg border border-[#221F1C]/12 bg-[#F5F0E6] p-1 self-start sm:self-auto">
                {(
                  [
                    {id: 'all', label: `Tümü (${entries.length})`},
                    {id: 'pending', label: `Bekliyor (${pendingCount})`},
                    {id: 'published', label: `Paylaşıldı (${publishedCount})`},
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPublishFilter(item.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      publishFilter === item.id
                        ? 'bg-[#221F1C] text-[#F5F0E6]'
                        : 'text-[#3D3832] hover:text-[#221F1C]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORY_FILTER_OPTIONS.map((opt) => {
                  const isActive = categoryFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCategoryFilter(opt.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[#B8893A] bg-[#B8893A]/15 text-[#221F1C]'
                          : 'border-[#221F1C]/12 bg-white text-[#3D3832] hover:border-[#B8893A]/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('all');
                    setPublishFilter('all');
                  }}
                  className="text-[11px] font-medium text-[#B8893A] hover:underline cursor-pointer"
                >
                  Filtreleri Temizle ({filteredEntries.length} sonuç)
                </button>
              )}
            </div>
          </div>
        )}

        {statusNote && (
          <div className="mt-4 rounded-xl border border-[#B8893A]/40 bg-[#B8893A]/10 px-4 py-3 text-xs leading-relaxed text-[#221F1C]">
            {statusNote}
          </div>
        )}

        {entries.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#221F1C]/20 bg-white/60 p-8 text-center">
            <Film className="mx-auto h-7 w-7 text-[#B8893A]" />
            <p className="mt-2.5 text-sm font-medium text-[#221F1C]">
              {isDriveSyncing
                ? 'Bulut arşivi yükleniyor...'
                : 'Henüz arşive alınmış bir video veya post bulunmuyor'}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#3D3832]">
              Bir videoyu{' '}
              <span className="font-semibold text-[#221F1C]">.mp4</span>{' '}
              olarak dışa aktardığınızda veya 4:5 kaydırmalı postu arşive
              kaydettiğinizde burada listelenir
              {hasCloudSession
                ? ' ve kalıcı bulut arşivine otomatik kaydedilir.'
                : '; Google hesabınla bağlanırsan tüm cihazlarda kalıcı olarak saklanır.'}
            </p>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#221F1C]/20 bg-white/60 p-8 text-center">
            <Search className="mx-auto h-6 w-6 text-[#B8893A]" />
            <p className="mt-2 text-sm font-medium text-[#221F1C]">
              Arama ve filtrelere uygun kayıt bulunamadı
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('all');
                setPublishFilter('all');
              }}
              className="mt-3 rounded-lg border border-[#221F1C]/20 bg-white px-3.5 py-1.5 text-xs font-medium text-[#221F1C] hover:border-[#B8893A] cursor-pointer"
            >
              Tüm Kayıtları Göster
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredEntries.map((entry) => {
              const pal =
                THEME_PALETTES[entry.category] ?? THEME_PALETTES.hayat_dersi;
              const dateLabel = new Date(entry.exportedAt).toLocaleDateString(
                'tr-TR',
                {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                },
              );
              const sizeLabel = formatArchiveVideoSize(entry.videoSizeBytes);
              const isBusy = busyEntryId === entry.id;
              const displayTitle = entry.videoTitle || entry.topic;
              const canWatch =
                Boolean(entry.hasVideoBlob) || Boolean(entry.driveVideoFileId);
              const hasCarousel =
                Boolean(entry.hasCarouselZip) ||
                Boolean(entry.driveCarouselZipFileId);

              return (
                <article
                  key={entry.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                    entry.published
                      ? 'border-emerald-700/25 bg-white/90 hover:border-emerald-700/50'
                      : 'border-[#221F1C]/15 bg-white/85 hover:border-[#B8893A]/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#3D3832]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#221F1C]">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{backgroundColor: pal.accentHex}}
                          />
                          {pal.label}
                        </span>
                        {hasCarousel && (
                          <span className="inline-flex items-center gap-1 rounded border border-[#B8893A]/35 bg-[#FAF7F0] px-1.5 py-0.5 text-[10px] font-medium text-[#946C28]">
                            <Images className="h-2.5 w-2.5" />
                            <span>
                              4:5 Post
                              {entry.carouselSlideCount
                                ? ` · ${entry.carouselSlideCount} slayt`
                                : ''}
                            </span>
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] shrink-0">
                        {dateLabel}
                        {sizeLabel ? ` · ${sizeLabel}` : ''}
                      </span>
                    </div>

                    <div className="mt-2 flex items-start justify-between gap-3">
                      <h3 className="font-display text-lg font-semibold leading-snug text-[#221F1C]">
                        {displayTitle}
                      </h3>

                      <button
                        type="button"
                        onClick={() => onTogglePublished(entry)}
                        disabled={busyEntryId !== null}
                        title={
                          entry.published
                            ? 'Paylaşıldı işaretini kaldır'
                            : 'Instagram’da paylaşıldı olarak işaretle'
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                          entry.published
                            ? 'border-emerald-700/30 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-[#221F1C]/15 bg-[#F5F0E6] text-[#3D3832] hover:border-[#B8893A] hover:text-[#221F1C]'
                        }`}
                      >
                        {isBusy && busyAction === 'publish' ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : entry.published ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                        ) : (
                          <Clock className="h-3 w-3 text-[#B8893A]" />
                        )}
                        <span>{entry.published ? 'Paylaşıldı' : 'Bekliyor'}</span>
                      </button>
                    </div>

                    {entry.videoTitle &&
                      entry.topic &&
                      entry.videoTitle.trim() !== entry.topic.trim() && (
                        <p className="mt-0.5 truncate text-xs text-[#3D3832]">
                          Konu: {entry.topic}
                        </p>
                      )}

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      {entry.syncedToCloud || entry.syncedToDrive ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                          <span>
                            {entry.syncedToCloud && entry.syncedToDrive
                              ? "Bulut arşivinde ve Google Drive'da kayıtlı"
                              : entry.syncedToCloud
                                ? 'Bulut arşivinde kalıcı olarak kayıtlı'
                                : "Google Drive'da kalıcı olarak kayıtlı"}
                          </span>
                        </span>
                      ) : (
                        <span className="text-[#3D3832]/85">
                          {entry.hasVideoBlob
                            ? 'Sadece bu tarayıcıda kayıtlı · bulut yedeği yok'
                            : hasCarousel
                              ? '4:5 Post paketi bu tarayıcıda kayıtlı'
                              : entry.hasSnapshot
                                ? 'Sahne kurgusu bu tarayıcıda kayıtlı'
                                : 'Konu kaydı · düzenleyip yeniden dışa aktarabilirsiniz'}
                        </span>
                      )}

                      {entry.syncedToDrive &&
                        (entry.driveVideoWebViewLink ||
                          entry.driveCarouselZipWebViewLink) && (
                          <a
                            href={
                              entry.driveVideoWebViewLink ||
                              entry.driveCarouselZipWebViewLink
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#B8893A] hover:underline"
                          >
                            <span>Drive&apos;da Aç</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#221F1C]/10 pt-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {canWatch && (
                        <button
                          type="button"
                          onClick={() => onPreviewVideo(entry)}
                          disabled={busyEntryId !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#221F1C]/20 bg-[#F5F0E6] px-3 py-1.5 text-xs font-medium text-[#221F1C] hover:border-[#B8893A] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {isBusy && busyAction === 'preview' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8893A]" />
                          ) : (
                            <Play className="h-3.5 w-3.5 text-[#B8893A]" />
                          )}
                          <span>İzle</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onEditEntry(entry)}
                        disabled={busyEntryId !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#221F1C] px-3 py-1.5 text-xs font-medium text-[#F5F0E6] hover:bg-[#3D3832] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {isBusy && busyAction === 'edit' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8893A]" />
                        ) : (
                          <PenLine className="h-3.5 w-3.5 text-[#B8893A]" />
                        )}
                        <span>Düzenle</span>
                      </button>

                      {(canWatch || entry.hasSnapshot) && (
                        <button
                          type="button"
                          onClick={() => onDownloadEntry(entry)}
                          disabled={busyEntryId !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#221F1C]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#221F1C] hover:border-[#B8893A] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {isBusy && busyAction === 'download' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8893A]" />
                          ) : (
                            <Download className="h-3.5 w-3.5 text-[#B8893A]" />
                          )}
                          <span>MP4 İndir</span>
                        </button>
                      )}

                      {hasCarousel && (
                        <button
                          type="button"
                          onClick={() => onDownloadCarouselEntry(entry)}
                          disabled={busyEntryId !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#B8893A]/45 bg-[#FAF7F0] px-3 py-1.5 text-xs font-medium text-[#221F1C] hover:border-[#B8893A] hover:bg-[#B8893A]/15 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {isBusy && busyAction === 'carousel' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8893A]" />
                          ) : (
                            <Images className="h-3.5 w-3.5 text-[#B8893A]" />
                          )}
                          <span>Post (.zip)</span>
                        </button>
                      )}

                      {!entry.syncedToDrive && (
                        <button
                          type="button"
                          onClick={() => onUploadEntryToDrive(entry)}
                          disabled={busyEntryId !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#B8893A]/50 bg-[#B8893A]/10 px-3 py-1.5 text-xs font-medium text-[#221F1C] hover:bg-[#B8893A]/20 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {isBusy && busyAction === 'upload' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8893A]" />
                          ) : (
                            <CloudUpload className="h-3.5 w-3.5 text-[#B8893A]" />
                          )}
                          <span>Drive&apos;a Yedekle</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setConfirmRemoveEntry(entry)}
                      disabled={busyEntryId !== null}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#221F1C]/15 bg-white px-2.5 py-1.5 text-xs font-medium text-[#3D3832] hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isBusy && busyAction === 'delete' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Sil</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit Confirmation Dialog before Removing / Deleting from Cloud & Google Drive */}
      {confirmRemoveEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Arşivden silme onayı"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/75 p-4"
          onClick={() => setConfirmRemoveEntry(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#221F1C]/15 bg-[#F5F0E6] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-100 text-red-700 shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-[#221F1C]">
                  Videoyu arşivden silmek istediğine emin misin?
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#3D3832]">
                  <strong className="text-[#221F1C]">
                    {confirmRemoveEntry.videoTitle || confirmRemoveEntry.topic}
                  </strong>{' '}
                  {confirmRemoveEntry.syncedToDrive
                    ? `hem bulut arşivinden hem de Google Drive "${ZAMANSIZ_DRIVE_ROOT_FOLDER}" klasöründeki proje yedeğinden kalıcı olarak silinecek. Bu işlem geri alınamaz.`
                    : confirmRemoveEntry.syncedToCloud
                      ? 'bulut arşivinden ve bu cihazdaki listeden kalıcı olarak silinecek. Bu işlem geri alınamaz.'
                      : 'bu cihazdaki arşiv listesinden ve yerel önbellekten kalıcı olarak kaldırılacak.'}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemoveEntry(null)}
                className="rounded-lg border border-[#221F1C]/20 bg-white px-4 py-2 text-xs font-medium text-[#3D3832] hover:bg-[#EFE7DA] transition-colors cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmRemoveEntry;
                  setConfirmRemoveEntry(null);
                  onRemoveEntry(target);
                }}
                className="rounded-lg bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 transition-colors cursor-pointer"
              >
                {confirmRemoveEntry.syncedToDrive
                  ? "Evet, Drive'dan da Sil"
                  : 'Evet, Kalıcı Olarak Sil'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Video Player Modal for Archived Videos */}
      {previewVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${previewVideo.entry.videoTitle || previewVideo.entry.topic} video önizleme`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/85 p-4"
          onClick={onClosePreview}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-stone-700 bg-stone-900 p-4 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3">
              <p className="truncate text-sm font-semibold">
                {previewVideo.entry.videoTitle || previewVideo.entry.topic}
              </p>
              <button
                type="button"
                onClick={onClosePreview}
                aria-label="Kapat"
                className="rounded-lg p-1 text-stone-300 hover:bg-stone-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {previewVideo.isRepairing ? (
              <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-xl bg-black/90 px-4 text-center">
                <Loader2 className="h-7 w-7 animate-spin text-[#D4AA5A]" />
                <p className="text-xs text-stone-200">
                  Video cihaz oynatıcısına uyumlu MP4 akışına hazırlanıyor...
                </p>
              </div>
            ) : previewVideo.errorMsg ? (
              <div className="flex h-56 flex-col items-center justify-center gap-2 rounded-xl bg-black/90 px-4 text-center">
                <AlertTriangle className="h-6 w-6 text-amber-400" />
                <p className="text-xs text-stone-200">{previewVideo.errorMsg}</p>
                <p className="text-[11px] text-stone-400">
                  Aşağıdan &ldquo;İndir (.mp4)&rdquo; ile cihazına kaydederek doğrudan izleyebilirsin.
                </p>
              </div>
            ) : (
              <video
                key={previewVideo.url}
                src={previewVideo.url}
                controls
                playsInline
                preload="metadata"
                onError={onPreviewVideoError}
                className="mx-auto max-h-[70vh] w-full rounded-xl bg-black"
              />
            )}
            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onClosePreview();
                  onEditEntry(previewVideo.entry);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-600 px-3 py-1.5 text-xs font-medium text-stone-100 hover:bg-stone-800 cursor-pointer"
              >
                <PenLine className="h-3.5 w-3.5 text-amber-400" />
                <span>Stüdyoda Düzenle</span>
              </button>
              <button
                type="button"
                onClick={() => onDownloadEntry(previewVideo.entry)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B8893A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#9E732C] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>İndir (.mp4)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
