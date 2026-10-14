import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import CardAction from '../CardAction';

const renderAction = (props) =>
  render(
    <MemoryRouter>
      <CardAction label="Voir TRSRLT0018" text="Voir" icon={<svg aria-hidden="true" />} {...props} />
    </MemoryRouter>
  );

describe('CardAction', () => {
  it('keeps the full accessible name and hides the text on very small screens only', () => {
    renderAction({ to: '/vehicles/7', tone: 'view' });

    const link = screen.getByRole('link', { name: 'Voir TRSRLT0018' });
    expect(link).toHaveAttribute('href', '/vehicles/7');
    // Très petit écran : l'icône seule ; le texte reste dans le DOM pour les écrans plus larges.
    expect(screen.getByText('Voir')).toHaveClass('hidden', 'min-[375px]:inline');
    // Nom visible (infobulle au toucher long / survol) pour l'icône seule.
    expect(link).toHaveAttribute('title', 'Voir');
  });

  it('gives each action its own colour', () => {
    renderAction({ onClick() {}, tone: 'danger', label: 'Supprimer TRSRLT0018', text: 'Supprimer' });

    expect(screen.getByRole('button', { name: 'Supprimer TRSRLT0018' })).toHaveClass('text-red-700', 'border-red-200');
  });
});
