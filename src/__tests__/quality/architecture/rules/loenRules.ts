/**
 * Lønnens ydelser: hvor en indtastet feriesats må læses, og hvem der kender grundsatserne.
 *
 * Del af det koncern-opdelte arkitekturmanifest (`architectureRules.ts`).
 */
import ts from 'typescript';
import { collectElementAccess, collectIdentifiers, hasAnyIdentifier, hasIdentifier } from '../astQueries';
import type { SourceEntry } from '../sourceGraph';
import { defineRule, type ArchitectureRule, type Finding } from '../ruleKit';

// --- Den indtastede feriesats læses kun gennem omregningen --------------------

/**
 * Med løn under ferie er den indtastede sats et ferietillæg, som først bliver til den anvendte sats i `loenpakke.ts`.
 * Begge er tal i et felt med samme navn, så typerne kan ikke skelne dem. En ny forbruger, der læser feltet direkte,
 * ville regne med 1 % i stedet for 12,5 %, og intet andet ville opdage det.
 */
const FERIESATS_FELTER = ['feriePct', 'feriepenge'] as const;
type FeriesatsFelt = typeof FERIESATS_FELTER[number];

/** Kald, der får den indtastede sats og omregner den – eller spejler den uændret som indtastning. */
const OMREGNENDE_KALD: ReadonlySet<string> = new Set([
  'anvendtFeriesats',
  'anvendtFeriePct',
  'formatManualBaseRowPercent',
]);

/** Modtagere, hvor feltet er den anvendte sats – eller en satsrække ved angivet løn, som aldrig omregnes. */
const ANVENDTE_MODTAGERE: Readonly<Record<FeriesatsFelt, ReadonlySet<string>>> = {
  feriePct: new Set(['satser', 'components', 'konsolideret', 'args', 'left', 'right', 'row']),
  // En offentligt ansats række tydes af lønreglerne (`resolveYdelserForManuelRaekke`), som selv skelner ferietillæg.
  feriepenge: new Set(['currentBaseRow', 'nextBaseRow', 'offentligManuelRaekke']),
};

const ROD = 'src/domain/erstatningsopgoerelse/';
/** Inputlaget: viser, vurderer eller sammenligner netop det, brugeren har indtastet. */
const INPUTLAG = [
  `${ROD}erstatningsopgoerelseReaderProjection.ts`,
  `${ROD}eoStandardLoenFieldSet.ts`,
  `${ROD}manualRegulationIssues.ts`,
  `${ROD}helpers/rowEmpty.ts`,
  // Sammenligner kortets egne satser med arbejdsgiveren og læser det skrevne ferietillæg, ikke den anvendte sats.
  `${ROD}helpers/arbejdsgiverkontrol.ts`,
  `${ROD}validation/loenindkomstSatsAssessment.ts`,
  `${ROD}validation/loenudviklingManuelBaseRowValidation.ts`,
  'src/domain/eoRowEvaluation/eoManualRegulationIssue.ts',
  'src/domain/eoRowEvaluation/eoRowIndkomstModel.ts',
  'src/domain/eoRowEvaluation/eoRowIndkomstRows.ts',
  'src/domain/eoRowEvaluation/eoRowIssueCatalog.ts',
] as const;

/** Omregningen selv og den manuelle form, hvis rækker er omregnet, før de læses (`anvendteRaekker`). */
const OMREGNET_I_FILEN: ReadonlyMap<string, FeriesatsFelt> = new Map([
  [`${ROD}helpers/loenpakke.ts`, 'feriePct'],
  // Bygger et kort af felterne ved angivet løn; kortet omregnes som alle andre.
  [`${ROD}helpers/angivetLoenHelpers.ts`, 'feriePct'],
  [`${ROD}engines/regulering/forms/manuelForm.ts`, 'feriepenge'],
]);

const modtagerNavn = (expression: ts.Expression): string => {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  return '';
};

const kaldNavn = (call: ts.CallExpression): string => modtagerNavn(call.expression);

