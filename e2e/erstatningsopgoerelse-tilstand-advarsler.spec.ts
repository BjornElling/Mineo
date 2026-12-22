import type { Page } from '@playwright/test';

import caseFixture from './fixtures/manuel-regulering-med-tillaeg.json' with { type: 'json' };
import { PERSISTED_DATA_VERSION } from '../src/config/persistenceVersion';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../src/domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { createEmptyStandardLoenRow } from '../src/domain/aarsloen/standardLoenRowInitialValues';
import type { ErstatningsopgoerelseValues } from '../src/schemas/formSchemas';
import { toISODateString as iso } from '../src/types/branded';
import { encryptToString } from '../src/utils/encryption';
import { withSfggIngenForEmployments } from '../src/__tests__/utils/sfggTestSupport';
import {
  expect,
  login,
  openPage,
  readFieldBlinkRecording,
  setFieldValueAndSettle,
  startFieldBlinkRecording,
  test,
  vaelgTafTilstand,
} from './support/mineoTest';

const kr = (value: number) => ({ kind: 'number' as const, value });

/** En fiktiv sag i måneder: skade 01-06-2023, opgørelse for 2025. */
const opgoerelse = (patch: Partial<ErstatningsopgoerelseValues>): ErstatningsopgoerelseValues => {
  const initial = createErstatningsopgoerelseInitialValues();
  return withSfggIngenForEmployments({
    ...initial,
    eoNummer: '1',
    opgørelseLavetDen: iso('2026-02-01'),
    vedroererPeriodeFra: iso('2025-01-01'),
    vedroererPeriodeTil: iso('2025-12-31'),
    kravPaaTabtArbejdsfortjeneste: 'Ja',
    kravPaaSvieSmerteGodtgoerelse: 'Nej',
    kravPaaOevrigeErstatningskrav: 'Nej',
    tafArbejdsstatus: 'Uarbejdsdygtig',
    eoAngivetLoenLoenudvikling: { ...initial.eoAngivetLoenLoenudvikling, loenudviklingBeregningsgrundlag: 'Ingen' },
    ...patch,
  });
};

const hentSag = async (page: Page, erstatningsopgoerelse: unknown, persistedDataVersion: string): Promise<void> => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, value: undefined });
  });
  await page.setViewportSize({ width: 1536, height: 864 });
  await login(page);
  await openPage(page, 'Stamdata');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Hent', exact: true }).click();
  await (await chooser).setFiles({
    name: 'fiktiv-tilstand.eo',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await encryptToString({
      ...caseFixture,
      _metadata: { ...caseFixture._metadata, persistedDataVersion },
      data: {
        ...caseFixture.data,
        stamdata: { ...caseFixture.data.stamdata, journalnr: 'TILSTAND-FIKTIV', skadedato: '2023-06-01' },
        erstatningsopgoerelse,
      },
    })),
  });
  await expect(page.locator('input[name="journalnr"]')).toHaveValue('TILSTAND-FIKTIV');
  await openPage(page, 'Erstatningsopgørelse');
};

const tafTabel = (page: Page) => page.locator('[data-section-id="taf"] table').first();
const tilstandCeller = (page: Page) => tafTabel(page).getByRole('combobox', { name: 'Tilstand', exact: true });
const errorBox = (page: Page) => page.locator('.content-box').filter({ hasText: 'Fejl og advarsler' });
const linjer = (page: Page, tekst: string) => errorBox(page).locator('.row--label-right-hover').filter({ hasText: tekst });

