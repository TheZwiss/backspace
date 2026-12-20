/**
 * Voice activity detection and noise gate for the local microphone.
 *
 * Pure logic, free of Web Audio globals, so the same code runs inside the
 * `voiceGate.worklet.ts` AudioWorklet (audio rendering thread) and under unit
 * tests. The worklet is the only production caller.
 *
 * Model:
 * - Level: mean square of every sample of every channel in a render quantum,
 *   smoothed by a one-pole envelope (`ENVELOPE_TAU_MS`) and expressed in dBFS.
 *   Every sample is measured: there is no snapshot window that speech can fall
 *   between, and no 8-bit quantization floor.
 * - Activity: the envelope crossing `thresholdDb` opens the detector at once;
 *   it stays open for `HOLD_MS` after the level last crossed, so the gaps
 *   between words do not chop the signal.
 * - Gate: while `gating` is on, the signal is passed only while the detector is
 *   open. Gain moves linearly per sample (`ATTACK_MS` up, `RELEASE_MS` down) so
 *   opening and closing never click. With `gating` off the gain stays at 1 and
 *   the detector only drives the speaking indicator.
 */

/** Lowest level the meter and the threshold slider can show. Silence reads as this. */
export const VOICE_LEVEL_FLOOR_DB = -100;
/** Highest level (digital full scale). */
export const VOICE_LEVEL_CEILING_DB = 0;
/** Threshold a newly enabled gate starts at. */
export const VOICE_GATE_DEFAULT_THRESHOLD_DB = -50;
/**
 * Threshold of the speaking indicator when the user has not set one: always for
 * remote participants, and for the local user while the gate is disabled.
 */
export const SPEAKING_THRESHOLD_DB = -50;

/** Time the detector stays open after the level last crossed the threshold. */
export const HOLD_MS = 300;
/** Fade-in time when the gate opens. */
export const ATTACK_MS = 5;
/** Fade-out time when the gate closes, after the hold. */
export const RELEASE_MS = 50;
/** Time constant of the level envelope. */
export const ENVELOPE_TAU_MS = 10;
/** Interval between level reports to the main thread. */
export const REPORT_INTERVAL_MS = 32;

/** Registered name of the AudioWorklet processor. */
export const VOICE_GATE_PROCESSOR_NAME = 'backspace-voice-gate';

export interface VoiceGateConfig {
  /** Level the envelope must exceed to count as voice, in dBFS. */
  thresholdDb: number;
  /** Whether the signal is muted while no voice is detected. */
  gating: boolean;
}

/** What the processor posts to the main thread every `REPORT_INTERVAL_MS`. */
export interface VoiceGateReport {
  type: 'level';
  /** Loudest envelope value over the report interval, in dBFS. */
  levelDb: number;
  /** Whether the detector is open (voice detected, hold included). */
  active: boolean;
}

/** What the main thread posts to the processor. */
export interface VoiceGateConfigMessage {
  type: 'config';
  config: VoiceGateConfig;
}

export function clampThresholdDb(value: number): number {
  if (!Number.isFinite(value)) return VOICE_GATE_DEFAULT_THRESHOLD_DB;
  return Math.min(VOICE_LEVEL_CEILING_DB, Math.max(VOICE_LEVEL_FLOOR_DB, Math.round(value)));
}

/**
 * Turns the user's preferences into the processor's configuration.
 *
 * The gate is bypassed while push-to-talk is set up: holding the key is the
 * user's explicit decision to transmit, so a quiet word must not be cut.
 * With the gate disabled the detector keeps running at the default speaking
 * threshold, for the local speaking indicator.
 */
export function resolveVoiceGateConfig(prefs: {
  enabled: boolean;
  thresholdDb: number;
  pushToTalk: boolean;
}): VoiceGateConfig {
  return {
    thresholdDb: prefs.enabled ? clampThresholdDb(prefs.thresholdDb) : SPEAKING_THRESHOLD_DB,
    gating: prefs.enabled && !prefs.pushToTalk,
  };
}

/** Mean square of a buffer expressed in dBFS, floored at `VOICE_LEVEL_FLOOR_DB`. */
export function meanSquareToDb(meanSquare: number): number {
  if (!(meanSquare > 0)) return VOICE_LEVEL_FLOOR_DB;
  return Math.max(VOICE_LEVEL_FLOOR_DB, 10 * Math.log10(meanSquare));
}

