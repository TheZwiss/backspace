/**
 * AudioWorklet processor wrapping `VoiceGate` (see voiceGate.ts).
 *
 * Runs on the audio rendering thread, so the gate keeps reacting within a
 * render quantum (128 samples) even when the page is hidden and main-thread
 * timers are throttled. Loaded by `AudioManager` through Vite's
 * `?worker&url`, which bundles this file and its import into one script.
 *
 * Messages:
 * - in:  `VoiceGateConfigMessage` (threshold, gating)
 * - out: `VoiceGateReport` every `REPORT_INTERVAL_MS`
 */
import {
  VoiceGate,
  SPEAKING_THRESHOLD_DB,
  VOICE_GATE_PROCESSOR_NAME,
  type VoiceGateConfig,
  type VoiceGateConfigMessage,
} from './voiceGate';

// AudioWorkletGlobalScope members. TypeScript's DOM lib does not describe the
// worklet scope, so the few members used here are declared locally.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: AudioWorkletNodeOptions);
}
declare function registerProcessor(
  name: string,
  processorCtor: new (options: AudioWorkletNodeOptions) => AudioWorkletProcessor,
): void;

function isConfigMessage(data: unknown): data is VoiceGateConfigMessage {
  if (typeof data !== 'object' || data === null) return false;
  const msg = data as Partial<VoiceGateConfigMessage>;
  return msg.type === 'config'
    && typeof msg.config?.thresholdDb === 'number'
    && typeof msg.config?.gating === 'boolean';
}

class VoiceGateProcessor extends AudioWorkletProcessor {
  private readonly gate: VoiceGate;

  constructor(options: AudioWorkletNodeOptions) {
    super(options);
    const initial = (options.processorOptions as { config?: VoiceGateConfig } | undefined)?.config;
    this.gate = new VoiceGate(sampleRate, initial ?? { thresholdDb: SPEAKING_THRESHOLD_DB, gating: false });
    this.port.onmessage = (event: MessageEvent) => {
      if (isConfigMessage(event.data)) this.gate.configure(event.data.config);
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    this.gate.process(inputs[0] ?? [], outputs[0] ?? []);
    const report = this.gate.takeReport();
    if (report) this.port.postMessage(report);
    // Keep processing while the node exists: the mic graph is long-lived and
    // the detector must keep reporting silence when the input disconnects.
    return true;
  }
}

registerProcessor(VOICE_GATE_PROCESSOR_NAME, VoiceGateProcessor);
