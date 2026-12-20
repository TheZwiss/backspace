import type { Space } from '@backspace/shared';
import { useOwnerGroupName } from '../../utils/ownerGroupName';

/**
 * The crown beside the owner's name in the member list, shown when the owner
 * display asks for it (`OwnerDisplay.crown`). It names the owner group the way
 * its heading does: the owner title, or the translated "Owner".
 */
export function OwnerCrown({ space, dimmed = false }: { space: Pick<Space, 'ownerTitle'>; dimmed?: boolean }) {
  const label = useOwnerGroupName(space);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="currentColor"
      className={`shrink-0 text-accent-amber ${dimmed ? 'opacity-60' : ''}`}
    >
      <title>{label}</title>
      <path d="M2.5 7.5l4.8 3.9L12 4l4.7 7.4 4.8-3.9-2 11H4.5l-2-11zM5 20.5h14V22H5v-1.5z" />
    </svg>
  );
}
