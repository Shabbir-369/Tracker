import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parsePlanDocx } from './lib/docxParser.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const DOCX_PATH = resolve(ROOT, 'Plan, 2027.docx');
const CANONICAL_JSON_PATH = resolve(ROOT, 'src/plan/canonicalPlan.json');

export async function verifyCanonicalPlanParity(
  docxPath = DOCX_PATH,
  canonicalJsonPath = CANONICAL_JSON_PATH
) {
  const doc = await parsePlanDocx(docxPath);
  const bundled = JSON.parse(readFileSync(canonicalJsonPath, 'utf8'));
  const errors = [];

  if (bundled.meta?.sourceSha256 !== doc.sha256) {
    errors.push(`SHA-256 mismatch: bundled=${bundled.meta?.sourceSha256} vs docx=${doc.sha256}`);
  }
  if (bundled.rawBlocks?.length !== doc.blocks.length) {
    errors.push(`Block count mismatch: bundled=${bundled.rawBlocks?.length} vs docx=${doc.blocks.length}`);
  }

  // 1. Verify ALL 101 raw blocks text and cell structure verbatim
  for (let i = 0; i < doc.blocks.length; i++) {
    const srcBlock = doc.blocks[i];
    const dstBlock = bundled.rawBlocks?.[i];
    if (!dstBlock) {
      errors.push(`Missing raw block ${srcBlock.blockId}`);
      continue;
    }
    if (srcBlock.type !== dstBlock.type) {
      errors.push(`${srcBlock.blockId}: type mismatch (${srcBlock.type} vs ${dstBlock.type})`);
      continue;
    }
    if (srcBlock.type === 'paragraph') {
      if (srcBlock.text !== dstBlock.text) {
        errors.push(`${srcBlock.blockId}: paragraph text mismatch`);
      }
      if (JSON.stringify(srcBlock.links) !== JSON.stringify(dstBlock.links)) {
        errors.push(`${srcBlock.blockId}: paragraph links mismatch`);
      }
    } else {
      if (srcBlock.rows.length !== dstBlock.rows?.length) {
        errors.push(`${srcBlock.blockId}: table row count mismatch`);
        continue;
      }
      for (let r = 0; r < srcBlock.rows.length; r++) {
        const sRow = srcBlock.rows[r];
        const dRow = dstBlock.rows[r];
        if (!dRow || sRow.length !== dRow.length) {
          errors.push(`${srcBlock.blockId} R${r}: column count mismatch`);
          continue;
        }
        for (let c = 0; c < sRow.length; c++) {
          if (sRow[c].text !== dRow[c].text) {
            errors.push(`${srcBlock.blockId} R${r}C${c}: cell text mismatch`);
          }
          if (JSON.stringify(sRow[c].links) !== JSON.stringify(dRow[c].links)) {
            errors.push(`${srcBlock.blockId} R${r}C${c}: cell links mismatch`);
          }
        }
      }
    }
  }

  // 2. Verify exact ordered multiset of ALL 600 hyperlinks
  const sLinks = doc.orderedHyperlinks;
  const dLinks = bundled.orderedHyperlinks ?? [];
  if (sLinks.length !== dLinks.length) {
    errors.push(`Hyperlink multiset count mismatch: docx=${sLinks.length} vs bundled=${dLinks.length}`);
  } else {
    for (let i = 0; i < sLinks.length; i++) {
      const a = sLinks[i];
      const b = dLinks[i];
      if (
        a.blockIndex !== b.blockIndex ||
        a.rowIndex !== b.rowIndex ||
        a.colIndex !== b.colIndex ||
        a.linkIndex !== b.linkIndex ||
        a.anchorText !== b.anchorText ||
        a.normalizedUrl !== b.normalizedUrl
      ) {
        errors.push(`Hyperlink tuple #${i} mismatch: docx=${JSON.stringify(a)} vs bundled=${JSON.stringify(b)}`);
        break;
      }
    }
  }

  // 3. Verify structured DSA totals & problem IDs match DOCX tables B076, B080, B083, B085
  const extractIdsFromTable = (blockIdx) =>
    doc.blocks[blockIdx].rows
      .slice(1)
      .flatMap((row) => row[2].links.map((l) => `lc-${Number(l.anchorText)}`));

  const docxNewIds = [
    ...extractIdsFromTable(76),
    ...extractIdsFromTable(80),
    ...extractIdsFromTable(83),
    ...doc.blocks[85].rows.slice(1, 4).flatMap((row) => row[2].links.map((l) => `lc-${Number(l.anchorText)}`))
  ];
  const docxAugIds = doc.blocks[85].rows[4][2].links.map((l) => `lc-${Number(l.anchorText)}`);

  const bundledNewIds = (bundled.dsa?.newProblems ?? []).map((p) => p.id);
  const bundledAugIds = (bundled.dsa?.augResolves ?? []).map((p) => p.id);

  if (JSON.stringify(docxNewIds) !== JSON.stringify(bundledNewIds)) {
    errors.push(`Ordered 450 new DSA IDs mismatch (docx=${docxNewIds.length}, bundled=${bundledNewIds.length})`);
  }
  if (new Set(bundledNewIds).size !== 450) {
    errors.push(`Expected 450 unique new DSA IDs, got ${new Set(bundledNewIds).size}`);
  }
  if (JSON.stringify(docxAugIds) !== JSON.stringify(bundledAugIds)) {
    errors.push(`Ordered 50 Aug re-solve IDs mismatch (docx=${docxAugIds.length}, bundled=${bundledAugIds.length})`);
  }

  // 4. Verify independent weekly (17), monthly (8), recording (122), coreCs (14), sysDesign (12), portals (6), apt (16)
  if (bundled.weeklyTargets?.length !== 17) errors.push('Expected 17 independent weekly rows');
  if (bundled.monthlyTargets?.length !== 8) errors.push('Expected 8 independent monthly rows');
  const recTopicCount = (bundled.recording?.weeks ?? []).reduce((acc, w) => acc + w.topics.length, 0);
  if (recTopicCount !== 122) errors.push(`Expected 122 daily recording topics, got ${recTopicCount}`);
  if (bundled.coreCsTopics?.length !== 14) errors.push('Expected 14 Core CS rows');
  if (bundled.systemDesign?.length !== 12) errors.push('Expected 12 System Design rows');
  if (bundled.applicationsAndOutreach?.portals?.length !== 6) errors.push('Expected 6 Application portal rows');
  if (bundled.aptitudeLinks?.length !== 16) errors.push('Expected 16 Aptitude link rows');
  if (bundled.resources?.length !== 9) errors.push('Expected 9 Resource rows');
  if (bundled.collegeCalendar?.length !== 4) errors.push('Expected 4 College calendar rows');
  if (bundled.interviewPrep?.skills?.length !== 7) errors.push('Expected 7 Interview skills rows');

  return {
    ok: errors.length === 0,
    errors,
    stats: {
      blocks: doc.blockCount,
      hyperlinks: doc.hyperlinkCount,
      newDsa: bundledNewIds.length,
      augResolves: bundledAugIds.length,
      recordingTopics: recTopicCount,
      weeklyRows: bundled.weeklyTargets?.length ?? 0,
      monthlyRows: bundled.monthlyTargets?.length ?? 0
    }
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = await verifyCanonicalPlanParity();
  if (!result.ok) {
    console.error('Plan parity FAILED:\n' + result.errors.join('\n'));
    process.exit(1);
  }
  console.log('Plan parity PASSED:', JSON.stringify(result.stats));
}
