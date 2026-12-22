import { readFile } from 'node:fs/promises';

import type { Locator, Page } from '@playwright/test';
import JSZip from 'jszip';

import caseFixture from './fixtures/manuel-regulering-med-tillaeg.json' with { type: 'json' };
import { PERSISTED_DATA_VERSION } from '../src/config/persistenceVersion';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../src/domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { createEmptyStandardLoenRow } from '../src/domain/aarsloen/standardLoenRowInitialValues';
import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../src/schemas/formSchemas';
import { toISODateString as iso } from '../src/types/branded';
import { encryptToString } from '../src/utils/encryption';
import { extractPdfText } from '../src/__tests__/utils/pdf/pdfTextExtractor';
import { withSfggIngenForEmployments } from '../src/__tests__/utils/sfggTestSupport';
import {
  expect,
  login,
  openPage,
  readFieldBlinkRecording,
  setFieldValueAndSettle,
  setVerbatimFieldValueAndSettle,
  startFieldBlinkRecording,
  test,
  vaelgArbejdsgiver,
} from './support/mineoTest';

const kr = (value: number) => ({ kind: 'number' as const, value });

/** En fiktiv sag: løn i november 2026, skade 01-12-2026 og sygemeldt til og med den 20. */
const sag = (
  job: Partial<LoenindkomstAnsaettelsesforhold> | null,
  loen = 35_000,
): ErstatningsopgoerelseValues => withSfggIngenForEmployments({
  ...createErstatningsopgoerelseInitialValues(),
  eoNummer: '1',
  opgørelseLavetDen: iso('2026-12-22'),
  vedroererPeriodeFra: iso('2026-12-01'),
  vedroererPeriodeTil: iso('2026-12-20'),
  kravPaaTabtArbejdsfortjeneste: 'Ja',
  kravPaaSvieSmerteGodtgoerelse: 'Nej',
  kravPaaOevrigeErstatningskrav: 'Nej',
  tafArbejdsstatus: 'Uarbejdsdygtig',
  beregnesUdFra: 'Beregningsperiode',
  tafBeregningsperiodeFra: iso('2026-11-01'),
  tafBeregningsperiodeTil: iso('2026-11-30'),
  tafPerioder: [{ id: 'taf', fra: iso('2026-12-01'), til: iso('2026-12-20'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }],
  loenindkomstAnsaettelsesforhold: job === null ? [] : [{
    ...createDefaultLoenindkomstAnsaettelsesforhold(),
    id: 'job',
    loenperiode: 'maaned',
    tillaegAngivesSom: 'procent',
    fuldLoenUnderFerie: 'Ja',
    loenPaaHelligdage: 'Almindelig løn',
    harOverenskomst: false,
    loenudviklingBeregningsgrundlag: 'Ingen',
    indtaegtsoplysningerTableData: [
      { ...createEmptyStandardLoenRow('r1'), col0_maaned: '11', col1_maaned: '2026', col2: kr(loen) },
    ],
    ...job,
  }],
});

const hentSag = async (page: Page, eo: unknown, version: string = PERSISTED_DATA_VERSION): Promise<void> => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, value: undefined });
  });
  await login(page);
  await openPage(page, 'Stamdata');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Hent', exact: true }).click();
  await (await chooser).setFiles({
    name: 'fiktiv-offentlig.eo',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await encryptToString({
      ...caseFixture,
      _metadata: { ...caseFixture._metadata, persistedDataVersion: version },
      data: {
        ...caseFixture.data,
        stamdata: { ...caseFixture.data.stamdata, journalnr: 'OFFENTLIG-FIKTIV', skadedato: '2026-12-01' },
        erstatningsopgoerelse: eo,
      },
    })),
  });
  await expect(page.locator('input[name="journalnr"]')).toHaveValue('OFFENTLIG-FIKTIV');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openPage(page, 'Erstatningsopgørelse');
};

