export const TUTORIAL_STEPS = [
  'SETUP',
  'ACCOUNTS',
  'ALLOCATION',
  'CATEGORIES',
  'INCOME',
  'EXPENSE',
  'DASHBOARD',
  'DONE',
] as const;

export type TutorialStep = (typeof TUTORIAL_STEPS)[number];

export function isTutorialStep(value: unknown): value is TutorialStep {
  return typeof value === 'string' && (TUTORIAL_STEPS as readonly string[]).includes(value);
}

export const TUTORIAL_ORDER: Record<TutorialStep, number> = {
  SETUP: 0,
  ACCOUNTS: 1,
  ALLOCATION: 2,
  CATEGORIES: 3,
  INCOME: 4,
  EXPENSE: 5,
  DASHBOARD: 6,
  DONE: 7,
};
