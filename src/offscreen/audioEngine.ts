import { getAudioBlob } from '../shared/audioDb';
import { PROCEDURAL_SOUND_IDS } from '../shared/sounds';
import type { ProceduralSoundId, SoundMixerState } from '../shared/types';

interface ActiveTrackNode {
  gain: GainNode;
  cleanup: () => void;
}

function applyContinuousLoopCrossfade(
  output: Float32Array,
  continuationTail: Float32Array
): void {
  const n = Math.min(continuationTail.length, Math.floor(output.length / 4));
  for (let i = 0; i < n; i++) {
    // Equal-power crossfade of the continuous post-end tail into the buffer head:
    // at i = 0, output[0] === continuationTail[0] (exact next sample after output[len - 1]),
    // guaranteeing zero discontinuity and zero repeated tail stutter.
    const angle = (i / n) * (Math.PI * 0.5);
    output[i] = output[i] * Math.sin(angle) + continuationTail[i] * Math.cos(angle);
  }
}

function createNoiseBuffer(
  ctx: AudioContext,
  kind: 'white' | 'pink' | 'brown',
  durationSec = 6
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.25), Math.floor(length / 4));
  const totalSamples = length + fadeSamples;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const output = buffer.getChannelData(ch);
    const continuationTail = new Float32Array(fadeSamples);
    const writeSample = (index: number, value: number) => {
      if (index < length) {
        output[index] = value;
      } else {
        continuationTail[index - length] = value;
      }
    };

    if (kind === 'white') {
      for (let i = 0; i < totalSamples; i++) {
        writeSample(i, (Math.random() * 2 - 1) * 0.22);
      }
    } else if (kind === 'pink') {
      // Paul Kellet 7-stage pink noise filter (-3 dB/octave)
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < totalSamples; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        writeSample(i, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045);
        b6 = white * 0.115926;
      }
    } else {
      // Brown noise leaky integrator (-6 dB/octave)
      let lastOut = 0;
      for (let i = 0; i < totalSamples; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        writeSample(i, Math.max(-1, Math.min(1, lastOut * 2.4)) * 0.36);
      }
    }

    applyContinuousLoopCrossfade(output, continuationTail);
  }

  return buffer;
}

function createRainDropletBuffer(ctx: AudioContext, durationSec = 8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Sprinkle organic soft raindrop micro-impulses across stereo field
  const dropCount = Math.floor(durationSec * 42);
  for (let d = 0; d < dropCount; d++) {
    const start = Math.floor(Math.random() * length);
    const freq = 950 + Math.random() * 3400;
    const decaySec = 0.008 + Math.random() * 0.024;
    const dropSamples = Math.floor(decaySec * sampleRate);
    const amp = 0.03 + Math.random() * 0.09;
    const pan = Math.random(); // 0 = L, 1 = R
    const gainL = Math.cos(pan * Math.PI * 0.5) * amp;
    const gainR = Math.sin(pan * Math.PI * 0.5) * amp;

    for (let i = 0; i < dropSamples; i++) {
      const idx = (start + i) % length;
      const t = i / sampleRate;
      const env = Math.exp(-t / (decaySec * 0.28));
      const sample = Math.sin(2 * Math.PI * freq * t) * env;
      left[idx] += sample * gainL;
      right[idx] += sample * gainR;
    }
  }

  // Soft-clip to guarantee clean headroom
  for (let i = 0; i < length; i++) {
    left[i] = Math.tanh(left[i]);
    right[i] = Math.tanh(right[i]);
  }
  return buffer;
}

