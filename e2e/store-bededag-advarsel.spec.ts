import type { Page } from '@playwright/test';
import { ILON12_DISCONTINUED_NOTE } from '../src/data/statistikNotes';

import {
  expect,
  login,
  openPage,
  setFieldValueAndSettle,
  setVerbatimFieldValueAndSettle,
  test,
  vaelgArbejdsgiver,
  vaelgTafTilstand,
} from './support/mineoTest';

const setDate = setVerbatimFieldValueAndSettle;

const udfyldStoreBededagssag = async (page: Page): Promise<void> => {
  await openPage(page, 'Stamdata');
  await setFieldValueAndSettle(page.getByRole('textbox', { name: 'Journalnr.', exact: true }), 'SB-ADVARSEL');
  await setFieldValueAndSettle(page.getByRole('textbox', { name: 'Skadelidtes navn', exact: true }), 'Fiktiv skadelidt');
  const skadetype = page.getByRole('combobox', { name: 'Skadestype', exact: true });
  await skadetype.click();
  await page.getByRole('option', { name: 'Arbejdsulykke', exact: true }).click();
  await setDate(page.locator("input[name='skadelidteFodselsdato']"), '01-01-1980');
  await setDate(page.locator("input[name='skadedato']"), '01-01-2022');

  await openPage(page, 'Erstatningsopgørelse');
  await setFieldValueAndSettle(page.locator("input[name='eoNummer']"), 'SB-001');
  await setDate(page.locator("input[name='opgørelseLavetDen']"), '01-01-2025');
  await page.locator("input[name='kravPaaSvieSmerteGodtgoerelse'][value='Nej']").check();
  await page.locator("input[name='kravPaaTabtArbejdsfortjeneste'][value='Ja']").check();
  await page.locator("input[name='kravPaaOevrigeErstatningskrav'][value='Nej']").check();
  await setDate(page.locator("input[name='vedroererPeriodeFra']"), '01-01-2024');
  await setDate(page.locator("input[name='vedroererPeriodeTil']"), '31-12-2024');

  const tafRow = page.locator('table').filter({ hasText: 'TAF-måneder' }).first().locator('tbody tr').first();
  await setDate(tafRow.getByRole('textbox', { name: 'Fra o.m.', exact: true }), '01-01-2024');
  await setDate(tafRow.getByRole('textbox', { name: 'Til o.m.', exact: true }), '31-12-2024');
  await vaelgTafTilstand(page);

  const arbejdsstatus = page.getByRole('combobox', { name: 'Arbejdssituation', exact: true });
  await arbejdsstatus.click();
  await page.getByRole('option', { name: 'Uarbejdsdygtig', exact: true }).click();

  const beregnesUdFra = page.getByRole('combobox', { name: 'Beregnes ud fra', exact: true });
  await beregnesUdFra.click();
  await page.getByRole('option', { name: 'Angivet månedsløn', exact: true }).click();
  await setFieldValueAndSettle(page.locator("input[name='maanedsloenenUdgoer']"), '30000');
  await setDate(page.locator("input[name='angivetMaanedsloenOpreguleresFraDato']"), '01-01-2024');
  await setFieldValueAndSettle(page.locator("input[name='angivetMaanedsloenBaseretPaa']"), 'Månedsløn');

  const loenudvikling = page.getByRole('combobox', {
    name: 'Lønudvikling beregnes ud fra',
    exact: true,
  });
  await loenudvikling.click();
  await page.getByRole('option', { name: 'Manuelt angivet', exact: true }).click();
  await vaelgArbejdsgiver(page);
  const basis = page.locator('table').filter({ hasText: 'Grundløn' }).first().locator('tbody tr').first();
  await setFieldValueAndSettle(basis.getByRole('textbox', { name: 'Grundløn', exact: true }), '30000');
};

