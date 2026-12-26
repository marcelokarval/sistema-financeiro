'use client';

import { useEffect, useState } from 'react';

type Sources = Record<string, Promise<boolean>>;
type Reading = { required: Map<string, Promise<boolean> | boolean>; finish: (ok: boolean) => void };

/** Cada operação espera só suas fontes. Uma recarga substitui os GETs do mesmo recorte,
 * inclusive uma fonte já resolvida enquanto outra ainda está pendente. A publicação
 * dos dados continua protegida pela identidade/geração de cada consulta na tela. */
function createReadState() {
  const waiting = new Set<Reading>();
  function replace(sources: Sources) {
    for (const [key, request] of Object.entries(sources)) {
      for (const { required } of waiting) if (required.has(key)) required.set(key, request);
      void request.catch(() => false).then(ok => {
        for (const reading of waiting) {
          const { required, finish } = reading;
          if (required.get(key) !== request) continue;
          required.set(key, ok);
          const results = Array.from(required.values());
          if (results.every(result => typeof result === 'boolean')) {
            waiting.delete(reading);
            finish(results.every(Boolean));
          }
        }
      });
    }
  }
  return {
    replace,
    follow(sources: Sources) {
      return new Promise<boolean>(finish => {
        waiting.add({ required: new Map(Object.entries(sources)), finish });
        replace(sources);
      });
    },
    clear() {
      for (const reading of waiting) reading.finish(false);
      waiting.clear();
    },
  };
}

export function useQuietReadState() {
  const [reads] = useState(createReadState);
  useEffect(() => reads.clear, [reads]);
  return reads;
}
