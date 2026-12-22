// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import Erstatningsopgoerelse from '../../../../components/pages/Erstatningsopgoerelse';
import { EO_TAB_KEYS } from '../../../../config/eoTabKeys';
import { createActiveTabStorageKey } from '../../../../config/storageManifest';
import { AppSettingsProvider } from '../../../../contexts/AppSettingsContext';
import { RoutePathnameProvider } from '../../../../contexts/RoutePathnameProvider';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { STAMDATA_INITIAL_VALUES } from '../../../../domain/stamdata/stamdataInitialValues';
import { getProductionInputCatalog } from '../../../../inputCore/catalog/productionCatalog';
import { ProductionInputRuntimeProvider, createProductionInputRuntimeBinding } from '../../../../inputCore/react';
import { slimInputStore } from '../../../../inputCore/runtime/slimInputStore';
import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../../../../schemas/formSchemas';
import { createEmptyStandardLoenRow } from '../../../../domain/aarsloen/standardLoenRowInitialValues';
import { toISODateString } from '../../../../types/branded';
import { hydrateSlimInputStoreForTest } from '../../../../test/actSafeInputStore';

const ASYNC_TEST_TIMEOUT_MS = 30_000;

const vis = (
  patch: Partial<LoenindkomstAnsaettelsesforhold>,
  eoPatch: Partial<ErstatningsopgoerelseValues> = {},
): void => {
  hydrateSlimInputStoreForTest(slimInputStore, getProductionInputCatalog().validateSettledInput({
    sections: {
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadestype: 'Arbejdsulykke' },
      satser: null, aarsloen: null, faellesAarsloen: null, renteberegning: null,
      varigemen: null, forsoergertab: null, erhvervsevnetab: null,
      erstatningsopgoerelse: {
        ...createErstatningsopgoerelseInitialValues(),
        beregnesUdFra: 'Beregningsperiode',
        ...eoPatch,
        loenindkomstAnsaettelsesforhold: [{
          ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat', id: 'af-1', tillaegAngivesSom: 'procent', ...patch,
        }],
      },
    },
    rejectedInputs: {},
  }));
  render(
    <MemoryRouter>
      <AppSettingsProvider>
        <RoutePathnameProvider>
          <ProductionInputRuntimeProvider binding={createProductionInputRuntimeBinding()}>
            <Erstatningsopgoerelse />
          </ProductionInputRuntimeProvider>
        </RoutePathnameProvider>
      </AppSettingsProvider>
    </MemoryRouter>
  );
};

const kort = () => slimInputStore.getState().input.sections.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold[0];

