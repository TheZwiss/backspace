import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OwnerDisplay } from '@backspace/shared';
import { MAX_OWNER_TITLE_LENGTH, normalizeOwnerTitle } from '@backspace/shared/src/constants.js';
import { useSpaceStore, type TaggedSpace } from '../../../stores/spaceStore';
import { useUIStore } from '../../../stores/uiStore';
import { describeError } from '../../../i18n/errors';
import { ownerColor, ownerDisplayOf, ownerGroupTitle } from '../../../utils/memberGroups';
import { useOwnerGroupName } from '../../../utils/ownerGroupName';
import { myUserIdInSpace } from '../../../utils/roleHierarchy';
import { usePermissionNames } from '../../ui/OverrideEntry';
import { LockNote } from '../../ui/LockNote';
import { ColorField } from './ColorField';
import { SwitchRow } from './SwitchRow';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function sameDisplay(a: OwnerDisplay, b: OwnerDisplay): boolean {
  return a.hoisted === b.hoisted && a.color === b.color && a.colorOverridesRoles === b.colorOverridesRoles
    && a.crown === b.crown && a.mentionable === b.mentionable;
}

/** The crown drawn on the owner entry; the member list draws the same one (`OwnerCrown`). */
function CrownIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" className="shrink-0 text-accent-amber">
      <path d="M2.5 7.5l4.8 3.9L12 4l4.7 7.4 4.8-3.9-2 11H4.5l-2-11zM5 20.5h14V22H5v-1.5z" />
    </svg>
  );
}

/**
 * The owner's entry above the role list: the owner group by name and colour.
 * It opens the owner display editor. The owner is not a role and has no
 * place in the order: they rank above every role and hold every permission.
 */
