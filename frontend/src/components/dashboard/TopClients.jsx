import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFromHere } from '../../hooks/useReturnTo';
import { formatNumber } from '../../i18n/format';
import { AlertIcon } from '../icons';
import { Delta } from './KpiTile';
import Panel, { LINK, PanelUnavailable, SkeletonRows } from './Panel';

const COLUMNS = ['entrees', 'sorties', 'sur_parc', 'bookings_actifs'];
// Colonne de volume doublée d'une mini-barre (relative au client le plus fourni de la liste).
const BAR_COLUMN = 'sur_parc';
// Bande d'en-tête et lignes pleine largeur du panneau (annule son padding).
const EDGE_FIRST = 'pl-4 sm:pl-5';
const EDGE_LAST = 'pr-4 sm:pr-5';

function Value({ value }) {
  return <span className={value ? 'text-slate-900' : 'text-slate-500'}>{formatNumber(value)}</span>;
}

/** Nombre et mini-barre : les volumes importants se repèrent sans lire les chiffres. */
function BarValue({ value, max }) {
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-slate-100 lg:block" aria-hidden="true">
        <span className="block h-full rounded-full bg-[#2a78d6]" style={{ width: `${(value / max) * 100}%` }} />
      </span>
      <Value value={value} />
    </span>
  );
}

function LateBadge({ count }) {
  const { t } = useTranslation('dashboard');
  if (count === 0) return <span className="text-slate-500 tabular-nums">0</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-red-800 ring-1 ring-red-600/20 ring-inset tabular-nums">
      <AlertIcon className="h-3 w-3" />
      {t('clients.late', { count })}
    </span>
  );
}

/**
 * Clients : actifs sur la période (comparés à la précédente) et les plus actifs, avec leur
 * situation du moment (parc, bookings non clôturés, retards) pour repérer ceux à suivre.
 * @param {{ clients: object|null|undefined, days: number, loading: boolean, error?: Error|null, onRetry: () => void, retrying: boolean }} props
 */
export default function TopClients({ clients, days, loading, error, onRetry, retrying }) {
  const { t } = useTranslation('dashboard');
  const linkState = useFromHere();

  let content;
  if (loading) content = <SkeletonRows rows={5} />;
  else if (error || !clients) content = <PanelUnavailable message={error?.message} onRetry={onRetry} retrying={retrying} />;
  else {
    const maxOnYard = Math.max(1, ...clients.top.map((client) => client[BAR_COLUMN] ?? 0));
    content = (
      <>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <p>
            <span className="text-2xl font-semibold text-slate-900 tabular-nums">{formatNumber(clients.actifs.current)}</span>{' '}
            <span className="text-sm text-slate-600">{t('clients.activeOf', { total: formatNumber(clients.total) })}</span>
          </p>
          <Delta pair={clients.actifs} goodWhen="up" days={days} />
        </div>

        {clients.top.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">{t('clients.empty')}</p>
        ) : (
          <>
            {/* Grand écran : tableau, bande d'en-tête et lignes aérées pour le balayage. */}
            <div className="-mx-4 mt-4 hidden sm:-mx-5 md:block">
              <table className="w-full text-sm">
                <caption className="sr-only">{t('clients.tableCaption')}</caption>
                <thead className="border-y border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th scope="col" className={`${EDGE_FIRST} py-2.5 pr-3 text-left font-semibold`}>
                      {t('clients.columns.name')}
                    </th>
                    {COLUMNS.map((column) => (
                      <th key={column} scope="col" className="px-2 py-2.5 text-right font-semibold">
                        {t(`clients.columns.${column}`)}
                      </th>
                    ))}
                    <th scope="col" className={`${EDGE_LAST} py-2.5 pl-2 text-right font-semibold`}>
                      {t('clients.columns.bookings_retard')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {clients.top.map((client) => (
                    <tr key={client.id} className="hover:bg-slate-50">
                      {/* Client avec des retards : liseré rouge en plus du badge (jamais la couleur seule). */}
                      <th scope="row" className={`${EDGE_FIRST} py-3 pr-3 text-left font-normal ${client.bookings_retard > 0 ? 'shadow-[inset_3px_0_0_0_#dc2626]' : ''}`}>
                        <Link to={`/clients/${client.id}`} state={linkState} className={LINK}>
                          {client.name}
                        </Link>
                        <span className="block text-xs text-slate-500">{t(`clients.types.${client.type}`, { defaultValue: client.type })}</span>
                      </th>
                      {COLUMNS.map((column) => (
                        <td key={column} className="px-2 py-3 text-right tabular-nums">
                          {column === BAR_COLUMN ? <BarValue value={client[column]} max={maxOnYard} /> : <Value value={client[column]} />}
                        </td>
                      ))}
                      <td className={`${EDGE_LAST} py-3 pl-2 text-right`}>
                        <LateBadge count={client.bookings_retard} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile : cartes. */}
            <ul className="mt-4 space-y-2 md:hidden">
              {clients.top.map((client) => (
                <li key={client.id} className={`rounded-lg border p-3 ${client.bookings_retard > 0 ? 'border-red-200 border-l-4 border-l-red-600' : 'border-slate-200'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/clients/${client.id}`} state={linkState} className={`${LINK} min-w-0 break-words`}>
                      {client.name}
                    </Link>
                    {/* Carte : le badge seulement s'il y a un retard (un « 0 » isolé ne dit rien). */}
                    {client.bookings_retard > 0 && <LateBadge count={client.bookings_retard} />}
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    {COLUMNS.map((column) => (
                      <div key={column} className="flex justify-between gap-2">
                        <dt className="text-slate-500">{t(`clients.columns.${column}`)}</dt>
                        <dd className="font-semibold tabular-nums">
                          <Value value={client[column]} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    );
  }

  return (
    <Panel title={t('clients.title')} description={t('clients.description')}>
      {content}
    </Panel>
  );
}
