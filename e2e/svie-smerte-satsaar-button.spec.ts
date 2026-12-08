import { findLatestSvieSmerteSatsAarAtOrBefore } from '../src/domain/erstatningsopgoerelse/helpers/svieSmerteSatsAar';
import { expect, login, openPage, setVerbatimFieldValueAndSettle, test } from './support/mineoTest';

test.describe('Svie/smerte-satsår – Indsæt årstal', () => {
  test('indsætter satsåret fra opgørelsesdatoen, falder tilbage og er et tabstop', async ({ page, runtimeErrors }) => {
    await page.clock.setFixedTime(new Date('2026-12-08T12:00:00'));
    await login(page);
    await openPage(page, 'Erstatningsopgørelse');
    await page.locator("input[name='kravPaaSvieSmerteGodtgoerelse'][value='Ja']").check();

    const opgoerelseDato = page.locator("input[name='opgørelseLavetDen']");
    const satsAar = page.locator("input[name='svieSmerteSatserAar']");
    const satsAarRow = page.locator('.row--label-right-hover').filter({
      hasText: 'Hvilket års svie/smerte-satser lægges til grund?',
    });
    const insertButton = satsAarRow.getByRole('button', { name: 'Indsæt årstal' });

    await expect(insertButton).toBeVisible();
    await insertButton.click();
    await expect(satsAar).toHaveValue('2027');

    // December + én måned krydser året, så knappen må bruge 2025 frem for dags dato.
    await setVerbatimFieldValueAndSettle(opgoerelseDato, '01-12-2024');
    await insertButton.click();
    await expect(satsAar).toHaveValue('2025');
    await expect(insertButton).toBeFocused();

    // December i det seneste komplette satsår peger på et år uden komplette satser.
    const senesteSatsAar = findLatestSvieSmerteSatsAarAtOrBefore(Number.POSITIVE_INFINITY);
    expect(senesteSatsAar).toBeDefined();
    // Opgørelsesdatoen må ikke ligge efter dags dato.
    await page.clock.setFixedTime(new Date(`${senesteSatsAar}-12-08T12:00:00`));
    await setVerbatimFieldValueAndSettle(opgoerelseDato, `01-12-${senesteSatsAar}`);
    await expect(opgoerelseDato).toHaveAttribute('aria-invalid', 'false');
    await insertButton.press('Enter');
    await expect(satsAar).toHaveValue(String(senesteSatsAar));
    await expect(insertButton).toBeFocused();

    // Den sideintegrerede handling ligger lige efter sit årsfelt i den normale tastaturrækkefølge.
    await satsAar.focus();
    await satsAar.press('Tab');
    await expect(insertButton).toBeFocused();

    expect(runtimeErrors).toEqual([]);
  });
});
