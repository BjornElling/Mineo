/// <reference types="vitest/globals" />

import { getSatserForYear } from '../../../data/lovbestemteRates';
import { describeMissingSatserCoverage, hasAnyEalSats } from '../../../domain/satser/satserCoverage';

describe('describeMissingSatserCoverage', () => {
  it('nævner præcis de kategorier, et delvist dækket år mangler', () => {
    // Konstrueret delvis dækning: ingen EAL-satser og ingen fri proces-grænser, øvrige kategorier til stede.
    const fuld = getSatserForYear(2026);
    const satser = {
      ...fuld,
      eal: Object.fromEntries(Object.keys(fuld.eal).map((key) => [key, null])) as unknown as typeof fuld.eal,
      diverse: { ...fuld.diverse, friProcesEnlig: null, friProcesSamlevende: null, friProcesBarn: null },
    };
    expect(hasAnyEalSats(satser)).toBe(false);
    expect(describeMissingSatserCoverage(2027, satser)).toBe(
      'Mineo indeholder endnu ikke satser efter erstatningsansvarsloven eller beløbsgrænser for fri proces for 2027.',
    );
  });

  it('er tavs for fuldt dækkede år', () => {
    for (let year = 2005; year <= 2027; year += 1) {
      expect(describeMissingSatserCoverage(year, getSatserForYear(year)), String(year)).toBeNull();
    }
  });
});
