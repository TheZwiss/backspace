import { useTranslation } from 'react-i18next';

export function WebhookBadge({ name }: { name?: string }) {
  const { t } = useTranslation(['chat']);
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded bg-accent-primary/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent-lavender whitespace-nowrap">
      {t('chat:message.webhook')}
      {name && (
        <span className="max-w-[200px] truncate font-medium normal-case text-accent-lavender/90">({name})</span>
      )}
    </span>
  );
}
