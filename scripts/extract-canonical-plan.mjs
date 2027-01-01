import { resolve } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { parsePlanDocx } from './lib/docxParser.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const DOCX_PATH = resolve(ROOT, 'Plan, 2027.docx');
const OUT_PATH = resolve(ROOT, 'src/plan/canonicalPlan.json');

function slugToTitle(url) {
  const m = /leetcode\.com\/problems\/([^/]+)/i.exec(url);
  if (!m || !m[1]) return '';
  return m[1]
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getBlock(doc, idx, expectedType) {
  const b = doc.blocks[idx];
  if (!b) throw new Error(`Missing block B${String(idx).padStart(3, '0')}`);
  if (expectedType && b.type !== expectedType) {
    throw new Error(`Expected B${String(idx).padStart(3, '0')} to be ${expectedType}, got ${b.type}`);
  }
  return b;
}

function tableDataRows(tableBlock) {
  return tableBlock.rows.slice(1);
}

function assertHeader(tableBlock, expectedCols, label) {
  const hdr = tableBlock.rows[0]?.map((c) => c.text) ?? [];
  if (hdr.length !== expectedCols.length || expectedCols.some((c, i) => hdr[i] !== c)) {
    throw new Error(
      `Header mismatch in ${label}: expected [${expectedCols.join(' | ')}], got [${hdr.join(' | ')}]`
    );
  }
}

function mapDateLabelToIso2027(monthNum, dayText) {
  const m = /(\d+)/.exec(dayText);
  if (!m) throw new Error(`Cannot extract day number from "${dayText}"`);
  const day = Number(m[1]);
  return `2027-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export async function buildCanonicalPlanFromDocx(docxPath = DOCX_PATH) {
  const doc = await parsePlanDocx(docxPath);

  if (doc.blockCount !== 101) {
    throw new Error(`Expected 101 blocks in Plan, 2027.docx, got ${doc.blockCount}`);
  }
  if (doc.hyperlinkCount !== 600) {
    throw new Error(`Expected 600 hyperlinks in Plan, 2027.docx, got ${doc.hyperlinkCount}`);
  }

  // College calendar (B003)
  const calTbl = getBlock(doc, 3, 'table');
  assertHeader(calTbl, ['When', 'Event', 'Mode'], 'College calendar');
  const collegeCalendar = tableDataRows(calTbl).map((r, i) => ({
    id: `cal-${i + 1}`,
    when: r[0].text,
    event: r[1].text,
    mode: r[2].text
  }));

  // Resources (B017)
  const resTbl = getBlock(doc, 17, 'table');
  assertHeader(resTbl, ['Area', 'Learn and practise from', 'Measure', 'Done by'], 'Resources');
  const resources = tableDataRows(resTbl).map((r, i) => ({
    id: `res-${i + 1}`,
    area: r[0].text,
    source: r[1].text,
    measure: r[2].text,
    doneBy: r[3].text
  }));

  // Weekly routine (B019)
  const routineTbl = getBlock(doc, 19, 'table');
  assertHeader(routineTbl, ['Area', 'Each weekday', 'Each weekend day'], 'Weekly routine');
  const routineRows = tableDataRows(routineTbl).map((r) => ({
    area: r[0].text,
    eachWeekday: r[1].text,
    eachWeekendDay: r[2].text
  }));

  // Week by week (B024) + SQL & Aptitude (B027)
  const weekTbl = getBlock(doc, 24, 'table');
  assertHeader(
    weekTbl,
    ['Wk', 'Starts', 'DSA topic', 'Solved', 'Development (playlist lectures)', 'Core CS', 'Apply'],
    'Week by week'
  );
  const sqlAptTbl = getBlock(doc, 27, 'table');
  assertHeader(sqlAptTbl, ['Wk', 'SQL total', 'Aptitude topic', 'Questions'], 'SQL and aptitude');

  const weekRows = tableDataRows(weekTbl);
  const sqlAptRows = tableDataRows(sqlAptTbl);
  if (weekRows.length !== 17 || sqlAptRows.length !== 17) {
    throw new Error(`Expected 17 weekly rows in B024 and B027`);
  }

  const weeklyTargets = weekRows.map((r, i) => {
    const sr = sqlAptRows[i];
    if (r[0].text !== sr[0].text) {
      throw new Error(`Week mismatch at row ${i}: ${r[0].text} vs ${sr[0].text}`);
    }
    return {
      weekNumber: Number(r[0].text),
      startsLabel: r[1].text,
      dsaTopic: r[2].text,
      dsaRunningTotal: Number(r[3].text),
      developmentLectures: r[4].text,
      coreCs: r[5].text,
      applyTarget: r[6].text,
      sqlRunningTotal: Number(sr[1].text),
      aptitudeTopic: sr[2].text,
      aptitudeQuestions: Number(sr[3].text)
    };
  });

  // Core CS (B030)
  const coreCsTbl = getBlock(doc, 30, 'table');
  assertHeader(coreCsTbl, ['Wk', 'Topics', 'Watch'], 'Core CS');
  const coreCsTopics = tableDataRows(coreCsTbl).map((r, i) => ({
    id: `corecs-${i + 1}`,
    weekLabel: r[0].text,
    topics: r[1].text,
    watch: r[2].text
  }));

  // System Design (B033)
  const sysDesignTbl = getBlock(doc, 33, 'table');
  assertHeader(sysDesignTbl, ['When', 'LLD: code it', 'HLD: draw and explain'], 'System design');
  const systemDesign = tableDataRows(sysDesignTbl).map((r, i) => ({
    id: `sysdesign-${i + 1}`,
    when: r[0].text,
    lldText: r[1].text,
    lldLinks: r[1].links,
    hldText: r[2].text,
    hldLinks: r[2].links
  }));

  // Interview skills (B055)
  const skillsTbl = getBlock(doc, 55, 'table');
  assertHeader(skillsTbl, ['Skill', 'When', 'Target'], 'Interview skills');
  const interviewSkills = tableDataRows(skillsTbl).map((r, i) => ({
    id: `skill-${i + 1}`,
    skill: r[0].text,
    when: r[1].text,
    target: r[2].text
  }));

  // Monthly targets (B058)
  const monthlyTbl = getBlock(doc, 58, 'table');
  assertHeader(
    monthlyTbl,
    ['End of', 'DSA', 'SQL 50', 'Aptitude questions', 'Mocks', 'Applications', 'Milestone'],
    'Monthly targets'
  );
  const monthlyTargets = tableDataRows(monthlyTbl).map((r, i) => ({
    monthIndex: i + 1,
    endOfMonth: r[0].text,
    dsaTargetText: r[1].text,
    sqlTotal: Number(r[2].text),
    aptitudeCumulative: Number(r[3].text.replace(/,/g, '')),
    mocksCumulative: Number(r[4].text),
    applicationsTargetText: r[5].text,
    milestone: r[6].text
  }));

  // Applications Where to apply (B063)
  const portalsTbl = getBlock(doc, 63, 'table');
  assertHeader(portalsTbl, ['Where', 'Best for', 'How often'], 'Where to apply');
  const portals = tableDataRows(portalsTbl).map((r, i) => ({
    id: `portal-${i + 1}`,
    whereText: r[0].text,
    links: r[0].links,
    bestFor: r[1].text,
    howOften: r[2].text
  }));

  // DSA Problem Catalog Extraction (B076 Jan, B080 Feb, B083 Mar-Apr, B085 May-Aug)
  const newProblems = [];
  const augResolves = [];
  const seenNewIds = new Set();
  const hardSevenDayIds = new Set([493, 410, 4]);

  function addDsaProblemsFromCell(cell, meta) {
    for (const lnk of cell.links) {
      const lcNum = Number(lnk.anchorText);
      if (!Number.isInteger(lcNum)) {
        throw new Error(`Expected numeric LeetCode ID in anchor text, got "${lnk.anchorText}"`);
      }
      const id = `lc-${lcNum}`;
      const record = {
        id,
        leetcodeNumber: lcNum,
        title: slugToTitle(lnk.url) || `Problem #${lcNum}`,
        url: lnk.url,
        phase: meta.phase,
        scheduleLabel: meta.scheduleLabel,
        isoDate: meta.isoDate ?? null,
        watchTopic: meta.watchTopic,
        isHardSevenDayReSolve: hardSevenDayIds.has(lcNum),
        orderIndex: meta.isAugResolve ? augResolves.length + 1 : newProblems.length + 1
      };
      if (meta.isAugResolve) {
        augResolves.push(record);
      } else {
        if (seenNewIds.has(id)) {
          throw new Error(`Duplicate new DSA problem ID ${id}`);
        }
        seenNewIds.add(id);
        newProblems.push(record);
      }
    }
  }

  // Jan daily (B076)
  const janTbl = getBlock(doc, 76, 'table');
  assertHeader(janTbl, ['Date', 'Watch', 'Solve on LeetCode'], 'January DSA');
  const janDailySchedule = tableDataRows(janTbl).map((r) => {
    const isoDate = mapDateLabelToIso2027(1, r[0].text);
    const problemIds = r[2].links.map((l) => `lc-${Number(l.anchorText)}`);
    addDsaProblemsFromCell(r[2], {
      phase: 'jan_daily',
      scheduleLabel: r[0].text,
      isoDate,
      watchTopic: r[1].text,
      isAugResolve: false
    });
    return {
      dateLabel: r[0].text,
      isoDate,
      watch: r[1].text,
      solveText: r[2].text,
      problemIds
    };
  });

  // Feb daily (B080)
  const febTbl = getBlock(doc, 80, 'table');
  assertHeader(febTbl, ['Feb', 'Topic', 'Solve'], 'February DSA');
  const febDailySchedule = tableDataRows(febTbl).map((r) => {
    const isoDate = mapDateLabelToIso2027(2, r[0].text);
    const problemIds = r[2].links.map((l) => `lc-${Number(l.anchorText)}`);
    addDsaProblemsFromCell(r[2], {
      phase: 'feb_daily',
      scheduleLabel: `Feb ${r[0].text}`,
      isoDate,
      watchTopic: r[1].text,
      isAugResolve: false
    });
    return {
      febDay: r[0].text,
      isoDate,
      topic: r[1].text,
      solveText: r[2].text,
      problemIds
    };
  });

  // Mar-Apr weekly (B083)
  const marAprTbl = getBlock(doc, 83, 'table');
  assertHeader(marAprTbl, ['Week', 'Topic', 'Solve'], 'Mar-Apr DSA');
  const marAprWeeklySchedule = tableDataRows(marAprTbl).map((r) => {
    const problemIds = r[2].links.map((l) => `lc-${Number(l.anchorText)}`);
    addDsaProblemsFromCell(r[2], {
      phase: 'mar_apr_weekly',
      scheduleLabel: r[0].text,
      isoDate: null,
      watchTopic: r[1].text,
      isAugResolve: false
    });
    return {
      weekLabel: r[0].text,
      topic: r[1].text,
      solveText: r[2].text,
      problemIds
    };
  });

  // May-Aug monthly (B085)
  const mayAugTbl = getBlock(doc, 85, 'table');
  assertHeader(mayAugTbl, ['Month', 'Plan', 'Solve'], 'May-Aug DSA');
  const mayAugMonthlySchedule = tableDataRows(mayAugTbl).map((r) => {
    const isAug = r[0].text === 'August';
    const problemIds = r[2].links.map((l) => `lc-${Number(l.anchorText)}`);
    addDsaProblemsFromCell(r[2], {
      phase: isAug ? 'aug_resolve' : 'may_jul_monthly',
      scheduleLabel: r[0].text,
      isoDate: null,
      watchTopic: r[1].text,
      isAugResolve: isAug
    });
    return {
      month: r[0].text,
      plan: r[1].text,
      solveText: r[2].text,
      problemIds
    };
  });

  if (newProblems.length !== 450) {
    throw new Error(`Expected 450 unique new DSA problems, got ${newProblems.length}`);
  }
  if (augResolves.length !== 50) {
    throw new Error(`Expected 50 August re-solve problems, got ${augResolves.length}`);
  }

  // Daily recording topics (B089)
  const recTbl = getBlock(doc, 89, 'table');
  assertHeader(recTbl, ['Week of', 'Topics, one a day'], 'Daily recording topics');
  const recordingWeeks = tableDataRows(recTbl).map((r, i) => ({
    weekNumber: i + 1,
    weekOf: r[0].text,
    topicsText: r[1].text,
    topics: r[1].text
      .split('·')
      .map((s) => s.trim())
      .filter(Boolean)
  }));

  // Aptitude links (B092)
  const aptLinksTbl = getBlock(doc, 92, 'table');
  assertHeader(aptLinksTbl, ['Topic', 'Lesson', 'Practice'], 'Aptitude links');
  const aptitudeLinks = tableDataRows(aptLinksTbl).map((r, i) => ({
    id: `apt-${i + 1}`,
    topic: r[0].text,
    lessonLabel: r[1].text,
    lessonUrl: r[1].links[0]?.url ?? '',
    practiceLabel: r[2].text,
    practiceUrl: r[2].links[0]?.url ?? ''
  }));

  // Core CS & tool links (B095-B100)
  const coreCsToolLinks = [95, 96, 97, 98, 99, 100].map((idx) => {
    const p = getBlock(doc, idx, 'paragraph');
    const colonIdx = p.text.indexOf(':');
    const category = colonIdx >= 0 ? p.text.slice(0, colonIdx).trim() : p.text;
    return {
      blockId: p.blockId,
      category,
      text: p.text,
      links: p.links
    };
  });

  // Explicit flagged source discrepancies (preserved verbatim, never altered)
  const sourceDiscrepancies = [
    {
      id: 'disc-1-dsa-total',
      title: 'DSA Total (495 vs 450 + 50)',
      sourceLocations: 'Resources (p.1 B017) vs Monthly Targets (p.8 B058–B059) & Lists (pp.9–13)',
      summary:
        'Resources states "Striver A2Z sheet and videos (495 problems)", while Monthly Targets & schedules specify 450 unique new problems (Jan–Jul) + 50 August timed re-solves.'
    },
    {
      id: 'disc-2-weekend-hours',
      title: 'Weekend Routine Sum (8 h 15 min vs 8 h 25 min)',
      sourceLocations: 'Weekly routine (p.2 B019)',
      summary:
        'Weekend item rows sum to 505 min (8 h 25 min: 3.5h + 2h + 10m + 1h15 + 45m + 45m), while the Total row prints 8 h 15 min (495 min).'
    },
    {
      id: 'disc-3-aptitude-time',
      title: 'Aptitude Weekly Duration (B019 vs B026)',
      sourceLocations: 'Weekly routine (p.2 B019) vs Syllabus prose (p.4 B026)',
      summary:
        'Routine table lists Tue/Thu 30 min + Weekend 45 min/day, while syllabus prose describes ~2 h 15 min (45 min video + 80 min solving 40 questions).'
    },
    {
      id: 'disc-4-month-week-overlap',
      title: 'Week 13 / Week 17 vs End-of-Month Cumulative Totals',
      sourceLocations: 'Week by week (p.3 B024) vs Monthly targets (p.8 B058)',
      summary:
        'End of Mar targets 250 DSA & 120 Apps whereas Week 13 (Mar 29–Apr 4) ends at 255 DSA & 124 numeric Apps; End of Apr targets 160 Apps vs 164 numeric Apps through Week 17.'
    },
    {
      id: 'disc-5-hld-count',
      title: 'HLD Target Count (8 vs 5 vs 19 links)',
      sourceLocations: 'Resources (p.2 B017) vs Monthly targets (p.8 B058) vs System design (p.6 B033)',
      summary:
        'Resources states "Designs explained out of 8", Monthly milestone says HLD 4 (Jul) / HLD 5 (Aug), and System Design table lists 19 topic/system watch links across 6 HLD cells.'
    },
    {
      id: 'disc-6-recording-duration',
      title: 'Daily Recording Duration (5–10 min vs 10 min vs 3 min)',
      sourceLocations: 'Resources (p.2 B017), Routine (p.2 B019) vs Daily order (p.6 B044) & Recording (p.13 B088)',
      summary:
        'Resources specifies 5-10 minutes and Routine lists a 10 min slot, while daily execution specifies recording a 3-minute topic after reviewing yesterday’s video.'
    },
    {
      id: 'disc-7-daily-dsa-rate',
      title: 'Daily DSA Pace Prose ("about 3 new a day") vs Calendar Counts',
      sourceLocations: 'Your day, in order (p.6 B042) vs Jan/Feb schedules (pp.9–11 B076, B080)',
      summary:
        'Daily order says "about 3 new a day", whereas Jan averages 2.39/day (1–4/day, 74 problems) and Feb averages 2.71/day (1–4/day, 76 problems).'
    },
    {
      id: 'disc-8-calendar-boundaries',
      title: 'College Calendar Boundaries & Vague May Dates',
      sourceLocations: 'College calendar (p.1 B003), Week by week (p.3 B024), Monthly note (p.8 B060)',
      summary:
        'Moonstone fest is Feb 4–6 while Week 5 (Feb 1) is tagged (fest); MST-2 starts Sun Apr 11 while Week 15 starts Mon Apr 12; May End-sems lists only "May" without exact days; Week 1 spans 10 days (Jan 1–10).'
    },
    {
      id: 'disc-9-placeholders-batch',
      title: 'Offer Placeholder ("X LPA") & Profile Text ("2028 ... Medicaps")',
      sourceLocations: 'Header/Reality (p.1 B001/B005/B010) & Applications (pp.8–9 B063/B072/B073)',
      summary:
        'Preserved verbatim in Plan reference; application templates dynamically read profile settings (passingYear=2028 default, offerTarget, institution, name).'
    },
    {
      id: 'disc-10-blank-table',
      title: 'Blank 10×2 Table (B056, Page 7)',
      sourceLocations: 'Between Interview skills (B055) and Monthly targets (B057)',
      summary: 'Empty 10×2 layout table in source DOCX preserved in raw blocks and ignored for task generation.'
    }
  ];

  return {
    meta: {
      sourceFile: doc.sourceFile,
      sourceSha256: doc.sha256,
      title: getBlock(doc, 0, 'paragraph').text,
      subtitle: getBlock(doc, 1, 'paragraph').text,
      blockCount: doc.blockCount,
      hyperlinkCount: doc.hyperlinkCount
    },
    overview: {
      doFirstHeading: getBlock(doc, 4, 'paragraph').text,
      doFirstIntro: {
        text: getBlock(doc, 5, 'paragraph').text,
        links: getBlock(doc, 5, 'paragraph').links
      },
      doFirstBullets: [6, 7, 8].map((i) => getBlock(doc, i, 'paragraph').text),
      readThisFirstHeading: getBlock(doc, 9, 'paragraph').text,
      readThisFirstIntro: getBlock(doc, 10, 'paragraph').text,
      readThisFirstBullets: [11, 12, 13, 14, 15].map((i) => getBlock(doc, i, 'paragraph').text)
    },
    collegeCalendar,
    resources,
    weeklyRoutine: {
      rows: routineRows,
      restNote: getBlock(doc, 20, 'paragraph').text,
      contestAndReSolveRule: getBlock(doc, 21, 'paragraph').text
    },
    weeklyTargetsIntro: getBlock(doc, 23, 'paragraph').text,
    weeklyTargets,
    sqlAndAptitudeNote: getBlock(doc, 26, 'paragraph').text,
    coreCsNote: getBlock(doc, 29, 'paragraph').text,
    coreCsTopics,
    systemDesignNote: getBlock(doc, 32, 'paragraph').text,
    systemDesign,
    interviewPrep: {
      heading: getBlock(doc, 34, 'paragraph').text,
      bullets: [35, 36, 37, 38, 39].map((i) => getBlock(doc, i, 'paragraph').text),
      yourDayInOrderHeading: getBlock(doc, 40, 'paragraph').text,
      yourDayInOrderSteps: [41, 42, 43, 44, 45].map((i) => getBlock(doc, i, 'paragraph').text),
      alsoPartOfPlanHeading: getBlock(doc, 46, 'paragraph').text,
      alsoPartOfPlanBullets: [47, 48, 49, 50, 51, 52].map((i) => getBlock(doc, i, 'paragraph').text),
      skillsIntro: getBlock(doc, 54, 'paragraph').text,
      skills: interviewSkills
    },
    monthlyTargets,
    monthlyNotes: [getBlock(doc, 59, 'paragraph').text, getBlock(doc, 60, 'paragraph').text],
    applicationsAndOutreach: {
      portals,
      howToApplySteps: [65, 66, 67, 68, 69, 70].map((i) => getBlock(doc, i, 'paragraph').text),
      weeklySplit: getBlock(doc, 71, 'paragraph').text,
      referralTemplate: getBlock(doc, 72, 'paragraph').text,
      coldEmailTemplate: getBlock(doc, 73, 'paragraph').text
    },
    dsa: {
      janNote: getBlock(doc, 75, 'paragraph').text,
      janHardRule: getBlock(doc, 77, 'paragraph').text,
      febNote: getBlock(doc, 79, 'paragraph').text,
      marAprNote: getBlock(doc, 82, 'paragraph').text,
      mayAugInternshipNote: getBlock(doc, 86, 'paragraph').text,
      newProblems,
      augResolves,
      janDailySchedule,
      febDailySchedule,
      marAprWeeklySchedule,
      mayAugMonthlySchedule
    },
    recording: {
      protocol: getBlock(doc, 88, 'paragraph').text,
      weeks: recordingWeeks,
      postAprilRotationNote: getBlock(doc, 90, 'paragraph').text
    },
    aptitudeLinks,
    coreCsToolLinks: {
      intro: getBlock(doc, 94, 'paragraph').text,
      groups: coreCsToolLinks
    },
    sourceDiscrepancies,
    orderedHyperlinks: doc.orderedHyperlinks,
    rawBlocks: doc.blocks
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const plan = await buildCanonicalPlanFromDocx();
  mkdirSync(resolve(ROOT, 'src/plan'), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(plan, null, 2) + '\n', 'utf8');
  console.log(
    `Extracted ${plan.meta.sourceFile} (blocks=${plan.meta.blockCount}, links=${plan.meta.hyperlinkCount}, newDSA=${plan.dsa.newProblems.length}, augResolves=${plan.dsa.augResolves.length}) -> src/plan/canonicalPlan.json`
  );
}
