import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import Combobox from '../Combobox';

const COMPANIES = [
  { value: 'MAERSK', label: 'MAERSK' },
  { value: 'MSC', label: 'MSC' },
  { value: 'CMA CGM', label: 'CMA CGM' },
  { value: 'HAPAG-LLOYD', label: 'HAPAG-LLOYD' },
];

function Harness({ initial = '', onChangeSpy = vi.fn(), ...props }) {
  const [value, setValue] = useState(initial);
  return (
    <form onSubmit={(event) => { event.preventDefault(); props.onSubmit?.(); }}>
      <Combobox
        id="company"
        label="Compagnie maritime"
        value={value}
        selectedLabel={value || null}
        options={COMPANIES}
        onChange={(next) => {
          onChangeSpy(next);
          setValue(next);
        }}
        {...props}
      />
      <button type="submit">Envoyer</button>
    </form>
  );
}

const input = () => screen.getByRole('combobox', { name: 'Compagnie maritime' });
const options = () => within(screen.getByRole('listbox')).getAllByRole('option');

describe('Combobox — rendu et ouverture', () => {
  it('is a labelled, closed combobox showing the selected value', () => {
    render(<Harness initial="MSC" />);

    expect(input()).toHaveAttribute('aria-expanded', 'false');
    expect(input()).toHaveValue('MSC');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens the full list on click', async () => {
    render(<Harness />);

    await userEvent.click(input());

    expect(input()).toHaveAttribute('aria-expanded', 'true');
    expect(options().map((option) => option.textContent)).toEqual(['MAERSK', 'MSC', 'CMA CGM', 'HAPAG-LLOYD']);
  });

  it('keeps the current value as placeholder while searching', async () => {
    render(<Harness initial="MSC" />);

    await userEvent.click(input());

    expect(input()).toHaveValue('');
    expect(input()).toHaveAttribute('placeholder', 'MSC');
  });
});

describe('Combobox — recherche', () => {
  it('filters the options locally, ignoring case and accents', async () => {
    render(<Harness options={[...COMPANIES, { value: 'ÉVERGREEN', label: 'ÉVERGREEN' }]} />);

    await userEvent.type(input(), 'ever');

    expect(options().map((option) => option.textContent)).toEqual(['ÉVERGREEN']);
  });

  it('highlights the searched text in the results', async () => {
    render(<Harness />);

    await userEvent.type(input(), 'cg');

    expect(within(options()[0]).getByText('CG', { selector: 'mark' })).toBeInTheDocument();
  });

  it('announces the number of results', async () => {
    render(<Harness />);

    await userEvent.type(input(), 'm');

    expect(screen.getByRole('status')).toHaveTextContent('3 résultats');
  });

  it('says when nothing matches', async () => {
    render(<Harness />);

    await userEvent.type(input(), 'zzz');

    expect(screen.getByRole('listbox')).toHaveTextContent('Aucun résultat.');
  });

  it('delegates the search to the server when onSearch is given (no local filter)', async () => {
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);

    await userEvent.type(input(), 'zz');

    expect(onSearch).toHaveBeenLastCalledWith('zz');
    expect(options()).toHaveLength(4);
  });

  it('shows the loading state of a server search', async () => {
    render(<Harness loading options={[]} />);

    await userEvent.click(input());

    expect(screen.getByRole('listbox')).toHaveTextContent('Recherche…');
  });
});

