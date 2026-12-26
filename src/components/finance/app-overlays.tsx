'use client';

import type { RefObject } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AIAdvisor } from '@/components/finance/ai-advisor';
import { GlobalSearch, type SearchResultType } from '@/components/finance/global-search';
import { QuietSensitive } from '@/components/shared/quiet-feedback';
import { useSafeTranslations } from '@/i18n/provider';

export interface AppOverlaysProps {
  advisorDialogRef: RefObject<HTMLDialogElement | null>;
  aiAssistantVisible: boolean;
  advisorOpened: boolean;
  onCloseAdvisor: () => void;
  onAdvisorDialogClose: () => void;
  showSearch: boolean;
  onCloseSearch: () => void;
  onRestoreSearchFocus?: () => void;
  onSelectSearch: (type: SearchResultType, id: string, meta?: { accountId?: string }) => void;
}

/** Shell overlays hosting the on-demand AI advisor dialog and the global search dialog. */
export function AppOverlays({
  advisorDialogRef,
  aiAssistantVisible,
  advisorOpened,
  onCloseAdvisor,
  onAdvisorDialogClose,
  showSearch,
  onCloseSearch,
  onRestoreSearchFocus,
  onSelectSearch,
}: AppOverlaysProps) {
  const t = useSafeTranslations('shell.advisorDialog');

  return (
    <>
      <dialog
        ref={advisorDialogRef}
        inert={!aiAssistantVisible}
        aria-labelledby="advisor-title"
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === event.currentTarget) onCloseAdvisor();
        }}
        onCancel={(event) => {
          event.preventDefault();
          onCloseAdvisor();
        }}
        onClose={onAdvisorDialogClose}
      >
        <div className="p-4">
          <h2 id="advisor-title" className="sr-only">{t('title')}</h2>
          <div className="mb-2 flex justify-end">
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={t('close')}
              onClick={onCloseAdvisor}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          {(advisorOpened || aiAssistantVisible) && <QuietSensitive fallback={null}><AIAdvisor /></QuietSensitive>}
        </div>
      </dialog>

      <GlobalSearch
        isOpen={showSearch}
        onClose={onCloseSearch}
        onRestoreFocus={onRestoreSearchFocus}
        onSelect={onSelectSearch}
      />
    </>
  );
}
