import * as React from 'react';

/**
 * Brugerens valg «Vis udvidet formellinje» (Indstillinger), som inputfladerne læser.
 *
 * Egen context frem for `useAppSettings`: inputkernen kender ikke programindstillingerne, og felterne
 * renderes også uden for hovedappens `AppSettingsProvider` (MinProcesrente, tests). Standarden er derfor
 * `false` – præcis indstillingens egen standard – så et felt uden provider opfører sig som før.
 * Hovedappen leverer værdien fra indstillingerne i `App.tsx`.
 */
export const ExpandedFormulaPreferenceContext = React.createContext<boolean>(false);

export const useExpandedFormulaPreference = (): boolean => React.useContext(ExpandedFormulaPreferenceContext);
