import type { Locator, Page } from '@playwright/test';

import {
  expect,
  login,
  openPage,
  readFieldBlinkRecording,
  startFieldBlinkRecording,
  setFieldValueAndSettle,
  setVerbatimFieldValueAndSettle,
  test,
  vaelgArbejdsgiver,
  vaelgTafTilstand,
} from './support/mineoTest';

const setDate = setVerbatimFieldValueAndSettle;

const fillSag = async (page: Page): Promise<void> => {
  await openPage(page, 'Stamdata');
  await setFieldValueAndSettle(page.getByRole('textbox', { name: 'Journalnr.' }), 'SATS-1');
  await setFieldValueAndSettle(page.getByRole('textbox', { name: 'Skadelidtes navn' }), 'Fiktiv skadelidt');
  const skadestype = page.getByRole('combobox', { name: 'Skadestype' });
  await skadestype.click();
  await page.getByRole('option', { name: 'Arbejdsulykke', exact: true }).click();
  await setDate(page.locator("input[name='skadelidteFodselsdato']"), '01-01-1980');
  await setDate(page.locator("input[name='skadedato']"), '01-05-2017');

  await openPage(page, 'Erstatningsopgørelse');
  await setFieldValueAndSettle(page.locator("input[name='eoNummer']"), '1');
  await setDate(page.locator("input[name='opgørelseLavetDen']"), '01-02-2025');
  await page.locator("input[name='kravPaaSvieSmerteGodtgoerelse'][value='Nej']").check();
  await page.locator("input[name='kravPaaTabtArbejdsfortjeneste'][value='Ja']").check();
  await page.locator("input[name='kravPaaOevrigeErstatningskrav'][value='Nej']").check();
  await setDate(page.locator("input[name='vedroererPeriodeFra']"), '01-01-2023');
  await setDate(page.locator("input[name='vedroererPeriodeTil']"), '31-12-2024');
  const tafRaekke = page.locator('[data-section-id="taf"] table').first()
    .locator('tbody tr[data-mineo-row-id]').first().locator('input[data-mineo-field-address]');
  await setDate(tafRaekke.nth(0), '01-01-2023');
  await setDate(tafRaekke.nth(1), '31-12-2024');
  await vaelgTafTilstand(page);
  await page.getByRole('combobox', { name: 'Beregnes ud fra', exact: true }).click();
  await page.getByRole('option', { name: 'Angivet månedsløn', exact: true }).click();
  await setFieldValueAndSettle(page.locator("input[name='maanedsloenenUdgoer']"), '30000');
};

/** Indtægtstabellens række nr. `index` (0-baseret) – også en tom indtastningsrække. */
const loenRaekke = (page: Page, index: number): Locator =>
  page.locator('table').filter({ hasText: 'ATP og anden' }).first()
    .locator('tbody tr[data-mineo-row-id]').nth(index);

/** Satstabellens række nr. `index` i visningsrækkefølgen – også den tomme indtastningsrække. */
const satsRaekke = (page: Page, index: number): Locator =>
  page.locator('table').filter({ hasText: 'Gældende fra' }).first()
    .locator('tbody tr[data-mineo-row-id]').nth(index);

const tastLoen = async (page: Page, index: number, maaned: string, aar: string, loen: string): Promise<void> => {
  const celler = loenRaekke(page, index).locator('input[data-mineo-field-address]');
  await setFieldValueAndSettle(celler.nth(0), maaned);
  await setFieldValueAndSettle(celler.nth(1), aar);
  await setFieldValueAndSettle(celler.nth(2), loen);
};

const tastSatser = async (page: Page, index: number, dato: string, ferie: string, fritvalg: string): Promise<void> => {
  const celler = satsRaekke(page, index).locator('input[data-mineo-field-address]');
  await setDate(celler.nth(0), dato);
  await setFieldValueAndSettle(celler.nth(1), ferie);
  await setFieldValueAndSettle(celler.nth(2), fritvalg);
};

const errorBox = (page: Page) => page.locator('.content-box').filter({ hasText: 'Fejl og advarsler' });

