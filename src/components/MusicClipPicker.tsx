import {useEffect, useRef, useState} from 'react';
import {Pause, Play, RotateCcw, Sparkles} from 'lucide-react';

export interface MusicTrackAnalysis {
  durationSec: number;
  peakSec: number;
  waveform: number[];
}

interface MusicClipPickerProps {
  trackLabel: string;
  analysis: MusicTrackAnalysis | null;
  isLoading: boolean;
  error: string | null;
  clipSec: number;
  /** Start currently used for playback and export */
  startSec: number;
  /** App's suggestion: the strongest section of the song */
  suggestedSec: number;
  isPreviewPlaying: boolean;
  onChangeStart: (sec: number) => void;
  onResetToSuggested: () => void;
  onTogglePreview: () => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Instagram-style music section picker: shows the whole song's waveform with the
 * suggested 75 s window highlighted; drag the window (or use the slider) to pick another part.
 */
export function MusicClipPicker({
  trackLabel,
  analysis,
  isLoading,
  error,
  clipSec,
  startSec,
  suggestedSec,
  isPreviewPlaying,
  onChangeStart,
  onResetToSuggested,
  onTogglePreview,
}: MusicClipPickerProps) {
  // Local draft while dragging; committed (new clip requested) after the hand stops
  const [draftSec, setDraftSec] = useState(startSec);
  const commitTimerRef = useRef<number | null>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    setDraftSec(startSec);
  }, [startSec]);

  useEffect(
    () => () => {
      if (commitTimerRef.current !== null) window.clearTimeout(commitTimerRef.current);
    },
    [],
  );

  if (isLoading || (!analysis && !error)) {
    return (
      <div className="mt-2.5 rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-[11px] text-stone-500">
        <span className="font-semibold text-stone-800">Müzik Kesiti:</span> "{trackLabel}" analiz ediliyor,
        en vurucu {clipSec} saniye bulunuyor...
        <div className="mt-2 h-10 animate-pulse rounded bg-stone-100" />
      </div>
    );
  }
  if (error || !analysis) {
    return (
      <p className="mt-2.5 rounded-lg border border-amber-700/30 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
        Müzik kesiti analiz edilemedi ({error}). Parça yine de en vurucu yerinden {clipSec} saniye olarak kullanılır.
      </p>
    );
  }

  const duration = Math.max(analysis.durationSec, 1);
  const latestStart = Math.max(0, duration - clipSec);
  const windowSec = Math.min(clipSec, duration);
  const clamp = (sec: number) => Math.max(0, Math.min(Math.round(sec * 2) / 2, latestStart));
  const isSuggested = Math.abs(startSec - suggestedSec) < 0.5;

  const scheduleCommit = (sec: number) => {
    setDraftSec(sec);
    if (commitTimerRef.current !== null) window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current = window.setTimeout(() => {
      commitTimerRef.current = null;
      if (Math.abs(sec - startSec) >= 0.5) onChangeStart(sec);
    }, 450);
  };

  const secAtPointer = (clientX: number) => {
    const rect = waveRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return draftSec;
    const ratio = (clientX - rect.left) / rect.width;
    // The pointer holds the middle of the window
    return clamp(ratio * duration - windowSec / 2);
  };

  const leftPct = (draftSec / duration) * 100;
  const widthPct = (windowSec / duration) * 100;
  const bars = analysis.waveform.length;

  return (
    <div
      data-testid="music-clip-picker"
      className="mt-2.5 rounded-lg border border-amber-700/30 bg-white px-3 py-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] text-stone-800">
            <span className="font-semibold">Müzik Kesiti · {clipSec} sn:</span>{' '}
            <span className="font-mono">
              {formatTime(draftSec)}–{formatTime(draftSec + windowSec)}
            </span>{' '}
            <span className="text-stone-400">/ {formatTime(duration)}</span>
          </p>
          <p className="mt-0.5 text-[10px] text-stone-500">
            {isSuggested ? (
              <span className="inline-flex items-center gap-1 text-amber-900">
                <Sparkles className="h-3 w-3" /> Önerilen: şarkının en vurucu bölümü
              </span>
            ) : (
              <>Kendi seçtiğin kısım · önerilen {formatTime(suggestedSec)}'den başlıyordu</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {!isSuggested && (
            <button
              type="button"
              onClick={onResetToSuggested}
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 hover:border-amber-700 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Önerilene Dön
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePreview}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
              isPreviewPlaying
                ? 'border-stone-900 bg-stone-900 text-white'
                : 'border-stone-300 bg-[#FAF7F0] text-stone-800 hover:border-amber-700'
            }`}
          >
            {isPreviewPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {isPreviewPlaying ? 'Durdur' : 'Bu Kısmı Dinle'}
          </button>
        </div>
      </div>

      <div
        ref={waveRef}
        role="presentation"
        className="relative mt-2 h-12 cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          scheduleCommit(secAtPointer(e.clientX));
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) scheduleCommit(secAtPointer(e.clientX));
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        <div className="absolute inset-0 flex items-center gap-px">
          {analysis.waveform.map((v, i) => {
            const barSec = ((i + 0.5) / bars) * duration;
            const inside = barSec >= draftSec && barSec <= draftSec + windowSec;
            return (
              <span
                key={i}
                className={`flex-1 rounded-sm ${inside ? 'bg-amber-700' : 'bg-stone-300'}`}
                style={{height: `${Math.max(8, v * 100)}%`}}
              />
            );
          })}
        </div>
        <div
          className="pointer-events-none absolute inset-y-0 rounded-md border-2 border-amber-700 bg-amber-500/10"
          style={{left: `${leftPct}%`, width: `${widthPct}%`}}
        />
        <div
          className="pointer-events-none absolute -bottom-1 h-2 w-0.5 bg-amber-900"
          title="Önerilen başlangıç"
          style={{left: `${(suggestedSec / duration) * 100}%`}}
        />
      </div>

      <input
        type="range"
        min={0}
        max={latestStart}
        step={0.5}
        value={draftSec}
        disabled={latestStart <= 0}
        onChange={(e) => scheduleCommit(clamp(Number(e.target.value)))}
        aria-label="Müzik kesitinin başlangıcı"
        className="mt-2 w-full accent-amber-700"
      />
    </div>
  );
}