/** Gives værdien videre som argument til et omregnende kald – også gennem `??` eller en parser? */
const givesTilOmregning = (node: ts.Node): boolean => {
  let barn: ts.Node = node;
  for (let current = node.parent as ts.Node | undefined; current !== undefined; current = current.parent) {
    if (ts.isFunctionLike(current) || ts.isStatement(current)) return false;
    const forrige = barn;
    if (ts.isCallExpression(current) && OMREGNENDE_KALD.has(kaldNavn(current))
      && current.arguments.some((argument) => argument === forrige)) return true;
    barn = current;
  }
  return false;
};

const findRaaFeriesats = (entry: SourceEntry): readonly Finding[] => {
  const erFelt = (tekst: string): tekst is FeriesatsFelt => (FERIESATS_FELTER as readonly string[]).includes(tekst);
  const besked = (felt: string): string =>
    `\`${felt}\` læses direkte. Den indtastede sats kan være et ferietillæg; brug \`resolveAnvendtFeriesats\` eller `
    + '`anvendtFeriesats` (`helpers/loenpakke.ts`), som giver den sats, der regnes med.';
  const fund: Finding[] = [];
  for (const { text, node, position } of collectIdentifiers(entry)) {
    if (!erFelt(text) || OMREGNET_I_FILEN.get(entry.relativePath) === text) continue;
    const { parent } = node;
    const laest = ts.isPropertyAccessExpression(parent) && parent.name === node
      ? !ANVENDTE_MODTAGERE[text].has(modtagerNavn(parent.expression)) && !givesTilOmregning(parent)
      // Destrukturering skjuler modtageren og er derfor altid et fund.
      : ts.isBindingElement(parent) && (parent.propertyName ?? parent.name) === node && ts.isObjectBindingPattern(parent.parent);
    if (laest) fund.push({ position, message: besked(text) });
  }
  for (const ref of collectElementAccess(entry)) {
    if (/\[['"](feriePct|feriepenge)['"]\]$/.test(ref.chainText)) fund.push({ position: ref.position, message: besked(ref.chainText) });
  }
  return fund;
};

export const rawFeriesatsBoundary = defineRule({
  id: 'domain/eo-raw-feriesats-boundary',
  description: 'Erstatningsopgørelsens beregning og dokumenter læser kun feriesatsen gennem omregningen i loenpakke.ts.',
  liveTarget: {
    kind: 'precondition',
    probe: (entry) => hasAnyIdentifier(entry, ['anvendtFeriesats', 'resolveAnvendtFeriesats']),
    rationale: 'omregningen findes stadig og bruges af motorerne',
    requiredPaths: [
      `${ROD}helpers/loenpakke.ts`,
      `${ROD}helpers/loenindkomstSatser.ts`,
      `${ROD}engines/indkomstSkadestidspunktBeregning.ts`,
      `${ROD}engines/regulering/forms/manuelForm.ts`,
      `${ROD}engines/regulering/forms/overenskomstForm.ts`,
    ],
  },
  appliesTo: (path) => path.startsWith(ROD) || path.startsWith('src/document/generators/eo/')
    || path.startsWith('src/domain/eoRowEvaluation/'),
  allow: INPUTLAG,
  find: findRaaFeriesats,
  violatingFixtures: [
    { relativePath: `${ROD}engines/ny.ts`, code: 'const sats = af.feriePct ?? 0;' },
    { relativePath: `${ROD}engines/ny.ts`, code: 'const sats = raekke.feriepenge;' },
    { relativePath: `${ROD}engines/ny.ts`, code: 'const { feriePct } = af;' },
    { relativePath: `${ROD}engines/ny.ts`, code: 'const { feriePct: sats } = af;' },
    { relativePath: `${ROD}engines/ny.ts`, code: "const sats = af['feriePct'];" },
    { relativePath: `${ROD}engines/ny.ts`, code: 'parsePctPoint(af.feriePct);' },
    // Omregningen ser kun sine egne argumenter; en callback inde i kaldet er ikke omregnet.
    { relativePath: `${ROD}engines/ny.ts`, code: 'anvendtFeriesats(jobs.find((job) => job.feriePct === 1), metode, 1, pakke);' },
    // Den manuelle form har kun omregnede rækker, ikke et omregnet kort.
    { relativePath: `${ROD}engines/regulering/forms/manuelForm.ts`, code: 'const sats = active[0].feriePct;' },
    { relativePath: 'src/document/generators/eo/sections/ny.ts', code: 'tekst(af.feriePct);' },
  ],
  cleanFixtures: [
    { relativePath: `${ROD}engines/ny.ts`, code: 'anvendtFeriesats(af, metode, parsePctPoint(row?.feriepenge) ?? af.feriePct, pakke);' },
    { relativePath: `${ROD}engines/ny.ts`, code: 'const pct = satser.feriePct + entry.components.feriePct;' },
    { relativePath: `${ROD}engines/ny.ts`, code: 'const ud = { feriePct: sats };' },
    // Årsløn regner med den faktiske ydelse og omregner aldrig.
    { relativePath: 'src/domain/aarsloen/ny.ts', code: 'const sats = values.feriePct;' },
  ],
});

// --- Grundsatserne 12,5 % og 15 % findes ét sted ------------------------------

const FERIEYDELSE_MODUL = 'src/domain/loen/ferieydelse.ts';
/** Grundsatserne og deres afstand til et ferietillæg på 1 %. */
const GRUNDSATS_TAL: ReadonlySet<number> = new Set([12.5, 15, 11.5, 14]);

const talVaerdi = (node: ts.Expression): number | undefined => {
  if (ts.isParenthesizedExpression(node)) return talVaerdi(node.expression);
  return ts.isNumericLiteral(node) ? Number(node.text) : undefined;
};

const findGrundsatsRegning = (entry: SourceEntry): readonly Finding[] => {
  const fund: Finding[] = [];
  const besoeg = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.PlusToken || node.operatorToken.kind === ts.SyntaxKind.MinusToken)) {
      const tal = [talVaerdi(node.left), talVaerdi(node.right)].find((vaerdi) => vaerdi !== undefined && GRUNDSATS_TAL.has(vaerdi));
      if (tal !== undefined) {
        const { line, character } = entry.ast.getLineAndCharacterOfPosition(node.getStart(entry.ast));
        fund.push({
          position: { line: line + 1, column: character + 1 },
          message: `Regning med grundsatsen ${String(tal)}. Kun \`resolveFerieydelse\` (${FERIEYDELSE_MODUL}) omregner et ferietillæg.`,
        });
      }
    }
    ts.forEachChild(node, besoeg);
  };
  besoeg(entry.ast);
  return fund;
};

