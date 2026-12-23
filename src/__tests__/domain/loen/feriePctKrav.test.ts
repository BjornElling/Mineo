import { erFeriePctPaakraevet, feriePctManglerBesked } from '../../../domain/loen/feriePctKrav';
import {
  assessLoenindkomstSatser,
  isFeriePctPaakraevet,
} from '../../../domain/erstatningsopgoerelse/validation/loenindkomstSatsAssessment';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';
import type { StandardLoenTableRow } from '../../../schemas/formSchemas';

// Bevidst valg: Årsløn og EO skal følges ad – ændres forudsætningen, ændres den begge steder.
// Testen låser, at EO's krav ER den fælles regel, og at de to flader skriver samme linje.

const raekkeMedLoen: StandardLoenTableRow = { id: 'r1', col0_maaned: '1', col1_maaned: '2025', col2: { kind: 'number', value: 30_000 } };

describe('erFeriePctPaakraevet – den fælles regel for begge lønflader', () => {
  it('kræver satsen, når satserne er i brug, der er løn, og satsen opgøres som feriegodtgørelse', () => {
    expect(erFeriePctPaakraevet({ satserErIBrug: true, loenraekker: [raekkeMedLoen], satsenOpgoeresSomFeriegodtgoerelse: true })).toBe(true);
  });

  it('kræver den ikke, når én af de tre forudsætninger mangler', () => {
    expect(erFeriePctPaakraevet({ satserErIBrug: false, loenraekker: [raekkeMedLoen], satsenOpgoeresSomFeriegodtgoerelse: true })).toBe(false);
    expect(erFeriePctPaakraevet({ satserErIBrug: true, loenraekker: [], satsenOpgoeresSomFeriegodtgoerelse: true })).toBe(false);
    expect(erFeriePctPaakraevet({ satserErIBrug: true, loenraekker: [raekkeMedLoen], satsenOpgoeresSomFeriegodtgoerelse: false })).toBe(false);
  });

  it('EO følger den fælles regel: satsen er påkrævet, uanset løn under ferie', () => {
    const af = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      tillaegAngivesSom: TILLAEG_ANGIVES_SOM.PROCENT,
      indtaegtsoplysningerTableData: [raekkeMedLoen],
    };
    // For en privat ansat er svaret det samme for «Ja» og «Nej» – den fælles regels tredje led er altid sandt dér.
    for (const fuldLoenUnderFerie of ['Ja', 'Nej'] as const) {
      const medValg = { ...af, fuldLoenUnderFerie };
      expect(isFeriePctPaakraevet(medValg, 'Beregningsperiode')).toBe(
        erFeriePctPaakraevet({ satserErIBrug: true, loenraekker: [raekkeMedLoen], satsenOpgoeresSomFeriegodtgoerelse: true })
      );
    }
    expect(isFeriePctPaakraevet({ ...af, tillaegAngivesSom: TILLAEG_ANGIVES_SOM.BELOEB }, 'Beregningsperiode')).toBe(false);
  });

  it('linjen om en tom sats bruger feltets navn: det fælles i Årsløn, svarets ydelse i erstatningsopgørelsen', () => {
    const besked = (fuldLoenUnderFerie: 'Ja' | 'Nej'): string | undefined => assessLoenindkomstSatser({
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      fuldLoenUnderFerie,
      indtaegtsoplysningerTableData: [raekkeMedLoen],
    }, { beregnesUdFra: 'Beregningsperiode', sag: createErstatningsopgoerelseInitialValues() })[0]?.message;
    expect(feriePctManglerBesked()).toBe('Feriegodtgørelse/-tillæg er ikke udfyldt');
    expect(besked('Ja')).toBe('Ferietillæg er ikke udfyldt');
    expect(besked('Nej')).toBe('Feriegodtgørelse er ikke udfyldt');
  });
});
