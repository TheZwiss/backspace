import { Toggle } from '../../ui/Toggle';

/** A setting switched on or off: its label and an optional hint, with the switch on the right. */
export function SwitchRow({
  label,
  hint,
  enabled,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm text-txt-primary">{label}</div>
        {hint && <p className="text-xs text-txt-tertiary mt-0.5">{hint}</p>}
      </div>
      <Toggle enabled={enabled} onChange={onChange} disabled={disabled} ariaLabel={label} />
    </div>
  );
}
