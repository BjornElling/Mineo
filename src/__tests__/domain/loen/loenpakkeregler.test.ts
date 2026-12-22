import {
  resolveGaeldendeLoenregler,
  resolveRelevanteLoenregelfelter,
  type Arbejdsgivervalg,
} from '../../../domain/loen/loenpakkeregler';
import { overenskomstBeregningsdata } from '../../../data/overenskomstRates';

const privatOverenskomst = overenskomstBeregningsdata.privateOverenskomster[0].meta.id;
const valgt = (overenskomstId: string, resten: Arbejdsgivervalg = {}): Arbejdsgivervalg =>
  ({ harOverenskomst: true, overenskomstId, ...resten });
const reglerFor = (valg: Arbejdsgivervalg): string => {
  const regler = resolveGaeldendeLoenregler(valg);
  if (regler.slags === 'offentlig') return regler.regelsaet.id;
  return regler.slags === 'mangler' ? `mangler ${regler.felt}` : 'privat';
};

describe('hvilke regler gælder?', () => {
  it.each<[string, Arbejdsgivervalg, string]>([
    ['lærere, uanset at arbejdsgiveren er privat', valgt('laerer-overenskomsten', { arbejdsgiver: 'Privat' }), '50.01'],
    ['lærere, uanset et andet område', valgt('laerer-overenskomsten', { arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat' }), '50.01'],
    ['HK uden svar om arbejdsgiver', valgt('hk-kl-administration-it'), '30.11'],
    ['HK med mellemrum om id\'et', valgt(' hk-kl-administration-it '), '30.11'],
    ['den generelle KL-overenskomst', valgt('kl-overenskomst'), 'kl-generel'],
    ['RLTN-overenskomsten', valgt('rltn-overenskomst'), 'rltn-generel'],
    ['privat overenskomst hos offentlig arbejdsgiver', valgt(privatOverenskomst, { arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune' }), 'privat'],
    ['ingen overenskomst, privat', { arbejdsgiver: 'Privat', offentligtOmraade: 'Kommune' }, 'privat'],
    ['ingen overenskomst, kommune', { arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune' }, 'kommune-uden-overenskomst'],
    ['ingen overenskomst, region', { arbejdsgiver: 'Offentlig', offentligtOmraade: 'Region' }, 'region-uden-overenskomst'],
    ['ingen overenskomst, stat', { arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat' }, 'stat-uden-overenskomst'],
    ['overenskomsten er slået fra', { harOverenskomst: false, overenskomstId: 'kl-overenskomst', arbejdsgiver: 'Privat' }, 'privat'],
    ['intet svar', {}, 'mangler arbejdsgiver'],
    ['overenskomst slået til uden et valg', { harOverenskomst: true }, 'mangler arbejdsgiver'],
    ['en overenskomst, programmet ikke kender', valgt('findes-ikke'), 'mangler arbejdsgiver'],
    ['offentlig uden område', { arbejdsgiver: 'Offentlig' }, 'mangler offentligtOmraade'],
  ])('%s', (_navn, valg, forventet) => {
    expect(reglerFor(valg)).toBe(forventet);
  });
});

describe('hvilke felter har betydning?', () => {
  const relevante = (valg: Arbejdsgivervalg): string[] =>
    Object.entries(resolveRelevanteLoenregelfelter(valg)).filter(([, relevant]) => relevant).map(([felt]) => felt);

  it.each<[string, Arbejdsgivervalg, string[]]>([
    ['intet svar', {}, []],
    ['privat', { arbejdsgiver: 'Privat', offentligtOmraade: 'Kommune' }, []],
    ['privat overenskomst', valgt(privatOverenskomst), []],
    ['offentlig uden område', { arbejdsgiver: 'Offentlig' }, ['offentligtOmraade', 'ansaettelsesform']],
    ['kommune', { arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune' }, ['offentligtOmraade', 'ansaettelsesform', 'ferietillaegSatsvalg']],
    ['KL-overenskomsten', valgt('kl-overenskomst'), ['ansaettelsesform', 'ferietillaegSatsvalg']],
    ['lærere', valgt('laerer-overenskomsten'), ['ansaettelsesform', 'pensionSatsvalg', 'fritvalgSatsvalg', 'ferietillaegSatsvalg']],
  ])('%s', (_navn, valg, forventet) => {
    expect(relevante(valg)).toEqual(forventet);
  });
});
