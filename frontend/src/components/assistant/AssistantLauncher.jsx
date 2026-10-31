import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Mascotte : robot blanc sur disque bleu nuit, yeux et bulle « HI! » turquoise. */
function Mascot() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false" className="h-full w-full drop-shadow-lg">
      <defs>
        <clipPath id="assistant-mascot-disc">
          <circle cx="56" cy="66" r="46" />
        </clipPath>
      </defs>
      <circle cx="56" cy="66" r="46" fill="#020b3f" />
      <g clipPath="url(#assistant-mascot-disc)">
        <path d="M28 114 Q31 90 56 90 Q81 90 84 114 Z" fill="#e3ecf6" />
      </g>
      <line x1="56" y1="32" x2="56" y2="44" stroke="#e3ecf6" strokeWidth="2.5" />
      <circle cx="56" cy="30" r="4.5" fill="#e3ecf6" />
      <rect x="22" y="56" width="10" height="18" rx="5" fill="#c9dcf0" />
      <rect x="80" y="56" width="10" height="18" rx="5" fill="#c9dcf0" />
      <rect x="28" y="44" width="56" height="42" rx="21" fill="#ffffff" />
      <rect x="34" y="54" width="44" height="22" rx="11" fill="#020b3f" />
      <circle cx="47" cy="65" r="4.5" fill="#1ee7f2" />
      <circle cx="65" cy="65" r="4.5" fill="#1ee7f2" />
      <path d="M78 6 H104 a12 12 0 0 1 12 12 v4 a12 12 0 0 1 -12 12 H92 L82 44 L84 34 H78 a12 12 0 0 1 -12 -12 v-4 a12 12 0 0 1 12 -12 z" fill="#1ee7f2" />
      <text x="91" y="27" textAnchor="middle" fontSize="15" fontWeight="800" fill="#020b3f" fontFamily="system-ui, sans-serif">
        HI!
      </text>
    </svg>
  );
}

// Distance (px) entre le pointeur et le bord du bouton à partir de laquelle il s'agite.
export const PROXIMITY_PX = 90;

/**
 * Bouton flottant de l'assistant, fixé dans le coin inférieur droit (sous le panneau, au-dessus de la page).
 * Il flotte doucement au repos, émet trois ondes à l'arrivée pour attirer l'œil et s'agite quand le pointeur
 * s'en approche. Aucune animation avec « réduire les animations » ; pas d'agitation au toucher (pas de survol).
 */
export default function AssistantLauncher({ open, onOpen }) {
  const { t } = useTranslation('assistant');
  const buttonRef = useRef(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const handleMove = (event) => {
      if (event.pointerType === 'touch') return;
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dx = Math.max(rect.left - event.clientX, 0, event.clientX - rect.right);
      const dy = Math.max(rect.top - event.clientY, 0, event.clientY - rect.bottom);
      setNear(Math.hypot(dx, dy) <= PROXIMITY_PX);
    };
    const handleLeave = () => setNear(false);
    window.addEventListener('pointermove', handleMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', handleLeave);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      document.documentElement.removeEventListener('pointerleave', handleLeave);
    };
  }, []);

  return (
    <div className="group fixed bottom-4 right-4 z-40 print:hidden sm:bottom-6 sm:right-6">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-full top-1/2 mr-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none max-sm:hidden"
      >
        {t('title')}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[10%] bottom-[8%] top-[22%] rounded-full bg-cyan-400/40 motion-safe:animate-[ping_2s_cubic-bezier(0,0,0.2,1)_3] motion-reduce:hidden"
      />
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('open')}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-near={near ? 'true' : undefined}
        onClick={onOpen}
        className={`relative block h-[84px] w-[84px] cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-400 sm:h-28 sm:w-28 ${
          near ? 'motion-safe:animate-wiggle' : 'motion-safe:animate-float'
        }`}
      >
        <Mascot />
      </button>
    </div>
  );
}
