import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../context/ToastContext';
import { useCreateExport } from '../hooks/useExports';
import { exportFilters } from '../utils/exports';
import { DocumentIcon, DownloadIcon, SpreadsheetIcon } from './icons';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';
const FORMATS = [
  { format: 'pdf', icon: DocumentIcon },
  { format: 'xlsx', icon: SpreadsheetIcon },
];

/**
 * Bouton « Exporter » d'une liste : PDF (document mis en page) ou Excel (données exploitables),
 * avec les filtres de l'écran. Le fichier se télécharge aussitôt et reste dans « Mes
 * téléchargements » (mise à jour, renommage). Menu au clavier : flèches, Échap, Tab.
 * @param {{ module: string, filters: Object, empty?: boolean }} props - empty : aucune ligne avec ces filtres
 */
export default function ExportMenu({ module, filters, empty = false }) {
  const { t } = useTranslation('downloads');
  const { showToast } = useToast();
  const createExport = useCreateExport();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const itemRefs = useRef([]);
  const menuId = useId();
  const pending = createExport.isPending;

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    itemRefs.current[0]?.focus();
    const onPointer = (event) => {
      if (!menuRef.current?.contains(event.target) && !buttonRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  const choose = (format) => {
    close();
    createExport.mutate(
      { module, format, filters: exportFilters(filters) },
      {
        onSuccess: (created) => showToast(t('menu.ready', { name: created.name })),
        onError: (err) => showToast(err.message || t('menu.failed'), 'error'),
      }
    );
  };

  const onMenuKeyDown = (event) => {
    const items = itemRefs.current.filter(Boolean);
    const index = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items.at(-1)?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  // Rien à exporter : le bouton le dit avant l'essai (focalisable, raison en infobulle et lue).
  const disabledReason = empty ? t('menu.empty') : null;
  const blocked = Boolean(disabledReason) || pending;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-disabled={blocked || undefined}
        aria-busy={pending || undefined}
        title={disabledReason || t('menu.hint')}
        aria-description={disabledReason || undefined}
        onClick={() => {
          if (!blocked) setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (!blocked && event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:w-auto ${
          blocked ? 'cursor-not-allowed opacity-60 hover:bg-white' : 'cursor-pointer'
        } ${FOCUS_RING}`}
      >
        {pending ? (
          <span className="h-4 w-4 rounded-full border-2 border-slate-300 border-t-slate-700 motion-safe:animate-spin" aria-hidden="true" />
        ) : (
          <DownloadIcon className="h-4 w-4" />
        )}
        {pending ? t('menu.generating') : t('menu.button')}
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={t('menu.label')}
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          {FORMATS.map(({ format, icon: Icon }, index) => (
            <button
              key={format}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              type="button"
              role="menuitem"
              onClick={() => choose(format)}
              className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700" aria-hidden="true">
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-900">{t(`formats.${format}`)}</span>
                <span className="block text-xs text-slate-500">{t(`menu.descriptions.${format}`)}</span>
              </span>
            </button>
          ))}
          <p className="mt-1 border-t border-slate-100 px-3 pt-2 pb-1 text-xs text-slate-500">
            {t('menu.footer')}{' '}
            <Link
              to="/profil/telechargements"
              role="menuitem"
              ref={(element) => {
                itemRefs.current[FORMATS.length] = element;
              }}
              onClick={() => setOpen(false)}
              className="inline-block rounded py-1 font-medium text-slate-900 underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:outline-none"
            >
              {t('title')}
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
