import React from 'react';
import { MarkdownRenderer } from '../MarkdownRenderer';
import type { Embed } from '@backspace/shared';
import { useUIStore } from '../../../stores/uiStore';

export function WebhookEmbed({ embed }: { embed: Embed }) {
  const openImagePreview = useUIStore((s) => s.openImagePreview);
  return (
    <div className="flow-root max-w-[520px] rounded-lg bg-surface-channel border-l-4 border-border-hard p-3 text-sm text-txt-message break-words whitespace-pre-wrap space-y-2"
      style={{ borderLeftColor: embed.color ?? undefined }}>
      {embed.thumbnail && (
        <img src={embed.thumbnail} alt="" referrerPolicy="no-referrer" loading="lazy"
          onClick={() => embed.thumbnail && openImagePreview(embed.thumbnail)}
          className="float-right ml-3 w-16 h-16 object-cover rounded cursor-pointer hover:opacity-90 transition-opacity" />
      )}
      {embed.author && <div className="text-xs font-semibold"><MarkdownRenderer content={embed.author} /></div>}
      {embed.title && (
        <div className="font-semibold text-txt-primary">
          {embed.url ? (
            <a href={embed.url} target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">
              {embed.title}
            </a>
          ) : embed.title}
        </div>
      )}
      {embed.description && <div><MarkdownRenderer content={embed.description} /></div>}
      {!!embed.fields?.length && (
        <dl className="webhook-embed-fields">
          {embed.fields.map((field, index) => (
            <div key={index} className={field.inline ? 'min-w-0' : 'col-span-full'}>
              <dt className="font-semibold text-txt-primary"><MarkdownRenderer content={field.name} /></dt>
              <dd><MarkdownRenderer content={field.value} /></dd>
            </div>
          ))}
        </dl>
      )}
      {embed.image && (
        <img src={embed.image} alt="" referrerPolicy="no-referrer" loading="lazy"
          onClick={() => embed.image && openImagePreview(embed.image)}
          className="max-w-full max-h-80 rounded cursor-pointer hover:opacity-90 transition-opacity" />
      )}
      {embed.footer && <div className="text-xs text-txt-secondary"><MarkdownRenderer content={embed.footer} /></div>}
    </div>
  );
}
