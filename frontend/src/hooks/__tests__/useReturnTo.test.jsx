import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { originLabel, useFromHere, useHereAsReturn, useOrigin, useReturnTo } from '../useReturnTo';

const navigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => navigate }));

function at(entry) {
  function Wrapper({ children }) {
    return <MemoryRouter initialEntries={[entry]}>{children}</MemoryRouter>;
  }
  return Wrapper;
}

describe('useHereAsReturn', () => {
  it('describes the current page (path, query and its own state) as the place to come back to', () => {
    const { result } = renderHook(() => useHereAsReturn(), {
      wrapper: at({ pathname: '/bookings/7', search: '?tab=x', state: { from: '/bookings?status=retard' } }),
    });

    expect(result.current).toEqual({ to: '/bookings/7?tab=x', state: { from: '/bookings?status=retard' } });
  });
});

describe('useReturnTo', () => {
  it('returns to the page that triggered the form, with its state', () => {
    const returnTo = { to: '/clients/7', state: { from: '/clients?type=client' } };
    const { result } = renderHook(() => useReturnTo('/bookings'), { wrapper: at({ pathname: '/bookings/new', state: { returnTo } }) });

    result.current.goBack();

    expect(result.current.returnTo).toEqual(returnTo);
    expect(navigate).toHaveBeenCalledWith('/clients/7', { state: { from: '/clients?type=client' } });
  });

  it('falls back to the default page when the form was opened directly', () => {
    navigate.mockClear();
    const { result } = renderHook(() => useReturnTo('/bookings'), { wrapper: at('/bookings/new') });

    result.current.goBack();

    expect(navigate).toHaveBeenCalledWith('/bookings', { state: null });
  });

  it.each([['https://evil.example'], ['//evil.example'], [42], [null]])('ignores an unsafe or malformed target %p', (to) => {
    navigate.mockClear();
    const { result } = renderHook(() => useReturnTo('/clients'), { wrapper: at({ pathname: '/clients/new', state: { returnTo: { to } } }) });

    result.current.goBack();

    expect(navigate).toHaveBeenCalledWith('/clients', { state: null });
  });
});

describe('useOrigin — retour d’une fiche vers la page d’où l’on vient', () => {
  it('opened directly: back to the module list', () => {
    const { result } = renderHook(() => useOrigin('/bookings'), { wrapper: at('/bookings/7') });

    expect(result.current).toEqual({ to: '/bookings', state: null, label: 'Retour à la liste', listHref: '/bookings' });
  });

  it('opened from its filtered list: back to that list, which is also the breadcrumb target', () => {
    const { result } = renderHook(() => useOrigin('/bookings'), {
      wrapper: at({ pathname: '/bookings/7', state: { from: '/bookings?status=retard&page=2' } }),
    });

    expect(result.current).toEqual({
      to: '/bookings?status=retard&page=2',
      state: null,
      label: 'Retour à la liste',
      listHref: '/bookings?status=retard&page=2',
    });
  });

  it('opened from another page: back to that page with its own state, breadcrumb on the module list', () => {
    const fromState = { from: '/bookings?status=retard' };
    const { result } = renderHook(() => useOrigin('/clients'), {
      wrapper: at({ pathname: '/clients/4', state: { from: '/bookings/7', fromState } }),
    });

    expect(result.current).toEqual({ to: '/bookings/7', state: fromState, label: 'Retour au booking', listHref: '/clients' });
  });

  it.each([['https://evil.example'], ['//evil.example'], ['bookings/7'], [42]])('ignores an unsafe or malformed origin %p', (from) => {
    const { result } = renderHook(() => useOrigin('/vehicles'), { wrapper: at({ pathname: '/vehicles/3', state: { from, fromState: { x: 1 } } }) });

    expect(result.current).toEqual({ to: '/vehicles', state: null, label: 'Retour à la liste', listHref: '/vehicles' });
  });
});

describe('originLabel — le bouton dit où il ramène', () => {
  it.each([
    ['/bookings/7', 'Retour au booking'],
    ['/containers/12', 'Retour au conteneur'],
    ['/clients/4', 'Retour au client'],
    ['/vehicles/3', 'Retour au véhicule'],
    ['/drivers/9', 'Retour au chauffeur'],
    ['/fuel/5', 'Retour au ravitaillement'],
    ['/bookings?status=retard', 'Retour aux bookings'],
    ['/containers', 'Retour aux conteneurs'],
    ['/clients', 'Retour aux clients'],
    ['/vehicles', 'Retour aux véhicules'],
    ['/drivers', 'Retour aux chauffeurs'],
    ['/fuel?vehicle_id=3', 'Retour au carburant'],
    ['/notifications?categorie=bookings', 'Retour aux notifications'],
    ['/import?partage=moi', 'Retour à l’import'],
    ['/dashboard', 'Retour au tableau de bord'],
    ['/admin/users', 'Retour aux comptes'],
    ['/profil', 'Retour au profil'],
    ['/bookings/new', 'Retour au formulaire'],
    ['/containers/12/edit', 'Retour au formulaire'],
    ['/inconnu', 'Retour'],
  ])('%s → %s', (path, label) => {
    expect(originLabel(path)).toBe(label);
  });
});

describe('useFromHere — état à transmettre à la fiche ouverte', () => {
  it('carries the current page (path, query) and its own state', () => {
    const { result } = renderHook(() => useFromHere(), {
      wrapper: at({ pathname: '/bookings/7', search: '?onglet=x', state: { from: '/bookings?status=retard' } }),
    });

    expect(result.current).toEqual({ from: '/bookings/7?onglet=x', fromState: { from: '/bookings?status=retard' } });
  });

  it('bounds a long chain of origins (back-and-forth between pages) without losing the nearest ones', () => {
    let state = null;
    for (let i = 0; i < 30; i += 1) state = { from: `/bookings/${i}`, fromState: state };
    const { result } = renderHook(() => useFromHere(), { wrapper: at({ pathname: '/clients/4', state }) });

    let depth = 0;
    for (let node = result.current.fromState; node; node = node.fromState) depth += 1;
    expect(depth).toBeLessThanOrEqual(8);
    expect(result.current.fromState.from).toBe('/bookings/29');
  });
});
