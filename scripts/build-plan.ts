import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import type {
  A2zProblem,
  GeneratedPlan,
  PlanCounts,
  PlanDocumentBlock,
  PlanDsaProblem,
  PlanHeading,
  PlanLink,
  PlanRecordingTopic,
  PlanRun,
  PlanTableCell,
  PlanTableRow,
  TableKey
} from '../src/plan/types';

const ROOT = process.cwd();
const DOCX_FILE = 'Plan, 2027.docx';
const DOCX_PATH = resolve(ROOT, DOCX_FILE);
const A2Z_PATH = resolve(ROOT, 'src/plan/a2z-catalogue.json');
const OUT_JSON = resolve(ROOT, 'src/plan/generated-plan.json');
const OUT_INDEX = resolve(ROOT, 'src/plan/index.ts');

type XmlNode = Record<string, unknown>;

function attrs(node: XmlNode): Record<string, string> {
  const a = node[':@'];
  return (typeof a === 'object' && a !== null ? a : {}) as Record<string, string>;
}

function nodeKey(node: XmlNode): string | null {
  for (const k of Object.keys(node)) {
    if (k !== ':@') return k;
  }
  return null;
}

function childrenOf(node: XmlNode, key: string): XmlNode[] {
  const v = node[key];
  return Array.isArray(v) ? (v as XmlNode[]) : [];
}

function findChild(nodes: XmlNode[], tag: string): XmlNode | undefined {
  return nodes.find((n) => nodeKey(n) === tag);
}

function extractTextFromRun(runChildren: XmlNode[]): string {
  let out = '';
  for (const c of runChildren) {
    const k = nodeKey(c);
    if (k === 'w:t') {
      for (const tc of childrenOf(c, 'w:t')) {
        if ('#text' in tc && tc['#text'] !== undefined) {
          out += String(tc['#text']);
        }
      }
    } else if (k === 'w:tab') {
      out += '\t';
    } else if (k === 'w:br') {
      out += ' ';
    }
  }
  return out;
}

function extractParagraphRuns(
  pChildren: XmlNode[],
  rels: Map<string, string>
): { text: string; runs: PlanRun[]; links: PlanLink[]; style: string; isBullet: boolean } {
  let style = '';
  let isBullet = false;
  const pPr = findChild(pChildren, 'w:pPr');
  if (pPr) {
    const pPrKids = childrenOf(pPr, 'w:pPr');
    const pStyle = findChild(pPrKids, 'w:pStyle');
    if (pStyle) {
      style = attrs(pStyle)['@_w:val'] ?? '';
    }
    if (findChild(pPrKids, 'w:numPr')) {
      isBullet = true;
    }
  }

  const runs: PlanRun[] = [];
  const links: PlanLink[] = [];

  const pushRun = (text: string, url?: string) => {
    if (!text) return;
    const prev = runs[runs.length - 1];
    if (prev && prev.url === url) {
      prev.text += text;
    } else {
      runs.push(url ? { text, url } : { text });
    }
  };

  for (const child of pChildren) {
    const k = nodeKey(child);
    if (k === 'w:r') {
      pushRun(extractTextFromRun(childrenOf(child, 'w:r')));
    } else if (k === 'w:hyperlink') {
      const rid = attrs(child)['@_r:id'] ?? '';
      const url = rels.get(rid) ?? '';
      let hText = '';
      for (const hc of childrenOf(child, 'w:hyperlink')) {
        if (nodeKey(hc) === 'w:r') {
          hText += extractTextFromRun(childrenOf(hc, 'w:r'));
        }
      }
      if (url) {
        links.push({ anchorText: hText.trim(), url });
        pushRun(hText, url);
      } else {
        pushRun(hText);
      }
    }
  }

  const text = runs.map((r) => r.text).join('').trim();
  return { text, runs, links, style, isBullet };
}

