import * as React from 'react';

/**
 * Det lille `fx`-mærke, der vises i et beløbsfelt eller en beløbscelle, når den afsluttede værdi er et
 * udtryk. Ét sted, så formularfeltet og tabelcellen ikke kan komme til at markere en formel forskelligt.
 */
export const ExpressionIndicator = (): React.ReactElement => (
  <span
    className="mineo-expression-indicator"
    style={{
      position: 'absolute',
      right: 2,
      bottom: 2,
      fontSize: 8,
      fontWeight: 700,
      color: 'var(--mineo-color-expression-indicator)',
      pointerEvents: 'none',
    }}
  >
    fx
  </span>
);
