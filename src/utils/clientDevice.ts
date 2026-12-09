const readPositiveFiniteNumber = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return value;
};

export const isTouchLikeDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0;
  if (typeof window.matchMedia !== 'function') {
    return touchPoints > 0;
  }
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const noHover = window.matchMedia('(hover: none)').matches;
  return touchPoints > 0 && (coarsePointer || noHover);
};

let lastPointerType: string | null = null;
let pointerTypeTrackingInstalled = false;

/**
 * Følg, hvilket pegeredskab brugeren senest trykkede med (`pointerdown`). Én lytter for hele dokumentet,
 * installeret dovent (ingen bivirkning ved import), i capture-fasen, så den ser trykket før feltets egne handlere.
 */
export const trackLastPointerType = (): void => {
  if (pointerTypeTrackingInstalled || typeof document === 'undefined') return;
  pointerTypeTrackingInstalled = true;
  document.addEventListener('pointerdown', (e) => {
    // Et tryk uden kendt redskab (syntetiske hændelser) ændrer intet.
    if (typeof e.pointerType === 'string' && e.pointerType !== '') lastPointerType = e.pointerType;
  }, true);
};

/** Kun til tests: glem det senest sete pegeredskab, så én test ikke arver en andens tryk. */
export const __resetLastPointerTypeForTests = (): void => {
  lastPointerType = null;
};

/**
 * Blev den handling, der netop sker, udført med en mus? Afgøres af selve trykket og ikke af enhedens primære
 * pegeredskab: på en computer med både mus og berøringsskærm er et tryk med fingeren berøring, og et klik med
 * musen er et klik. Er intet tryk set endnu, gælder enhedens primære pegeredskab.
 */
export const isMousePointerAction = (): boolean => {
  if (lastPointerType !== null) return lastPointerType === 'mouse';
  return !isTouchLikeDevice();
};

export const getPhysicalScreenShortestSide = (): number | null => {
  if (typeof window === 'undefined') return null;
  const width = readPositiveFiniteNumber(window.screen?.width);
  const height = readPositiveFiniteNumber(window.screen?.height);
  if (width === null) return height;
  if (height === null) return width;
  return Math.min(width, height);
};

export const getViewportShortestSide = (): number | null => {
  if (typeof window === 'undefined') return null;
  const visualViewportWidth = readPositiveFiniteNumber(window.visualViewport?.width);
  const visualViewportHeight = readPositiveFiniteNumber(window.visualViewport?.height);
  const width = visualViewportWidth ?? readPositiveFiniteNumber(window.innerWidth);
  const height = visualViewportHeight ?? readPositiveFiniteNumber(window.innerHeight);
  if (width === null) return height;
  if (height === null) return width;
  return Math.min(width, height);
};

const getStableCssShortestSide = (): number | null => {
  const sides = [getPhysicalScreenShortestSide(), getViewportShortestSide()]
    .filter((value): value is number => value !== null);
  if (sides.length === 0) return null;
  return Math.min(...sides);
};

export const isTouchLikeDeviceWithShortestSideAtMost = (maxShortestSidePx: number): boolean => {
  if (!isTouchLikeDevice()) return false;
  const shortestSide = getStableCssShortestSide();
  // Nogle mobile browsere rapporterer screen.* i fysiske device-pixels. Derfor bruges
  // den mindste brugbare kortside fra screen og viewport, så samme touch-enhed ikke
  // skifter klassifikation ved rotation eller høj devicePixelRatio.
  if (shortestSide === null) return true;
  return shortestSide <= maxShortestSidePx;
};
