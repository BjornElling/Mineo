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
import type { LoenindkomstAnsaettelsesforhold } from '../../../../schemas/formSchemas';
import { hydrateSlimInputStoreForTest } from '../../../../test/actSafeInputStore';

const ASYNC_TEST_TIMEOUT_MS = 30_000;

const vis = (patch: Partial<LoenindkomstAnsaettelsesforhold>): void => {
  hydrateSlimInputStoreForTest(slimInputStore, getProductionInputCatalog().validateSettledInput({
    sections: {
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadestype: 'Arbejdsulykke' },
      satser: null, aarsloen: null, faellesAarsloen: null, renteberegning: null,
      varigemen: null, forsoergertab: null, erhvervsevnetab: null,
      erstatningsopgoerelse: {
        ...createErstatningsopgoerelseInitialValues(),
        beregnesUdFra: 'Beregningsperiode',
        loenindkomstAnsaettelsesforhold: [{
          ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', tillaegAngivesSom: 'procent', ...patch,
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
