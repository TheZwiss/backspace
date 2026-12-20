import { useTranslation } from 'react-i18next';

/** The colours offered as one click in the role and owner editors. */
export const PRESET_COLORS = [
  '#b9bbbe', '#a5f3c4', '#ffc9a9', '#c4b5fd', '#93c5fd',
  '#fbbf24', '#fda4af', '#f87171', '#60a5fa', '#34d399',
];

const HEX_DRAFT = /^#[0-9a-fA-F]{0,6}$/;

/**
 * A colour chooser: the presets, the system picker and a hex field. `value`
 * null means "no colour of its own" and is offered only with `onReset` (the
 * owner's default rose): then a Default chip clears the choice, and the
 * picker starts from `fallback`.
 */
export function ColorField({
  label,
  value,
  onChange,
  fallback = '#b9bbbe',
  onReset,
}: {
  label: string;
  value: string | null;
  onChange: (color: string) => void;
  fallback?: string;
  onReset?: () => void;
}) {
  const { t } = useTranslation('spaces');
  const shown = value ?? fallback;
  return (
    <div>
      <label className="block text-xs text-txt-secondary mb-1.5">{label}</label>
      <div className="flex items-center gap-2 flex-wrap">
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            aria-pressed={value === null}
            className={`h-7 px-2.5 rounded-full text-xs border-2 transition-all ${
              value === null ? 'border-white text-txt-primary' : 'border-transparent text-txt-secondary hover:text-txt-primary bg-white/[0.04]'
            }`}
          >
            {t('roles.owner.colorDefault')}
          </button>
        )}
        {PRESET_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
            className={`w-7 h-7 rounded-full border-2 transition-all ${
              value === c ? 'border-white scale-110' : 'border-transparent hover:scale-105'
            }`}
            style={{ backgroundColor: c }}
          />
        ))}
        <label className="relative w-7 h-7 rounded-full border-2 border-border-soft hover:border-accent-primary transition-colors cursor-pointer overflow-hidden">
          <input
            type="color"
            value={shown}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
          <div className="w-full h-full rounded-full bg-gradient-to-br from-red-400 via-green-400 to-blue-400" />
        </label>
        <input
          type="text"
          value={value ?? ''}
          placeholder={value === null ? t('roles.owner.colorDefault') : undefined}
          onChange={(e) => {
            const v = e.target.value;
            if (HEX_DRAFT.test(v)) onChange(v);
          }}
          className="input-standard w-24 px-2 py-1 text-xs font-mono"
          maxLength={7}
        />
      </div>
    </div>
  );
}
