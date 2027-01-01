export function verifyCanonicalPlanParity(
  docxPath?: string,
  canonicalJsonPath?: string
): Promise<{
  ok: boolean;
  errors: string[];
  stats: {
    blocks: number;
    hyperlinks: number;
    newDsa: number;
    augResolves: number;
    recordingTopics: number;
    weeklyRows: number;
    monthlyRows: number;
  };
}>;
