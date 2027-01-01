import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CANONICAL_PLAN } from './canonicalPlan';
import { parsePlanDocx } from '../../scripts/lib/docxParser.mjs';
import { verifyCanonicalPlanParity } from '../../scripts/verify-plan-parity.mjs';

const DOCX_PATH = resolve(process.cwd(), 'Plan, 2027.docx');

describe('Canonical Plan DOCX Parity Verification', () => {
  it('matches all 101 blocks and 600 ordered hyperlinks directly against Plan, 2027.docx', async () => {
    const report = await verifyCanonicalPlanParity(DOCX_PATH);
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.stats).toEqual({
      blocks: 101,
      hyperlinks: 600,
      newDsa: 450,
      augResolves: 50,
      recordingTopics: 122,
      weeklyRows: 17,
      monthlyRows: 8
    });
  });

  it('exposes the exact verbatim content, 450 unique problems, 50 Aug re-solves, and 600 links via TS CANONICAL_PLAN', async () => {
    const parsed = await parsePlanDocx(DOCX_PATH);

    expect(CANONICAL_PLAN.meta.sourceSha256).toBe(parsed.sha256);
    expect(CANONICAL_PLAN.rawBlocks).toEqual(parsed.blocks);
    expect(CANONICAL_PLAN.orderedHyperlinks).toEqual(parsed.orderedHyperlinks);
    expect(CANONICAL_PLAN.dsa.newProblems).toHaveLength(450);
    expect(new Set(CANONICAL_PLAN.dsa.newProblems.map((p) => p.id)).size).toBe(450);
    expect(CANONICAL_PLAN.dsa.augResolves).toHaveLength(50);

    // Every Aug re-solve problem exists inside the 450 new problem set
    const newIdSet = new Set(CANONICAL_PLAN.dsa.newProblems.map((p) => p.id));
    for (const p of CANONICAL_PLAN.dsa.augResolves) {
      expect(newIdSet.has(p.id)).toBe(true);
    }

    // Check independent monthly/weekly targets and flagged discrepancies
    expect(CANONICAL_PLAN.weeklyTargets).toHaveLength(17);
    expect(CANONICAL_PLAN.monthlyTargets).toHaveLength(8);
    expect(CANONICAL_PLAN.sourceDiscrepancies).toHaveLength(10);
  });
});
