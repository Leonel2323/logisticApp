import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorBoundary from '../ErrorBoundary';

let shouldThrow;
function Fragile() {
  if (shouldThrow) throw new Error('rendu impossible');
  return <p>Contenu de la page</p>;
}

beforeEach(() => {
  shouldThrow = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  console.error.mockRestore();
});

describe('ErrorBoundary', () => {
  it('replaces a crashed page by a message, without taking the whole application down', () => {
    render(
      <>
        <nav>Menu toujours là</nav>
        <ErrorBoundary>
          <Fragile />
        </ErrorBoundary>
      </>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Cette page a rencontré une erreur inattendue.');
    expect(screen.getByText('Menu toujours là')).toBeInTheDocument();
  });

  it('« Réessayer » renders the page again', async () => {
    const user = userEvent.setup();
    render(
      <ErrorBoundary>
        <Fragile />
      </ErrorBoundary>
    );

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(screen.getByText('Contenu de la page')).toBeInTheDocument();
  });

  it('resets itself when the reset key changes (navigation to another page)', async () => {
    const user = userEvent.setup();
    function Host() {
      const [page, setPage] = useState('a');
      return (
        <>
          <button type="button" onClick={() => setPage('b')}>
            Autre page
          </button>
          <ErrorBoundary resetKey={page}>
            <Fragile />
          </ErrorBoundary>
        </>
      );
    }
    render(<Host />);
    expect(screen.getByRole('alert')).toBeInTheDocument();

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: 'Autre page' }));

    expect(screen.getByText('Contenu de la page')).toBeInTheDocument();
  });
});
