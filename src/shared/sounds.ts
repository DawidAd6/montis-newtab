import type { ProceduralSoundId, SoundMixerState } from './types';

export const SESSION_SOUND_KEY = 'montis_sound_mixer_v1';

export interface ProceduralSoundMeta {
  id: ProceduralSoundId;
  label: string;
  subtitle: string;
  defaultVolume: number;
}

export const PROCEDURAL_SOUNDS: readonly ProceduralSoundMeta[] = [
  {
    id: 'rain',
    label: 'Rain',
    subtitle: 'Soft window rainfall & droplet texture',
    defaultVolume: 0.55,
  },
  {
    id: 'brown',
    label: 'Brown Noise',
    subtitle: 'Deep low-end focus blanket',
    defaultVolume: 0.45,
  },
  {
    id: 'pink',
    label: 'Pink Noise',
    subtitle: 'Balanced warm acoustic spectrum',
    defaultVolume: 0.4,
  },
  {
    id: 'white',
    label: 'White Noise',
    subtitle: 'Crisp high-density sound masking',
    defaultVolume: 0.3,
  },
  {
    id: 'wind',
    label: 'Alpine Wind',
    subtitle: 'Slow breathing gusts & airy sweep',
    defaultVolume: 0.45,
  },
  {
    id: 'drone',
    label: 'Warm Binaural',
    subtitle: '174/180 Hz gentle harmonic focus pad',
    defaultVolume: 0.35,
  },
] as const;

export const PROCEDURAL_SOUND_IDS = new Set<string>(PROCEDURAL_SOUNDS.map((s) => s.id));

export interface SoundPreset {
  id: string;
  label: string;
  activeTracks: Record<string, boolean>;
  trackVolumes: Record<string, number>;
}

export const SOUND_PRESETS: readonly SoundPreset[] = [
  {
    id: 'rainy-study',
    label: 'Rainy Study',
    activeTracks: { rain: true, brown: true },
    trackVolumes: { rain: 0.62, brown: 0.28 },
  },
  {
    id: 'deep-brown',
    label: 'Deep Brown',
    activeTracks: { brown: true, drone: true },
    trackVolumes: { brown: 0.58, drone: 0.24 },
  },
  {
    id: 'alpine-air',
    label: 'Alpine Air',
    activeTracks: { wind: true, pink: true },
    trackVolumes: { wind: 0.52, pink: 0.24 },
  },
  {
    id: 'binaural-calm',
    label: 'Calm Drone',
    activeTracks: { drone: true, rain: true },
    trackVolumes: { drone: 0.46, rain: 0.32 },
  },
] as const;

export function createDefaultSoundMixerState(): SoundMixerState {
  const trackVolumes: Record<string, number> = {};
  const activeTracks: Record<string, boolean> = {};
  for (const sound of PROCEDURAL_SOUNDS) {
    trackVolumes[sound.id] = sound.defaultVolume;
    activeTracks[sound.id] = sound.id === 'rain';
  }
  return {
    isPlaying: false,
    masterVolume: 0.75,
    muted: false,
    trackVolumes,
    activeTracks,
  };
}

export function clampVolume(value: unknown, fallback = 0.5): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function mergeSoundMixerState(raw?: Partial<SoundMixerState> | null): SoundMixerState {
  const base = createDefaultSoundMixerState();
  if (!raw || typeof raw !== 'object') return base;

  const trackVolumes: Record<string, number> = { ...base.trackVolumes };
  if (raw.trackVolumes && typeof raw.trackVolumes === 'object') {
    for (const [id, vol] of Object.entries(raw.trackVolumes)) {
      if (typeof id === 'string' && id) {
        trackVolumes[id] = clampVolume(vol, trackVolumes[id] ?? 0.5);
      }
    }
  }

  const activeTracks: Record<string, boolean> = { ...base.activeTracks };
  if (raw.activeTracks && typeof raw.activeTracks === 'object') {
    for (const [id, enabled] of Object.entries(raw.activeTracks)) {
      if (typeof id === 'string' && id) {
        activeTracks[id] = Boolean(enabled);
      }
    }
  }

  return {
    isPlaying: Boolean(raw.isPlaying),
    masterVolume: clampVolume(raw.masterVolume, base.masterVolume),
    muted: Boolean(raw.muted),
    trackVolumes,
    activeTracks,
  };
}

export function hasAudibleActiveTrack(state: SoundMixerState): boolean {
  if (!state.isPlaying || state.muted || state.masterVolume <= 0.001) return false;
  return Object.entries(state.activeTracks).some(
    ([id, enabled]) => enabled && (state.trackVolumes[id] ?? 0) > 0.001
  );
}

export function getActiveTrackCount(state: SoundMixerState): number {
  return Object.values(state.activeTracks).filter(Boolean).length;
}

export async function readSessionSoundState(): Promise<SoundMixerState> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) {
    return createDefaultSoundMixerState();
  }
  const result = await chrome.storage.session.get(SESSION_SOUND_KEY);
  return mergeSoundMixerState(result[SESSION_SOUND_KEY] as Partial<SoundMixerState> | undefined);
}

export async function writeSessionSoundState(state: SoundMixerState): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) return;
  await chrome.storage.session.set({ [SESSION_SOUND_KEY]: state });
}
