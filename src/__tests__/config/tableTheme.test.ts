import { getHtmlTableStyles, getMuiTableStyles } from '../../config/tableTheme';

describe('tableTheme typografi', () => {
  it('giver 13 px- og 14 px-tabeller hver deres skriftstørrelse', () => {
    const regular = getMuiTableStyles(false) as Record<string, unknown>;
    const small = getMuiTableStyles(true) as Record<string, unknown>;

    expect(regular.fontSize).toBe('var(--font-size-text)');
    expect(small.fontSize).toBe('var(--font-size-text-table)');
  });

  it('bruger den fælles tabeltypografi på HTML-tabellens tekst', () => {
    const styles = getHtmlTableStyles(true) as Record<string, unknown>;

    expect(styles.color).toBe('var(--color-text-primary)');
    expect(styles.fontFamily).toBe("'Montserrat', sans-serif");
    expect(styles.fontVariantNumeric).toBe('tabular-nums');
    expect(styles.fontWeight).toBe(400);
    expect(styles.lineHeight).toBe('normal');
  });
});
