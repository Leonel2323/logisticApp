import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CUSTOM_PRESET, MAX_PERIOD_DAYS, PERIOD_PRESETS, isCalendarDay, periodLength } from '../../utils/dashboard';
import { CalendarIcon } from '../icons';
import { FOCUS_RING } from './Panel';

const SEGMENT = `min-h-11 rounded-md px-3 text-sm font-medium whitespace-nowrap transition ${FOCUS_RING}`;

/** Erreur d'une période saisie, dans l'ordre où l'utilisateur la corrigera ; null si elle est valable. */
function customError(from, to) {
  if (!isCalendarDay(from) || !isCalendarDay(to)) return 'required';
  if (from > to) return 'order';
  if (periodLength(from, to) > MAX_PERIOD_DAYS) return 'length';
  return null;
}

/**
 * Période du tableau de bord : 7 jours, 30 jours, 90 jours, 12 mois ou dates choisies. Le choix
 * va dans l'URL (la page se partage et survit au rechargement) ; les dates saisies sont vérifiées
 * avant l'envoi, le serveur restant juge.
 * @param {{ period: { preset: string, date_from: string, date_to: string }, today: string,
 *   onChange: (preset: string, dates?: { du: string, au: string }) => void }} props
 */
export default function PeriodControl({ period, today, onChange }) {
  const { t } = useTranslation('dashboard');
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState(period.date_from);
  const [to, setTo] = useState(period.date_to);
  const [error, setError] = useState(null);
  const fromId = useId();
  const toId = useId();
  const errorId = useId();

  const openCustom = () => {
    setFrom(period.date_from);
    setTo(period.date_to);
    setError(null);
    setEditing(true);
  };

  const apply = (event) => {
    event.preventDefault();
    const problem = customError(from, to);
    setError(problem);
    if (problem) return;
    setEditing(false);
    onChange(CUSTOM_PRESET, { du: from, au: to });
  };

  const active = editing ? CUSTOM_PRESET : period.preset;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div role="group" aria-label={t('period.label')} className="flex max-w-full flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
        {PERIOD_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={active === preset}
            onClick={() => {
              setEditing(false);
              onChange(preset);
            }}
            className={`${SEGMENT} ${active === preset ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            {t(`period.presets.${preset}`)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={active === CUSTOM_PRESET}
          aria-expanded={editing}
          onClick={() => (editing ? setEditing(false) : openCustom())}
          className={`${SEGMENT} inline-flex items-center gap-1.5 ${active === CUSTOM_PRESET ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <CalendarIcon className="h-4 w-4" />
          {t(`period.presets.${CUSTOM_PRESET}`)}
        </button>
      </div>

      {editing && (
        <form onSubmit={apply} noValidate className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex min-w-36 flex-1 flex-col gap-1">
            <label htmlFor={fromId} className="text-sm font-medium text-slate-700">
              {t('period.from')}
            </label>
            <input
              id={fromId}
              type="date"
              value={from}
              max={today}
              onChange={(event) => setFrom(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className={`min-h-11 rounded-lg border border-slate-300 px-3 text-base text-slate-900 sm:text-sm ${FOCUS_RING}`}
            />
          </div>
          <div className="flex min-w-36 flex-1 flex-col gap-1">
            <label htmlFor={toId} className="text-sm font-medium text-slate-700">
              {t('period.to')}
            </label>
            <input
              id={toId}
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className={`min-h-11 rounded-lg border border-slate-300 px-3 text-base text-slate-900 sm:text-sm ${FOCUS_RING}`}
            />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(false)} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}>
              {t('period.cancel')}
            </button>
            <button type="submit" className={`min-h-11 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 ${FOCUS_RING}`}>
              {t('period.apply')}
            </button>
          </div>
          {error && (
            <p id={errorId} role="alert" className="w-full text-sm text-red-700">
              {t(`period.errors.${error}`, { max: MAX_PERIOD_DAYS })}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