/** RMS level of a float time-domain buffer in dBFS. */
export function bufferLevelDb(samples: Float32Array): number {
  if (samples.length === 0) return VOICE_LEVEL_FLOOR_DB;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]!;
    sum += s * s;
  }
  return meanSquareToDb(sum / samples.length);
}

export class VoiceGate {
  private readonly holdSamples: number;
  private readonly attackStep: number;
  private readonly releaseStep: number;
  private readonly envelopeTau: number;
  private readonly reportSamples: number;

  private config: VoiceGateConfig;
  private thresholdMeanSquare: number;

  private envelope = 0;
  private holdRemaining = 0;
  private gain: number;

  private reportPeak = 0;
  private reportElapsed = 0;
  private pendingReport: VoiceGateReport | null = null;

  constructor(sampleRate: number, config: VoiceGateConfig) {
    this.holdSamples = Math.round((HOLD_MS / 1000) * sampleRate);
    this.attackStep = 1 / Math.max(1, (ATTACK_MS / 1000) * sampleRate);
    this.releaseStep = 1 / Math.max(1, (RELEASE_MS / 1000) * sampleRate);
    this.envelopeTau = (ENVELOPE_TAU_MS / 1000) * sampleRate;
    this.reportSamples = Math.round((REPORT_INTERVAL_MS / 1000) * sampleRate);
    this.config = { ...config, thresholdDb: clampThresholdDb(config.thresholdDb) };
    this.thresholdMeanSquare = 10 ** (this.config.thresholdDb / 10);
    // A gate that starts closed does not let the first quantum through.
    this.gain = this.config.gating ? 0 : 1;
  }

  configure(config: VoiceGateConfig): void {
    this.config = { ...config, thresholdDb: clampThresholdDb(config.thresholdDb) };
    this.thresholdMeanSquare = 10 ** (this.config.thresholdDb / 10);
  }

  /** Whether the detector is open (voice detected, hold included). */
  get active(): boolean {
    return this.holdRemaining > 0;
  }

  /** Current gain applied to the signal, 0 (closed) to 1 (open). */
  get currentGain(): number {
    return this.gain;
  }

  /**
   * Measures `input` and writes the gated signal to `output`.
   * `input` may be empty (no connection); the output is then silence.
   * Extra output channels repeat the last input channel. The gain ramp only
   * advances while there is an output to write, which the worklet always has.
   */
  process(input: readonly Float32Array[], output: readonly Float32Array[]): void {
    const frames = output[0]?.length ?? 0;
    if (frames === 0) return;

    // --- Level: mean square over every sample of every channel ---
    let sum = 0;
    let count = 0;
    for (const channel of input) {
      for (let i = 0; i < channel.length; i++) {
        const s = channel[i]!;
        sum += s * s;
      }
      count += channel.length;
    }
    const blockMeanSquare = count > 0 ? sum / count : 0;
    const alpha = 1 - Math.exp(-frames / this.envelopeTau);
    this.envelope += alpha * (blockMeanSquare - this.envelope);

    // --- Detector with hold ---
    if (this.envelope > this.thresholdMeanSquare) {
      this.holdRemaining = this.holdSamples;
    } else {
      this.holdRemaining = Math.max(0, this.holdRemaining - frames);
    }

    // --- Gain ramp and output ---
    const target = !this.config.gating || this.holdRemaining > 0 ? 1 : 0;
    const startGain = this.gain;
    let gain = startGain;
    for (let ch = 0; ch < output.length; ch++) {
      const out = output[ch]!;
      const src = input.length > 0 ? input[Math.min(ch, input.length - 1)]! : null;
      gain = startGain;
      for (let i = 0; i < out.length; i++) {
        if (gain < target) gain = Math.min(target, gain + this.attackStep);
        else if (gain > target) gain = Math.max(target, gain - this.releaseStep);
        out[i] = src ? (src[i] ?? 0) * gain : 0;
      }
    }
    this.gain = gain;

    // --- Report ---
    this.reportPeak = Math.max(this.reportPeak, this.envelope);
    this.reportElapsed += frames;
    if (this.reportElapsed >= this.reportSamples) {
      this.pendingReport = {
        type: 'level',
        levelDb: meanSquareToDb(this.reportPeak),
        active: this.holdRemaining > 0,
      };
      this.reportPeak = 0;
      this.reportElapsed = 0;
    }
  }

  /** Returns the report produced since the last call, if one is due. */
  takeReport(): VoiceGateReport | null {
    const report = this.pendingReport;
    this.pendingReport = null;
    return report;
  }
}
