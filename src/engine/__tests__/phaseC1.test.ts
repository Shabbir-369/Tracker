import { describe, expect, it } from 'vitest';
import type { CurriculumTree, SessionRecord, StatusSemantic } from '../../types/tracker';
import { parseISTDateToUtcMs } from '../dates';
import * as dsaEngine from '../dsa';

const DEFAULT_SEMANTICS: Record<string, StatusSemantic> = {
  'Not Touched': 'neutral',
  Attempted: 'attempted',
  'Solved with Hint': 'solved_hint',
  Solved: 'solved',
  'Revisit Later': 'revisit',
};

const STATUSES = ['Not Touched', 'Attempted', 'Solved with Hint', 'Solved', 'Revisit Later'];

describe('Phase C1: unified Solved truth across screens', () => {
  it('keeps solved problems solved when marked Revisit Later, respects upToDate cutoff, and includes non-curriculum problems', () => {
    const curriculum: CurriculumTree = {
      t1: {
        name: 'Arrays',
        order: 1,
        subtopics: {
          s1: {
            name: 'Easy',
            order: 1,
            problems: {
              p1: {
                name: 'Two Sum',
                difficulty: 'Easy',
                link: 'https://leetcode.com/problems/two-sum/',
                order: 1,
                latestStatus: 'Revisit Later',
              },
              p2: {
                name: 'Valid Anagram',
                difficulty: 'Easy',
                link: 'https://leetcode.com/problems/valid-anagram/',
                order: 2,
                latestStatus: 'Not Touched',
              },
            },
          },
        },
      },
    };

    const dJan5 = parseISTDateToUtcMs('2027-01-05') + 3600_0000;
    const dJan6 = parseISTDateToUtcMs('2027-01-06') + 3600_0000;
    const dJan7 = parseISTDateToUtcMs('2027-01-07') + 3600_0000;
    const dJan25 = parseISTDateToUtcMs('2027-01-25') + 3600_0000;

    const sessions: Record<string, SessionRecord> = {
      s1: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p1',
        topicId: 't1',
        subtopicId: 's1',
        status: 'Solved',
        startedAt: dJan5,
        durationSeconds: 600,
      },
      s2: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p1',
        topicId: 't1',
        subtopicId: 's1',
        status: 'Revisit Later',
        startedAt: dJan6,
        durationSeconds: 400,
      },
      s_orphan: {
        type: 'problem',
        mode: 'manual',
        problemId: 'orphan_1',
        topicId: 'external',
        subtopicId: 'external',
        problemName: 'Custom No-Curriculum Problem',
        status: 'Solved with Hint',
        startedAt: dJan7,
        durationSeconds: 900,
      },
      s_future: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p2',
        topicId: 't1',
        subtopicId: 's1',
        status: 'Solved',
        startedAt: dJan25,
        durationSeconds: 500,
      },
    };

    // Up to 2027-01-10: s_future is excluded, p1 stays Solved with needsRevisit=true, orphan_1 is counted
    const countUpToJan10 = (
      dsaEngine.countUniqueNewProblemsSolved as (
        s: Record<string, SessionRecord>,
        sem: Record<string, StatusSemantic>,
        upTo?: string
      ) => number
    )(sessions, DEFAULT_SEMANTICS, '2027-01-10');
    expect(countUpToJan10).toBe(2);

    const overviewFn = (dsaEngine as Record<string, unknown>).computeProblemStatusOverview as (
      curr: CurriculumTree,
      sess: Record<string, SessionRecord>,
      sem: Record<string, StatusSemantic>,
      statuses: string[],
      upTo?: string
    ) => {
      totalProblems: number;
      solvedCount: number;
      revisitCount: number;
      statusCounts: Record<string, number>;
      byProblemId: Map<string, { isSolved: boolean; needsRevisit: boolean }>;
    };
    expect(typeof overviewFn).toBe('function');

    const overview = overviewFn(curriculum, sessions, DEFAULT_SEMANTICS, STATUSES, '2027-01-10');
    expect(overview.solvedCount).toBe(2);
    expect(overview.revisitCount).toBe(1);
    expect(overview.totalProblems).toBe(3); // p1, p2, orphan_1
    expect(overview.statusCounts['Solved']).toBe(1); // p1 remains Solved
    expect(overview.statusCounts['Solved with Hint']).toBe(1); // orphan_1
    expect(overview.statusCounts['Not Touched']).toBe(1); // p2 (future solve not visible on Jan 10)
    expect(overview.byProblemId.get('p1')?.isSolved).toBe(true);
    expect(overview.byProblemId.get('p1')?.needsRevisit).toBe(true);
  });
});
