import { persistedDataVersionsBefore } from '../config/persistenceVersion';
import type { OverenskomstValg } from '../domain/loen/aktivOverenskomst';
import { harOverenskomstPaaListen } from '../domain/loen/loenpakkeregler';
import type { AarsloenValues, Arbejdsgiver } from '../schemas/formSchemas';
import type { EoOmlaegningInput, EoOmlaegningResultat } from './eoOmlaegningTyper';

/**
 * Kildeversionerne fra før «Arbejdsgiver».
 *
 * Omlægningen styres KUN af kildens version, aldrig af værdierne: I en nyere fil betyder et tomt felt, at brugeren endnu
 * ikke har svaret, og det skal blive ved med at være tomt.
 */
const VERSIONS_BEFORE_ARBEJDSGIVER = persistedDataVersionsBefore('3.20');

type Arbejdsgiverfelt = Readonly<{ arbejdsgiver?: Arbejdsgiver | undefined }>;

/**
 * Uden en overenskomst på listen er en ældre sag beregnet efter de private regler, og «Privat» bevarer beregningen. Med en
 * overenskomst på listen gemmes intet; svaret følger af overenskomsten.
 */
const medArbejdsgiver = <T extends Arbejdsgiverfelt>(ejer: T, valg: OverenskomstValg): T =>
  harOverenskomstPaaListen(valg) ? ejer : { ...ejer, arbejdsgiver: ejer.arbejdsgiver ?? 'Privat' };

/** Omlægger ansættelsesforhold og angivet løn i en ældre erstatningsopgørelse. Det sker tavst; beløbet er uændret. */
export const omlaegArbejdsgiver = (input: EoOmlaegningInput): EoOmlaegningResultat => {
  const { erstatningsopgoerelse: eo, rejectedInputs } = input;
  if (!VERSIONS_BEFORE_ARBEJDSGIVER.has(input.sourceVersion)) return { erstatningsopgoerelse: eo, rejectedInputs };
  const angivetLoen = eo.eoAngivetLoenLoenudvikling;
  return {
    erstatningsopgoerelse: {
      ...eo,
      loenindkomstAnsaettelsesforhold: eo.loenindkomstAnsaettelsesforhold.map((af) => medArbejdsgiver(af, af)),
      eoAngivetLoenLoenudvikling: medArbejdsgiver(angivetLoen, {
        harOverenskomst: angivetLoen.loenudviklingBeregningsgrundlag === 'Overenskomst',
        overenskomstId: angivetLoen.overenskomstId,
      }),
    },
    rejectedInputs,
  };
};

/** Samme omlægning af Årsløn. */
export const omlaegAarsloenArbejdsgiver = (aarsloen: AarsloenValues, sourceVersion: string): AarsloenValues =>
  VERSIONS_BEFORE_ARBEJDSGIVER.has(sourceVersion)
    ? medArbejdsgiver(aarsloen, {
      harOverenskomst: aarsloen.tillaegAngivesSom === 'overenskomst',
      overenskomstId: aarsloen.overenskomstId,
    })
    : aarsloen;
