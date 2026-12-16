/**
 * Routes in the automated WCAG 2.2 A/AA gate.
 *
 * A route is listed only when it can render without a reader-supplied value.
 * Dynamic routes use a known public code from the committed sample data.
 */
export const AUTOMATED_ROUTES = [
  '/',
  '/atlas',
  '/explore',
  '/coverage',
  '/at-a-glance',
  '/triage',
  '/diagnose',
  '/validate',
  '/simulate',
  '/choose',
  '/trusts',
  '/trusts/R0A',
  '/trusts/R0A/brief',
  '/trusts/R0A/domains',
  '/providers/24706',
  '/metrics',
  '/signals',
  '/exceptions',
  '/coupling',
  '/escalation',
  '/finance',
  '/finance/oversight',
  '/segment-changes',
  '/staff',
  '/estate',
  '/workforce',
  '/flow',
  '/flowchain',
  '/pressure',
  '/catchments',
  '/capacity',
  '/systems',
  '/systems/D7T5G',
  '/freshness',
  '/watch',
  '/international',
  '/standards',
  '/standards-2027',
  '/corridor-care',
  '/discharge-flow',
  '/winter-week',
  '/diagnostics-tests',
  '/cancer-standards',
  '/handover-delays',
  '/postcode',
  '/downloads',
  '/manifest',
  '/my-views',
  '/watchlist',
  '/docs',
  '/api',
  '/style',
  '/evidence',
  '/evidence?trust=R0A',
  '/compare',
  '/source-health',
  '/statistics',
  '/published',
  '/published/ukhsa',
  '/published/fingertips',
  '/published/ons',
  '/published/nhsbsa',
  '/published/nhs-england',
  '/published/nhs-digital',
  '/gaps',
  '/community',
  '/changes',
  '/boundaries',
  '/dictionary',
  '/offline',
  '/accessibility',
] as const;

export type ManualCheck = {
  id: string;
  label: string;
  status: 'Automated only' | 'Not done' | 'Not tested';
  note: string;
};

export const MANUAL_CHECKS: ManualCheck[] = [
  {
    id: 'screen-reader',
    label: 'Screen-reader walkthrough (NVDA or VoiceOver)',
    status: 'Not done',
    note: 'No person has completed a screen-reader walkthrough. Automated checks cannot replace it.',
  },
  {
    id: 'keyboard',
    label: 'Keyboard-only use',
    status: 'Automated only',
    note: 'A Playwright keyboard test covers skip link, menu and visible focus. A person has not done a full keyboard walkthrough.',
  },
  {
    id: 'zoom',
    label: '200% zoom and 320px reflow',
    status: 'Automated only',
    note: 'A reflow check covers the home page and one dense table page. Other pages and browser zoom settings are not tested.',
  },
  {
    id: 'contrast',
    label: 'High-contrast mode and manual contrast review',
    status: 'Not tested',
    note: 'Automated contrast checks run in axe, but Windows High Contrast and browser forced colours are not tested.',
  },
  {
    id: 'reduced-motion',
    label: 'Reduced-motion preference',
    status: 'Not tested',
    note: 'Reduced-motion CSS is present. It has not been checked by hand in each browser.',
  },
];