describe('Lønindkomst – ferietillæg og ret til 6. ferieuge', () => {
  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem(createActiveTabStorageKey('erstatningsopgoerelse'), EO_TAB_KEYS.LOENINDKOMST);
  });

  it('feltets navn følger «Fuld løn under ferie», og den indtastede sats røres ikke ved et skift', async () => {
    const user = userEvent.setup();
    vis({ fuldLoenUnderFerie: 'Ja', feriePct: 1 });

    expect(await screen.findByText('Ferietillæg:')).toBeInTheDocument();
    expect(screen.queryByText('Feriegodtgørelse:')).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Fuld løn under ferie/ }));

    expect(await screen.findByText('Feriegodtgørelse:')).toBeInTheDocument();
    expect(kort()).toMatchObject({ fuldLoenUnderFerie: 'Nej', feriePct: 1 });
  }, ASYNC_TEST_TIMEOUT_MS);

  it('«Ret til 6. ferieuge» følger overenskomsten, indtil brugeren vælger, og kun klikket gemmes', async () => {
    const user = userEvent.setup();
    vis({ fuldLoenUnderFerie: 'Ja', harOverenskomst: true });

    const ret = await screen.findByRole('checkbox', { name: /Ret til 6\. ferieuge/ });
    expect(ret).toBeChecked();
    expect(kort()?.retTilSjetteFerieuge).toBeUndefined();

    const overenskomst = screen.getByRole('checkbox', { name: /^Overenskomst/ });
    await user.click(overenskomst);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Ret til 6\. ferieuge/ })).not.toBeChecked());
    expect(kort()?.retTilSjetteFerieuge).toBeUndefined();

    // Brugerens klik vender det viste svar – ikke det tomme felt – og står derefter fast.
    await user.click(screen.getByRole('checkbox', { name: /Ret til 6\. ferieuge/ }));
    expect(kort()?.retTilSjetteFerieuge).toBe('Ja');
    await user.click(screen.getByRole('checkbox', { name: /Ret til 6\. ferieuge/ }));
    expect(kort()?.retTilSjetteFerieuge).toBe('Nej');
    await user.click(screen.getByRole('checkbox', { name: /^Overenskomst/ }));
    expect(screen.getByRole('checkbox', { name: /Ret til 6\. ferieuge/ })).not.toBeChecked();
  }, ASYNC_TEST_TIMEOUT_MS);

  it('forklarer i stedet for at spørge, når fritvalget indeholder 6. ferieuge', async () => {
    vis({
      fuldLoenUnderFerie: 'Ja', harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten',
      retTilSjetteFerieuge: 'Ja', feriePct: 1,
    });
    expect(await screen.findByText(
      '6. ferieuge er indeholdt i overenskomstens fritvalgssats og lægges derfor ikke til feriegodtgørelsen.'
    )).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Ret til 6\. ferieuge/ })).not.toBeInTheDocument();
    expect(screen.getByText('Uarbejdsdygtig: 12,50 % feriegodtgørelse. Delvist uarbejdsdygtig: 1,00 % ferietillæg.')).toBeInTheDocument();
    // Det tidligere valg bevares i sagen, så det gælder igen ved en anden overenskomst.
    expect(kort()?.retTilSjetteFerieuge).toBe('Ja');
  }, ASYNC_TEST_TIMEOUT_MS);

  it('viser under satsfeltet, hvad ferietillægget bliver til, og kun ved løn under ferie', async () => {
    const user = userEvent.setup();
    vis({ fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge: 'Nej', feriePct: 1.95 });
    // Med løn under ferie og uden løse feriedage opgøres der i måneder.
    expect(await screen.findByText(
      'Uarbejdsdygtig: 12,50 % + 0,95 % = 13,45 % feriegodtgørelse. Delvist uarbejdsdygtig: 1,95 % ferietillæg.'
    )).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Fuld løn under ferie/ }));
    await waitFor(() => expect(screen.queryByText(/Delvist uarbejdsdygtig: /)).not.toBeInTheDocument());
  }, ASYNC_TEST_TIMEOUT_MS);

  it.each([
    [1, ['4.875,00 kr.', '0,00 kr.', '34.875,00 kr.']],
    // En feriegodtgørelse i «Ferietillæg» er rød; tabellen må ikke vise beløb regnet med den.
    [12.5, []],
  ] as const)('løntabellen med %s procent i «Ferietillæg» viser de afledte beløb %j', async (feriePct, beloeb) => {
    vis({
      fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge: 'Nej', feriePct, fritvalgPct: 3.75, shSoPct: 0, pensionPct: 0,
      loenperiode: 'maaned', beregnStoreBededagstillaeg: false,
      indtaegtsoplysningerTableData: [{
        ...createEmptyStandardLoenRow('r1'), col0_maaned: '1', col1_maaned: '2025', col2: { kind: 'number', value: 30_000 },
      }],
    });
    await screen.findByText('Ferietillæg:');
    const raekke = document.querySelector('[data-mineo-row-id="r1"]');
    expect(raekke).not.toBeNull();
    const tekster = [...raekke!.querySelectorAll('td')].map((td) => td.textContent?.trim() ?? '').filter((tekst) => tekst !== '');
    expect(tekster.filter((tekst) => /\d,\d\d/.test(tekst))).toEqual(beloeb);
    expect(tekster.includes('—')).toBe(beloeb.length === 0);
  }, ASYNC_TEST_TIMEOUT_MS);

  it.each([
    ['delvist-uarbejdsdygtig', true],
    ['uarbejdsdygtig', false],
  ] as const)('gul advarsel på «Tillæg angives som» i beløb ved tilstanden %s: %s', async (tilstand, advares) => {
    vis({
      fuldLoenUnderFerie: 'Ja', loenPaaHelligdage: 'Almindelig løn', tillaegAngivesSom: 'beloeb', loenperiode: 'maaned',
      indtaegtsoplysningerTableData: [{
        ...createEmptyStandardLoenRow('r1'), col0_maaned: '1', col1_maaned: '2025', col2: { kind: 'number', value: 30_000 },
      }],
    }, {
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      vedroererPeriodeFra: toISODateString('2025-01-01'), vedroererPeriodeTil: toISODateString('2025-12-31'),
      tafPerioder: [{ id: 't', fra: toISODateString('2025-01-01'), til: toISODateString('2025-12-31'), tilstand, loseFeriedage: undefined }],
    });
    const valg = await screen.findByRole('combobox', { name: /Tillæg angives som/ });
    if (advares) expect(valg).toHaveAccessibleDescription(/^Tillæggene er angivet som beløb\./);
    else expect(valg).not.toHaveAccessibleDescription();
  }, ASYNC_TEST_TIMEOUT_MS);

  it.each([
    ['privat over 6 %', { feriePct: 7 }, 'Ferietillæg over 6 % er usædvanligt – kontrollér satsen'],
    ['offentligt ansat med 1 %', {
      arbejdsgiver: 'Offentlig', harOverenskomst: true, overenskomstId: 'hk-kl-administration-it',
      ferietillaegSatsvalg: 'andenSats', feriePct: 1,
    }, 'Ferietillægget på 1 % er uden det forhøjede ferietillæg, som offentligt ansatte får – se satslisten'],
    ['privat med 2 %, som ikke giver en advarsel', { feriePct: 2 }, undefined],
  ] as const)('en usædvanlig feriesats giver feltet en gul advarsel, og siden vises: %s', async (_navn, patch, besked) => {
    vis({ fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge: 'Nej', loenPaaHelligdage: 'Almindelig løn', ...patch });
    await screen.findAllByText('Ferietillæg:');
    const felt = document.querySelector<HTMLInputElement>('input[name$="feriePct"]');
    expect(felt).not.toBeNull();
    if (besked === undefined) expect(felt).not.toHaveAccessibleDescription();
    else expect(felt).toHaveAccessibleDescription(besked);
  }, ASYNC_TEST_TIMEOUT_MS);

  it('spørger ikke om 6. ferieuge uden løn under ferie', async () => {
    vis({ fuldLoenUnderFerie: 'Nej', harOverenskomst: true });
    expect(await screen.findByText('Feriegodtgørelse:')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Ret til 6\. ferieuge/ })).not.toBeInTheDocument();
  }, ASYNC_TEST_TIMEOUT_MS);

  it.each([
    ['Ja', 'procent', /^Ferietillæg$/],
    ['Nej', 'procent', /^Feriegodtgørelse$/],
    // I beløb skriver brugeren selv rækkernes satser, og de omregnes ikke.
    ['Ja', 'beloeb', /^Feriegodtgørelse\/\s*-tillæg$/],
  ] as const)('den manuelle tabels kolonne ved løn under ferie %s og tillæg i %s hedder «%s»', async (fuldLoenUnderFerie, tillaegAngivesSom, navn) => {
    vis({ fuldLoenUnderFerie, tillaegAngivesSom, loenudviklingBeregningsgrundlag: 'Manuelt angivet' });
    expect(await screen.findByRole('columnheader', { name: navn })).toBeInTheDocument();
  }, ASYNC_TEST_TIMEOUT_MS);
});
