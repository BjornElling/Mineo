// @vitest-environment jsdom
//
// input-field-behavior-contract.md §2.1: Hver side bruger sin produktions-runtime,
// så en fejl i knappens kobling til feltet kan ses på afsluttet input efter klikket.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import Forsoergertab from '../../../components/pages/Forsoergertab';
import VarigeMen from '../../../components/pages/VarigeMen';
import Renteberegning from '../../../components/pages/Renteberegning';
import Erhvervsevnetab from '../../../components/pages/Erhvervsevnetab';
import Erstatningsopgoerelse from '../../../components/pages/Erstatningsopgoerelse';
import { AppSettingsProvider } from '../../../contexts/AppSettingsContext';
import { RoutePathnameProvider } from '../../../contexts/RoutePathnameProvider';
import { getProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import {
  ProductionInputRuntimeProvider,
  createProductionInputRuntimeBinding,
} from '../../../inputCore/react';
import { slimInputStore } from '../../../inputCore/runtime/slimInputStore';
import { hydrateSlimInputStoreForTest } from '../../../test/actSafeInputStore';
import type { FieldRef, PersistedInputSections } from '../../../inputCore';
import { forsoergertabBeregningsdatoField } from '../../../inputCore/catalog/forsoergertabDescriptors';
import { varigeMenBeregningsdatoField } from '../../../inputCore/catalog/varigeMenDescriptors';
import { renteberegningBeregningsdatoField } from '../../../inputCore/catalog/renteberegningDescriptors';
import { erhvervsevnetabBeregningsdatoField } from '../../../inputCore/catalog/erhvervsevnetabDescriptors';
import { eoOpgørelseLavetDenField } from '../../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import type { ISODateString } from '../../../types/branded';

const catalog = getProductionInputCatalog();

const EMPTY_SECTIONS: PersistedInputSections = {
  stamdata: null, satser: null, aarsloen: null, faellesAarsloen: null,
  renteberegning: null, varigemen: null, forsoergertab: null,
  erstatningsopgoerelse: null, erhvervsevnetab: null,
};

const hydrateEmpty = (): void => {
  hydrateSlimInputStoreForTest(
    slimInputStore,
    catalog.validateSettledInput({ sections: EMPTY_SECTIONS, rejectedInputs: {} })
  );
};

/**
 * Læser feltets afsluttede canonical værdi gennem feltets EGEN descriptor. Det autoritative afsluttede input
 * er kilden – ikke DOM'en, så en ren visningsopdatering uden et commit ikke kan bære testen – og descriptoren
 * er adressen, så testen ikke bærer en håndskrevet kopi af hver sektions nøgle.
 */
const readCommitted = (field: FieldRef<ISODateString | undefined>): string | undefined =>
  field.descriptor.readCanonical(slimInputStore.getState().input.sections, field.address);

const SURFACES: readonly Readonly<{
  name: string;
  route: string;
  render: () => React.ReactElement;
  field: FieldRef<ISODateString | undefined>;
}>[] = [
  {
    name: 'Forsørgertab',
    route: '/forsoergertab',
    render: () => <Forsoergertab />,
    field: forsoergertabBeregningsdatoField.bind(),
  },
  {
    name: 'Varigt mén',
    route: '/varigemen',
    render: () => <VarigeMen />,
    field: varigeMenBeregningsdatoField.bind(),
  },
  {
    name: 'Renteberegning',
    route: '/renteberegning',
    render: () => <Renteberegning />,
    field: renteberegningBeregningsdatoField.bind(),
  },
  {
    name: 'Erhvervsevnetab',
    route: '/erhvervsevnetab',
    render: () => <Erhvervsevnetab />,
    field: erhvervsevnetabBeregningsdatoField.bind(),
  },
  {
    name: 'Erstatningsopgørelse',
    route: '/erstatningsopgoerelse',
    render: () => <Erstatningsopgoerelse />,
    field: eoOpgørelseLavetDenField.bind(),
  },
];

const renderSurface = (surface: (typeof SURFACES)[number]) => render(
  <MemoryRouter initialEntries={[surface.route]}>
    <AppSettingsProvider>
      <RoutePathnameProvider>
        <ProductionInputRuntimeProvider binding={createProductionInputRuntimeBinding()}>
          {surface.render()}
        </ProductionInputRuntimeProvider>
      </RoutePathnameProvider>
    </AppSettingsProvider>
  </MemoryRouter>
);

describe('»Indsæt dags dato« – fælles kommandokontrakt på alle fem flader', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 15, 12));
    sessionStorage.clear();
    hydrateEmpty();
  });

  afterEach(() => sessionStorage.clear());

  for (const surface of SURFACES) {
    it(`${surface.name}: klik indsætter dags dato, beholder fokus og giver ét undo-trin`, async () => {
      const user = userEvent.setup();
      const errors: unknown[] = [];
      // En uncaught fejl fra dispatch ville ellers kun ende i React' error boundary/konsollen. Fanges den
      // her, fejler testen på PRÆCIS brugerens symptom i stedet for på en følgeeffekt.
      const onError = (event: ErrorEvent) => { errors.push(event.error); };
      window.addEventListener('error', onError);

      try {
        renderSurface(surface);

        const button = await screen.findByRole('button', { name: 'Indsæt dags dato' });
        const { revision, history } = slimInputStore.getState();
        await user.click(button);

        await waitFor(() => {
          expect(readCommitted(surface.field)).toBe('2026-06-15');
          expect(button).toHaveFocus();
        });
        expect(errors).toEqual([]);

        const state = slimInputStore.getState();
        expect(state.input.rejectedInputs).toEqual({});
        expect(state.revision).toBe(revision + 1);
        expect(state.history.past).toHaveLength(history.past.length + 1);
        // Undo skal kunne navigere tilbage til feltet, knappen skrev i.
        expect(state.history.past.at(-1)?.origin?.kind).toBe('field');
      } finally {
        window.removeEventListener('error', onError);
      }
    });
  }
});