test.describe('Store Bededag-advarsel i EO-beregningen', () => {
  test('viser advarslen uden at blokere download og følger issue-linket', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await udfyldStoreBededagssag(page);

    const holidayPay = page.getByRole('combobox', { name: 'Løn på helligdage', exact: true });
    await expect(holidayPay).toHaveValue('Almindelig løn');
    const storeBededagToggle = page.getByRole('checkbox', {
      name: 'Beregn Store Bededagstillæg fra 1. januar 2024:',
      exact: true,
    });
    await expect(storeBededagToggle).toBeVisible();
    await expect(storeBededagToggle).toBeChecked();

    const beregnesUdFra = page.getByRole('combobox', { name: 'Beregnes ud fra', exact: true });
    await beregnesUdFra.click();
    await page.getByRole('option', { name: 'Angivet dagsløn', exact: true }).click();
    // Den godkendte relevansregel viser valget ved manuel regulering; dagslønsvalget starter uden tillæg.
    await expect(storeBededagToggle).toBeVisible();
    await expect(storeBededagToggle).not.toBeChecked();
    await beregnesUdFra.click();
    await page.getByRole('option', { name: 'Angivet månedsløn', exact: true }).click();
    await expect(storeBededagToggle).toBeChecked();
    await holidayPay.click();
    await page.getByRole('option', { name: 'SH-udbetaling', exact: true }).click();
    await expect(storeBededagToggle).toBeHidden();
    await holidayPay.click();
    await page.getByRole('option', { name: 'Almindelig løn', exact: true }).click();
    await expect(storeBededagToggle).toBeVisible();
    await expect(storeBededagToggle).toBeChecked();
    await storeBededagToggle.click();
    await expect(storeBededagToggle).not.toBeChecked();

    await page.getByRole('tab', { name: 'Beregning', exact: true }).click();
    const errorBox = page.locator('.content-box').filter({ hasText: 'Fejl og advarsler' });
    await expect(errorBox).toBeVisible();
    await expect(errorBox).toContainText(
      'Der vil sædvanligvis være krav på Store Bededagstillæg fra 1. januar 2024 ved almindelig løn på helligdage.',
    );

    const downloadRow = page.locator('.row--label-right-hover').filter({ hasText: 'Hent opgørelse' });
    const downloadButton = downloadRow.getByRole('button');
    await expect(downloadButton).toBeVisible();
    await expect(downloadButton).toBeEnabled();

    const warningRow = errorBox.locator('.row--label-right-hover').filter({
      hasText: 'Der vil sædvanligvis være krav på Store Bededagstillæg',
    });
    await expect(warningRow).toBeVisible();
    const issueLink = warningRow.getByRole('button', { name: 'Indtægt før skadedatoen', exact: true });
    await expect(issueLink).toBeVisible();
    await issueLink.click();
    await expect(page.getByRole('tab', { name: 'EO oplysninger', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(storeBededagToggle).toBeVisible();

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('nyt ansættelsesforhold starter med aktiv toggle ved almindelig helligdagsløn', async ({
    page,
    runtimeErrors,
    runtimeSignals,
    externalRequests,
  }) => {
    await login(page);
    await openPage(page, 'Erstatningsopgørelse');
    await page.getByRole('tab', { name: 'Lønindkomst', exact: true }).click();
    await page.getByRole('button', { name: 'Tilføj nyt ansættelsesforhold', exact: true }).click();

    const holidayPay = page.getByRole('combobox', { name: 'Løn på helligdage', exact: true });
    const storeBededagToggle = page.getByRole('checkbox', {
      name: 'Beregn Store Bededagstillæg fra 1. januar 2024:',
      exact: true,
    });
    await expect(holidayPay).toHaveValue('Almindelig løn');
    await expect(storeBededagToggle).toBeHidden();
    await page.getByRole('combobox', { name: 'Lønudvikling beregnes ud fra', exact: true }).click();
    await page.getByRole('option', { name: 'Manuelt angivet', exact: true }).click();
    await expect(storeBededagToggle).toBeChecked();

    await holidayPay.click();
    await page.getByRole('option', { name: 'SH-udbetaling', exact: true }).click();
    await expect(storeBededagToggle).toBeHidden();
    await holidayPay.click();
    await page.getByRole('option', { name: 'Almindelig løn', exact: true }).click();
    await expect(storeBededagToggle).toBeVisible();
    await expect(storeBededagToggle).toBeChecked();

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
  test('skjuler virkningsløs toggle ved angivet Statistik og viser ILON12-noten', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }, testInfo) => {
    await login(page);
    await udfyldStoreBededagssag(page);
    const regulation = page.getByRole('combobox', { name: 'Lønudvikling beregnes ud fra', exact: true });
    await regulation.click();
    await page.getByRole('option', { name: 'Statistik', exact: true }).click();
    await expect(page.getByRole('checkbox', { name: 'Beregn Store Bededagstillæg fra 1. januar 2024:', exact: true })).toBeHidden();
    const model = page.getByRole('combobox', { name: 'Statistisk beregningsmodel', exact: true });
    await model.click();
    await page.getByRole('option', { name: 'ILON12 (Danmarks Statistik)', exact: true }).click();
    await expect(page.getByText(ILON12_DISCONTINUED_NOTE, { exact: true })).toBeVisible();
    await testInfo.attach('ilon12-note', { body: await page.screenshot(), contentType: 'image/png' });
    await model.click();
    await page.getByRole('option', { name: 'SBLON2 (Danmarks Statistik)', exact: true }).click();
    await expect(page.getByText(ILON12_DISCONTINUED_NOTE, { exact: true })).toBeHidden();
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

});
