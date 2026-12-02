import type { Page } from '@playwright/test';
import { expect, login, openPage, setVerbatimFieldValueAndSettle, test } from './support/mineoTest';

/**
 * Firefox-fallback for Gem og Hent samt Løntrin-finderens datofelt.
 *
 * Adfærden kan kun måles i browseren: den handler om, hvad der sker i den rigtige
 * Firefox-runtime, hvor `showSaveFilePicker` mangler, og hvor filvælgeren kan levere både `change`
 * og `cancel` for samme dialogforløb.
 *
 * Testene følger browserens synlige Gem- og Hent-forløb.
 */

const TECHNICAL_WARNING = 'Teknisk advarsel registreret';
const TECHNICAL_ERROR = 'Teknisk fejl registreret';

/**
 * Bekræfter, at browseren under testen faktisk MANGLER File System Access API – altså at vi står i
 * fallback-grenen. Uden dette tjek kunne testen bestå, blot fordi fallbacken aldrig blev nået.
 */
const expectFallbackBranch = async (page: Page): Promise<void> => {
  const hasFsAccess = await page.evaluate(() => 'showSaveFilePicker' in window);
  expect(
    hasFsAccess,
    'Fallback-grenen forudsætter en browser UDEN File System Access API'
  ).toBe(false);
};

// Denne fil tildeles Firefox-projektet i playwright.config.ts og kører dér uden at skippe.
test.describe('Firefox-fallback og filvælger', () => {

  /**
   * Gem gennem fallback-download skal bruge sagens filnavn og gøre det klart, at den tidligere
   * fil ikke er overskrevet. Ellers vælger brugeren let den gamle fil næste gang og oplever datatab.
   */
  test('Gem via fallback-download peger på den nye fil', async ({ page, runtimeErrors, runtimeSignals }) => {
    await login(page);
    await expectFallbackBranch(page);

    await openPage(page, 'Stamdata');
    const journalnr = page.getByRole('textbox', { name: 'Journalnr.' });
    await setVerbatimFieldValueAndSettle(journalnr, 'SAVE1');

    // Fallback-grenen gemmer via et klassisk download-anker.
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Gem' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('Mineo - SAVE1 - Erstatningsopgørelse.eo');
    await expect(page.getByText('Din browser kan ikke overskrive en eksisterende .eo-fil.', { exact: false })).toBeVisible();

    // Ingen synlig teknisk ramme ved en normal, lykket filhandling.
    await expect(page.getByText(TECHNICAL_WARNING, { exact: true })).toHaveCount(0);
    await expect(page.getByText(TECHNICAL_ERROR, { exact: true })).toHaveCount(0);

    expect(runtimeSignals).toEqual([]);
    expect(runtimeErrors).toEqual([]);

    // Værdien skal fortsat stå i feltet efter Gem.
    await expect(journalnr).toHaveValue('SAVE1');
  });

  test('Hent behandler filvalget og rydder op ved både change og cancel', async ({ page, runtimeErrors }) => {
    await login(page);
    await expectFallbackBranch(page);

    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Hent', exact: true }).click();
    const chooser = await chooserPromise;
    const input = chooser.element();
    expect(await input.getAttribute('accept')).toBe('.eo');
    // Filfejlen viser, at change blev behandlet. En annullering alene viser ingen besked.
    await chooser.setFiles({
      name: 'forkert.yml',
      mimeType: 'text/yaml',
      buffer: Buffer.from('ikke en Mineo-fil'),
    });

    // Firefox kan sende cancel efter change. Brug det samme input, som change fjerner fra DOM'en.
    expect(await input.evaluate((element) => {
      element.dispatchEvent(new Event('cancel', { bubbles: true }));
      return element.isConnected;
    })).toBe(false);
    await expect(page.getByText('Valgt fil er ikke en .eo fil', { exact: true })).toBeVisible();
    await expect(page.getByText(TECHNICAL_ERROR, { exact: true })).toHaveCount(0);
    await expect(page.getByText(TECHNICAL_WARNING, { exact: true })).toHaveCount(0);
    expect(runtimeErrors).toEqual([]);
  });

  /**
   * Løntrin-finderens datofelt må ikke blokeres af en synlig teknisk advarsel, der ligger
   * ovenpå og intercepter pointer events. Testen åbner overlayet og kræver, at datofeltet kan
   * klikkes og udfyldes uden først at skjule noget.
   */
  test('Løntrin-finderens datofelt kan klikkes uden at skjule en advarsel', async ({ page, runtimeErrors }) => {
    await login(page);
    await expectFallbackBranch(page);

    // Sessionen skal have en fallback-advarsel udløst af et Gem.
    await openPage(page, 'Stamdata');
    const journalnr = page.getByRole('textbox', { name: 'Journalnr.' });
    await setVerbatimFieldValueAndSettle(journalnr, 'LOENTRIN1');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Gem' }).click();
    await downloadPromise;

    await openPage(page, 'Erstatningsopgørelse');
    await page.getByRole('tab', { name: /Lønindkomst/ }).click();

    // `Find løntrin` findes kun i den OFFENTLIGE overenskomstgren. Opsætningen er
    // et ansættelsesforhold med overenskomst → KL-overenskomsten → `Overenskomst` som
    // beregningsgrundlag for lønudviklingen.
    const add = page.getByRole('button', { name: 'Tilføj nyt ansættelsesforhold' });
    await expect(add).toBeVisible();
    await add.click();

    await page.locator('[name$=":harOverenskomst"]').check();

    await page.locator('[name$=":overenskomstFilter.arbejdsgiver"]').click();
    await page.getByRole('option', { name: 'KL', exact: true }).click();

    await page.locator('[name$=":overenskomstId"]').click();
    await page.getByRole('option', { name: /^KL-overenskomsten/ }).first().click();

    await page.locator('[name$=":loenudviklingBeregningsgrundlag"]').click();
    await page.getByRole('option', { name: 'Overenskomst', exact: true }).click();

    const finder = page.getByRole('button', { name: 'Find løntrin' });
    await expect(finder).toBeVisible();
    await finder.click();

    const dialog = page.getByRole('dialog', { name: 'Find løntrin' });
    await expect(dialog).toBeVisible();

    // Det er selve KLIKKET, en overliggende advarsel ville spærre (det ville time ud ved
    // intercepterede pointer events). Klikket får derfor et kort, eksplicit loft: lykkes det
    // inden for det, er interceptionen væk. Feltet udfyldes bagefter med tastatur, fordi Mineos
    // datofelter er `readOnly`, indtil klikket har åbnet deres draft.
    const dateField = dialog.getByPlaceholder('dd-mm-åååå').first();
    await expect(dateField).toBeVisible();
    await dateField.click({ timeout: 15_000 });
    await expect(dateField).toBeFocused();
    await page.keyboard.type('01-01-2020');
    await expect(dateField).toHaveValue('01-01-2020');

    // Advarslen må heller ikke være der i denne rejse.
    await expect(page.getByText(TECHNICAL_WARNING, { exact: true })).toHaveCount(0);

    expect(runtimeErrors).toEqual([]);
  });
});
