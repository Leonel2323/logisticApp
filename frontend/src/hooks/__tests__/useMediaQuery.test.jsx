import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMediaQuery } from '../useMediaQuery';

/** matchMedia simulé : `set(true)` déclenche l'événement « change » comme un redimensionnement. */
function stubMatchMedia(initial) {
  let listener = null;
  const list = {
    matches: initial,
    addEventListener: vi.fn((_type, handler) => {
      listener = handler;
    }),
    removeEventListener: vi.fn(),
  };
  window.matchMedia = vi.fn(() => list);
  return {
    list,
    set(value) {
      list.matches = value;
      listener?.({ matches: value });
    },
  };
}

afterEach(() => {
  delete window.matchMedia;
});

describe('useMediaQuery', () => {
  it('is false without matchMedia (mobile layout, which works everywhere)', () => {
    const { result } = renderHook(() => useMediaQuery('(min-width: 1024px)'));
    expect(result.current).toBe(false);
  });

  it('follows the screen size, then stops listening on unmount', () => {
    const media = stubMatchMedia(true);
    const { result, unmount } = renderHook(() => useMediaQuery('(min-width: 1024px)'));
    expect(result.current).toBe(true);
    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 1024px)');

    act(() => media.set(false));
    expect(result.current).toBe(false);

    unmount();
    expect(media.list.removeEventListener).toHaveBeenCalled();
  });
});
