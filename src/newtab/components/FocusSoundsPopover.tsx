import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AudioLines,
  Music,
  Pause,
  Play,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getActiveTrackCount,
  PROCEDURAL_SOUNDS,
  SOUND_PRESETS,
} from '../../shared/sounds';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

interface FocusSoundsPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FocusSoundsPopover({ isOpen, onClose }: FocusSoundsPopoverProps) {
  const soundMixer = useAppStore((s) => s.soundMixer);
  const customSounds = useAppStore((s) => s.customSounds);
  const soundTogglePlay = useAppStore((s) => s.soundTogglePlay);
  const soundSetMasterVolume = useAppStore((s) => s.soundSetMasterVolume);
  const soundToggleMute = useAppStore((s) => s.soundToggleMute);
  const soundToggleTrack = useAppStore((s) => s.soundToggleTrack);
  const soundSetTrackVolume = useAppStore((s) => s.soundSetTrackVolume);
  const soundApplyPreset = useAppStore((s) => s.soundApplyPreset);
  const uploadCustomSound = useAppStore((s) => s.uploadCustomSound);
  const deleteCustomSound = useAppStore((s) => s.deleteCustomSound);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (panelRef.current?.contains(target)) return;
      if (target?.closest('[data-sounds-trigger="true"]')) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeCount = getActiveTrackCount(soundMixer);

