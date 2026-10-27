import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import Pagination from '../Pagination';
import FilterBar from '../FilterBar';
import EmptyState from '../EmptyState';
import ConfirmDialog from '../ConfirmDialog';
import Table from '../Table';
import Combobox from '../Combobox';
import userEvent from '@testing-library/user-event';

// Composants communs à toutes les listes : leurs propres textes suivent la langue de l'interface.

const FIELDS = [
  { key: 'search', label: 'Search', type: 'text', primary: true },
  { key: 'status', label: 'Status', type: 'select', options: [{ value: 'open', label: 'Open' }] },
  { key: 'period', label: 'Period', type: 'period', from: { key: 'from', label: 'From' }, to: { key: 'to', label: 'To' } },
];

describe('composants de liste en anglais', () => {
  it('Pagination: buttons, position and page size', async () => {
    await i18n.changeLanguage('en');
    render(<Pagination page={2} limit={10} total={45} onPageChange={vi.fn()} onLimitChange={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Previous page' })).toHaveTextContent('Previous');
    expect(screen.getByRole('button', { name: 'Next page' })).toHaveTextContent('Next');
    expect(screen.getByText('Page 2 of 5')).toBeInTheDocument();
    expect(screen.getByLabelText('Rows per page')).toBeInTheDocument();
  });

  it('FilterBar: reset, empty choice, period separator and mobile toggle with its count', async () => {
    await i18n.changeLanguage('en');
    render(<FilterBar fields={FIELDS} filters={{ status: 'open' }} onFilterChange={vi.fn()} onReset={vi.fn()} collapsible />);

    expect(screen.getAllByRole('button', { name: 'Reset' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('option', { name: 'All' })).toBeInTheDocument();
    expect(screen.getByText('to')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filters (1 active)' })).toBeInTheDocument();
  });

  it('EmptyState: clear the filters', async () => {
    await i18n.changeLanguage('en');
    render(<EmptyState title="Nothing" hasFilters filteredMessage="No match." onReset={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('ConfirmDialog: default labels', async () => {
    await i18n.changeLanguage('en');
    render(<ConfirmDialog open title="Sure?" message="Really." onConfirm={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });

  it('ConfirmDialog: label of the confirmation while it runs', async () => {
    await i18n.changeLanguage('en');
    render(<ConfirmDialog open loading title="Sure?" message="Really." onConfirm={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Deleting...' })).toBeInTheDocument();
  });

  it('Table: default empty message and loading', async () => {
    await i18n.changeLanguage('en');
    const { rerender } = render(<Table columns={[{ key: 'a', label: 'A' }]} data={[]} />);
    expect(screen.getByText('No data.')).toBeInTheDocument();

    rerender(<Table columns={[{ key: 'a', label: 'A' }]} data={[]} loading />);
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });
});

describe('Combobox en anglais', () => {
  const OPTIONS = [{ value: '7', label: 'SOCAMAR' }];

  it('names its clear button, placeholder and empty list in English', async () => {
    await i18n.changeLanguage('en');
    render(<Combobox id="client" label="Client" value="" options={OPTIONS} onChange={vi.fn()} />);

    const input = screen.getByRole('combobox', { name: 'Client' });
    expect(input).toHaveAttribute('placeholder', 'Search…');
    await userEvent.type(input, 'zzz');
    expect(screen.getByRole('option', { name: 'No results.' })).toBeInTheDocument();
  });

  it('offers to use a typed value, and to clear a choice', async () => {
    await i18n.changeLanguage('en');
    const { rerender } = render(<Combobox id="c" label="Client" value="" options={OPTIONS} onChange={vi.fn()} creatable />);
    await userEvent.type(screen.getByRole('combobox', { name: 'Client' }), 'KREW');
    expect(screen.getByRole('option', { name: 'Use « KREW »' })).toBeInTheDocument();

    rerender(<Combobox id="c" label="Client" value="7" selectedLabel="SOCAMAR" options={OPTIONS} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Clear: Client' })).toBeInTheDocument();
  });
});

describe('composants de liste en français (inchangés)', () => {
  it('keeps the French texts', () => {
    render(<Pagination page={1} limit={10} total={45} onPageChange={vi.fn()} onLimitChange={vi.fn()} />);

    expect(screen.getByText('Page 1 sur 5')).toBeInTheDocument();
    expect(screen.getByLabelText('Lignes par page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page précédente' })).toHaveTextContent('Précédent');
  });
});