const visFane = (page: Page, navn: string): Promise<void> => page.getByRole('tab', { name: navn, exact: true }).click();
const valg = (page: Page, navn: string): Locator => page.getByRole('combobox', { name: navn, exact: true });
const vaelg = async (page: Page, navn: string, mulighed: string | RegExp): Promise<void> => {
  await valg(page, navn).click();
  await page.getByRole('option', { name: mulighed, ...(typeof mulighed === 'string' ? { exact: true } : {}) }).click();
};
const loenRaekke = (page: Page): Locator =>
  page.locator('table').filter({ hasText: 'ATP og anden' }).first().locator('tbody tr[data-mineo-row-id]').first();
const oversigt = (page: Page): Locator => page.locator('[data-section-id="loenoversigt"]:visible');
const fejlboks = (page: Page): Locator => page.locator('.content-box:visible').filter({ hasText: 'Fejl og advarsler' });
const linjer = (page: Page): Locator => fejlboks(page).locator('.row--label-right-hover');
const hentKnap = (page: Page): Locator =>
  page.locator('.row--label-right-hover').filter({ hasText: 'Hent opgørelse' }).getByRole('button');
const hentDokument = async (page: Page): Promise<Buffer> => {
  await expect(hentKnap(page)).toBeEnabled();
  const download = page.waitForEvent('download');
  await hentKnap(page).click();
  const path = await (await download).path();
  if (path === null) throw new Error('Opgørelsen blev ikke skrevet til en lokal fil.');
  return readFile(path);
};
const pdfTekst = async (bytes: Buffer): Promise<string> =>
  (await extractPdfText(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }))).replace(/\s+/g, ' ');


