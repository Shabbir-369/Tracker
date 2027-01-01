import rawPlan from './canonicalPlan.json';
import type { CanonicalPlan } from './canonicalPlan.types';

/**
 * Bundled, read-only canonical roadmap extracted verbatim from Plan, 2027.docx.
 * Never mutated by user overrides or database writes.
 */
export const CANONICAL_PLAN: CanonicalPlan = rawPlan as CanonicalPlan;
