import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import BillingFileNew from '../BillingFileNew';

const { useFormDraft } = vi.hoisted(() => ({ useFormDraft: vi.fn() }));

vi.mock('../../hooks/useDrafts', () => ({ useFormDraft }));
vi.mock('../../hooks/useBilling', () => ({ useCreateBillingFile: () => ({ mutateAsync: vi.fn() }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../components/form/DraftFrame', () => ({ default: ({ children }) => children }));
// Le formulaire a ses propres tests : ici, les valeurs de départ que la page lui confie.
vi.mock('../../components/billing/BillingFileForm', () => ({
  EMPTY_FILE: { client_id: '', booking_id: '', bl_number: '' },
  default: ({ defaultValues }) => <pre data-testid="defaults">{JSON.stringify(defaultValues)}</pre>,
}));

function renderPage(url) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/facturation/dossiers/nouveau" element={<BillingFileNew />} />
      </Routes>
    </MemoryRouter>
  );
  return JSON.parse(screen.getByTestId('defaults').textContent);
}

beforeEach(() => {
  vi.clearAllMocks();
  useFormDraft.mockImplementation((_resource, defaults) => ({ values: defaults, config: {}, resumedId: null }));
});

describe('BillingFileNew — valeurs de départ venues de la fiche d’origine', () => {
  it('starts empty when opened from the menu', () => {
    expect(renderPage('/facturation/dossiers/nouveau')).toEqual({ client_id: '', booking_id: '', bl_number: '' });
  });

  it('preselects the booking (and, through it, its client) from a booking', () => {
    expect(renderPage('/facturation/dossiers/nouveau?booking_id=1424')).toMatchObject({ booking_id: 1424, client_id: '' });
  });

  it('preselects the client from a client', () => {
    expect(renderPage('/facturation/dossiers/nouveau?client_id=308')).toMatchObject({ client_id: 308, booking_id: '' });
  });

  it('ignores a malformed identifier typed in the address', () => {
    expect(renderPage('/facturation/dossiers/nouveau?client_id=abc&booking_id=-2')).toMatchObject({ client_id: '', booking_id: '' });
  });
});
