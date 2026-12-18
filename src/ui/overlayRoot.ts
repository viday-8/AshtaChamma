import { useEffect, useReducer } from 'react';

/**
 * Where a pop-up should be drawn. In fullscreen only the fullscreen element is drawn, so a pop-up put on the
 * page body would be invisible: it goes inside the fullscreen element instead, and follows the game in and out.
 */
export function useOverlayRoot(): HTMLElement {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    document.addEventListener('fullscreenchange', redraw);
    return () => document.removeEventListener('fullscreenchange', redraw);
  }, []);
  return (document.fullscreenElement as HTMLElement | null) ?? document.body;
}
