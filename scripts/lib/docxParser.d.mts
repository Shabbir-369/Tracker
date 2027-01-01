import type { CanonicalRawBlock, OrderedHyperlinkTuple } from '../../src/plan/canonicalPlan.types';

export function normalizeText(text: string): string;
export function normalizeUrl(url: string): string;
export function parsePlanDocx(docxPath: string): Promise<{
  sourceFile: string;
  sha256: string;
  blockCount: number;
  hyperlinkCount: number;
  blocks: CanonicalRawBlock[];
  orderedHyperlinks: OrderedHyperlinkTuple[];
}>;