export function OwnerDisplayEntry({ space, onOpen }: { space: TaggedSpace; onOpen: () => void }) {
  const { t } = useTranslation('spaces');
  const name = useOwnerGroupName(space);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full flex items-center gap-2.5 px-2 py-2 rounded text-left hover:bg-interactive-hover transition-colors"
    >
      <CrownIcon />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium truncate" style={{ color: ownerColor(space) }}>{name}</span>
        <span className="block text-xs text-txt-tertiary">{t('roles.owner.entryHint')}</span>
      </span>
      <svg aria-hidden="true" className="w-4 h-4 shrink-0 text-txt-tertiary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}

/**
 * The owner display editor (docs/systems/spaces.md, "Owner display"): the
 * owner group's name (the owner title), the owner's colour, and the switches
 * of `OwnerDisplay`. Every member who can open the Roles panel sees it; only
 * the owner can change it, as the server enforces. One save writes the title
 * and the display together.
 */
export function OwnerDisplayEditView({ space, onBack }: { space: TaggedSpace; onBack: () => void }) {
  const { t } = useTranslation(['spaces', 'common', 'errors']);
  const permissionNames = usePermissionNames();
  const updateSpace = useSpaceStore((s) => s.updateSpace);
  const addToast = useUIStore((s) => s.addToast);
  const isOwner = myUserIdInSpace(space) === space.ownerId;
  const stored = ownerDisplayOf(space);
  const storedTitle = ownerGroupTitle(space) ?? '';

  const [title, setTitle] = useState(storedTitle);
  const [draft, setDraft] = useState<OwnerDisplay>(stored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // A change saved elsewhere (another session of the owner) shows here while
  // there is no local edit of the same value, instead of reading as one.
  const [synced, setSynced] = useState({ title: storedTitle, display: stored });
  if (synced.title !== storedTitle || !sameDisplay(synced.display, stored)) {
    setSynced({ title: storedTitle, display: stored });
    if (title.trim() === synced.title) setTitle(storedTitle);
    if (sameDisplay(draft, synced.display)) setDraft(stored);
  }

  const set = <K extends keyof OwnerDisplay>(key: K, value: OwnerDisplay[K]) => setDraft((prev) => ({ ...prev, [key]: value }));

  const displayPatch: Partial<OwnerDisplay> = {};
  for (const key of Object.keys(stored) as (keyof OwnerDisplay)[]) {
    if (draft[key] !== stored[key]) (displayPatch as Record<string, unknown>)[key] = draft[key];
  }
  const titleChanged = title.trim() !== storedTitle;
  const hasChanges = titleChanged || Object.keys(displayPatch).length > 0;
  const colorIncomplete = draft.color !== null && !HEX_COLOR.test(draft.color);

  const save = async () => {
    setError('');
    // The server's own rules, so both refuse the same values. A blank title
    // goes back to the translated default.
    let ownerTitle: string | null | undefined;
    if (titleChanged) {
      ownerTitle = title.trim() === '' ? null : normalizeOwnerTitle(title);
      if (ownerTitle === undefined) {
        setError(t('errors:space_owner_title_invalid', { max: MAX_OWNER_TITLE_LENGTH }));
        return;
      }
    }
    if (colorIncomplete) {
      setError(t('errors:space_owner_display_invalid'));
      return;
    }
    setSaving(true);
    try {
      await updateSpace(space.id, {
        ...(ownerTitle !== undefined ? { ownerTitle } : {}),
        ...(Object.keys(displayPatch).length > 0 ? { ownerDisplay: displayPatch } : {}),
      });
      setTitle(ownerTitle === undefined ? storedTitle : (ownerTitle ?? ''));
      addToast(t('spaces:roles.owner.saved'), 'success', 2000);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setTitle(storedTitle);
    setDraft(stored);
    setError('');
  };

  return (
    <div className="space-y-5">
      <div className="sticky top-0 z-10 pointer-events-none pb-3">
        <button
          type="button"
          onClick={onBack}
          className="glass-bubble rounded-full px-3 py-1.5 flex items-center gap-1 text-sm text-txt-tertiary hover:text-txt-secondary transition-colors pointer-events-auto"
        >
          <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          {t('spaces:roles.backToList')}
        </button>
      </div>

      <h2 className="text-lg font-semibold text-txt-primary">{t('spaces:roles.owner.title')}</h2>
      {!isOwner && <LockNote>{t('spaces:roles.owner.ownerOnly')}</LockNote>}
      <p className="text-xs text-txt-tertiary">{t('spaces:roles.owner.rolesNote')}</p>

      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">{t('spaces:roles.identity')}</div>
        {/* A disabled fieldset disables every control inside it. */}
        <fieldset disabled={!isOwner} className={`rounded-lg bg-white/[0.02] p-3.5 space-y-4 min-w-0 ${isOwner ? '' : 'opacity-60'}`}>
          <div>
            <label htmlFor="owner-display-title" className="block text-xs text-txt-secondary mb-1.5">
              {t('spaces:members.ownerTitle.label')}
            </label>
            <input
              id="owner-display-title"
              type="text"
              value={title}
              maxLength={MAX_OWNER_TITLE_LENGTH}
              placeholder={t('spaces:members.groups.owner')}
              onChange={(e) => setTitle(e.target.value)}
              className="input-standard w-full"
            />
          </div>
          <ColorField
            label={t('spaces:roles.owner.colorLabel')}
            value={draft.color}
            fallback="#fda4af"
            onChange={(color) => set('color', color)}
            onReset={() => set('color', null)}
          />
        </fieldset>
      </div>

      <div>
        <div className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">{t('spaces:roles.owner.display')}</div>
        <fieldset disabled={!isOwner} className={`rounded-lg bg-white/[0.02] p-3.5 space-y-4 min-w-0 ${isOwner ? '' : 'opacity-60'}`}>
          <SwitchRow label={t('spaces:roles.owner.hoisted')} enabled={draft.hoisted} onChange={(v) => set('hoisted', v)} disabled={!isOwner} />
          <SwitchRow label={t('spaces:roles.owner.colorOverrides')} enabled={draft.colorOverridesRoles} onChange={(v) => set('colorOverridesRoles', v)} disabled={!isOwner} />
          <SwitchRow label={t('spaces:roles.owner.crown')} enabled={draft.crown} onChange={(v) => set('crown', v)} disabled={!isOwner} />
          <SwitchRow
            label={t('spaces:roles.owner.mentionable')}
            hint={t('spaces:roles.mentionableHint', { permission: permissionNames.MENTION_EVERYONE })}
            enabled={draft.mentionable}
            onChange={(v) => set('mentionable', v)}
            disabled={!isOwner}
          />
        </fieldset>
      </div>

      {error && (
        <div className="p-2 bg-accent-rose/10 border border-accent-rose/30 rounded text-txt-danger text-sm">{error}</div>
      )}
      {isOwner && hasChanges && (
        <div className="sticky bottom-0 z-10 pointer-events-none">
          <div className="flex justify-center pt-3 pb-1">
            <div className="glass-bubble rounded-full px-4 py-2 flex items-center gap-2 pointer-events-auto animate-slide-up">
              <button
                type="button"
                onClick={discard}
                className="px-3 py-1 text-sm text-txt-tertiary hover:text-txt-secondary transition-colors"
              >
                {t('spaces:settings.discardChanges')}
              </button>
              <button
                type="button"
                onClick={() => { void save(); }}
                disabled={saving || colorIncomplete}
                className="px-3 py-1.5 bg-accent-primary hover:bg-accent-primary/80 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-50"
              >
                {saving ? t('common:states.saving') : t('common:actions.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
