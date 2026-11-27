import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { serverWake } from '../services/serverWake';

/**
 * « Le serveur démarre… » pendant le réveil de l'hébergement (voir services/serverWake.js).
 * Zone annoncée en permanence (aria-live), vide le reste du temps ; jamais bloquante : aucun focus
 * déplacé, les clics traversent (pointer-events-none), la requête continue normalement.
 */
export default function ServerWakeNotice({ wake = serverWake }) {
  const { t } = useTranslation('common');
  const waking = useSyncExternalStore(wake.subscribe, wake.isWaking, wake.isWaking);

  // Petits écrans : en bas à gauche, à côté du robot de l'assistant (en haut, il cacherait l'en-tête,
  // le choix de la langue ou le bouton principal). Grand écran (lg) : en haut au centre, zone libre.
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-60 flex justify-start pb-[max(1rem,env(safe-area-inset-bottom))] pl-3 pr-28 sm:pr-40 lg:bottom-auto lg:top-0 lg:justify-center lg:px-3 lg:pb-0 lg:pt-3"
    >
      {waking && (
        <p className="flex max-w-md items-start gap-3 rounded-xl bg-white px-4 py-3 text-sm text-slate-700 shadow-lg ring-1 ring-slate-900/10">
          <span
            className="mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 border-slate-300 border-t-slate-700 motion-safe:animate-spin"
            aria-hidden="true"
          />
          <span>
            <strong className="block font-semibold text-slate-900">{t('serverWake.title')}</strong>
            {t('serverWake.detail')}
          </span>
        </p>
      )}
    </div>
  );
}
