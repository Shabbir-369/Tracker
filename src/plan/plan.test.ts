import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import { A2Z_CATALOGUE, PLAN, PLAN_COUNTS } from './index';

describe('Section 3 — Built-in Plan Verification (Plan, 2027.docx)', () => {
  it('matches every required heading, table row, link, LeetCode, running-total, and recording count', () => {
    expect(PLAN_COUNTS.headingsTotal).toBe(25);
    expect(PLAN_COUNTS.headingsTitle).toBe(1);
    expect(PLAN_COUNTS.headingsSections).toBe(22);
    expect(PLAN_COUNTS.headingsSubsections).toBe(2);

    expect(PLAN_COUNTS.tablesWithContent).toBe(16);
    expect(PLAN_COUNTS.tableRowCounts).toEqual({
      calendar: 4,
      resources: 9,
      weeklyRoutine: 7,
      weekByWeek: 17,
      sqlAndAptitude: 17,
      coreCs: 14,
      systemDesign: 12,
      interviewSkills: 7,
      monthlyTargets: 8,
      whereToApply: 6,
      january: 31,
      february: 28,
      marchAndApril: 9,
      mayToAugust: 4,
      recording: 17,
      aptitudeLinks: 16
    });

    expect(PLAN_COUNTS.totalLinks).toBe(600);
    expect(PLAN_COUNTS.uniqueLinks).toBe(550);

    expect(PLAN_COUNTS.dsaJan).toBe(74);
    expect(PLAN_COUNTS.dsaFeb).toBe(76);
    expect(PLAN_COUNTS.dsaMarApr).toBe(175);
    expect(PLAN_COUNTS.dsaMay).toBe(20);
    expect(PLAN_COUNTS.dsaJune).toBe(55);
    expect(PLAN_COUNTS.dsaJuly).toBe(50);
    expect(PLAN_COUNTS.dsaMayToJul).toBe(125);
    expect(PLAN_COUNTS.dsaNewTotal).toBe(450);
    expect(PLAN_COUNTS.dsaNewUnique).toBe(450);
    expect(PLAN_COUNTS.dsaAugustResolves).toBe(50);
    expect(PLAN_COUNTS.dsaAugustAllInNew).toBe(true);
    expect(PLAN_COUNTS.marAprRunningTotals).toEqual([155, 180, 205, 230, 255, 272, 277, 300, 325]);

    expect(PLAN_COUNTS.recordingTopicsTotal).toBe(122);
    expect(PLAN_COUNTS.recordingJan1Count).toBe(10);
    expect(PLAN_COUNTS.recordingWeeklyCounts).toEqual(Array(16).fill(7));

    expect(A2Z_CATALOGUE.length).toBeGreaterThan(0);
    // Preserves verbatim placeholder wording like "X LPA"
    expect(JSON.stringify(PLAN.documentBlocks)).toContain('X LPA');
  });

  it('produces deterministic stable IDs and matches every heading, paragraph, bullet, and table cell from DOCX', async () => {
    const before = readFileSync(resolve(process.cwd(), 'src/plan/generated-plan.json'), 'utf8');
    execFileSync('npx', ['tsx', 'scripts/build-plan.ts'], { stdio: 'pipe' });
    const after = readFileSync(resolve(process.cwd(), 'src/plan/generated-plan.json'), 'utf8');
    expect(after).toBe(before);

    // Independently read raw DOCX text items and prove every one exists verbatim in PLAN.documentBlocks
    const zip = await JSZip.loadAsync(readFileSync(resolve(process.cwd(), 'Plan, 2027.docx')));
    const docXml = await zip.file('word/document.xml')!.async('string');
    const parser = new XMLParser({
      ignoreAttributes: false,
      preserveOrder: true,
      trimValues: false,
      parseTagValue: false
    });
    const parsed = parser.parse(docXml) as Record<string, unknown>[];
    const collectText = (nodes: Record<string, unknown>[]): string =>
      nodes
        .map((n) => {
          if ('#text' in n) return String(n['#text']);
          for (const [k, v] of Object.entries(n)) {
            if (k === ':@' || !Array.isArray(v)) continue;
            if (k === 'w:t') return collectText(v as Record<string, unknown>[]);
            return collectText(v as Record<string, unknown>[]);
          }
          return '';
        })
        .join('');

    const docNode = parsed.find((n) => 'w:document' in n)!;
    const body = (docNode['w:document'] as Record<string, unknown>[]).find((n) => 'w:body' in n)!['w:body'] as Record<string, unknown>[];

    const generatedTextAll = PLAN.documentBlocks
      .map((b) =>
        b.kind === 'table'
          ? [...b.headers, ...b.rows.flatMap((r) => r.cells.map((c) => c.text))].join(' ')
          : b.text
      )
      .join('\n');

    for (const child of body) {
      if ('w:p' in child) {
        const txt = collectText(child['w:p'] as Record<string, unknown>[]).trim();
        if (!txt || /^\d+$/.test(txt)) continue;
        expect(generatedTextAll).toContain(txt);
      } else if ('w:tbl' in child) {
        const rows = (child['w:tbl'] as Record<string, unknown>[]).filter((n) => 'w:tr' in n);
        for (const r of rows) {
          const cells = (r['w:tr'] as Record<string, unknown>[]).filter((n) => 'w:tc' in n);
          for (const c of cells) {
            const pTexts = (c['w:tc'] as Record<string, unknown>[])
              .filter((n) => 'w:p' in n)
              .map((p) => collectText(p['w:p'] as Record<string, unknown>[]).trim())
              .filter(Boolean)
              .join(' ');
            if (!pTexts) continue;
            expect(generatedTextAll).toContain(pTexts);
          }
        }
      }
    }
  });
});
