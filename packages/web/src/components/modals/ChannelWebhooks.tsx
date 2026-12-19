import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePortalContainer } from '../../hooks/usePortalContainer';
import { useTranslation } from 'react-i18next';
import type { ChannelWebhook, IssuedWebhook } from '@backspace/shared';
import { isVisibleSingleLine, MAX_CHANNEL_WEBHOOKS, WEBHOOK_NAME_MAX_LENGTH } from '@backspace/shared/src/constants';
import { getApiForOrigin } from '../../utils/crossStoreResolvers';
import { describeError } from '../../i18n/errors';
import { resolveAssetUrl } from '../../utils/assetUrls';
import { useTransferStore } from '../../stores/transferStore';
import { waitForTransferAttachment } from '../../utils/waitForTransfer';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ImageCropModal } from '../ui/ImageCropModal';

type Props = { channelId: string; origin: string; canIssue: boolean };
type Confirmation = { hook: ChannelWebhook; action: 'rotate' | 'delete' };
type AvatarMode = 'file' | 'url';

// Server-side limits: png/jpeg/webp, ≤1MB.
const AVATAR_MAX_BYTES = 1024 * 1024;
const AVATAR_MIMETYPES = ['image/png', 'image/jpeg', 'image/webp'];

const button = 'rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50 hover:bg-interactive-hover';
const primary = 'rounded-lg px-3 py-1.5 text-sm font-semibold text-white bg-accent-primary hover:bg-accent-primary/80 disabled:opacity-50';

function WebhookLinks({ url, onClose }: { url: string; onClose: () => void }) {
  const { t } = useTranslation(['spaces', 'common']);
  const [copied, setCopied] = useState('');
  const [failed, setFailed] = useState(false);

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(link);
      setFailed(false);
    } catch {
      setFailed(true);
      setCopied('');
    }
  }

  return (
    <div className="rounded-xl bg-surface-channel p-4 space-y-3">
      <p className="text-sm text-accent-amber">{t('spaces:webhooks.secret')}</p>
      {[url, url + '/slack'].map(link => {
        const label = link === url ? t('spaces:webhooks.discord') : t('spaces:webhooks.slack');
        return (
          <div key={link}>
            <label className="text-xs font-semibold text-txt-secondary">
              {label}
              <input readOnly value={link} onFocus={e => e.currentTarget.select()}
                className="input-standard mt-1 p-2 rounded-lg w-full font-mono text-xs" />
            </label>
            <button type="button" className={button + ' text-accent-lavender'} onClick={() => copy(link)}>
              {copied === link ? t('common:actions.copied') : t('common:actions.copy')}
            </button>
          </div>
        );
      })}
      {failed && <p role="alert" className="text-txt-danger text-sm">{t('spaces:webhooks.copyFailed')}</p>}
      <button className={primary} onClick={onClose}>{t('common:actions.done')}</button>
    </div>
  );
}

