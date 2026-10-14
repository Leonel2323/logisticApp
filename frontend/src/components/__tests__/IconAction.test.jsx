import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import IconAction from '../IconAction';

const renderAction = (props) =>
  render(
    <MemoryRouter>
      <IconAction label="Modifier TRSRLT0018" title="Modifier" {...props}>
        <svg aria-hidden="true" />
      </IconAction>
    </MemoryRouter>
  );

describe('IconAction', () => {
  it('renders a link with its full accessible name and a visual tooltip hidden from screen readers', () => {
    renderAction({ to: '/vehicles/7/edit' });

    const link = screen.getByRole('link', { name: 'Modifier TRSRLT0018' });
    expect(link).toHaveAttribute('href', '/vehicles/7/edit');
    // L'infobulle remplace l'attribut title (pas de double infobulle).
    expect(link).not.toHaveAttribute('title');
    const tooltip = screen.getByText('Modifier');
    expect(tooltip).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders a button that runs its action', async () => {
    const onClick = vi.fn();
    renderAction({ onClick, label: 'Supprimer TRSRLT0018', title: 'Supprimer', danger: true });

    await userEvent.click(screen.getByRole('button', { name: 'Supprimer TRSRLT0018' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('stays focusable when unavailable, announces why and does nothing', async () => {
    const onClick = vi.fn();
    renderAction({ onClick, label: 'Supprimer TRSRLT0018', title: 'Supprimer', disabledReason: 'Suppression impossible : véhicule en mission' });

    const button = screen.getByRole('button', { name: 'Supprimer TRSRLT0018' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Suppression impossible : véhicule en mission');
    await userEvent.tab();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
