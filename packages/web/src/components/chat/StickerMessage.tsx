import { useTranslation } from 'react-i18next';
import { stickerUrl } from '@backspace/shared/src/stickers';
import { useOpenImagePreview } from './messageImagePreview';

export function StickerMessage({ token }: { token: string }) {
  const { t } = useTranslation('chat');
  const openImagePreview = useOpenImagePreview();
  const url = stickerUrl(token)!;
  return <div className="max-w-[240px]">
    <button type="button" onClick={(e) => openImagePreview(url, e.currentTarget.querySelector('img'))} aria-label={t('stickers.preview')}>
      <img data-sticker-source={token} src={url} alt={t('stickers.sticker')} className="max-w-full max-h-[240px] object-contain" loading="lazy" />
    </button>
  </div>;
}