export const ferieGrundsatsSingleSource = defineRule({
  id: 'domain/ferie-grundsats-single-source',
  description: 'Kun ferieydelse.ts lægger et ferietillæg sammen med grundsatsen 12,5 eller 15.',
  liveTarget: {
    kind: 'precondition',
    probe: (entry) => entry.relativePath === FERIEYDELSE_MODUL && hasIdentifier(entry, 'resolveFerieydelse'),
    rationale: 'omregningen med de to grundsatser bor stadig i sit eget modul',
    requiredPaths: [FERIEYDELSE_MODUL],
  },
  appliesTo: (path) => path !== FERIEYDELSE_MODUL
    && ['src/domain/loen/', ROD, 'src/domain/eoRowEvaluation/', 'src/persistence/', 'src/document/generators/eo/', 'src/components/pages/erstatningsopgoerelse/']
      .some((rod) => path.startsWith(rod)),
  find: findGrundsatsRegning,
  violatingFixtures: [
    { relativePath: `${ROD}engines/ny.ts`, code: 'const sats = 12.5 + (tillaeg - 1);' },
    { relativePath: `${ROD}engines/ny.ts`, code: 'const sats = (15) + forhoejelse;' },
    { relativePath: 'src/persistence/ny.ts', code: 'const tillaeg = sats - 11.5;' },
    { relativePath: 'src/persistence/ny.ts', code: 'const tillaeg = sats - 14;' },
  ],
  cleanFixtures: [
    { relativePath: `${ROD}engines/ny.ts`, code: 'const SFGG_LOVBESTEMT_FERIEPENGE_PCT = 12.5;' },
    { relativePath: `${ROD}engines/ny.ts`, code: 'const graense = sats + 1;' },
    { relativePath: FERIEYDELSE_MODUL, code: 'const sats = 12.5 + x;' },
  ],
});

export const LOEN_RULES: readonly ArchitectureRule[] = [rawFeriesatsBoundary, ferieGrundsatsSingleSource];
