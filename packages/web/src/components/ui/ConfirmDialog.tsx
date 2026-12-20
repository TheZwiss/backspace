import React, { useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { useTranslation } from 'react-i18next';
import { usePortalContainer } from '../../hooks/usePortalContainer';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string | React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger (default) and warning for destructive or risky actions; primary for a plain confirmation. */
  variant?: 'danger' | 'warning' | 'primary';
  loading?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  loading = false,
}: ConfirmDialogProps) {
  const { t } = useTranslation(['common']);
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && !loading) {
      e.stopPropagation();
      onClose();
    }
  }, [onClose, loading]);

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown, true);
      return () => document.removeEventListener('keydown', handleKeyDown, true);
    }
  }, [isOpen, handleKeyDown]);

  const portalContainer = usePortalContainer();

  if (!isOpen) return null;

  const confirmBg = {
    danger: 'bg-accent-rose hover:bg-accent-rose/80',
    warning: 'bg-accent-amber hover:bg-accent-amber/80',
    primary: 'bg-accent-primary hover:bg-accent-primary-hover',
  }[variant];

  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[10000] flex items-center justify-center animate-fade-in">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={() => { if (!loading) onClose(); }}
      />
      <div className="relative max-w-[440px] w-full mx-4 glass-modal rounded-xl animate-slide-up">
        <div className="p-5">
          <h3 className="text-lg font-semibold text-txt-primary mb-2">{title}</h3>
          <div className="text-sm text-txt-secondary mb-5 leading-relaxed">{description}</div>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              disabled={loading}
              className="flex-1 py-2.5 text-sm font-medium text-txt-secondary bg-interactive-hover hover:bg-interactive-selected rounded-lg transition-colors disabled:opacity-50"
            >
              {cancelLabel ?? t('common:actions.cancel')}
            </button>
            <button
              onClick={onConfirm}
              disabled={loading}
              className={`flex-1 py-2.5 ${confirmBg} text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50`}
            >
              {loading ? t('common:states.pleaseWait') : (confirmLabel ?? t('common:actions.confirm'))}
            </button>
          </div>
        </div>
      </div>
    </div>,
    portalContainer,
  );
}