export class FocusAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private noiseBuffers = new Map<'white' | 'pink' | 'brown' | 'droplets', AudioBuffer>();
  private decodedCustomBuffers = new Map<string, AudioBuffer>();
  private allowedCustomIds = new Set<string>();
  private loadingCustomIds = new Set<string>();
  private activeNodes = new Map<string, ActiveTrackNode>();

  private lastState: SoundMixerState | null = null;
  private suspendTimer: number | null = null;
  private activeChimes = 0;

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.15;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
      this.noiseBuffers.clear();
    }
    return this.ctx;
  }

  private getNoiseBuffer(kind: 'white' | 'pink' | 'brown' | 'droplets'): AudioBuffer {
    const existing = this.noiseBuffers.get(kind);
    if (existing) return existing;
    const ctx = this.ensureContext();
    const created =
      kind === 'droplets' ? createRainDropletBuffer(ctx, 8) : createNoiseBuffer(ctx, kind, 6);
    this.noiseBuffers.set(kind, created);
    return created;
  }

  private createProceduralTrack(id: ProceduralSoundId): ActiveTrackNode {
    const ctx = this.ensureContext();
    const trackGain = ctx.createGain();
    trackGain.gain.value = 0;
    trackGain.connect(this.masterGain!);

    const cleanups: Array<() => void> = [];

    const startLoopBuffer = (buffer: AudioBuffer, destination: AudioNode) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(destination);
      src.start();
      cleanups.push(() => {
        try {
          src.stop();
        } catch {
          // Already stopped
        }
        src.disconnect();
      });
      return src;
    };

    switch (id) {
      case 'white': {
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 7200;
        lpf.connect(trackGain);
        startLoopBuffer(this.getNoiseBuffer('white'), lpf);
        cleanups.push(() => lpf.disconnect());
        break;
      }

      case 'pink': {
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 8800;
        lpf.connect(trackGain);
        startLoopBuffer(this.getNoiseBuffer('pink'), lpf);
        cleanups.push(() => lpf.disconnect());
        break;
      }

      case 'brown': {
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 620;
        lpf.connect(trackGain);
        startLoopBuffer(this.getNoiseBuffer('brown'), lpf);
        cleanups.push(() => lpf.disconnect());
        break;
      }

      case 'rain': {
        // Steady rainfall bed (filtered pink noise)
        const patterFilter = ctx.createBiquadFilter();
        patterFilter.type = 'bandpass';
        patterFilter.frequency.value = 1850;
        patterFilter.Q.value = 0.48;
        const patterGain = ctx.createGain();
        patterGain.gain.value = 0.85;
        patterFilter.connect(patterGain);
        patterGain.connect(trackGain);
        startLoopBuffer(this.getNoiseBuffer('pink'), patterFilter);

        // Warm indoor low-end rain wash
        const lowBedFilter = ctx.createBiquadFilter();
        lowBedFilter.type = 'lowpass';
        lowBedFilter.frequency.value = 260;
        const lowBedGain = ctx.createGain();
        lowBedGain.gain.value = 0.34;
        lowBedFilter.connect(lowBedGain);
        lowBedGain.connect(trackGain);
        startLoopBuffer(this.getNoiseBuffer('brown'), lowBedFilter);

        // Soft stochastic droplet shimmer
        const dropFilter = ctx.createBiquadFilter();
        dropFilter.type = 'bandpass';
        dropFilter.frequency.value = 2700;
        dropFilter.Q.value = 0.7;
        const dropGain = ctx.createGain();
        dropGain.gain.value = 0.42;
        dropFilter.connect(dropGain);
        dropGain.connect(trackGain);
        startLoopBuffer(this.getNoiseBuffer('droplets'), dropFilter);

        cleanups.push(() => {
          patterFilter.disconnect();
          patterGain.disconnect();
          lowBedFilter.disconnect();
          lowBedGain.disconnect();
          dropFilter.disconnect();
          dropGain.disconnect();
        });
        break;
      }

      case 'wind': {
        // Dual unsynchronized sweeping bandpass voices for natural stereo alpine gusts
        const createGustVoice = (
          baseFreq: number,
          sweepDepth: number,
          lfoRate: number,
          ampRate: number,
          pan: number
        ) => {
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = baseFreq;
          bp.Q.value = 2.6;

          const voiceGain = ctx.createGain();
          voiceGain.gain.value = 0.58;

          const panner = ctx.createStereoPanner();
          panner.pan.value = pan;

          const freqLfo = ctx.createOscillator();
          freqLfo.type = 'sine';
          freqLfo.frequency.value = lfoRate;
          const freqLfoGain = ctx.createGain();
          freqLfoGain.gain.value = sweepDepth;
          freqLfo.connect(freqLfoGain);
          freqLfoGain.connect(bp.frequency);

          const ampLfo = ctx.createOscillator();
          ampLfo.type = 'sine';
          ampLfo.frequency.value = ampRate;
          const ampLfoGain = ctx.createGain();
          ampLfoGain.gain.value = 0.22;
          ampLfo.connect(ampLfoGain);
          ampLfoGain.connect(voiceGain.gain);

          bp.connect(voiceGain);
          voiceGain.connect(panner);
          panner.connect(trackGain);

          startLoopBuffer(this.getNoiseBuffer('pink'), bp);
          freqLfo.start();
          ampLfo.start();

          cleanups.push(() => {
            try {
              freqLfo.stop();
              ampLfo.stop();
            } catch {
              // Ignore
            }
            freqLfo.disconnect();
            freqLfoGain.disconnect();
            ampLfo.disconnect();
            ampLfoGain.disconnect();
            bp.disconnect();
            voiceGain.disconnect();
            panner.disconnect();
          });
        };

        createGustVoice(390, 210, 0.062, 0.085, -0.55);
        createGustVoice(540, 260, 0.097, 0.053, 0.55);
        break;
      }

      case 'drone': {
        // Gentle warm harmonic pad + 6 Hz binaural beat (174 Hz L / 180 Hz R)
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 460;
        lpf.Q.value = 0.7;
        lpf.connect(trackGain);

        // Slow filter breath LFO
        const breathLfo = ctx.createOscillator();
        breathLfo.type = 'sine';
        breathLfo.frequency.value = 0.048;
        const breathGain = ctx.createGain();
        breathGain.gain.value = 110;
        breathLfo.connect(breathGain);
        breathGain.connect(lpf.frequency);
        breathLfo.start();

        const addOsc = (
          type: OscillatorType,
          freq: number,
          gainVal: number,
          pan: number
        ) => {
          const osc = ctx.createOscillator();
          osc.type = type;
          osc.frequency.value = freq;
          const g = ctx.createGain();
          g.gain.value = gainVal;
          const p = ctx.createStereoPanner();
          p.pan.value = pan;
          osc.connect(g);
          g.connect(p);
          p.connect(lpf);
          osc.start();
          cleanups.push(() => {
            try {
              osc.stop();
            } catch {
              // Ignore
            }
            osc.disconnect();
            g.disconnect();
            p.disconnect();
          });
        };

        addOsc('sine', 174, 0.22, -0.78);
        addOsc('sine', 180, 0.22, 0.78);
        addOsc('sine', 87, 0.14, 0);
        addOsc('triangle', 261, 0.045, -0.35);
        addOsc('triangle', 261.45, 0.045, 0.35);

        cleanups.push(() => {
          try {
            breathLfo.stop();
          } catch {
            // Ignore
          }
          breathLfo.disconnect();
          breathGain.disconnect();
          lpf.disconnect();
        });
        break;
      }
    }

    return {
      gain: trackGain,
      cleanup: () => {
        for (const fn of cleanups) fn();
        trackGain.disconnect();
      },
    };
  }

  private async startCustomTrack(trackId: string, volume: number): Promise<void> {
    if (this.activeNodes.has(trackId) || this.loadingCustomIds.has(trackId)) return;
    this.loadingCustomIds.add(trackId);
    try {
      const ctx = this.ensureContext();
      let decoded = this.decodedCustomBuffers.get(trackId);
      if (!decoded) {
        const blob = await getAudioBlob(trackId);
        if (!blob) return;
        const arrayBuffer = await blob.arrayBuffer();
        decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (this.allowedCustomIds.has(trackId)) {
          this.decodedCustomBuffers.set(trackId, decoded);
        }
      }

      // Abort only if context changed, playback stopped, track was disabled/deleted, or already started.
      // Do NOT abort on unrelated mixer edits (e.g. master/rain slider moves) while decoding!
      if (this.ctx !== ctx || !this.lastState?.isPlaying) return;
      if (!this.lastState.activeTracks[trackId] || !this.allowedCustomIds.has(trackId)) return;
      if (this.activeNodes.has(trackId)) return;

      const trackGain = ctx.createGain();
      trackGain.gain.value = 0;
      trackGain.connect(this.masterGain!);

      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.loop = true;
      src.connect(trackGain);
      src.start();

      const now = ctx.currentTime;
      const latestVol = this.lastState.trackVolumes[trackId] ?? volume;
      trackGain.gain.setTargetAtTime(latestVol, now, 0.08);

      this.activeNodes.set(trackId, {
        gain: trackGain,
        cleanup: () => {
          try {
            src.stop();
          } catch {
            // Ignore
          }
          src.disconnect();
          trackGain.disconnect();
        },
      });
    } catch (err) {
      console.warn('[OffscreenAudio] Failed to start custom track:', trackId, err);
    } finally {
      this.loadingCustomIds.delete(trackId);
    }
  }

  private stopTrackNode(trackId: string): void {
    const node = this.activeNodes.get(trackId);
    if (!node) return;
    this.activeNodes.delete(trackId);

    const ctx = this.ctx;
    if (ctx && ctx.state === 'running') {
      const now = ctx.currentTime;
      node.gain.gain.cancelScheduledValues(now);
      node.gain.gain.setTargetAtTime(0, now, 0.04);
      window.setTimeout(() => {
        node.cleanup();
      }, 180);
    } else {
      node.cleanup();
    }
  }

  public async sync(state: SoundMixerState, customTrackIds: string[]): Promise<void> {
    this.lastState = state;
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }

    // Prune deleted custom track buffers
    const allowedCustomIds = new Set(customTrackIds);
    this.allowedCustomIds = allowedCustomIds;
    for (const cachedId of Array.from(this.decodedCustomBuffers.keys())) {
      if (!allowedCustomIds.has(cachedId)) {
        this.decodedCustomBuffers.delete(cachedId);
      }
    }

    if (!state.isPlaying) {
      this.stopAll();
      return;
    }

    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime;
    const effectiveMaster = state.muted ? 0 : state.masterVolume;
    this.masterGain!.gain.cancelScheduledValues(now);
    this.masterGain!.gain.setTargetAtTime(effectiveMaster, now, 0.06);

    const desiredIds = new Set<string>();
    for (const [trackId, enabled] of Object.entries(state.activeTracks)) {
      if (!enabled) continue;
      if (PROCEDURAL_SOUND_IDS.has(trackId) || allowedCustomIds.has(trackId)) {
        desiredIds.add(trackId);
      }
    }

    // Remove disabled tracks
    for (const activeId of Array.from(this.activeNodes.keys())) {
      if (!desiredIds.has(activeId)) {
        this.stopTrackNode(activeId);
      }
    }

    // Start or update active tracks
    for (const trackId of desiredIds) {
      const vol = state.trackVolumes[trackId] ?? 0.5;
      const existing = this.activeNodes.get(trackId);
      if (existing) {
        existing.gain.gain.cancelScheduledValues(now);
        existing.gain.gain.setTargetAtTime(vol, now, 0.06);
      } else if (PROCEDURAL_SOUND_IDS.has(trackId)) {
        const handle = this.createProceduralTrack(trackId as ProceduralSoundId);
        this.activeNodes.set(trackId, handle);
        handle.gain.gain.setTargetAtTime(vol, now, 0.08);
      } else {
        void this.startCustomTrack(trackId, vol);
      }
    }
  }

  public stopAll(): void {
    if (this.lastState) {
      this.lastState = { ...this.lastState, isPlaying: false };
    }

    const ctx = this.ctx;
    if (ctx && this.masterGain && ctx.state === 'running') {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.04);
    }

    for (const trackId of Array.from(this.activeNodes.keys())) {
      this.stopTrackNode(trackId);
    }

    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
    }
    this.suspendTimer = window.setTimeout(() => {
      this.suspendTimer = null;
      if (
        this.ctx &&
        this.ctx.state === 'running' &&
        !this.lastState?.isPlaying &&
        this.activeNodes.size === 0 &&
        this.activeChimes === 0
      ) {
        void this.ctx.suspend().catch(() => {});
      }
    }, 220);
  }

  /**
   * Gentle resonant singing-bowl chime for Pomodoro session completion.
   * Routed directly to destination so it remains audible even if ambient tracks are off.
   */
  public async playChime(variant: 'workComplete' | 'breakComplete'): Promise<void> {
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }

    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime + 0.02;
    const notes =
      variant === 'workComplete'
        ? [
            { freq: 523.25, delay: 0, duration: 2.1, amp: 0.22 }, // C5
            { freq: 659.25, delay: 0.16, duration: 2.0, amp: 0.18 }, // E5
            { freq: 783.99, delay: 0.34, duration: 2.4, amp: 0.2 }, // G5
          ]
        : [
            { freq: 392.0, delay: 0, duration: 1.7, amp: 0.2 }, // G4
            { freq: 523.25, delay: 0.18, duration: 2.0, amp: 0.22 }, // C5
          ];

    this.activeChimes += notes.length;

    for (const note of notes) {
      const start = now + note.delay;
      const end = start + note.duration;

      // Fundamental sine
      const fundamental = ctx.createOscillator();
      fundamental.type = 'sine';
      fundamental.frequency.setValueAtTime(note.freq, start);

      const fundGain = ctx.createGain();
      fundGain.gain.setValueAtTime(0.0001, start);
      fundGain.gain.linearRampToValueAtTime(note.amp, start + 0.025);
      fundGain.gain.exponentialRampToValueAtTime(0.0001, end);

      fundamental.connect(fundGain);
      fundGain.connect(ctx.destination);
      fundamental.start(start);
      fundamental.stop(end + 0.05);

      // Soft bell overtone
      const harmonic = ctx.createOscillator();
      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(note.freq * 2, start);

      const harmGain = ctx.createGain();
      harmGain.gain.setValueAtTime(0.0001, start);
      harmGain.gain.linearRampToValueAtTime(note.amp * 0.22, start + 0.018);
      harmGain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration * 0.65);

      harmonic.connect(harmGain);
      harmGain.connect(ctx.destination);
      harmonic.start(start);
      harmonic.stop(end + 0.05);

      fundamental.onended = () => {
        fundamental.disconnect();
        fundGain.disconnect();
        harmonic.disconnect();
        harmGain.disconnect();
        this.activeChimes = Math.max(0, this.activeChimes - 1);
      };
    }
  }
}
