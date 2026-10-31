import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFromHere } from '../../hooks/useReturnTo';
import { formatDateTime } from '../../utils/date';
import { ArrowInIcon, ArrowOutIcon, DocumentIcon } from '../icons';
import Panel, { LINK, PanelUnavailable, SkeletonRows } from './Panel';

function MovementItem({ movement, linkState }) {
  const { t } = useTranslation('dashboard');
  const isIn = movement.movement_type === 'IN';
  const Icon = isIn ? ArrowInIcon : ArrowOutIcon;
  const author = movement.author ?? t(`activity.sources.${movement.source}`, { defaultValue: t('activity.unknownAuthor') });
  return (
    <li className="flex gap-3 py-2.5">
      <span
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isIn ? 'bg-blue-50 text-blue-700' : 'bg-orange-50 text-orange-700'}`}
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="font-medium text-slate-900">{t(`activity.movementTypes.${movement.movement_type}`)}</span>
          <Link to={`/containers/${movement.container_id}`} state={linkState} className={`${LINK} font-mono break-all`}>
            {movement.container_number}
          </Link>
          {movement.cancelled_at && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-500/20 ring-inset">
              {t('activity.cancelled')}
            </span>
          )}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {[formatDateTime(movement.movement_datetime), movement.client_name, author].filter(Boolean).join(' · ')}
        </p>
        {movement.exit_document_number && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
            <DocumentIcon className="h-3.5 w-3.5" />
            <span className="font-mono">{movement.exit_document_number}</span>
          </p>
        )}
      </div>
    </li>
  );
}

function BookingItem({ booking, linkState }) {
  const { t } = useTranslation('dashboard');
  return (
    <li className="py-2.5">
      <Link to={`/bookings/${booking.id}`} state={linkState} className={`${LINK} font-mono text-sm break-all`}>
        {booking.booking_number}
      </Link>
      <p className="mt-0.5 text-xs text-slate-500">
        {[formatDateTime(booking.created_at), booking.client_name, booking.shipping_company, booking.author ?? t('activity.unknownAuthor')]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </li>
  );
}

function Column({ title, items, empty, unavailable, render }) {
  const { t } = useTranslation('dashboard');
  return (
    <div className="min-w-0">
      <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
      {unavailable ? (
        <p className="mt-2 text-sm text-amber-800">{t('states.unavailableShort')}</p>
      ) : items.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="mt-1 divide-y divide-slate-100">{items.map(render)}</ul>
      )}
    </div>
  );
}

/**
 * Activité récente : ce que l'équipe a enregistré en dernier (mouvements, annulations comprises,
 * et bookings). L'historique reconstitué à la reprise des données n'y figure pas.
 * @param {{ query: import('@tanstack/react-query').UseQueryResult, onRetry: () => void, retrying: boolean }} props
 */
export default function ActivityFeed({ query, onRetry, retrying }) {
  const { t } = useTranslation('dashboard');
  const linkState = useFromHere();
  const data = query.data;

  let content;
  if (query.isPending) content = <SkeletonRows rows={4} />;
  else if (query.isError) content = <PanelUnavailable message={query.error?.message} onRetry={onRetry} retrying={retrying} />;
  else {
    const movements = data.derniers_mouvements;
    const bookings = data.derniers_bookings;
    content = (
      <div className="grid gap-6 md:grid-cols-2">
        {movements !== undefined && (
          <Column
            title={t('activity.movements')}
            items={movements ?? []}
            unavailable={movements === null}
            empty={t('activity.noMovement')}
            render={(movement) => <MovementItem key={movement.id} movement={movement} linkState={linkState} />}
          />
        )}
        {bookings !== undefined && (
          <Column
            title={t('activity.bookings')}
            items={bookings ?? []}
            unavailable={bookings === null}
            empty={t('activity.noBooking')}
            render={(booking) => <BookingItem key={booking.id} booking={booking} linkState={linkState} />}
          />
        )}
      </div>
    );
  }

  return (
    <Panel title={t('activity.title')} description={t('activity.description')}>
      {content}
    </Panel>
  );
}