test.describe('Erstatningsopgørelse – advarsler ud fra «Tilstand»', () => {
  test('en ældre sag med flekstilskud advarer straks, og et skift til delvis åbner månedslønsfeltet', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }, testInfo) => {
    // Ældre filer kender ikke «Tilstand»; rækken indlæses som «Uarbejdsdygtig».
    const gammel = opgoerelse({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: kr(30_000),
      offentligeYdelserRows: [{
        id: 'y', fraDato: iso('2025-06-01'), tilDato: iso('2025-08-31'), ydelsestype: 'flextilskud', ydelse: kr(30_000), tillaeg: undefined,
      }],
    });
    await hentSag(page, { ...gammel, tafPerioder: [{ id: 'taf-1', fra: '2025-01-01', til: '2025-12-31' }] }, '3.14');

    const besked = 'Der er registreret flekstilskud fra 01-06-2025 til 31-08-2025, men skadelidte er angivet som uarbejdsdygtig. '
      + 'Kontrollér tilstanden.';
    const tilstand = tilstandCeller(page).first();
    await expect(tilstand).toHaveValue('Uarbejdsdygtig');
    await expect(tilstand).toHaveAccessibleDescription(besked);
    await expect(tilstand).toHaveAttribute('aria-invalid', 'false');
    await tilstand.hover();
    await expect(page.getByRole('tooltip', { name: besked })).toHaveCSS('opacity', '1');
    await page.screenshot({ path: testInfo.outputPath('advarsel-paa-tilstand.png') });
    await page.mouse.move(0, 0);

    await page.getByRole('tab', { name: 'Beregning', exact: true }).click();
    await expect(linjer(page, besked)).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath('advarsel-i-fejl-og-advarsler.png') });
    await startFieldBlinkRecording(page);
    await linjer(page, besked).getByRole('button').click();
    await expect.poll(() => readFieldBlinkRecording(page)).toEqual([await tilstand.getAttribute('data-mineo-field-address')]);

    const maanedsloen = page.getByRole('textbox', { name: 'Månedslønnen ved delvis uarbejdsdygtighed udgør' });
    await expect(maanedsloen).toHaveCount(0);
    await vaelgTafTilstand(page, 0, 'Delvist uarbejdsdygtig');
    await expect(tilstand).not.toHaveAccessibleDescription(/flekstilskud/);
    await expect(maanedsloen).toHaveAccessibleDescription(/ikke udfyldt/);
    await expect(page.getByRole('img', { name: 'Løn med ferietillæg, men uden feriegodtgørelse' })).toBeVisible();
    await maanedsloen.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('maanedsloen-ved-delvis.png') });
    await setFieldValueAndSettle(maanedsloen, '31000');
    await expect(maanedsloen).toHaveAccessibleDescription(/højere end den almindelige månedsløn/);
    await setFieldValueAndSettle(maanedsloen, '27000');
    await expect(maanedsloen).toHaveAccessibleDescription('');

    await page.getByRole('tab', { name: 'Beregning', exact: true }).click();
    await expect(page.getByText('Månedslønnen ved delvis uarbejdsdygtighed er')).toHaveCount(0);
    await expect(page.getByText(besked)).toHaveCount(0);

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('satsfeltet forklarer omregningen, og en rød sats giver ingen beløb i løntabellen', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }, testInfo) => {
    await hentSag(page, opgoerelse({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2022-06-01'),
      tafBeregningsperiodeTil: iso('2023-05-31'),
      tafPerioder: [
        { id: 'taf-1', fra: iso('2025-01-01'), til: iso('2025-06-30'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
        { id: 'taf-2', fra: iso('2025-07-01'), til: iso('2025-12-31'), tilstand: 'delvist-uarbejdsdygtig', loseFeriedage: undefined },
      ],
      loenindkomstAnsaettelsesforhold: [{
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        id: 'job', navnPaaArbejdssted: 'Arbejdsplads', arbejdsgiver: 'Privat', loenperiode: 'maaned', fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge: 'Ja',
        loenPaaHelligdage: 'Almindelig løn', tillaegAngivesSom: 'procent', feriePct: 1.95, loenudviklingBeregningsgrundlag: 'Ingen',
        indtaegtsoplysningerTableData: [
          { ...createEmptyStandardLoenRow('r1'), col0_maaned: '4', col1_maaned: '2023', col2: kr(30_000) },
        ],
      }],
    }), PERSISTED_DATA_VERSION);

    await page.getByRole('tab', { name: 'Lønindkomst', exact: true }).click();
    const omregning = page.getByText(
      'Uarbejdsdygtig: 15,00 % + 0,95 % = 15,95 % feriegodtgørelse. Delvist uarbejdsdygtig: 1,95 % ferietillæg.', { exact: true },
    );
    const sats = page.getByRole('textbox', { name: 'Ferietillæg', exact: true });
    const loenRaekke = page.locator('tr[data-mineo-row-id="r1"]');
    await expect(omregning).toBeVisible();
    await expect(loenRaekke).toContainText('4.785,00 kr.');
    await sats.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('satsfelt-med-omregning.png') });

    await setFieldValueAndSettle(sats, '12,5');
    await expect(sats).toHaveAttribute('aria-invalid', 'true');
    await expect(omregning).toHaveCount(0);
    await expect(loenRaekke).not.toContainText(/\d,\d\d kr\./);
    await expect(loenRaekke).toContainText('—');
    await page.screenshot({ path: testInfo.outputPath('roed-feriesats-uden-beloeb.png') });

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('TAF-tabellen kan sorteres på «Tilstand», og rækkens værdier følger med', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, opgoerelse({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: kr(30_000),
      tafPerioder: [
        { id: 'taf-1', fra: iso('2025-01-01'), til: iso('2025-03-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
        { id: 'taf-2', fra: iso('2025-04-01'), til: iso('2025-06-30'), tilstand: 'delvist-uarbejdsdygtig', loseFeriedage: undefined },
        { id: 'taf-3', fra: iso('2025-07-01'), til: iso('2025-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
      ],
    }), PERSISTED_DATA_VERSION);

    const foersteFra = tafTabel(page).locator('tbody tr[data-mineo-row-id]').first().locator('input[data-mineo-field-address]').first();
    await expect(foersteFra).toHaveValue('01-01-2025');
    await tafTabel(page).getByRole('columnheader', { name: /Tilstand/ }).click();
    await expect(tilstandCeller(page).first()).toHaveValue('Delvist uarbejdsdygtig');
    await expect(foersteFra).toHaveValue('01-04-2025');
    await expect(tilstandCeller(page).nth(1)).toHaveValue('Uarbejdsdygtig');
    await expect(tilstandCeller(page).nth(3)).toHaveValue('');

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