export function ChannelWebhooks({ channelId, origin, canIssue }: Props) {
  const { t } = useTranslation(['spaces', 'common']);
  const [hooks, setHooks] = useState<ChannelWebhook[]>();
  const [editing, setEditing] = useState<ChannelWebhook | 'new'>();
  const [confirm, setConfirm] = useState<Confirmation>();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [reload, setReload] = useState(0);
  const portal = usePortalContainer();
  const [avatarValue, setAvatarValue] = useState('');
  const [avatarMode, setAvatarMode] = useState<AvatarMode>('file');
  const [avatarFile, setAvatarFile] = useState<{ blob: Blob; preview: string } | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    getApiForOrigin(origin).webhooks.list(channelId).then(
      rows => { if (active) setHooks(rows); },
      err => { if (active) setError(describeError(err)); },
    );
    return () => { active = false; };
  }, [channelId, origin, reload]);

  function webhookUrl(id: string, token: string) {
    return new URL(`/api/webhooks/${id}/${token}`, origin || window.location.origin).href;
  }

  async function copyUrl(id: string, format: 'discord' | 'slack') {
    setBusy(true);
    setError('');
    setCopied('');
    try {
      const { token } = await getApiForOrigin(origin).webhooks.token(channelId, id);
      const base = webhookUrl(id, token);
      try {
        await navigator.clipboard.writeText(format === 'slack' ? base + '/slack' : base);
        setCopied(id + format);
      } catch {
        setUrl(base);
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  function issued({ token, ...hook }: IssuedWebhook) {
    setCopied('');
    setUrl(webhookUrl(hook.id, token));
    return hook;
  }

  async function change(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
      setEditing(undefined);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setConfirm(undefined);
      setBusy(false);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;
    if (!AVATAR_MIMETYPES.includes(file.type)) {
      setError(t('spaces:webhooks.avatarInvalidFile'));
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setError(t('spaces:webhooks.avatarTooLarge', { max: 1 }));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setError(t('spaces:webhooks.avatarInvalidFile'));
    reader.onload = () => { setError(''); setCropSrc(String(reader.result)); };
    reader.readAsDataURL(file);
  }

  function beginEdit(hook: ChannelWebhook | 'new') {
    setAvatarFile(null);
    setAvatarValue(hook === 'new' ? '' : hook.avatarUrl ?? '');
    setAvatarMode(hook !== 'new' && hook.avatarUrl?.startsWith('https://') ? 'url' : 'file');
    setCropSrc(null);
    setError('');
    setEditing(hook);
  }

  function handleCropComplete(blob: Blob) {
    setAvatarFile({ blob, preview: URL.createObjectURL(blob) });
    setCropSrc(null);
  }

  function handleRemoveAvatar() {
    setAvatarFile(null);
    setAvatarValue('');
  }

  useEffect(() => {
    if (!cropSrc) return;
    const closeCrop = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      setCropSrc(null);
    };
    window.addEventListener('keydown', closeCrop, true);
    return () => window.removeEventListener('keydown', closeCrop, true);
  }, [cropSrc]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get('name')).trim();
    if (!isVisibleSingleLine(name)) {
      setError(t('spaces:webhooks.invalidName'));
      return;
    }
    void change(async () => {
      let avatarUrl: string | null;
      if (avatarMode === 'file' && avatarFile) {
        // Claim a fresh upload; the server deletes the attachment row once the
        // webhook owns the file.
        const file = new File([avatarFile.blob], avatarFile.blob.type === 'image/png' ? 'webhook-avatar.png' : 'webhook-avatar.webp', {
          type: avatarFile.blob.type || 'image/webp',
        });
        const tid = await useTransferStore.getState().startUpload(file, { tray: false, origin });
        const { filename } = await waitForTransferAttachment(tid);
        avatarUrl = `/api/uploads/${filename}`;
      } else {
        avatarUrl = avatarValue.trim() || null;
      }
      const api = getApiForOrigin(origin).webhooks;
      if (editing === 'new') {
        const hook = issued(await api.create(channelId, { name, avatarUrl }));
        setHooks(rows => [hook, ...(rows ?? [])]);
      } else if (editing) {
        const hook = await api.update(channelId, editing.id, { name, avatarUrl });
        setHooks(rows => rows?.map(row => row.id === hook.id ? hook : row));
      }
    });
  }

  useEffect(() => {
    return () => { if (avatarFile) URL.revokeObjectURL(avatarFile.preview); };
  }, [avatarFile]);

  function applyConfirmation() {
    if (!confirm) return;
    const { hook, action } = confirm;
    return change(async () => {
      const api = getApiForOrigin(origin).webhooks;
      if (action === 'delete') {
        await api.delete(channelId, hook.id);
        setHooks(rows => rows?.filter(row => row.id !== hook.id));
      } else {
        const updated = issued(await api.rotate(channelId, hook.id));
        setHooks(rows => rows?.map(row => row.id === hook.id ? updated : row));
      }
    });
  }

  if (url) return <WebhookLinks url={url} onClose={() => setUrl('')} />;
  const rotating = confirm?.action === 'rotate';
  const draft = editing === 'new' ? undefined : editing;
  return (
    <div className="space-y-4 text-txt-primary">
      <p className="text-sm text-txt-secondary">{t('spaces:webhooks.description')}</p>
      {error && <p role="alert" className="text-txt-danger text-sm">{error}</p>}
      {!hooks ? (
        error
          ? <button className={button} onClick={() => { setError(''); setReload(reload + 1); }}>{t('common:actions.retry')}</button>
          : <p className="text-sm">{t('common:states.loading')}</p>
      ) : editing ? (
        <form onSubmit={save}><fieldset disabled={busy} className="space-y-3">
          <label className="block text-sm font-medium">
            {t('spaces:webhooks.name')}
            <input name="name" required maxLength={WEBHOOK_NAME_MAX_LENGTH} defaultValue={draft?.name}
              className="input-standard w-full mt-1 p-2 rounded-lg" />
          </label>
          <div>
            <span className="block text-sm font-medium">{t('spaces:webhooks.avatar')}</span>
            <div className="flex gap-1 mt-1 p-1 rounded-lg bg-surface-input">
              {(['file', 'url'] as const).map(mode => (
                <button key={mode} type="button"
                  className={`flex-1 rounded-md px-2 py-1 text-sm font-medium ${avatarMode === mode
                    ? 'bg-interactive-selected text-txt-primary'
                    : 'text-txt-secondary hover:text-txt-primary'}`}
                  onClick={() => { setAvatarMode(mode); setError(''); }}>
                  {mode === 'file' ? t('spaces:webhooks.avatarFile') : t('spaces:webhooks.avatarUrl')}
                </button>
              ))}
            </div>
            {avatarMode === 'file' ? (
              <div className="flex items-center gap-3 mt-2">
                <Avatar name={draft?.name ?? '?'}
                  src={avatarFile?.preview ?? resolveAssetUrl(avatarValue, origin) ?? null}
                  size={40} />
                <div className="flex flex-wrap gap-1">
                  <input ref={fileInputRef} type="file" accept={AVATAR_MIMETYPES.join(',')}
                    className="hidden" aria-label={t('spaces:webhooks.avatarChoose')}
                    onChange={handleFileSelect} />
                  <button type="button" className={button}
                    onClick={() => fileInputRef.current?.click()}>
                    {t('spaces:webhooks.avatarChoose')}
                  </button>
                  {(avatarFile || avatarValue) && (
                    <button type="button" className={button + ' text-accent-rose'} onClick={handleRemoveAvatar}>
                      {t('spaces:webhooks.avatarRemove')}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-2 space-y-1.5">
                <input name="avatarUrl" type="text" pattern="https://.+|/api/uploads/[0-9]+[.](webp|png|jpe?g)" maxLength={2048}
                  aria-label={t('spaces:webhooks.avatarHint')}
                  value={avatarValue}
                  onChange={event => setAvatarValue(event.target.value)}
                  className="input-standard w-full p-2 rounded-lg" />
                <p className="text-xs text-txt-tertiary">{t('spaces:webhooks.avatarHint')}</p>
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <button className={primary} disabled={busy}>{draft ? t('common:actions.save') : t('spaces:webhooks.create')}</button>
            <button type="button" className={button} disabled={busy}
              onClick={() => { setEditing(undefined); setError(''); }}>{t('common:actions.cancel')}</button>
          </div>
        </fieldset></form>
      ) : (
        <>
          {canIssue && hooks.length < MAX_CHANNEL_WEBHOOKS && (
            <button className={primary} onClick={() => beginEdit('new')}>{t('spaces:webhooks.create')}</button>
          )}
          {hooks.map(hook => (
            <div key={hook.id} className="rounded-xl bg-surface-channel p-3 space-y-2">
              <div className="flex items-center gap-2">
                <Avatar name={hook.name} userId={`webhook:${hook.id}`}
                  src={resolveAssetUrl(hook.avatarUrl, origin) ?? null} size={32} />
                <span className="font-semibold truncate">{hook.name}</span>
              </div>
              {canIssue && (
                <div className="flex flex-wrap gap-1">
                  {(['discord', 'slack'] as const).map(format => (
                    <button key={format} type="button" className={button + ' text-accent-lavender bg-interactive-hover'}
                      disabled={busy} onClick={() => copyUrl(hook.id, format)}>
                      {copied === hook.id + format ? t('common:actions.copied')
                        : format === 'discord' ? t('spaces:webhooks.copyDiscord') : t('spaces:webhooks.copySlack')}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap">
                <button className={button} onClick={() => beginEdit(hook)}>{t('common:actions.edit')}</button>
                {canIssue && <button className={button} onClick={() => setConfirm({ hook, action: 'rotate' })}>{t('spaces:webhooks.rotate')}</button>}
                <button className={button + ' text-accent-rose'} onClick={() => setConfirm({ hook, action: 'delete' })}>{t('common:actions.delete')}</button>
              </div>
            </div>
          ))}
        </>
      )}
      <ConfirmDialog isOpen={!!confirm} onClose={() => setConfirm(undefined)} onConfirm={applyConfirmation}
        loading={busy} title={rotating ? t('spaces:webhooks.rotate') : t('spaces:webhooks.remove')}
        description={t('spaces:webhooks.revoke', { name: confirm?.hook.name })}
        confirmLabel={rotating ? t('spaces:webhooks.rotate') : t('common:actions.delete')} />
      {createPortal(<ImageCropModal
        isOpen={cropSrc !== null}
        onClose={() => setCropSrc(null)}
        imageSrc={cropSrc ?? ''}
        onCropComplete={handleCropComplete}
        cropShape="round"
        aspectRatio={1}
        maxOutputDimension={256}
      />, portal)}
    </div>
  );
}
