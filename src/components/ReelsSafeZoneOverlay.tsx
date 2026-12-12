import {Bookmark, Heart, MessageCircle, Repeat2, Send, SlidersHorizontal, Plus} from 'lucide-react';

interface ReelsSafeZoneOverlayProps {
  visible: boolean;
  brandHandle?: string;
  captionPreview?: string;
}

/**
 * Translucent Instagram Reels UI guide shown only inside the studio preview
 * (never drawn onto the exported MP4 canvas) so creators can verify that
 * titles, captions, character framing, and @zamansiz.i never collide with
 * Instagram's top chrome, right action buttons, or bottom profile/progress bar.
 */
export function ReelsSafeZoneOverlay({
  visible,
  brandHandle = 'zamansiz.i',
  captionPreview = 'Aynı Çatı Altında Yabancı Olmak...',
}: ReelsSafeZoneOverlayProps) {
  if (!visible) return null;

  const cleanHandle = brandHandle.replace(/^@+/, '');

  return (
    <div
      data-testid="reels-safe-zone-overlay"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 select-none overflow-hidden"
    >
      {/* Top Instagram Reels Chrome Danger Zone (0% - 13.5%) */}
      <div className="absolute inset-x-0 top-0 h-[13.5%] border-b border-dashed border-amber-400/80 bg-black/28 px-3 pt-2 text-white">
        <div className="flex items-center justify-between text-[8px] font-medium opacity-80">
          <span>12:01</span>
          <span className="rounded bg-black/45 px-1.5 py-0.5 font-mono text-[7px] tracking-wide text-amber-300">
            REELS REHBERİ · VİDEOYA DAHİL DEĞİL
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-white/90">
          <Plus className="h-3.5 w-3.5 opacity-85" />
          <div className="flex items-center gap-2.5 text-[10px] font-semibold tracking-tight drop-shadow">
            <span>For you</span>
            <span className="opacity-65">Friends</span>
          </div>
          <SlidersHorizontal className="h-3 w-3 opacity-85" />
        </div>
      </div>

      {/* Right Action Rail Danger Zone (~52% - 82%) */}
      <div className="absolute right-1.5 bottom-[18%] flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-amber-400/50 bg-black/20 px-1.5 py-2 text-white/90">
        <div className="flex flex-col items-center">
          <Heart className="h-3.5 w-3.5" />
          <span className="mt-0.5 text-[7px]">1,2B</span>
        </div>
        <div className="flex flex-col items-center">
          <MessageCircle className="h-3.5 w-3.5" />
          <span className="mt-0.5 text-[7px]">84</span>
        </div>
        <Repeat2 className="h-3.5 w-3.5" />
        <Send className="h-3.5 w-3.5" />
        <Bookmark className="h-3.5 w-3.5" />
      </div>

      {/* Bottom Profile + Caption + Progress Bar Danger Zone (83.5% - 100%) */}
      <div className="absolute inset-x-0 bottom-0 h-[16.5%] border-t border-dashed border-amber-400/80 bg-gradient-to-t from-black/55 via-black/35 to-black/20 px-3 pt-2 pb-2 text-white">
        <div className="flex items-center gap-2">
          <div className="flex h-5 w-5 items-center justify-center rounded-full border border-amber-400 bg-[#F5F0E6] text-[8px] font-bold text-[#221F1C]">
            Z
          </div>
          <span className="text-[9px] font-semibold drop-shadow">
            {cleanHandle}
          </span>
        </div>
        <p className="mt-1 truncate pr-8 text-[8px] text-white/85 drop-shadow">
          {captionPreview}
        </p>
        <div className="mt-2 h-[2px] w-full rounded-full bg-white/35">
          <div className="h-full w-2/5 rounded-full bg-white" />
        </div>
      </div>
    </div>
  );
}
