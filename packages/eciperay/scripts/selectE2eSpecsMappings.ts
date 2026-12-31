// The change-to-spec mappings for the e2e spec selector (split from
// selectE2eSpecs.ts under #732 T12; no behavior changes).

export type AreaMapping = {
  /** Path globs (`**` crosses directories, `*` stays within one segment). */
  patterns: string[];
  mocked: string[];
  live: string[];
};

export const AREA_MAPPINGS: AreaMapping[] = [
  {
    // Auth pages/components and the client/server auth surface. The live
    // auth spec is the one that used to send a real password-reset email
    // on every run (issue #438); scoping means it runs only when
    // auth-adjacent code changes.
    patterns: [
      'packages/eciperay/web/src/pages/auth/**',
      'packages/eciperay/web/src/components/AuthProvider*',
      'packages/eciperay/web/src/lib/authApi*',
      'packages/eciperay/web/src/lib/authDeepLink*',
      'packages/eciperay/client/src/**/auth*',
      'packages/eciperay/server/src/**/auth*',
    ],
    mocked: ['e2e/signed-out.spec.ts'],
    live: [
      'e2e-live/auth.spec.ts',
      'e2e-live/public.spec.ts',
      'e2e-live/sign-out.spec.ts',
    ],
  },
  {
    patterns: [
      'packages/eciperay/web/src/pages/recipes/**',
      'packages/eciperay/web/src/pages/*RecipePage*',
      'packages/eciperay/web/src/pages/RecipesPage*',
      'packages/eciperay/web/src/pages/EditVersionPage*',
      'packages/eciperay/client/src/**/recipe*',
      'packages/eciperay/server/src/**/recipe*',
    ],
    mocked: ['e2e/recipes.spec.ts', 'e2e/mobile-web.spec.ts'],
    live: ['e2e-live/recipes.spec.ts'],
  },
  {
    // The signed-out (public) rendering of the unified Recipes page
    // (#622) is exercised by the signed-out specs, not only the recipes
    // specs: the mocked signed-out spec covers its rendering and
    // pagination, and the live public spec covers its render against
    // the QA dataset. This mapping unions with the recipes mapping
    // above, so a RecipesPage change runs both sets.
    patterns: ['packages/eciperay/web/src/pages/RecipesPage*'],
    mocked: ['e2e/signed-out.spec.ts'],
    live: ['e2e-live/public.spec.ts'],
  },
  {
    patterns: [
      'packages/eciperay/web/src/pages/mealPlans/**',
      'packages/eciperay/web/src/pages/MealPlan*Page*',
      'packages/eciperay/web/src/pages/meals/**',
      'packages/eciperay/web/src/pages/Meal*Page*',
      'packages/eciperay/client/src/CookingModePage*',
      'packages/eciperay/web/src/pages/cooks/**',
      'packages/eciperay/client/src/**/meal*',
      'packages/eciperay/server/src/**/meal*',
      'packages/eciperay/server/src/**/cook*',
    ],
    mocked: ['e2e/meal-plans.spec.ts', 'e2e/mobile-web.spec.ts'],
    live: ['e2e-live/meal-plans.spec.ts', 'e2e-live/cook-log.spec.ts'],
  },
  {
    patterns: [
      'packages/eciperay/web/src/pages/import/**',
      'packages/eciperay/web/src/pages/Import*Page*',
      'packages/eciperay/client/src/**/import*',
      'packages/eciperay/server/src/**/import*',
    ],
    mocked: [],
    live: ['e2e-live/imports.spec.ts'],
  },
  {
    patterns: [
      'packages/eciperay/web/src/pages/public/**',
      'packages/eciperay/web/src/pages/MarketingLandingPage*',
      'packages/eciperay/web/src/pages/PrivacyPolicyPage*',
      'packages/eciperay/web/src/pages/seo/**',
      'packages/eciperay/client/src/**/sharing*',
      'packages/eciperay/server/src/**/sharing*',
    ],
    mocked: ['e2e/signed-out.spec.ts'],
    live: ['e2e-live/public.spec.ts', 'e2e-live/sharing.spec.ts'],
  },
  {
    patterns: [
      'packages/eciperay/web/src/pages/account/**',
      'packages/eciperay/web/src/pages/ProfilePage*',
      'packages/eciperay/client/src/ConsentPreferencesPage*',
      'packages/eciperay/web/src/pages/billing/**',
      'packages/eciperay/web/src/pages/PayPage*',
      'packages/eciperay/client/src/**/account*',
      'packages/eciperay/client/src/**/profile*',
      'packages/eciperay/server/src/**/account*',
      'packages/eciperay/server/src/**/billing*',
    ],
    mocked: ['e2e/profile.spec.ts'],
    live: [],
  },
  {
    patterns: [
      'packages/eciperay/web/src/pages/tags/**',
      'packages/eciperay/web/src/pages/AddPage*',
      'packages/eciperay/web/src/pages/ManualEntryPage*',
      'packages/eciperay/web/src/pages/ai/**',
      'packages/eciperay/web/src/pages/AiSessionHost*',
      'packages/eciperay/web/src/pages/GenerateAiPage*',
      'packages/eciperay/client/src/**/tag*',
      'packages/eciperay/server/src/**/tag*',
      'packages/eciperay/server/src/**/ai*',
    ],
    mocked: ['e2e/recipes.spec.ts'],
    live: ['e2e-live/recipes.spec.ts', 'e2e-live/imports.spec.ts'],
  },
];

/** Files that select both suites in full when changed. */
export const FULL_BOTH_PATTERNS = [
  'package.json',
  'package-lock.json',
  // Shared root configuration: the base tsconfig is extended by every
  // package (including web), turbo orchestrates the build the suites run
  // against, and patches/ rewrites installed dependencies at install time.
  'tsconfig.json',
  'tsconfig.base.json',
  'turbo.json',
  'patches/**',
  'packages/eciperay/scripts/selectE2eSpecs.ts',
  'packages/eciperay/scripts/selectE2eSpecs.test.ts',
  'packages/eciperay/scripts/affectedFiles.ts',
  'packages/eciperay/web/package.json',
  'packages/eciperay/web/playwright.config.ts',
  'packages/eciperay/web/playwright.live.config.ts',
  'packages/eciperay/web/src/main.tsx',
  'packages/eciperay/web/src/index.css',
  'packages/eciperay/web/src/routes/**',
  'packages/eciperay/web/src/components/**',
  'packages/eciperay/web/index.html',
  'packages/eciperay/web/vite.config.*',
];

/** Trees whose unmapped files fail open to both full suites. */
export const FAIL_OPEN_PREFIXES = [
  'packages/eciperay/web/',
  'packages/eciperay/client/',
  'packages/eciperay/server/',
];
