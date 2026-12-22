import { reduceInputCommand, type SettledInput } from '../../../inputCore';
import { eoEmploymentFields } from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { getProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import { createDefaultLoenindkomstAnsaettelsesforhold, createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { createOverenskomstskiftCommit } from '../../../domain/loen/overenskomstskiftCommit';
import type { LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';

const catalog = getProductionInputCatalog();
const LOCATION = { locationId: 'form:test', route: '/erstatningsopgoerelse', tabKey: 'loenindkomst' } as const;

const skift = (fra: Partial<LoenindkomstAnsaettelsesforhold>, til: string | undefined): Partial<LoenindkomstAnsaettelsesforhold> | undefined => {
  const input: SettledInput = catalog.validateSettledInput({
    sections: {
      stamdata: null, satser: null, aarsloen: null, faellesAarsloen: null, renteberegning: null, varigemen: null, forsoergertab: null, erhvervsevnetab: null,
      erstatningsopgoerelse: {
        ...createErstatningsopgoerelseInitialValues(),
        loenindkomstAnsaettelsesforhold: [{ ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'job', harOverenskomst: true, ...fra }],
      },
    },
    rejectedInputs: {},
  });
  const { command, origin } = createOverenskomstskiftCommit({
    field: eoEmploymentFields.overenskomstId.bind('job'), location: LOCATION, nuvaerende: fra.overenskomstId,
    satsfelter: {
      pensionSatsvalg: eoEmploymentFields.pensionSatsvalg.bind('job'), fritvalgSatsvalg: eoEmploymentFields.fritvalgSatsvalg.bind('job'),
      ferietillaegSatsvalg: eoEmploymentFields.ferietillaegSatsvalg.bind('job'), feriePct: eoEmploymentFields.feriePct.bind('job'),
    },
  })(til);
  // Fortryd fører tilbage til overenskomsten, som brugeren ændrede.
  expect(origin.field).toEqual(eoEmploymentFields.overenskomstId.bind('job').address);
  return reduceInputCommand(input, command as Parameters<typeof reduceInputCommand>[1], catalog)
    .input.sections.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold[0];
};

const VALG = {
  overenskomstId: 'hk-kl-administration-it', pensionSatsvalg: '30.11-uu-vejledere', fritvalgSatsvalg: 'udbetalesSomLoen',
  ferietillaegSatsvalg: 'andenSats', feriePct: 1, pensionPct: 12,
} as const;

describe('skift af overenskomst', () => {
  it('fjerner den forriges satsvalg og feriesats i ét trin, når den nye er offentlig', () => {
    expect(skift(VALG, 'laerer-overenskomsten')).toMatchObject({
      overenskomstId: 'laerer-overenskomsten', pensionSatsvalg: undefined, fritvalgSatsvalg: undefined, ferietillaegSatsvalg: undefined,
      feriePct: undefined,
      // En skrevet pension bevares.
      pensionPct: 12,
    });
  });

  it.each([['en privat overenskomst', 'industri-og-vvs-overenskomsten'], ['ingen overenskomst', undefined], ['den samme', VALG.overenskomstId]])(
    'bevarer alt ved valg af %s', (_navn, til) => {
      expect(skift(VALG, til)).toMatchObject({ ...VALG, overenskomstId: til });
    },
  );
});