  const handleUploadFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploading(true);
    setUploadStatus(null);
    try {
      const res = await uploadCustomSound(file);
      if (res.ok) {
        setUploadStatus({ kind: 'ok', text: `Saved "${file.name}" to local IndexedDB.` });
      } else {
        setUploadStatus({ kind: 'err', text: res.error || 'Could not import audio loop.' });
      }
    } finally {
      setIsUploading(false);
    }
  };

  return createPortal(
    <div ref={panelRef} className="fixed right-4 bottom-14 z-40 xl:right-5">
      <GlassSurface
        variant="panel"
        className="animate-glass-in flex max-h-[calc(100vh-84px)] w-[336px] max-w-[calc(100vw-32px)] flex-col p-4 xl:w-[372px]"
      >
        {/* Header */}
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">Focus Sounds</h2>
            <p className="text-[11px] text-white/66">
              {soundMixer.isPlaying
                ? soundMixer.muted
                  ? 'Playing · Muted'
                  : activeCount === 0
                    ? 'Playing · No layers enabled'
                    : `Playing · ${activeCount} ${activeCount === 1 ? 'layer' : 'layers'}`
                : 'Offline Web Audio · 0 KB synth'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Focus Sounds"
            title="Close"
            className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Master Transport & Volume */}
        <div className="mb-3 flex shrink-0 items-center gap-2.5 rounded-2xl bg-black/20 px-3 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
          <button
            type="button"
            onClick={() => void soundTogglePlay()}
            aria-label={soundMixer.isPlaying ? 'Pause focus sounds' : 'Play focus sounds'}
            className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/22 px-3.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38)] transition hover:bg-white/30 active:scale-[0.98]"
          >
            {soundMixer.isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Stop
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Play
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void soundToggleMute()}
            aria-label={soundMixer.muted ? 'Unmute master volume' : 'Mute master volume'}
            title={soundMixer.muted ? 'Unmute' : 'Mute'}
            className={`glass-icon-btn flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full ${
              soundMixer.muted ? 'bg-amber-400/25 text-amber-100' : 'text-white/90'
            }`}
          >
            {soundMixer.muted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round((soundMixer.muted ? 0 : soundMixer.masterVolume) * 100)}
              onChange={(e) => void soundSetMasterVolume(Number(e.target.value) / 100)}
              aria-label="Master volume"
              className="glass-slider w-full"
            />
            <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-white/75">
              {Math.round((soundMixer.muted ? 0 : soundMixer.masterVolume) * 100)}%
            </span>
          </div>
        </div>

        {/* Quick Mix Presets */}
        <div className="mb-3 flex shrink-0 flex-wrap gap-1.5">
          {SOUND_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => void soundApplyPreset(preset)}
              className="cursor-pointer rounded-full bg-white/[0.09] px-2.5 py-1 text-[11px] font-medium text-white/85 transition hover:bg-white/18 hover:text-white active:scale-[0.97]"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Scrollable Track Mixer */}
        <div className="glass-scroll min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/62">
            Procedural Soundscapes
          </div>
          <ul>
            {PROCEDURAL_SOUNDS.map((track) => {
              const enabled = Boolean(soundMixer.activeTracks[track.id]);
              const vol = soundMixer.trackVolumes[track.id] ?? track.defaultVolume;
              const pct = Math.round(vol * 100);

              return (
                <li
                  key={track.id}
                  className={`glass-list-row flex flex-col gap-1.5 rounded-xl px-2.5 py-2 ${
                    enabled ? 'glass-list-row--active' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void soundToggleTrack(track.id)}
                      aria-pressed={enabled}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition ${
                          enabled
                            ? 'bg-[var(--pm-accent)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]'
                            : 'bg-white/12 text-white/55'
                        }`}
                      >
                        <AudioLines className="h-3 w-3" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-white/95">
                          {track.label}
                        </div>
                        <div className="truncate text-[10px] text-white/58">{track.subtitle}</div>
                      </div>
                    </button>
                    <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-white/70">
                      {enabled ? `${pct}%` : 'Off'}
                    </span>
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={pct}
                    onChange={(e) =>
                      void soundSetTrackVolume(track.id, Number(e.target.value) / 100)
                    }
                    aria-label={`${track.label} volume`}
                    className={`glass-slider w-full transition-opacity ${
                      enabled ? 'opacity-100' : 'opacity-45 hover:opacity-80'
                    }`}
                  />
                </li>
              );
            })}
          </ul>

          {/* Custom IndexedDB Loops */}
          <div className="mt-3.5 border-t border-white/[0.08] pt-3">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/62">
                  Custom Loops ({customSounds.length})
                </div>
                <div className="text-[10px] text-white/50">Stored locally in IndexedDB</div>
              </div>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => uploadRef.current?.click()}
                className="glass-icon-btn flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-white/92 disabled:opacity-60"
              >
                <Upload className="h-3 w-3" />
                {isUploading ? 'Decoding...' : 'Add .mp3 / .ogg'}
              </button>
              <input
                ref={uploadRef}
                type="file"
                accept="audio/mpeg,audio/ogg,audio/wav,audio/mp4,.mp3,.ogg,.wav,.m4a"
                onChange={(e) => void handleUploadFile(e)}
                className="hidden"
              />
            </div>

            {uploadStatus && (
              <div
                role="status"
                className={`mb-2 rounded-xl px-2.5 py-1.5 text-[11px] ${
                  uploadStatus.kind === 'ok'
                    ? 'bg-emerald-500/20 text-emerald-100'
                    : 'bg-red-500/20 text-red-100'
                }`}
              >
                {uploadStatus.text}
              </div>
            )}

            {customSounds.length === 0 ? (
              <p className="rounded-xl bg-black/15 px-3 py-2.5 text-center text-[11px] text-white/58">
                Import your own seamless .mp3 or .ogg loops to mix alongside procedural sounds.
              </p>
            ) : (
              <ul>
                {customSounds.map((item) => {
                  const enabled = Boolean(soundMixer.activeTracks[item.id]);
                  const vol = soundMixer.trackVolumes[item.id] ?? 0.55;
                  const pct = Math.round(vol * 100);

                  return (
                    <li
                      key={item.id}
                      className={`glass-list-row flex flex-col gap-1.5 rounded-xl px-2.5 py-2 ${
                        enabled ? 'glass-list-row--active' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void soundToggleTrack(item.id)}
                          aria-pressed={enabled}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition ${
                              enabled
                                ? 'bg-[var(--pm-accent)] text-white'
                                : 'bg-white/12 text-white/55'
                            }`}
                          >
                            <Music className="h-3 w-3" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-white/95">
                              {item.name}
                            </div>
                            <div className="text-[10px] text-white/55">
                              Custom loop · {formatBytes(item.size)}
                            </div>
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="w-8 text-right text-[11px] tabular-nums text-white/70">
                            {enabled ? `${pct}%` : 'Off'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void deleteCustomSound(item.id)}
                            aria-label={`Delete ${item.name}`}
                            title="Remove loop"
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-white/55 transition hover:bg-red-500/25 hover:text-red-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={pct}
                        onChange={(e) =>
                          void soundSetTrackVolume(item.id, Number(e.target.value) / 100)
                        }
                        aria-label={`${item.name} volume`}
                        className={`glass-slider w-full transition-opacity ${
                          enabled ? 'opacity-100' : 'opacity-45 hover:opacity-80'
                        }`}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </GlassSurface>
    </div>,
    document.body
  );
}
