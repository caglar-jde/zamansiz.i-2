import {Sliders, Timer} from 'lucide-react';

export type MusicMixPresetId = 'quiet' | 'balanced' | 'prominent';
export type ScenePausePresetValue = 0.25 | 0.55 | 0.95;

export const MUSIC_MIX_PRESETS: Array<{
  id: MusicMixPresetId;
  label: string;
  volume: number;
  hint: string;
}> = [
  {id: 'quiet', label: 'Kısık', volume: 0.08, hint: 'Ses önde'},
  {id: 'balanced', label: 'Dengeli', volume: 0.13, hint: 'Önerilen'},
  {id: 'prominent', label: 'Belirgin', volume: 0.22, hint: 'Atmosferik'},
];

export const SCENE_PAUSE_PRESETS: Array<{
  value: ScenePausePresetValue;
  label: string;
  desc: string;
}> = [
  {value: 0.25, label: 'Akıcı', desc: '0.25 sn'},
  {value: 0.55, label: 'Dengeli', desc: '0.55 sn'},
  {value: 0.95, label: 'Derin', desc: '0.95 sn'},
];

export function resolveMusicMixPreset(musicVolume: number): MusicMixPresetId | null {
  for (const preset of MUSIC_MIX_PRESETS) {
    if (Math.abs(musicVolume - preset.volume) <= 0.015) {
      return preset.id;
    }
  }
  return null;
}

interface AudioMixControlsProps {
  musicEnabled: boolean;
  musicVolume: number;
  scenePauseSec: number;
  onChangeMusicVolume: (volume: number) => void;
  onChangeScenePauseSec: (pauseSec: number) => void;
}

/**
 * Compact audio mix balance and inter-scene breathing pause controls
 * shared between live preview playback and Full HD MP4 export.
 */
export function AudioMixControls({
  musicEnabled,
  musicVolume,
  scenePauseSec,
  onChangeMusicVolume,
  onChangeScenePauseSec,
}: AudioMixControlsProps) {
  const activeMixPreset = resolveMusicMixPreset(musicVolume);

  return (
    <div
      data-testid="audio-mix-controls"
      className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-white/80 p-3.5 sm:grid-cols-2"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900">
            <Sliders className="h-3.5 w-3.5 text-[#B8893A]" />
            <span>Müzik Seviyesi</span>
          </span>
          <span className="font-mono text-[11px] text-stone-500 tabular-nums">
            {musicEnabled ? `%${Math.round(musicVolume * 100)}` : 'Kapalı'}
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {MUSIC_MIX_PRESETS.map((preset) => {
            const isSelected = musicEnabled && activeMixPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={!musicEnabled}
                onClick={() => onChangeMusicVolume(preset.volume)}
                className={`rounded-lg border px-2 py-1.5 text-center transition-colors cursor-pointer disabled:opacity-45 ${
                  isSelected
                    ? 'border-[#B8893A] bg-[#B8893A]/12 text-[#221F1C] font-semibold'
                    : 'border-stone-200 bg-[#FAF7F0] text-stone-700 hover:border-[#B8893A]/60'
                }`}
              >
                <span className="block text-[11px] leading-tight">
                  {preset.label}
                </span>
                <span className="block text-[9px] text-stone-500">
                  {preset.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900">
            <Timer className="h-3.5 w-3.5 text-[#B8893A]" />
            <span>Sahne Nefes Payı</span>
          </span>
          <span className="font-mono text-[11px] text-stone-500 tabular-nums">
            {scenePauseSec.toFixed(2)} sn
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {SCENE_PAUSE_PRESETS.map((preset) => {
            const isSelected = Math.abs(scenePauseSec - preset.value) < 0.05;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => onChangeScenePauseSec(preset.value)}
                className={`rounded-lg border px-2 py-1.5 text-center transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#B8893A] bg-[#B8893A]/12 text-[#221F1C] font-semibold'
                    : 'border-stone-200 bg-[#FAF7F0] text-stone-700 hover:border-[#B8893A]/60'
                }`}
              >
                <span className="block text-[11px] leading-tight">
                  {preset.label}
                </span>
                <span className="block font-mono text-[9px] text-stone-500">
                  {preset.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
