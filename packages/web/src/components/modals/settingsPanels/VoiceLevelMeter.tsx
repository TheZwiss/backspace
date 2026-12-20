import { useEffect, useState } from 'react';
import { AudioManager, type VoiceLevel } from '../../../audio/AudioManager';
import { VOICE_LEVEL_CEILING_DB, VOICE_LEVEL_FLOOR_DB } from '../../../audio/voiceGate';

interface VoiceLevelMeterProps {
  /** Whether the voice gate is on: shows the threshold handle and zones. */
  gateEnabled: boolean;
  thresholdDb: number;
  onThresholdChange: (thresholdDb: number) => void;
  /** Accessible name of the threshold slider. */
  thresholdLabel: string;
  /** Spoken value of the threshold slider, e.g. "-50 dB". */
  thresholdValueText: string;
}

/** Width of the threshold handle in px; the zones are inset by half of it so they meet the handle's centre. */
const HANDLE_WIDTH_PX = 6;

function dbToFraction(db: number): number {
  const span = VOICE_LEVEL_CEILING_DB - VOICE_LEVEL_FLOOR_DB;
  return Math.min(1, Math.max(0, (db - VOICE_LEVEL_FLOOR_DB) / span));
}

/** Horizontal position of a fraction of the slider's travel, matching where the range thumb sits. */
function trackPosition(fraction: number): string {
  return `calc(${HANDLE_WIDTH_PX / 2}px + ${fraction} * (100% - ${HANDLE_WIDTH_PX}px))`;
}

/**
 * Live input level of the local mic on a dBFS scale, with the voice gate's
 * threshold as a draggable handle on top of it.
 *
 * Reads the gate worklet's reports (AudioManager.onVoiceLevel), the same
 * measurement that opens the gate and lights the speaking ring, so what the
 * meter shows is what decides transmission. Empty until a mic stream flows
 * through the graph (joining voice).
 */
export function VoiceLevelMeter({
  gateEnabled,
  thresholdDb,
  onThresholdChange,
  thresholdLabel,
  thresholdValueText,
}: VoiceLevelMeterProps) {
  const [level, setLevel] = useState<VoiceLevel | null>(() => AudioManager.getInstance().getVoiceLevel());

  useEffect(() => AudioManager.getInstance().onVoiceLevel(setLevel), []);

  const levelFraction = level ? dbToFraction(level.levelDb) : 0;
  const thresholdFraction = dbToFraction(thresholdDb);
  const active = level?.active ?? false;
  const fillClass = active
    ? 'bg-status-online'
    : gateEnabled ? 'bg-accent-amber' : 'bg-txt-tertiary';

  return (
    <div className="relative h-5 flex items-center" data-testid="voice-level-meter">
      <div className="absolute inset-x-0 h-2 rounded-full overflow-hidden bg-interactive-muted">
        {gateEnabled && (
          <>
            <div
              className="absolute inset-y-0 left-0 bg-accent-amber/20"
              style={{ width: trackPosition(thresholdFraction) }}
            />
            <div
              className="absolute inset-y-0 right-0 bg-status-online/20"
              style={{ left: trackPosition(thresholdFraction) }}
            />
          </>
        )}
        <div
          className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-75 ${fillClass}`}
          style={{ width: `${levelFraction * 100}%` }}
        />
      </div>
      {gateEnabled && (
        <input
          type="range"
          min={VOICE_LEVEL_FLOOR_DB}
          max={VOICE_LEVEL_CEILING_DB}
          step={1}
          value={thresholdDb}
          onChange={(e) => onThresholdChange(Number(e.target.value))}
          aria-label={thresholdLabel}
          aria-valuetext={thresholdValueText}
          className="absolute inset-x-0 w-full h-5 appearance-none bg-transparent cursor-pointer focus-visible:outline-none
            [&::-webkit-slider-runnable-track]:bg-transparent
            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-1.5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:rounded-sm [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md
            [&::-moz-range-track]:bg-transparent
            [&::-moz-range-thumb]:w-1.5 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:rounded-sm [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-md
            focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-accent-primary"
        />
      )}
    </div>
  );
}
