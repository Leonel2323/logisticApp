import OriginLink from '../OriginLink';
import { AlertIcon, CheckCircleIcon, InfoIcon } from '../icons';
import { formatDate } from '../../utils/date';

const FIELDS = [
  ['booking_number', 'N° de booking'],
  ['shipping_company', 'Compagnie maritime'],
  ['client_id', 'Client'],
  ['start_date', 'Date de début'],
  ['end_date', 'Date de fin'],
  ['planned_quantity', 'Conteneurs prévus'],
];

function NotRead() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
      <AlertIcon className="h-3.5 w-3.5" />
      Non lu dans le PDF
    </span>
  );
}

function ClientValue({ client }) {
  if (!client) return <NotRead />;
  if (!client.id) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-900">« {client.name} »</span>
        <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">Introuvable parmi les clients</span>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-medium text-slate-900">{client.name}</span>
      {client.code && <span className="font-mono text-xs text-slate-500">{client.code}</span>}
      {client.sure ? (
        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">Reconnu</span>
      ) : (
        <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">À vérifier</span>
      )}
    </span>
  );
}

function fieldValue(field, value) {
  if (value === undefined || value === null || value === '') return <NotRead />;
  if (field.endsWith('_date')) return <span className="font-medium tabular-nums text-slate-900">{formatDate(value)}</span>;
  if (field === 'booking_number') return <span className="break-all font-mono font-semibold text-slate-900">{value}</span>;
  return <span className="font-medium text-slate-900">{value}</span>;
}

/**
 * Booking lu dans un PDF de confirmation : chaque champ lu ou « non lu », le client rapproché
 * (reconnu, à vérifier ou introuvable), les points à vérifier et le booking déjà enregistré.
 * @param {{ document: object, imported?: { id: number, booking_number: string } | null }} props
 */
export default function PdfBookingPreview({ document, imported = null }) {
  const missing = document.missing ?? [];
  const warnings = document.warnings ?? [];
  return (
    <div className="space-y-4">
      {imported && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
          <CheckCircleIcon className="h-4 w-4 shrink-0" />
          <span>
            Booking <span className="font-mono font-semibold">{imported.booking_number}</span> créé depuis ce PDF.
          </span>
        </p>
      )}

      <section aria-labelledby="pdf-booking-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <h3 id="pdf-booking-title" className="text-sm font-semibold text-slate-900">
            Booking lu dans le PDF
          </h3>
          <span className="text-xs text-slate-500" aria-live="polite">
            {missing.length === 0 ? 'Toutes les informations ont été lues' : `${missing.length} information${missing.length > 1 ? 's' : ''} à compléter`}
          </span>
        </div>
        <dl className="grid divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0">
          {FIELDS.map(([field, label]) => (
            <div key={field} className="px-5 py-3 sm:border-b sm:border-slate-100 sm:odd:border-r">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="mt-1 text-sm">
                {field === 'client_id' ? <ClientValue client={document.client} /> : fieldValue(field, document.fields?.[field])}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {document.existing_booking && !imported && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700 ring-1 ring-inset ring-slate-200">
          <InfoIcon className="h-4 w-4 shrink-0 text-slate-500" />
          {document.existing_booking.deleted ? (
            <span>Ce numéro appartient à un booking supprimé : il ne peut pas être réutilisé.</span>
          ) : (
            <span>
              Ce booking est déjà enregistré :{' '}
              <OriginLink to={`/bookings/${document.existing_booking.id}`} className="rounded font-medium text-slate-900 underline underline-offset-2 hover:text-slate-700">
                voir {document.existing_booking.booking_number}
              </OriginLink>
              .
            </span>
          )}
        </p>
      )}

      {warnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium">
            <AlertIcon className="h-4 w-4 shrink-0 text-amber-700" />
            {warnings.length > 1 ? `${warnings.length} points à vérifier` : '1 point à vérifier'}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-6">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
