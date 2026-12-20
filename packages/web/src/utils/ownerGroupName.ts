import { useTranslation } from 'react-i18next';
import type { Space } from '@backspace/shared';
import { ownerGroupTitle } from './memberGroups';

/**
 * The owner group's name as every surface shows it: the owner title the
 * space's host stores, or the translated "Owner". The member list heading,
 * the owner group mention, the mention picker and the profile badge all read
 * it here.
 */
export function useOwnerGroupName(space: Pick<Space, 'ownerTitle'> | undefined): string {
  const { t } = useTranslation('spaces');
  return (space ? ownerGroupTitle(space) : null) ?? t('members.groups.owner');
}