function titleFromLeetCodeUrl(url: string, fallbackNumber: string): { slug: string; title: string } {
  const m = /leetcode\.com\/problems\/([^/?#]+)/i.exec(url);
  const slug = m?.[1]?.toLowerCase() ?? `problem-${fallbackNumber}`;
  const title = slug
    .split('-')
    .filter(Boolean)
    .map((w) => {
      if (w === 'ii' || w === 'iii' || w === 'iv' || w === 'lru' || w === 'bst') return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
  return { slug, title };
}

function parseTableKey(headers: string[]): TableKey {
  const h = headers.join(' | ').toLowerCase();
  if (h === 'when | event | mode') return 'calendar';
  if (h === 'area | learn and practise from | measure | done by') return 'resources';
  if (h === 'area | each weekday | each weekend day') return 'weeklyRoutine';
  if (h.startsWith('wk | starts | dsa topic')) return 'weekByWeek';
  if (h.startsWith('wk | sql total | aptitude topic')) return 'sqlAndAptitude';
  if (h === 'wk | topics | watch') return 'coreCs';
  if (h.startsWith('when | lld:')) return 'systemDesign';
  if (h === 'skill | when | target') return 'interviewSkills';
  if (h.startsWith('end of | dsa | sql 50')) return 'monthlyTargets';
  if (h === 'where | best for | how often') return 'whereToApply';
  if (h === 'date | watch | solve on leetcode') return 'january';
  if (h === 'feb | topic | solve') return 'february';
  if (h === 'week | topic | solve') return 'marchAndApril';
  if (h === 'month | plan | solve') return 'mayToAugust';
  if (h === 'week of | topics, one a day') return 'recording';
  if (h === 'topic | lesson | practice') return 'aptitudeLinks';
  throw new Error(`Unrecognized table header signature: "${headers.join(' | ')}"`);
}

function rowIdPrefix(key: TableKey): string {
  const map: Record<TableKey, string> = {
    calendar: 'cal',
    resources: 'res',
    weeklyRoutine: 'routine',
    weekByWeek: 'week',
    sqlAndAptitude: 'sqlapt',
    coreCs: 'corecs',
    systemDesign: 'sysdesign',
    interviewSkills: 'skill',
    monthlyTargets: 'month',
    whereToApply: 'portal',
    january: 'jan',
    february: 'feb',
    marchAndApril: 'marapr',
    mayToAugust: 'mayaug',
    recording: 'recwk',
    aptitudeLinks: 'aptlink'
  };
  return map[key];
}

function assertEqual<T>(label: string, actual: T, expected: T): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`Plan verification FAILED [${label}]: expected ${e}, got ${a}`);
  }
}

async function main() {
  if (!existsSync(DOCX_PATH)) {
    throw new Error(`Source file missing: ${DOCX_PATH}`);
  }
  if (!existsSync(A2Z_PATH)) {
    throw new Error(`A2Z catalogue missing at ${A2Z_PATH}. Download it first.`);
  }

  const a2zCatalogue = JSON.parse(readFileSync(A2Z_PATH, 'utf8')) as A2zProblem[];
  if (!Array.isArray(a2zCatalogue) || a2zCatalogue.length === 0) {
    throw new Error('A2Z catalogue JSON is empty or invalid');
  }

  const zip = await JSZip.loadAsync(readFileSync(DOCX_PATH));
  const relsXml = await zip.file('word/_rels/document.xml.rels')?.async('string');
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!relsXml || !docXml) {
    throw new Error('Invalid DOCX: missing word/document.xml or relationships');
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    preserveOrder: true,
    trimValues: false,
    parseTagValue: false
  });

  // Parse relationships
  const relsParsed = parser.parse(relsXml) as XmlNode[];
  const relsRoot = findChild(relsParsed, 'Relationships');
  const rels = new Map<string, string>();
  if (relsRoot) {
    for (const rel of childrenOf(relsRoot, 'Relationships')) {
      if (nodeKey(rel) === 'Relationship') {
        const a = attrs(rel);
        if (a['@_Id'] && a['@_Target']) {
          rels.set(a['@_Id'], a['@_Target']);
        }
      }
    }
  }

  // Parse document body in exact order
  const docParsed = parser.parse(docXml) as XmlNode[];
  const docRoot = findChild(docParsed, 'w:document');
  if (!docRoot) throw new Error('Missing w:document');
  const bodyNode = findChild(childrenOf(docRoot, 'w:document'), 'w:body');
  if (!bodyNode) throw new Error('Missing w:body');

  const headings: PlanHeading[] = [];
  const documentBlocks: PlanDocumentBlock[] = [];
  const tables = {} as Record<TableKey, { id: string; headers: string[]; rows: PlanTableRow[] }>;
  const allLinks: (PlanLink & { blockId: string; orderIndex: number })[] = [];

  let currentSectionId = 'sec-root';
  let blockSeq = 0;

  for (const child of childrenOf(bodyNode, 'w:body')) {
    const tag = nodeKey(child);

    if (tag === 'w:p') {
      const p = extractParagraphRuns(childrenOf(child, 'w:p'), rels);
      // Skip blank spacer paragraphs and standalone page numbers
      if (!p.text) continue;
      if (/^\d+$/.test(p.text) && p.links.length === 0 && !p.style.startsWith('Heading')) continue;

      blockSeq += 1;
      const id = `blk-${String(blockSeq).padStart(3, '0')}`;

      if (p.style === 'Heading1' || p.style === 'Heading2' || p.style === 'Heading3') {
        const level: 1 | 2 | 3 = p.style === 'Heading1' ? 1 : p.style === 'Heading2' ? 2 : 3;
        const headingId = `h-${level}-${String(headings.length + 1).padStart(2, '0')}`;
        currentSectionId = headingId;
        headings.push({ id: headingId, blockId: id, level, text: p.text });
        documentBlocks.push({
          kind: 'heading',
          id,
          level,
          sectionId: headingId,
          text: p.text,
          runs: p.runs,
          links: p.links
        });
      } else {
        documentBlocks.push({
          kind: p.isBullet || p.style === 'ListParagraph' ? 'bullet' : 'paragraph',
          id,
          sectionId: currentSectionId,
          text: p.text,
          runs: p.runs,
          links: p.links
        });
      }

      for (const lnk of p.links) {
        allLinks.push({ ...lnk, blockId: id, orderIndex: allLinks.length + 1 });
      }
    } else if (tag === 'w:tbl') {
      const trNodes = childrenOf(child, 'w:tbl').filter((n) => nodeKey(n) === 'w:tr');
      const rawRows: PlanTableCell[][] = [];
      for (const tr of trNodes) {
        const tcNodes = childrenOf(tr, 'w:tr').filter((n) => nodeKey(n) === 'w:tc');
        const cells: PlanTableCell[] = [];
        for (const tc of tcNodes) {
          const pNodes = childrenOf(tc, 'w:tc').filter((n) => nodeKey(n) === 'w:p');
          const runs: PlanRun[] = [];
          const links: PlanLink[] = [];
          const pTexts: string[] = [];
          for (const pn of pNodes) {
            const p = extractParagraphRuns(childrenOf(pn, 'w:p'), rels);
            if (p.text) pTexts.push(p.text);
            if (runs.length > 0 && p.runs.length > 0) runs.push({ text: ' ' });
            runs.push(...p.runs);
            links.push(...p.links);
          }
          cells.push({ text: pTexts.join(' ').trim(), runs, links });
        }
        rawRows.push(cells);
      }

      // Skip the single empty table
      const hasAnyContent = rawRows.some((row) => row.some((c) => c.text.length > 0 || c.links.length > 0));
      if (!hasAnyContent) continue;

      const headers = (rawRows[0] ?? []).map((c) => c.text);
      const key = parseTableKey(headers);
      const prefix = rowIdPrefix(key);

      blockSeq += 1;
      const id = `tbl-${key}`;
      const rows: PlanTableRow[] = rawRows.slice(1).map((cells, idx) => {
        const rowId = `${prefix}-${String(idx + 1).padStart(2, '0')}`;
        return { id: rowId, cells };
      });

      for (const row of rows) {
        for (const cell of row.cells) {
          for (const lnk of cell.links) {
            allLinks.push({ ...lnk, blockId: id, orderIndex: allLinks.length + 1 });
          }
        }
      }

      tables[key] = { id, headers, rows };
      documentBlocks.push({
        kind: 'table',
        id,
        key,
        sectionId: currentSectionId,
        headers,
        rows
      });
    }
  }

  // Extract DSA problems deterministically
  const newProblems: PlanDsaProblem[] = [];
  const augustResolves: PlanDsaProblem[] = [];

  // January (exact dates 2027-01-01..31)
  tables.january.rows.forEach((row, idx) => {
    const day = idx + 1;
    const isoDate = `2027-01-${String(day).padStart(2, '0')}`;
    const label = row.cells[0]?.text ?? isoDate;
    const topic = row.cells[1]?.text ?? '';
    for (const lnk of row.cells[2]?.links ?? []) {
      const num = Number(lnk.anchorText.replace(/\D/g, ''));
      if (!Number.isInteger(num) || num <= 0) {
        throw new Error(`Invalid Jan LeetCode number "${lnk.anchorText}" in ${row.id}`);
      }
      const { slug, title } = titleFromLeetCodeUrl(lnk.url, String(num));
      newProblems.push({
        id: `lc-${num}`,
        number: num,
        title,
        slug,
        url: lnk.url,
        phase: 'jan',
        scheduleId: row.id,
        scheduleLabel: label,
        isoDate,
        topic,
        month: '2027-01',
        orderIndex: newProblems.length + 1
      });
    }
  });
  const dsaJan = newProblems.length;

  // February (exact dates 2027-02-01..28)
  tables.february.rows.forEach((row, idx) => {
    const day = idx + 1;
    const isoDate = `2027-02-${String(day).padStart(2, '0')}`;
    const label = row.cells[0]?.text ?? isoDate;
    const topic = row.cells[1]?.text ?? '';
    for (const lnk of row.cells[2]?.links ?? []) {
      const num = Number(lnk.anchorText.replace(/\D/g, ''));
      if (!Number.isInteger(num) || num <= 0) {
        throw new Error(`Invalid Feb LeetCode number "${lnk.anchorText}" in ${row.id}`);
      }
      const { slug, title } = titleFromLeetCodeUrl(lnk.url, String(num));
      newProblems.push({
        id: `lc-${num}`,
        number: num,
        title,
        slug,
        url: lnk.url,
        phase: 'feb',
        scheduleId: row.id,
        scheduleLabel: label,
        isoDate,
        topic,
        month: '2027-02',
        orderIndex: newProblems.length + 1
      });
    }
  });
  const dsaFeb = newProblems.length - dsaJan;

  // March & April (9 weekly rows)
  const marAprRunningTotals: number[] = [];
  for (const row of tables.marchAndApril.rows) {
    const label = row.cells[0]?.text ?? '';
    const topic = row.cells[1]?.text ?? '';
    const month = label.toLowerCase().startsWith('mar') ? '2027-03' : '2027-04';
    for (const lnk of row.cells[2]?.links ?? []) {
      const num = Number(lnk.anchorText.replace(/\D/g, ''));
      if (!Number.isInteger(num) || num <= 0) {
        throw new Error(`Invalid Mar-Apr LeetCode number "${lnk.anchorText}" in ${row.id}`);
      }
      const { slug, title } = titleFromLeetCodeUrl(lnk.url, String(num));
      newProblems.push({
        id: `lc-${num}`,
        number: num,
        title,
        slug,
        url: lnk.url,
        phase: 'mar_apr',
        scheduleId: row.id,
        scheduleLabel: label,
        isoDate: null,
        topic,
        month,
        orderIndex: newProblems.length + 1
      });
    }
    marAprRunningTotals.push(newProblems.length);
  }
  const dsaMarApr = newProblems.length - dsaJan - dsaFeb;

  // May to August (4 monthly rows: May=20, June=55, July=50 new; August=50 re-solves)
  let dsaMay = 0;
  let dsaJune = 0;
  let dsaJuly = 0;
  for (const row of tables.mayToAugust.rows) {
    const label = row.cells[0]?.text ?? '';
    const planText = row.cells[1]?.text ?? '';
    const lower = label.toLowerCase();
    const links = row.cells[2]?.links ?? [];
    if (lower.startsWith('aug')) {
      for (const lnk of links) {
        const num = Number(lnk.anchorText.replace(/\D/g, ''));
        if (!Number.isInteger(num) || num <= 0) {
          throw new Error(`Invalid Aug LeetCode number "${lnk.anchorText}" in ${row.id}`);
        }
        const { slug, title } = titleFromLeetCodeUrl(lnk.url, String(num));
        augustResolves.push({
          id: `lc-${num}`,
          number: num,
          title,
          slug,
          url: lnk.url,
          phase: 'aug_resolve',
          scheduleId: row.id,
          scheduleLabel: label,
          isoDate: null,
          topic: planText,
          month: '2027-08',
          orderIndex: augustResolves.length + 1
        });
      }
    } else {
      const month = lower.startsWith('may')
        ? '2027-05'
        : lower.startsWith('jun')
          ? '2027-06'
          : '2027-07';
      for (const lnk of links) {
        const num = Number(lnk.anchorText.replace(/\D/g, ''));
        if (!Number.isInteger(num) || num <= 0) {
          throw new Error(`Invalid May-Jul LeetCode number "${lnk.anchorText}" in ${row.id}`);
        }
        const { slug, title } = titleFromLeetCodeUrl(lnk.url, String(num));
        newProblems.push({
          id: `lc-${num}`,
          number: num,
          title,
          slug,
          url: lnk.url,
          phase: 'may_jul',
          scheduleId: row.id,
          scheduleLabel: label,
          isoDate: null,
          topic: planText,
          month,
          orderIndex: newProblems.length + 1
        });
      }
      if (month === '2027-05') dsaMay = links.length;
      if (month === '2027-06') dsaJune = links.length;
      if (month === '2027-07') dsaJuly = links.length;
    }
  }

  // Recording topics (122 total: 10 for Jan 1, then 7 in each of 16 weeks)
  const recordingTopics: PlanRecordingTopic[] = [];
  const recordingWeeklyCounts: number[] = [];
  tables.recording.rows.forEach((row, weekIdx) => {
    const weekOf = row.cells[0]?.text ?? '';
    const raw = row.cells[1]?.text ?? '';
    const parts = raw
      .split('·')
      .map((s) => s.trim())
      .filter(Boolean);
    recordingWeeklyCounts.push(parts.length);
    parts.forEach((text, dayOffset) => {
      recordingTopics.push({
        id: `rec-w${String(weekIdx + 1).padStart(2, '0')}-d${String(dayOffset + 1).padStart(2, '0')}`,
        weekIndex: weekIdx,
        weekOf,
        dayOffset,
        text
      });
    });
  });

  const uniqueNewIds = new Set(newProblems.map((p) => p.id));
  const augAllInNew = augustResolves.every((p) => uniqueNewIds.has(p.id));
  const uniqueUrls = new Set(allLinks.map((l) => l.url));

  const tableRowCounts = Object.fromEntries(
    Object.entries(tables).map(([k, v]) => [k, v.rows.length])
  ) as Record<TableKey, number>;

  const counts: PlanCounts = {
    headingsTotal: headings.length,
    headingsTitle: headings.filter((h) => h.level === 1).length,
    headingsSections: headings.filter((h) => h.level === 2).length,
    headingsSubsections: headings.filter((h) => h.level === 3).length,
    tablesWithContent: Object.keys(tables).length,
    tableRowCounts,
    totalLinks: allLinks.length,
    uniqueLinks: uniqueUrls.size,
    dsaJan,
    dsaFeb,
    dsaMarApr,
    dsaMay,
    dsaJune,
    dsaJuly,
    dsaMayToJul: dsaMay + dsaJune + dsaJuly,
    dsaNewTotal: newProblems.length,
    dsaNewUnique: uniqueNewIds.size,
    dsaAugustResolves: augustResolves.length,
    dsaAugustAllInNew: augAllInNew,
    marAprRunningTotals,
    recordingTopicsTotal: recordingTopics.length,
    recordingJan1Count: recordingWeeklyCounts[0] ?? 0,
    recordingWeeklyCounts: recordingWeeklyCounts.slice(1),
    a2zCatalogueCount: a2zCatalogue.length
  };

  // Strict Section 3 assertions — build fails if ANY count disagrees
  assertEqual('headingsTotal', counts.headingsTotal, 25);
  assertEqual('headingsTitle', counts.headingsTitle, 1);
  assertEqual('headingsSections', counts.headingsSections, 22);
  assertEqual('headingsSubsections', counts.headingsSubsections, 2);
  assertEqual('tablesWithContent', counts.tablesWithContent, 16);
  assertEqual('tableRowCounts.calendar', counts.tableRowCounts.calendar, 4);
  assertEqual('tableRowCounts.resources', counts.tableRowCounts.resources, 9);
  assertEqual('tableRowCounts.weeklyRoutine', counts.tableRowCounts.weeklyRoutine, 7);
  assertEqual('tableRowCounts.weekByWeek', counts.tableRowCounts.weekByWeek, 17);
  assertEqual('tableRowCounts.sqlAndAptitude', counts.tableRowCounts.sqlAndAptitude, 17);
  assertEqual('tableRowCounts.coreCs', counts.tableRowCounts.coreCs, 14);
  assertEqual('tableRowCounts.systemDesign', counts.tableRowCounts.systemDesign, 12);
  assertEqual('tableRowCounts.interviewSkills', counts.tableRowCounts.interviewSkills, 7);
  assertEqual('tableRowCounts.monthlyTargets', counts.tableRowCounts.monthlyTargets, 8);
  assertEqual('tableRowCounts.whereToApply', counts.tableRowCounts.whereToApply, 6);
  assertEqual('tableRowCounts.january', counts.tableRowCounts.january, 31);
  assertEqual('tableRowCounts.february', counts.tableRowCounts.february, 28);
  assertEqual('tableRowCounts.marchAndApril', counts.tableRowCounts.marchAndApril, 9);
  assertEqual('tableRowCounts.mayToAugust', counts.tableRowCounts.mayToAugust, 4);
  assertEqual('tableRowCounts.recording', counts.tableRowCounts.recording, 17);
  assertEqual('tableRowCounts.aptitudeLinks', counts.tableRowCounts.aptitudeLinks, 16);
  assertEqual('totalLinks', counts.totalLinks, 600);
  assertEqual('uniqueLinks', counts.uniqueLinks, 550);
  assertEqual('dsaJan', counts.dsaJan, 74);
  assertEqual('dsaFeb', counts.dsaFeb, 76);
  assertEqual('dsaMarApr', counts.dsaMarApr, 175);
  assertEqual('dsaMay', counts.dsaMay, 20);
  assertEqual('dsaJune', counts.dsaJune, 55);
  assertEqual('dsaJuly', counts.dsaJuly, 50);
  assertEqual('dsaMayToJul', counts.dsaMayToJul, 125);
  assertEqual('dsaNewTotal', counts.dsaNewTotal, 450);
  assertEqual('dsaNewUnique', counts.dsaNewUnique, 450);
  assertEqual('dsaAugustResolves', counts.dsaAugustResolves, 50);
  assertEqual('dsaAugustAllInNew', counts.dsaAugustAllInNew, true);
  assertEqual('marAprRunningTotals', counts.marAprRunningTotals, [155, 180, 205, 230, 255, 272, 277, 300, 325]);
  assertEqual('recordingTopicsTotal', counts.recordingTopicsTotal, 122);
  assertEqual('recordingJan1Count', counts.recordingJan1Count, 10);
  assertEqual('recordingWeeklyCounts', counts.recordingWeeklyCounts, Array(16).fill(7));

  const generated: GeneratedPlan = {
    sourceFile: DOCX_FILE,
    headings,
    documentBlocks,
    tables,
    allLinks,
    dsa: {
      newProblems,
      augustResolves,
      marAprRunningTotals
    },
    recordingTopics,
    counts
  };

  writeFileSync(OUT_JSON, JSON.stringify(generated, null, 2) + '\n', 'utf8');
  writeFileSync(
    OUT_INDEX,
    `import generatedPlan from './generated-plan.json';
import a2zData from './a2z-catalogue.json';
import type { A2zProblem, GeneratedPlan } from './types';

export * from './types';
export const PLAN: GeneratedPlan = generatedPlan as unknown as GeneratedPlan;
export const PLAN_COUNTS = PLAN.counts;
export const A2Z_CATALOGUE: A2zProblem[] = a2zData as A2zProblem[];
`,
    'utf8'
  );

  console.log('PLAN BUILD PASSED:');
  console.log(JSON.stringify(counts, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
