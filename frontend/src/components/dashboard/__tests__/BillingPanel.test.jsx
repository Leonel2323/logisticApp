import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../../i18n';
import BillingPanel from '../BillingPanel';
import LocationProbe from '../../../test/LocationProbe';

const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');
const hasText = (expected) => (_, node) => Boolean(node?.textContent) && plain(node.textContent) === expected && node.children.length === 0;

const BUCKETS = [
  { key: '2026-10-26', start: '2026-10-26', end: '2026-10-26' },
  { key: '2026-10-27', start: '2026-10-27', end: '2026-10-27' },
  { key: '2026-10-28', start: '2026-10-28', end: '2026-10-28' },
];
const BILLING = {
  reste_a_encaisser: 1800000,
  a_rembourser: 250000,
  dossiers_factures: 4,
  specimens: 0,
  facture: { current: 3000000, previous: 1000000 },
  recu: { current: 1200000, previous: 1200000 },
  series: { unit: 'day', buckets: BUCKETS, facture: [0, 1000000, 2000000], recu: [0, 0, 1200000] },
  debiteurs: {
    items: [
      { client_id: 7, name: 'KREW', code: 'CLI0007', balance: 1200000, files: 2 },
      { client_id: 9, name: 'SOCAMAR', code: 'CLI0009', balance: 600000, files: 1 },
    ],
    count: 4,
  },
};
const PERIOD = { date_from: '2026-10-26', date_to: '2026-10-28', days: 3 };

function renderPanel(props = {}) {
  return render(
    <MemoryRouter initialEntries={['/dashboard?period=30d']}>
      <Routes>
        <Route
          path="/dashboard"
          element={
            <>
              <BillingPanel billing={BILLING} period={PERIOD} loading={false} error={null} onRetry={vi.fn()} retrying={false} {...props} />
              <LocationProbe />
            </>
          }
        />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(async () => {
  await i18n.changeLanguage('fr');
});

describe('BillingPanel — la facturation sur le tableau de bord', () => {
  it('says what is owed now and what was invoiced and received in the period, compared with the one before', () => {
    renderPanel();
    const figures = screen.getByRole('list', { name: 'Chiffres de la facturation' });

    expect(within(figures).getByRole('link', { name: /^Reste à encaisser \(FCFA\) : 1.800.000/ })).toHaveAttribute('href', '/facturation/dossiers?status=facture');
    expect(within(figures).getByText('Sur 4 dossiers facturés')).toBeInTheDocument();
    expect(within(figures).getByText(hasText('250 000'))).toBeInTheDocument();
    expect(within(figures).getByText(hasText('3 000 000'))).toBeInTheDocument();
    expect(within(figures).getByText(/\+200/)).toBeInTheDocument();
    expect(within(figures).getByText(hasText('1 200 000'))).toBeInTheDocument();
  });

  it('draws invoiced and received side by side, with a legend, totals and the data as a table on demand', async () => {
    renderPanel();
    const chart = screen.getByRole('group', { name: /Facturé et reçu/ });
    expect(chart).toBeInTheDocument();
    const legend = screen.getByRole('list', { name: 'Légende' });
    expect(within(legend).getByText('Facturé')).toBeInTheDocument();
    expect(within(legend).getByText(hasText('3 000 000 FCFA'))).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Voir les données' }));
    const table = screen.getByRole('table', { name: 'Facturé et reçu par période' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
  });

  it('lists the clients who owe the most, each opening its files, with the share of what is owed', async () => {
    renderPanel();
    const debtors = screen.getByRole('list', { name: 'Clients qui doivent le plus' });
    const [first] = within(debtors).getAllByRole('listitem');

    expect(within(first).getByText(hasText('1 200 000 FCFA'))).toBeInTheDocument();
    expect(within(first).getByText('2 dossiers · 67 % du reste à encaisser')).toBeInTheDocument();
    expect(screen.getByText('Et 2 autres clients.')).toBeInTheDocument();

    await userEvent.click(within(first).getByRole('link', { name: 'KREW' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/facturation/dossiers?client_id=7');
  });

  it('warns that specimens are counted while the test mode lasts', () => {
    renderPanel({ billing: { ...BILLING, specimens: 2 } });
    expect(screen.getByText('Mode test : 2 factures spécimens sont comptées dans le facturé.')).toBeInTheDocument();
  });

  it('says plainly when nobody owes anything and nothing moved in the period', () => {
    renderPanel({
      billing: {
        ...BILLING,
        reste_a_encaisser: 0,
        a_rembourser: 0,
        facture: { current: 0, previous: 0 },
        recu: { current: 0, previous: 0 },
        series: { ...BILLING.series, facture: [0, 0, 0], recu: [0, 0, 0] },
        debiteurs: { items: [], count: 0 },
      },
    });
    expect(screen.getByText('Rien de facturé ni de reçu sur cette période.')).toBeInTheDocument();
    expect(screen.getByText('Aucun client ne doit d’argent.')).toBeInTheDocument();
  });

  it('shows a skeleton while loading (never a false zero) and a retry when unavailable', async () => {
    const { unmount } = renderPanel({ billing: undefined, loading: true });
    expect(screen.queryByText(hasText('0'))).not.toBeInTheDocument();
    unmount();

    const onRetry = vi.fn();
    renderPanel({ billing: null, error: new Error('Données indisponibles.'), onRetry });
    expect(screen.getByText('Données indisponibles.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('says it is unavailable when the block is missing from the answer, never a blank or a crash', () => {
    renderPanel({ billing: undefined });
    expect(screen.getByRole('alert')).toHaveTextContent('Ces données sont momentanément indisponibles');
  });

  it('speaks English with the interface', async () => {
    await i18n.changeLanguage('en');
    renderPanel();
    expect(screen.getByRole('heading', { name: 'Billing' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Clients who owe the most' })).toBeInTheDocument();
    await i18n.changeLanguage('fr');
  });
});
