import generatedPlan from './generated-plan.json';
import a2zData from './a2z-catalogue.json';
import type { A2zProblem, GeneratedPlan } from './types';

export * from './types';
export const PLAN: GeneratedPlan = generatedPlan as unknown as GeneratedPlan;
export const PLAN_COUNTS = PLAN.counts;
export const A2Z_CATALOGUE: A2zProblem[] = a2zData as A2zProblem[];