test.describe('Erstatningsopgørelse – offentlige lønregler', () => {
  test('en ny HK-sag tastes ind, og siden og dokumentet viser samme beløb', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }, testInfo) => {
    await hentSag(page, sag(null));
    await visFane(page, 'Lønindkomst');
    await page.getByRole('button', { name: 'Tilføj nyt ansættelsesforhold', exact: true }).last().click();
    const navn = page.getByRole('textbox', { name: 'Navn på arbejdssted', exact: true });
    await setFieldValueAndSettle(navn, 'Aarhus Kommune');
    await expect(valg(page, 'Arbejdsgiver')).toHaveValue('');
    await expect(valg(page, 'Offentligt område')).toHaveCount(0);

    // Overenskomsten svarer på begge spørgsmål. Brugeren skal hverken vælge arbejdsgiver eller satser.
    await page.getByRole('checkbox', { name: 'Overenskomst', exact: true }).check();
    await vaelg(page, 'Vælg overenskomst', /HK.*\/ KL/);
    await expect(valg(page, 'Arbejdsgiver')).toHaveValue('Offentlig');
    await expect(valg(page, 'Offentligt område')).toHaveCount(0);
    await vaelg(page, 'Lønudvikling beregnes ud fra', 'Ingen');
    await expect(valg(page, 'Pensionssats')).toHaveValue(/%/);
    await expect(valg(page, 'Sats for ferietillæg eller feriegodtgørelse')).toHaveValue(/%/);

    const celler = loenRaekke(page).locator('input[data-mineo-field-address]');
    await setFieldValueAndSettle(celler.nth(0), '11');
    await setFieldValueAndSettle(celler.nth(1), '2026');
    await setFieldValueAndSettle(celler.nth(2), '35000');
    // Pension 17 % er 5.950,00. Ferie: 15 % af 35.000 og en tredjedel af pensionen, og 1,48 % af 35.000.
    await expect(loenRaekke(page)).toContainText('47.015,50');
    await expect(oversigt(page)).toContainText('Sådan beregnes lønnen – ');
    // Oversigten skal kunne forklare beløbet i rækken.
    for (const tekst of ['17,00 %', '15,00 %', 'Al løn og en tredjedel af pensionen', '1,48 %']) await expect(oversigt(page)).toContainText(tekst);
    await page.screenshot({ path: testInfo.outputPath('hk-kort.png'), fullPage: true });

    await page.locator('input[name$=":sfggBeregningskilde"]').click();
    await page.getByRole('option', { name: 'Ingen', exact: true }).click();

    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);
    // 20 af decembers 31 dage: 47.015,50 x 20/31.
    const pdf = await pdfTekst(await hentDokument(page));
    for (const beloeb of ['47.015,50 kr.', '30.332,58 kr.']) expect(pdf).toContain(beloeb);
    expect(pdf).toContain('Feriegodtgørelse: 15,00 % af al løn og en tredjedel af pensionen');

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('en lærersag har ingen advarsler, og kravet i PDF og Word følger sidens beløb', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({
      navnPaaArbejdssted: 'Aarhus Kommune', harOverenskomst: true, overenskomstId: 'laerer-overenskomsten',
    }, 40_000));
    await visFane(page, 'Lønindkomst');
    await expect(loenRaekke(page)).toContainText('54.692,40');
    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);

    // 20 af decembers 31 dage: 54.692,40 x 20/31.
    const forventet = ['54.692,40 kr.', '35.285,42 kr.'];
    const pdf = await pdfTekst(await hentDokument(page));
    for (const beloeb of forventet) expect(pdf).toContain(beloeb);

    await openPage(page, 'Indstillinger');
    await vaelg(page, 'Download-format for dokumenter', 'Word');
    await openPage(page, 'Erstatningsopgørelse');
    await visFane(page, 'Beregning');
    const xml = await (await JSZip.loadAsync(await hentDokument(page))).file('word/document.xml')?.async('string');
    const word = (xml ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    for (const beloeb of forventet) expect(word).toContain(beloeb);

    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('de fem øvrige kommunale overenskomster findes på nummeret og viser hver deres satser', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({ navnPaaArbejdssted: 'Aarhus Kommune', harOverenskomst: true, overenskomstId: 'hk-kl-administration-it' }));
    await visFane(page, 'Lønindkomst');
    // Lønnen er 35.000 kr. Hver ydelse er regnet for sig, og skadelidte er uarbejdsdygtig.
    for (const [nummer, navn, pension, fritvalg, ferie, samlet, grupper] of [
      ['60', 'Pædagogoverenskomsten, 60.01 (BUPL / KL)', '15,00 % – pædagoger m.fl.', null, '2,48 %', '46.280,50',
        ['17,00 % – pædagoger med 15 års beskæftigelse']],
      ['61', 'Pædagogmedhjælper- og assistentoverenskomsten, 61.01 (FOA / KL)', '14,16 % – pædagogmedhjælpere', '0,00 % – går til pension',
        '2,48 %', '45.971,80', ['14,16 % – pædagogiske assistenter', '16,45 % – pædagogmedhjælpere fra 55 år, seniorordning som pension']],
      ['73', 'SOSU-overenskomsten, 73.01 (FOA / KL)', '15,29 % – SOSU-hjælpere, SOSU-assistenter m.fl.', '0,00 % – går til pension',
        '2,48 %', '46.387,08', ['14,29 % – hjemmehjælpere, sygehjælpere, plejere, plejehjemsassistenter og beskæftigelsesvejledere']],
      ['70', 'Sygeplejerskeoverenskomsten m.fl., 70.01 (Dansk Sygeplejeråd / KL)', '14,66 % – syge- og sundhedsplejersker',
        '0,34 % – udbetales som løn', '2,83 %', '46.414,90', ['17,66 % – farmakonomer', '21,00 % – kandidater (protokollat 5)']],
      ['31', 'Akademikeroverenskomsten, 31.01 (Akademikerne / KL)', '21,00 % – akademikere', '0,00 % – går til pension', '2,48 %', '48.485,50', []],
    ] as const) {
      await valg(page, 'Vælg overenskomst').focus();
      // Det første ciffer passer på flere eller én. Det andet afgør valget, uden at listen åbnes.
      await page.keyboard.type(nummer);
      await expect(valg(page, 'Vælg overenskomst')).toHaveValue(navn);
      await expect(valg(page, 'Pensionssats')).toHaveValue(pension);
      const fritvalgsliste = valg(page, 'Fritvalg som løn eller pension');
      if (fritvalg === null) await expect(fritvalgsliste).toHaveCount(0);
      else await expect(fritvalgsliste).toHaveValue(fritvalg);
      await expect(valg(page, 'Sats for ferietillæg eller feriegodtgørelse')).toHaveValue(new RegExp(`^${ferie}`));
      await expect(loenRaekke(page)).toContainText(samlet);
      await valg(page, 'Pensionssats').click();
      for (const gruppe of [...grupper, 'Anden sats']) await expect(page.getByRole('option', { name: gruppe, exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
    }

    // Akademikernes egne løntrin står ikke i lønskalaen, og hjælpen siger, hvordan stigningen så beregnes.
    await vaelg(page, 'Lønudvikling beregnes ud fra', 'Overenskomst');
    await expect(page.locator('.row--label-right-hover').filter({ hasText: 'Lønoplysninger' })
      .getByRole('img', { name: /Overenskomsten har sine egne løntrin/ })).toBeVisible();
    await setFieldValueAndSettle(page.locator('input[name$="offentligLoenTrin"]:visible'), '40');
    await setFieldValueAndSettle(page.locator('input[name$="offentligLoenGruppe"]:visible'), '1');
    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);
    // 20 af decembers 31 dage: 48.485,50 x 20/31.
    const pdf = await pdfTekst(await hentDokument(page));
    for (const tekst of ['31.280,97 kr.', 'Akademikeroverenskomsten, 31.01 (Akademikerne / KL)']) expect(pdf).toContain(tekst);
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('en SOSU-ansats ikke-pensionsgivende løn giver ingen pension på siden eller i PDF og Word', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({ navnPaaArbejdssted: 'Aarhus Kommune', harOverenskomst: true, overenskomstId: 'sosu-overenskomsten' }, 30_000));
    await visFane(page, 'Lønindkomst');
    // Uden ikke-pensionsgivende løn: 4.587 + 15 % af 31.529 + 1,48 % af 30.000.
    await expect(loenRaekke(page)).toContainText('39.760,35');
    await setFieldValueAndSettle(loenRaekke(page).getByRole('textbox', { name: /Ikke.pens/ }), '2800');
    // Hertil de 2.800 med 15 % og 1,48 %, men uden pension.
    await expect(loenRaekke(page)).toContainText('43.021,79');
    await expect(oversigt(page)).toContainText('15,29 %');
    await expect(oversigt(page)).not.toContainText('Ikke-pensionsgivende løn');

    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);
    const forventet = [
      'Pension: 15,29 % af pensionsgivende løn', '4.587,00 kr.', '43.021,79 kr.', '27.755,99 kr.',
      '73.01 Overenskomst for social- og sundhedspersonale, OK24: § 11',
    ];
    const pdf = await pdfTekst(await hentDokument(page));
    for (const tekst of forventet) expect(pdf).toContain(tekst);
    expect(pdf).not.toContain('af ikke-pensionsgivende løn');
    await openPage(page, 'Indstillinger');
    await vaelg(page, 'Download-format for dokumenter', 'Word');
    await openPage(page, 'Erstatningsopgørelse');
    await visFane(page, 'Beregning');
    const xml = await (await JSZip.loadAsync(await hentDokument(page))).file('word/document.xml')?.async('string');
    const word = (xml ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    for (const tekst of forventet) expect(word).toContain(tekst);
    expect(word).not.toContain('af ikke-pensionsgivende løn');
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('en KL-sag uden pension spærrer, til brugeren skriver 0 %', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({
      navnPaaArbejdssted: 'Aarhus Kommune', harOverenskomst: true, overenskomstId: 'kl-overenskomst', ferietillaegSatsvalg: 'ferietillaeg-standard',
    }));
    await visFane(page, 'Beregning');
    const linje = linjer(page).filter({ hasText: 'skriv 0 %, hvis der ikke er pension' });
    await expect(linje).toHaveCount(1);
    await expect(hentKnap(page)).toBeDisabled();
    await linje.getByRole('button').click();
    await setFieldValueAndSettle(page.locator('input[name$=":pensionPct"]'), '0');
    // 35.000 + 15,00 % + 1,48 %.
    await expect(loenRaekke(page)).toContainText('40.768,00');
    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);
    await expect(hentKnap(page)).toBeEnabled();
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('en region uden overenskomst spærrer, til området er valgt, og linjen springer til feltet', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({
      navnPaaArbejdssted: 'Region Midtjylland', arbejdsgiver: 'Offentlig',
      ferietillaegSatsvalg: 'rltn-ferietillaeg-standard', pensionPct: 20.57,
    }, 40_000));
    await visFane(page, 'Beregning');
    const linje = linjer(page).filter({ hasText: 'Offentligt område er ikke valgt' });
    await expect(linje).toHaveCount(1);
    await expect(linje).toContainText('Region Midtjylland');
    await expect(hentKnap(page)).toBeDisabled();

    await startFieldBlinkRecording(page);
    await linje.getByRole('button').click();
    const omraade = valg(page, 'Offentligt område');
    await expect.poll(() => readFieldBlinkRecording(page)).toEqual([await omraade.getAttribute('data-mineo-field-address')]);
    // En mangel har ingen rød ring.
    await expect(omraade).toHaveAttribute('aria-invalid', 'false');
    await vaelg(page, 'Offentligt område', 'Region');
    await expect(valg(page, 'Sats for ferietillæg eller feriegodtgørelse')).toHaveValue(/^2,49 %/);
    // Pension 8.228,00. Ferie: 15 % af 40.000 og en tredjedel af pensionen, og 1,49 % af 40.000.
    await expect(loenRaekke(page)).toContainText('55.235,40');

    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);
    await expect(hentKnap(page)).toBeEnabled();
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('en statsansat får statens satser, og en timelønnet har ikke 6. ferieuge, før brugeren svarer Ja', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({
      navnPaaArbejdssted: 'Skatteministeriet', arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', pensionPct: 18.07,
    }, 40_000));
    await visFane(page, 'Lønindkomst');
    // Pension 7.228,00. Ferie: 15 % af 40.000 og en tredjedel af pensionen, og 1,02 % af 40.000.
    await expect(loenRaekke(page)).toContainText('53.997,40');
    for (const sats of ['18,07 %', '15,00 %', '1,02 %']) await expect(oversigt(page)).toContainText(sats);
    const uge = page.getByRole('checkbox', { name: 'Ret til 6. ferieuge:', exact: true });
    await expect(uge).toBeChecked();
    await vaelg(page, 'Månedslønnet eller timelønnet', 'Timelønnet');
    // Det viste svar er det, der regnes med: 12,5 % uden 6. ferieuge og 15 % med.
    await expect(uge).not.toBeChecked();
    await expect(loenRaekke(page)).toContainText('5.301,17');
    await uge.check();
    await expect(loenRaekke(page)).toContainText('6.361,40');
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('en ældre sag uden overenskomst åbnes stille som «Privat» med samme beløb', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    // Filen er gemt, før programmet spurgte om arbejdsgiveren.
    const gammel = sag({ navnPaaArbejdssted: 'Tømrer Jensen ApS', feriePct: 1, pensionPct: 10, retTilSjetteFerieuge: 'Nej' });
    await hentSag(page, gammel, '3.19');
    await visFane(page, 'Lønindkomst');
    await expect(valg(page, 'Arbejdsgiver')).toHaveValue('Privat');
    await expect(valg(page, 'Offentligt område')).toHaveCount(0);
    await expect(oversigt(page)).toHaveCount(0);
    // De private regler: 12,95 % af lønnen og derefter 10 % pension af det hele.
    await expect(loenRaekke(page)).toContainText('43.485,75');
    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);
    await expect(hentKnap(page)).toBeEnabled();
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('skift af arbejdsgiver og overenskomst bevarer indtastningerne og fortrydes i ét trin', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({
      navnPaaArbejdssted: 'Hansen ApS', arbejdsgiver: 'Privat', feriePct: 1, pensionPct: 10, retTilSjetteFerieuge: 'Nej',
    }));
    await visFane(page, 'Lønindkomst');
    const privatRaekke = await loenRaekke(page).innerText();
    const ferie = page.locator('input[name$=":feriePct"]');
    const pension = page.locator('input[name$=":pensionPct"]');
    await expect(ferie).toHaveValue('1,00');

    await vaelgArbejdsgiver(page, 'Offentlig');
    await expect(valg(page, 'Offentligt område')).toHaveValue('');
    await expect(loenRaekke(page)).toContainText('—');
    await vaelg(page, 'Offentligt område', 'Kommune');
    await expect(oversigt(page)).toBeVisible();
    await expect(pension).toHaveValue('10,00');
    await vaelgArbejdsgiver(page, 'Privat');
    await expect(valg(page, 'Offentligt område')).toHaveCount(0);
    await expect(oversigt(page)).toHaveCount(0);
    expect(await loenRaekke(page).innerText()).toBe(privatRaekke);

    // Valget af en offentlig overenskomst rydder feriesatsen, så overenskomstens egen vises. Ét Ctrl+Z giver begge dele tilbage.
    await page.getByRole('checkbox', { name: 'Overenskomst', exact: true }).check();
    await vaelg(page, 'Vælg overenskomst', /HK.*\/ KL/);
    await expect(valg(page, 'Sats for ferietillæg eller feriegodtgørelse')).toHaveValue(/^2,48 %/);
    await page.keyboard.press('Control+z');
    await expect(valg(page, 'Vælg overenskomst')).toHaveValue('');
    await expect(ferie).toHaveValue('1,00');
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('kortets nye felter kan betjenes med tastaturet i den viste rækkefølge', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({ navnPaaArbejdssted: 'Skatteministeriet', pensionPct: 18.07 }));
    await visFane(page, 'Lønindkomst');
    await page.getByRole('textbox', { name: 'Navn på arbejdssted', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(valg(page, 'Arbejdsgiver')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(valg(page, 'Arbejdsgiver')).toHaveValue('Offentlig');
    await page.keyboard.press('Tab');
    await expect(valg(page, 'Offentligt område')).toBeFocused();
    // Et bogstav vælger direkte i en lukket liste.
    await page.keyboard.press('s');
    await expect(valg(page, 'Offentligt område')).toHaveValue('Stat');

    // Resten af kortet nås med Tab i den viste rækkefølge, og de nye lister ligger, hvor de står på siden.
    await valg(page, 'Månedslønnet eller timelønnet').focus();
    for (const navn of ['Fuld løn under ferie:', 'Ret til 6. ferieuge:']) {
      await page.keyboard.press('Tab');
      await expect(page.getByRole('checkbox', { name: navn, exact: true })).toBeFocused();
    }
    await page.locator('input[name$=":pensionPct"]').focus();
    for (const navn of ['Fritvalg', 'Sats for ferietillæg eller feriegodtgørelse']) {
      await page.keyboard.press('Tab');
      await expect(page.locator(':focus')).toHaveAccessibleName(navn);
    }
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('en kommune angivet som privat giver én gul linje, der springer til det felt, der strider', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }) => {
    await hentSag(page, sag({
      navnPaaArbejdssted: 'Aarhus Kommune', arbejdsgiver: 'Privat', feriePct: 1.95, retTilSjetteFerieuge: 'Ja', pensionPct: 18,
    }));
    await visFane(page, 'Beregning');
    await expect(linjer(page)).toHaveCount(1);
    await expect(linjer(page)).toContainText('Arbejdsgiveren er angivet som privat, men ferietillægget på 1,95 % er en kommunal og regional sats');
    await expect(linjer(page)).toContainText('navnet «Aarhus Kommune» tyder på en offentlig arbejdsgiver (kommune)');
    // En advarsel spærrer ikke.
    await expect(hentKnap(page)).toBeEnabled();
    await startFieldBlinkRecording(page);
    await linjer(page).getByRole('button').click();
    const ferie = page.locator('input[name$=":feriePct"]');
    await expect.poll(() => readFieldBlinkRecording(page)).toEqual([await ferie.getAttribute('data-mineo-field-address')]);
    await expect(ferie).toHaveAttribute('aria-invalid', 'false');
    await expect(ferie).toHaveAccessibleDescription(/1,95 % er en kommunal og regional sats/);
    await expect(page.locator('input[name$=":pensionPct"]')).toHaveAccessibleDescription(/offentligt niveau/);
    // Rettes svaret, er der ikke længere noget, der strider.
    await vaelgArbejdsgiver(page, 'Offentlig');
    await vaelg(page, 'Offentligt område', 'Kommune');
    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('angivet løn med en offentlig overenskomst viser satslisterne og oversigten', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }, testInfo) => {
    const grundlag = sag(null);
    await hentSag(page, {
      ...grundlag, beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: kr(47_015.5), angivetMaanedsloenBaseretPaa: 'Lønseddel',
      angivetMaanedsloenOpreguleresFraDato: iso('2026-12-01'),
    });
    await vaelg(page, 'Lønudvikling beregnes ud fra', 'Overenskomst');
    await vaelg(page, 'Vælg overenskomst', /HK.*\/ KL/);
    await expect(valg(page, 'Arbejdsgiver')).toHaveValue('Offentlig');
    // Skadelidte er kun uarbejdsdygtig, så det er den lønpakke, oversigten forklarer.
    await expect(oversigt(page)).toContainText('Feriegodtgørelse');
    await expect(oversigt(page)).not.toContainText('Særlig feriegodtgørelse (ferietillæg)');
    await setFieldValueAndSettle(page.locator('input[name$="offentligLoenTrin"]:visible'), '20');
    await setFieldValueAndSettle(page.locator('input[name$="offentligLoenGruppe"]:visible'), '1');
    await page.locator('.content-box:visible').filter({ has: valg(page, 'Arbejdsgiver') }).screenshot({ path: testInfo.outputPath('angivet-loen.png') });
    await visFane(page, 'Beregning');
    await expect(fejlboks(page)).toHaveCount(0);
    // Lønnen er angivet på skadedagen og stiger ikke i december. Satserne må derfor ikke ændre den.
    expect(await pdfTekst(await hentDokument(page))).toContain('30.332,58 kr.');
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });

  test('Årsløn med HK viser samme sum i tabellen og i dokumentet', async ({
    page, runtimeErrors, runtimeSignals, externalRequests,
  }, testInfo) => {
    await login(page);
    await openPage(page, 'Årslønsberegning');
    await vaelg(page, 'Tillæg beregnes på baggrund af', 'Overenskomst');
    await vaelg(page, 'Vælg overenskomst', /HK.*\/ KL/);
    await setVerbatimFieldValueAndSettle(page.locator('input[name="reguleringsdato"]'), '01-12-2026');
    const raekke = page.locator('[data-mineo-table-navigation="true"] tbody tr').first();
    await setFieldValueAndSettle(raekke.getByRole('textbox').nth(0), '12');
    await setFieldValueAndSettle(raekke.getByRole('textbox').nth(1), '2026');
    await setFieldValueAndSettle(raekke.getByRole('textbox').nth(2), '35000');
    // Årsløn regner med ferietillægget: 35.000 + 17 % pension + 2,48 %.
    await expect(raekke).toContainText('41.818,00 kr.');
    await page.setViewportSize({ width: 1536, height: 2000 });
    await page.screenshot({ path: testInfo.outputPath('aarsloen-hk.png') });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download årsløn som PDF', exact: true }).click();
    const path = await (await download).path();
    expect(await pdfTekst(await readFile(path))).toContain('41.818,00');
    expect(runtimeErrors).toEqual([]);
    expect(runtimeSignals).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
