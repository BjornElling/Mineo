// Kun de gemte sektornavne er aliaser. Andre gemte organisationer skal stadig kunne vælges.
export const normaliserLoenmodtagerorganisation = (navn: string): string =>
  navn === 'HK Privat' || navn === 'HK Kommunal' ? 'HK' : navn;