// Satstabellen ved angivet løn. Basisbanen er nok – intet her afhænger af motor eller viewport.
test.describe('Erstatningsopgørelse – satser for faktisk lønindkomst ved angivet løn', () => {
  test('januar 2023 mangler satser, til 2023-rækken er tastet – derefter 700 og 900 kr. i fritvalg', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }, testInfo) => {
    await login(page);
    await fillSag(page);
    await page.getByRole('tab', { name: 'Lønindkomst', exact: true }).click();
    await page.getByRole('button', { name: 'Tilføj nyt ansættelsesforhold', exact: true }).last().click();

    await vaelgArbejdsgiver(page);

    // De faste satsfelter er erstattet af tabellen ved angivet løn.
    await expect(page.locator('input[name$=":feriePct"]')).toHaveCount(0);
    await expect(page.locator('table').filter({ hasText: 'Gældende fra' })).toBeVisible();

    await tastLoen(page, 0, '1', '2024', '10000');
    // Tillægskolonnen summerer også Store Bededagstillægget. Isolér fritvalget.
    const bededag = page.locator('input[name$=":beregnStoreBededagstillaeg"]');
    await expect(bededag).toBeChecked();
    await bededag.uncheck();
    await tastLoen(page, 1, '1', '2023', '10000');
    await tastSatser(page, 0, '01-01-2024', '0', '9');

    // Rød ring på datoen i den tidligste satsrække – dér rettes fejlen.
    const dato2024 = satsRaekke(page, 0).locator('input[data-mineo-field-address]').nth(0);
    await expect(dato2024).toHaveAttribute('aria-invalid', 'true');
    await expect(dato2024).toHaveAccessibleDescription(/Der mangler satser for 01-01-2023 til 31-01-2023/);
    await page.locator('table').filter({ hasText: 'Gældende fra' }).first()
      .screenshot({ path: testInfo.outputPath('satstabel-udaekket.png') });

    await page.getByRole('tab', { name: 'Beregning', exact: true }).click();
    await expect(errorBox(page)).toContainText('Der mangler satser for 01-01-2023 til 31-01-2023');

    await startFieldBlinkRecording(page);
    await page.locator('.row--label-right-hover').filter({ hasText: 'Der mangler satser' }).getByRole('button').first().click();
    const adresse = await dato2024.getAttribute('data-mineo-field-address');
    await expect.poll(() => readFieldBlinkRecording(page)).toContain(adresse);
    await tastSatser(page, 1, '01-01-2023', '0', '7');
    await expect(dato2024).toHaveAttribute('aria-invalid', 'false');

    // Lønrækkernes tillæg følger satserne på lønnens datoer.
    await expect(loenRaekke(page, 0)).toContainText('900,00');
    await expect(loenRaekke(page, 1)).toContainText('700,00');
    await page.locator('.content-box').filter({ hasText: 'Gældende fra' }).first()
      .screenshot({ path: testInfo.outputPath('satstabel-daekket.png') });

    await page.getByRole('tab', { name: 'Beregning', exact: true }).click();
    await expect(errorBox(page)).not.toContainText('Der mangler satser');

    // Efter sletning skal linket ramme den tomme række.
    await page.getByRole('tab', { name: 'Lønindkomst', exact: true }).click();
    // En feltfejl i en ellers dækket kolonne må ikke få tillægget til at fremstå som 0 kr.
    const pension = satsRaekke(page, 0).locator('input[data-mineo-field-address]').nth(4);
    await setFieldValueAndSettle(pension, '150');
    await expect(pension).toHaveAttribute('aria-invalid', 'true');
    await expect(loenRaekke(page, 0)).not.toContainText('900,00');
    await setFieldValueAndSettle(pension, '');
    await expect(loenRaekke(page, 0)).toContainText('900,00');

    for (const index of [1, 0]) {
      await satsRaekke(page, index).hover();
      await satsRaekke(page, index).getByRole('button', { name: 'Slet rækken' }).click();
      await expect(dato2024).toHaveAttribute('aria-invalid', 'true');
    }
    await page.getByRole('tab', { name: 'Beregning', exact: true }).click();
    await startFieldBlinkRecording(page);
    await page.locator('.row--label-right-hover').filter({ hasText: 'Der mangler satser' }).getByRole('button').first().click();
    const tomAdresse = await dato2024.getAttribute('data-mineo-field-address');
    await expect.poll(() => readFieldBlinkRecording(page)).toContain(tomAdresse);

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
