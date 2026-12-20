import { useTranslation } from 'react-i18next';
import {
  useVoiceStore,
  VOICE_JOIN_CLICK_DELAY_MIN_MS,
  VOICE_JOIN_CLICK_DELAY_MAX_MS,
} from '../../../stores/voiceStore';
import { useUIStore } from '../../../stores/uiStore';
import { useFormatters } from '../../../i18n/formatters';
import { Toggle } from '../../ui/Toggle';
import { VideoSection } from './VideoSection';
import { AudioInputSection } from './AudioInputSection';
import { AudioOutputSection } from './AudioOutputSection';

export function VoicePanel() {
  const { t } = useTranslation(['settings']);
  const f = useFormatters();
  const echoCancellation = useVoiceStore((s) => s.echoCancellation);
  const autoGainControl = useVoiceStore((s) => s.autoGainControl);
  const rnnoiseEnabled = useVoiceStore((s) => s.rnnoiseEnabled);
  const setEchoCancellation = useVoiceStore((s) => s.setEchoCancellation);
  const setAutoGainControl = useVoiceStore((s) => s.setAutoGainControl);
  const setRnnoiseEnabled = useVoiceStore((s) => s.setRnnoiseEnabled);
  const soundEffectVolume = useVoiceStore((s) => s.soundEffectVolume);
  const setSoundEffectVolume = useVoiceStore((s) => s.setSoundEffectVolume);
  const messageSoundAllChannels = useVoiceStore((s) => s.messageSoundAllChannels);
  const setMessageSoundAllChannels = useVoiceStore((s) => s.setMessageSoundAllChannels);
  const pipEnabled = useVoiceStore((s) => s.pipEnabled);
  const setPipEnabled = useVoiceStore((s) => s.setPipEnabled);
  const voiceJoinConfirmEnabled = useVoiceStore((s) => s.voiceJoinConfirmEnabled);
  const setVoiceJoinConfirmEnabled = useVoiceStore((s) => s.setVoiceJoinConfirmEnabled);
  const voiceJoinClickDelayMs = useVoiceStore((s) => s.voiceJoinClickDelayMs);
  const setVoiceJoinClickDelayMs = useVoiceStore((s) => s.setVoiceJoinClickDelayMs);
  const clickDelayFill = ((voiceJoinClickDelayMs - VOICE_JOIN_CLICK_DELAY_MIN_MS)
    / (VOICE_JOIN_CLICK_DELAY_MAX_MS - VOICE_JOIN_CLICK_DELAY_MIN_MS)) * 100;
  // The floating window is mounted only by the desktop layout (AppLayout), and
  // the mobile Voice settings screen renders this same panel, so the setting is
  // offered only where it has an effect. The same holds for the join
  // confirmation: mobile always opens its own join sheet on tap.
  const isMobile = useUIStore((s) => s.isMobile);

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold text-txt-primary mb-6">{t('settings:voice.title')}</h2>

      <AudioInputSection />
      <AudioOutputSection />

      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">
          {t('settings:voice.volume.sectionTitle')}
        </div>
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5">
          <div className="py-1">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm text-txt-primary">{t('settings:voice.volume.soundEffects.label')}</div>
              <div className="text-xs text-txt-tertiary tabular-nums">{f.formatPercent(soundEffectVolume)}</div>
            </div>
            <input
              type="range"
              min={0}
              max={200}
              value={soundEffectVolume}
              onChange={(e) => setSoundEffectVolume(Number(e.target.value))}
              className="w-full h-1.5 rounded-full appearance-none cursor-pointer bg-surface-base [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
              style={{
                background: `linear-gradient(to right, rgb(var(--accent-primary)) 0%, rgb(var(--accent-primary)) ${soundEffectVolume / 2}%, rgb(var(--interactive-muted)) ${soundEffectVolume / 2}%, rgb(var(--interactive-muted)) 100%)`,
              }}
            />
          </div>
          <div className="flex items-center justify-between py-2">
            <div className="flex-1 mr-4">
              <div className="text-sm text-txt-primary">{t('settings:voice.volume.messageSound.label')}</div>
              <div className="text-xs text-txt-tertiary">
                {t('settings:voice.volume.messageSound.description')}
              </div>
            </div>
            <Toggle enabled={messageSoundAllChannels} onChange={setMessageSoundAllChannels} />
          </div>
        </div>
      </div>

      {!isMobile && (
        <div>
          <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">
            {t('settings:voice.pip.sectionTitle')}
          </div>
          <div className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5">
            <div className="flex items-center justify-between py-2">
              <div className="flex-1 mr-4">
                <div className="text-sm text-txt-primary">{t('settings:voice.pip.showOnSwitch.label')}</div>
                <div className="text-xs text-txt-tertiary">{t('settings:voice.pip.showOnSwitch.description')}</div>
              </div>
              <Toggle
                enabled={pipEnabled}
                onChange={setPipEnabled}
                ariaLabel={t('settings:voice.pip.showOnSwitch.label')}
              />
            </div>
          </div>
        </div>
      )}

      {!isMobile && (
        <div>
          <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">
            {t('settings:voice.joinConfirm.sectionTitle')}
          </div>
          <div className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5">
            <div className="flex items-center justify-between py-2">
              <div className="flex-1 mr-4">
                <div className="text-sm text-txt-primary">{t('settings:voice.joinConfirm.enabled.label')}</div>
                <div className="text-xs text-txt-tertiary">{t('settings:voice.joinConfirm.enabled.description')}</div>
              </div>
              <Toggle
                enabled={voiceJoinConfirmEnabled}
                onChange={setVoiceJoinConfirmEnabled}
                ariaLabel={t('settings:voice.joinConfirm.enabled.label')}
              />
            </div>
            <div className={`py-2 transition-opacity ${voiceJoinConfirmEnabled ? '' : 'opacity-50'}`}>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="voice-join-click-delay" className="text-sm text-txt-primary">
                  {t('settings:voice.joinConfirm.clickDelay.label')}
                </label>
                <div className="text-xs text-txt-tertiary tabular-nums">{f.formatMilliseconds(voiceJoinClickDelayMs)}</div>
              </div>
              <div className="text-xs text-txt-tertiary mb-2">{t('settings:voice.joinConfirm.clickDelay.description')}</div>
              <input
                id="voice-join-click-delay"
                type="range"
                min={VOICE_JOIN_CLICK_DELAY_MIN_MS}
                max={VOICE_JOIN_CLICK_DELAY_MAX_MS}
                step={50}
                value={voiceJoinClickDelayMs}
                disabled={!voiceJoinConfirmEnabled}
                onChange={(e) => setVoiceJoinClickDelayMs(Number(e.target.value))}
                className="w-full h-1.5 rounded-full appearance-none cursor-pointer disabled:cursor-not-allowed bg-surface-base [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
                style={{
                  background: `linear-gradient(to right, rgb(var(--accent-primary)) 0%, rgb(var(--accent-primary)) ${clickDelayFill}%, rgb(var(--interactive-muted)) ${clickDelayFill}%, rgb(var(--interactive-muted)) 100%)`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      <VideoSection />

      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">
          {t('settings:voice.processing.sectionTitle')}
        </div>
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5">
          <div className="flex items-center justify-between py-2">
            <div className="flex-1 mr-4">
              <div className="text-sm text-txt-primary">{t('settings:voice.processing.noiseSuppression.label')}</div>
              <div className="text-xs text-txt-tertiary">{t('settings:voice.processing.noiseSuppression.description')}</div>
            </div>
            <Toggle enabled={rnnoiseEnabled} onChange={setRnnoiseEnabled} />
          </div>

          <div className="flex items-center justify-between py-2">
            <div className="flex-1 mr-4">
              <div className="text-sm text-txt-primary">{t('settings:voice.processing.echoCancellation.label')}</div>
              <div className="text-xs text-txt-tertiary">{t('settings:voice.processing.echoCancellation.description')}</div>
            </div>
            <Toggle enabled={echoCancellation} onChange={setEchoCancellation} />
          </div>

          <div className="flex items-center justify-between py-2">
            <div className="flex-1 mr-4">
              <div className="text-sm text-txt-primary">{t('settings:voice.processing.autoGain.label')}</div>
              <div className="text-xs text-txt-tertiary">{t('settings:voice.processing.autoGain.description')}</div>
            </div>
            <Toggle enabled={autoGainControl} onChange={setAutoGainControl} />
          </div>
        </div>
      </div>
    </div>
  );
}
