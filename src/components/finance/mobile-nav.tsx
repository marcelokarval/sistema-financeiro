'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Ellipsis, Keyboard, Settings, X } from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { LanguageSwitcher } from '@/components/finance/language-switcher';
import { navigationItems, type QuietEntry } from '@/components/finance/sidebar';
import { useSafeTranslations } from '@/i18n/provider';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';

const shortcuts = navigationItems.slice(0, 4);

export function MobileNav({ entry = null, onTools, onPreferences }: {
  entry?: QuietEntry | null;
  onTools?: () => void;
  onPreferences?: () => void;
} = {}) {
  const currentView = useAppStore((state) => state.currentView);
  const navigateTo = useAppStore((state) => state.navigateTo);
  const [openEntry, setOpenEntry] = useState<QuietEntry | null>();
  const moreOpen = openEntry === entry;
  if (openEntry !== undefined && !moreOpen) setOpenEntry(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const next = useRef<(() => void) | null>(null);
  const previousEntry = useRef(entry);
  const navigated = useRef(false);
  // Voltar/avançar pode trocar apenas o filho: não comparar o hash nem currentView.
  useLayoutEffect(() => {
    if (previousEntry.current === entry) return;
    previousEntry.current = entry;
    navigated.current = true;
    next.current = null;
  }, [entry]);
  const t = useSafeTranslations('shell.navigation');
  const shortcutsLabel = useSafeTranslations('shell.quickActions');
  const inMore = !shortcuts.some(({ view }) => view === currentView);
  const leave = (action?: () => void) => { next.current = action ?? null; setOpenEntry(undefined); };
  const tabClass = 'h-[53px] min-w-0 flex-col gap-[3px] rounded-[9px] px-0 text-[.74rem] text-muted-foreground has-[>svg]:px-0 max-[366px]:text-[.68rem] [&_svg]:size-5';
  const currentClass = 'bg-(--ds-selected) font-semibold text-primary';

  return (
    <nav aria-label={t('mobileAriaLabel')} className="shrink-0 border-t border-border bg-card pb-[max(5px,env(safe-area-inset-bottom))] min-[901px]:hidden">
      <div className="grid grid-cols-5 px-[3px] pt-1">
        {shortcuts.map(({ view, icon: Icon }) => (
          <Button
            key={view}
            variant="ghost"
            aria-current={view === currentView ? 'page' : undefined}
            className={cn(tabClass, view === currentView && currentClass)}
            onClick={() => navigateTo({ view })}
          >
            <Icon aria-hidden="true" />
            {t(`items.${view}`)}
          </Button>
        ))}
        <Dialog open={moreOpen} onOpenChange={open => {
          if (open) navigated.current = false;
          setOpenEntry(open ? entry : undefined);
        }}>
          <DialogTrigger asChild>
            <Button ref={trigger} variant="ghost" className={cn(tabClass, inMore && currentClass)}>
              <Ellipsis aria-hidden="true" />
              {t('more')}
              {inMore && (
                <span className="sr-only">
                  : {t(`items.${currentView}`)} {t('currentPageSuffix')}
                </span>
              )}
            </Button>
          </DialogTrigger>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm" />
            <DialogPrimitive.Content data-slot="dialog-content" onCloseAutoFocus={event => {
              if (navigated.current) {
                event.preventDefault();
                // O portal ainda podia estar aberto quando o shell tentou focar o destino.
                if (typeof document !== 'undefined' && (document.activeElement === document.body || event.target === document.activeElement)) {
                  (document.querySelector<HTMLElement>('main h1[tabindex]') ?? document.querySelector('main'))?.focus({ preventScroll: true });
                }
                return;
              }
              const action = next.current;
              next.current = null;
              if (action) { event.preventDefault(); trigger.current?.focus(); action(); }
            }} className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-1.25rem)] w-[calc(100%-1rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-(--ds-overlay) pb-[max(15px,env(safe-area-inset-bottom))] shadow-lg motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:duration-150">
              <DialogClose asChild>
                <Button type="button" size="icon" variant="ghost" aria-label={t('closeMore')} className="absolute right-2 top-2 size-11">
                  <X aria-hidden="true" />
                </Button>
              </DialogClose>
              <DialogTitle className="border-b py-[18px] pr-14 pl-4 text-[1.1rem] font-semibold tracking-tight">{t('moreDestinations')}</DialogTitle>
              <DialogDescription className="sr-only">{t('moreDescription')}</DialogDescription>
              <nav aria-label={t('allDestinationsAriaLabel')} className="mx-[15px] grid grid-cols-2 gap-1 border-b py-[15px]">
                {navigationItems.map(({ view, icon: Icon }) => (
                  <Button
                    key={view}
                    variant="ghost"
                    aria-current={view === currentView ? 'page' : undefined}
                    data-quiet-destination={view}
                    className={cn('h-auto min-h-11 w-full justify-start gap-[7px] rounded-[10px] text-left text-[.83rem] whitespace-normal text-muted-foreground last:col-span-2 has-[>svg]:px-2 max-[366px]:text-[.78rem] max-[366px]:has-[>svg]:px-1.5', view === currentView && currentClass)}
                    onClick={() => leave(() => navigateTo({ view }))}
                  >
                    <Icon aria-hidden="true" />
                    {t(`items.${view}`)}
                  </Button>
                ))}
              </nav>
              <div className="flex flex-wrap gap-1.5 p-[15px]">
                <Button variant="secondary" className="h-11 border" onClick={() => leave(onPreferences)}><Settings aria-hidden="true" />{t('preferences')}</Button>
                <Button variant="secondary" className="h-11 border" onClick={() => leave(onTools)}><Keyboard aria-hidden="true" />{shortcutsLabel('shortcuts')}</Button>
              </div>
              <div className="px-[15px] pt-2">
                <p className="mb-2 text-xs font-medium">{t('languageSection')}</p>
                <LanguageSwitcher variant="full" className="h-11 border-(--ds-control)" />
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </Dialog>
      </div>
    </nav>
  );
}
