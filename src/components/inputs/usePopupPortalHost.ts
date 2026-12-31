import * as React from 'react';

/**
 * Giver en popup sin egen beholder i `body`.
 *
 * Beholderen oprettes først, når popup'en åbnes. En dialog, der allerede er åben, har da skjult sine søskende for
 * skærmlæsere og rammer ikke den nye beholder, så en menu inde i dialogen forbliver læsbar.
 */
export const usePopupPortalHost = (): (() => HTMLElement) => {
  const hostRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => () => {
    hostRef.current?.remove();
    hostRef.current = null;
  }, []);

  return React.useCallback(() => {
    if (hostRef.current === null) {
      hostRef.current = document.createElement('div');
      document.body.appendChild(hostRef.current);
    }
    return hostRef.current;
  }, []);
};