describe('Combobox — clavier', () => {
  it('moves the active option with the arrows and selects with Enter, without submitting the form', async () => {
    const onChangeSpy = vi.fn();
    const onSubmit = vi.fn();
    render(<Harness onChangeSpy={onChangeSpy} onSubmit={onSubmit} />);

    await userEvent.click(input());
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const active = input().getAttribute('aria-activedescendant');
    expect(document.getElementById(active)).toHaveTextContent('MSC');
    expect(document.getElementById(active)).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{Enter}');

    expect(onChangeSpy).toHaveBeenCalledWith('MSC');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(input()).toHaveAttribute('aria-expanded', 'false');
    expect(input()).toHaveValue('MSC');
  });

  it('wraps around and supports Home / End', async () => {
    render(<Harness />);

    await userEvent.click(input());
    await userEvent.keyboard('{ArrowUp}');
    expect(document.getElementById(input().getAttribute('aria-activedescendant'))).toHaveTextContent('HAPAG-LLOYD');
    await userEvent.keyboard('{Home}');
    expect(document.getElementById(input().getAttribute('aria-activedescendant'))).toHaveTextContent('MAERSK');
  });

  it('closes with Escape and restores the selected value', async () => {
    render(<Harness initial="MSC" />);

    await userEvent.type(input(), 'ma');
    await userEvent.keyboard('{Escape}');

    expect(input()).toHaveAttribute('aria-expanded', 'false');
    expect(input()).toHaveValue('MSC');
  });

  it('opens with ArrowDown when closed', async () => {
    render(<Harness />);

    input().focus();
    await userEvent.keyboard('{Escape}{ArrowDown}');

    expect(input()).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Combobox — souris, effacement, saisie libre', () => {
  it('selects an option with a click', async () => {
    const onChangeSpy = vi.fn();
    render(<Harness onChangeSpy={onChangeSpy} />);

    await userEvent.click(input());
    await userEvent.click(screen.getByRole('option', { name: 'CMA CGM' }));

    expect(onChangeSpy).toHaveBeenCalledWith('CMA CGM');
    expect(input()).toHaveValue('CMA CGM');
  });

  it('closes when the focus leaves it', async () => {
    render(<Harness />);

    await userEvent.click(input());
    await userEvent.tab();

    expect(input()).toHaveAttribute('aria-expanded', 'false');
  });

  it('clears the selection with its labelled button', async () => {
    const onChangeSpy = vi.fn();
    render(<Harness initial="MSC" onChangeSpy={onChangeSpy} />);

    await userEvent.click(screen.getByRole('button', { name: 'Effacer : Compagnie maritime' }));

    expect(onChangeSpy).toHaveBeenCalledWith('');
    expect(input()).toHaveValue('');
    expect(input()).toHaveFocus();
  });

  it('has no clear button without a value', () => {
    render(<Harness />);

    expect(screen.queryByRole('button', { name: /Effacer/ })).not.toBeInTheDocument();
  });

  it('offers to use a typed value that is not in the list (creatable)', async () => {
    const onChangeSpy = vi.fn();
    render(<Harness creatable onChangeSpy={onChangeSpy} />);

    await userEvent.type(input(), '  ONE Line ');
    await userEvent.click(screen.getByRole('option', { name: 'Utiliser « ONE Line »' }));

    expect(onChangeSpy).toHaveBeenCalledWith('ONE Line');
  });

  it('does not offer a typed value that already exists', async () => {
    render(<Harness creatable />);

    await userEvent.type(input(), 'msc');

    expect(screen.queryByRole('option', { name: /Utiliser/ })).not.toBeInTheDocument();
  });
});

describe('Combobox — formulaire', () => {
  it('links its hint, error and required state', () => {
    render(<Harness required hint="Choisissez dans la liste." error="La compagnie maritime est requise." />);

    expect(input()).toHaveAttribute('aria-required', 'true');
    expect(input()).toHaveAttribute('aria-invalid', 'true');
    expect(input()).toHaveAccessibleDescription('La compagnie maritime est requise.');
    expect(screen.getByRole('alert')).toHaveTextContent('La compagnie maritime est requise.');
  });

  it('shows the hint when there is no error', () => {
    render(<Harness hint="Choisissez dans la liste." />);

    expect(input()).toHaveAccessibleDescription('Choisissez dans la liste.');
  });
});

describe('Combobox — revue : recherche serveur, saisie libre, défilement', () => {
  it('ignores Enter while the results of the typed text have not arrived (no stale choice)', async () => {
    const onChangeSpy = vi.fn();
    const onSubmit = vi.fn();
    const { rerender } = render(<Harness onSearch={vi.fn()} onChangeSpy={onChangeSpy} onSubmit={onSubmit} />);

    await userEvent.click(input());
    rerender(<Harness onSearch={vi.fn()} onChangeSpy={onChangeSpy} onSubmit={onSubmit} loading />);
    await userEvent.type(input(), 'zzz');
    await userEvent.keyboard('{Enter}');

    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(input()).not.toHaveAttribute('aria-activedescendant');
  });

  it('activates the first fresh result once the server search has answered', async () => {
    const onChangeSpy = vi.fn();
    const { rerender } = render(<Harness onSearch={vi.fn()} onChangeSpy={onChangeSpy} loading />);

    await userEvent.type(input(), 'ms');
    rerender(<Harness onSearch={vi.fn()} onChangeSpy={onChangeSpy} options={[{ value: 'MSC', label: 'MSC' }]} />);
    await userEvent.keyboard('{Enter}');

    expect(onChangeSpy).toHaveBeenCalledWith('MSC');
  });

  it('resets the server search when the list is closed or reopened', async () => {
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);

    await userEvent.type(input(), 'wouri');
    await userEvent.keyboard('{Escape}');
    expect(onSearch).toHaveBeenLastCalledWith('');

    onSearch.mockClear();
    await userEvent.click(input());
    expect(onSearch).toHaveBeenCalledWith('');
  });

  it('keeps a typed value when leaving a creatable field with Tab', async () => {
    const onChangeSpy = vi.fn();
    render(<Harness creatable onChangeSpy={onChangeSpy} />);

    await userEvent.type(input(), 'NEWCO');
    await userEvent.tab();

    expect(onChangeSpy).toHaveBeenCalledWith('NEWCO');
    expect(input()).toHaveValue('NEWCO');
  });

  it('uses the existing spelling when the typed value matches an option (no duplicate company)', async () => {
    const onChangeSpy = vi.fn();
    render(<Harness creatable onChangeSpy={onChangeSpy} />);

    await userEvent.type(input(), 'msc');
    await userEvent.tab();

    expect(onChangeSpy).toHaveBeenCalledWith('MSC');
  });

  it('does not change the value when leaving a non-creatable field after typing', async () => {
    const onChangeSpy = vi.fn();
    render(<Harness initial="MSC" onChangeSpy={onChangeSpy} />);

    await userEvent.type(input(), 'zz');
    await userEvent.tab();

    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(input()).toHaveValue('MSC');
  });

  it('scrolls the active option into view', async () => {
    const scrollIntoView = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
    render(<Harness />);

    await userEvent.click(input());
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');

    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
    delete window.HTMLElement.prototype.scrollIntoView;
  });
});

describe('Combobox — liste dans une fenêtre (jamais coupée)', () => {
  // Champ placé à `top` px du haut d'un écran de 800 px de haut, 300 px de large.
  function placeField(top) {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top,
      bottom: top + 44,
      left: 100,
      right: 400,
      width: 300,
      height: 44,
      x: 100,
      y: top,
      toJSON: () => ({}),
    });
  }
  const inDialog = (ui) => render(<div role="dialog" aria-label="Fenêtre">{ui}</div>);

  it('stays on the page flow outside a dialog', async () => {
    render(<Harness />);
    await userEvent.click(input());
    expect(screen.getByRole('listbox')).toHaveClass('absolute');
    expect(screen.getByRole('listbox').style.position).toBe('');
  });

  it('floats under the field inside a dialog, still inside the dialog for assistive technologies', async () => {
    placeField(100);
    inDialog(<Harness />);
    await userEvent.click(input());

    const listbox = screen.getByRole('listbox');
    expect(within(screen.getByRole('dialog')).getByRole('listbox')).toBe(listbox);
    expect(listbox.style.position).toBe('fixed');
    expect(listbox.style.top).toBe('148px');
    expect(listbox.style.left).toBe('100px');
    expect(listbox.style.width).toBe('300px');
    expect(listbox.style.maxHeight).toBe('256px');
    vi.restoreAllMocks();
  });

  it('opens upwards when there is not enough room below the field', async () => {
    placeField(650);
    inDialog(<Harness />);
    await userEvent.click(input());

    const listbox = screen.getByRole('listbox');
    expect(listbox.style.top).toBe('');
    expect(listbox.style.bottom).toBe('154px');
    expect(listbox.style.maxHeight).toBe('256px');
    vi.restoreAllMocks();
  });

  it('never exceeds the room left on screen', async () => {
    placeField(200);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(300);
    inDialog(<Harness />);
    await userEvent.click(input());

    // Écran de 300 px : 44 px libres dessous, 188 au-dessus (200 − 4 d'écart − 8 de marge).
    const listbox = screen.getByRole('listbox');
    expect(listbox.style.bottom).toBe('104px');
    expect(listbox.style.maxHeight).toBe('188px');
    vi.restoreAllMocks();
  });
});
