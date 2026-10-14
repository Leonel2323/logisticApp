import { SearchIcon } from './icons';

/**
 * Ressource inexistante, supprimée ou id invalide : explication et chemin de retour.
 * @param {{ title: string, message: string, backLink: import('react').ReactNode }} props
 */
export default function NotFound({ title, message, backLink }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
        <SearchIcon className="h-6 w-6" />
      </span>
      <h1 className="mt-4 text-lg font-semibold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-500">{message}</p>
      <div className="mt-5">{backLink}</div>
    </div>
  );
}
