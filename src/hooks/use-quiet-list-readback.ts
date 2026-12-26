'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { QuietAction } from '@/components/shared/quiet-feedback';

type Reader = (isCurrent: () => boolean, generation: number) => Promise<boolean>;

/** A gravação espera a lista vigente, não o transporte do primeiro GET. */
export function useQuietListReadback(action: QuietAction, read: Reader) {
  const generation = useRef(0);
  const [dismissed, setDismissed] = useState<QuietAction | null>(null);
  const active = useRef<{ action: QuietAction; read: Reader } | null>(null);
  const waiting = useRef(new Set<(ok: boolean) => void>());
  const finish = useCallback((ok: boolean) => {
    for (const resolve of waiting.current) resolve(ok);
    waiting.current.clear();
  }, []);

  useEffect(() => { active.current = { action, read }; }, [action, read]);
  useEffect(() => () => {
    active.current = null;
    generation.current++;
    finish(false);
  }, [finish]);

  const request = useCallback(async () => {
    if (!active.current) return finish(false);
    const id = ++generation.current;
    const isCurrent = () => id === generation.current;
    const ok = await active.current.read(isCurrent, id).catch(() => false);
    if (isCurrent()) finish(ok);
  }, [finish]);

  const readback = useCallback(() => new Promise<boolean>(resolve => {
    waiting.current.add(resolve);
    void request();
  }), [request]);

  const load = useCallback(() => {
    const state = active.current?.action;
    // A confirmação expira, mas o mesmo formulário conferido não pode reenviar.
    if (state?.status === 'checked') setDismissed(state);
    if (state?.status === 'saved') state.reset();
    // Só uma gravação confirmada pode ser recuperada sem clicar em Conferir registro.
    if (state?.status === 'readback') return state.onReadback();
    return request();
  }, [request]);

  // Uma coleção vazia anterior à confirmação não descreve mais o resultado atual.
  const recovering = action.status === 'refreshing' || action.status === 'readback';
  return { load, readback, generation, recovering, feedbackStatus: dismissed === action ? 'idle' as const : action.status };
}
