// @vitest-environment jsdom
import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OffentligeYdelserTab from '../../../../components/pages/erstatningsopgoerelse/OffentligeYdelserTab';
import { AppSettingsProvider } from '../../../../contexts/AppSettingsContext';
import { RoutePathnameProvider } from '../../../../contexts/RoutePathnameProvider';
import { slimInputStore } from '../../../../inputCore/runtime/slimInputStore';
import { getProductionInputCatalog } from '../../../../inputCore/catalog/productionCatalog';
import {
  ProductionInputRuntimeProvider,
  createProductionInputRuntimeBinding,
} from '../../../../inputCore/react';
import { createEmptySettledInput } from '../../../../inputCore/settledInput';
import { hydrateSlimInputStoreForTest } from '../../../../test/actSafeInputStore';
import { UI_STORAGE_KEYS } from '../../../../config/storageManifest';
import type { ErstatningsopgoerelseValues } from '../../../../schemas/formSchemas';
import { createErstatningsopgoerelseInitialValues } from '../../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';

// Sygedagpenge-hjælperens to datoer er fanens egen sessionstilstand, ikke sagsinput. De skal stå der
// igen, når fanen monteres på ny efter sideskift eller genindlæsning. Montering under StrictMode
// gentager effekterne; en hydrering i en effect, hvor skrive-effekten i samme runde kan rydde lageret
// med de endnu ikke hydrerede tomme værdier, mister da datoerne. Produktionsbuildet kører effekterne én
// gang og skjuler fejlen, så testen kører med vilje under StrictMode.

const catalog = getProductionInputCatalog();

const eoValues = {
  ...createErstatningsopgoerelseInitialValues(),
  offentligeYdelserRows: [],
} as unknown as ErstatningsopgoerelseValues;

const renderTab = () => render(
  <React.StrictMode>
    <MemoryRouter initialEntries={['/erstatningsopgoerelse']}>
      <AppSettingsProvider>
        <RoutePathnameProvider>
          <ProductionInputRuntimeProvider binding={createProductionInputRuntimeBinding()}>
            <OffentligeYdelserTab values={eoValues} />
          </ProductionInputRuntimeProvider>
        </RoutePathnameProvider>
      </AppSettingsProvider>
    </MemoryRouter>
  </React.StrictMode>
);

const storedHelpers = (): unknown => {
  const raw = sessionStorage.getItem(UI_STORAGE_KEYS.eoOffentligeYdelserHelpers);
  return raw === null ? null : JSON.parse(raw) as unknown;
};

describe('OffentligeYdelserTab – sygedagpenge-hjælperens datoer', () => {
  beforeEach(() => {
    sessionStorage.clear();
    hydrateSlimInputStoreForTest(slimInputStore, catalog.validateSettledInput(createEmptySettledInput()));
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('viser de gemte hjælpedatoer igen ved ny montering og bevarer dem i sessionen', () => {
    const helpers = { sygedagpengeFraDato: '2025-12-28', sygedagpengeTilDato: '2026-01-07' };
    sessionStorage.setItem(UI_STORAGE_KEYS.eoOffentligeYdelserHelpers, JSON.stringify(helpers));

    const first = renderTab();
    expect(screen.getByRole('textbox', { name: 'Fra-dato' })).toHaveValue('28-12-2025');
    expect(screen.getByRole('textbox', { name: 'Til-dato' })).toHaveValue('07-01-2026');
    expect(storedHelpers()).toEqual(helpers);

    // Sideskift: fanen afmonteres og monteres igen i samme session.
    first.unmount();
    renderTab();
    expect(screen.getByRole('textbox', { name: 'Fra-dato' })).toHaveValue('28-12-2025');
    expect(screen.getByRole('textbox', { name: 'Til-dato' })).toHaveValue('07-01-2026');
    expect(storedHelpers()).toEqual(helpers);
  });
});
