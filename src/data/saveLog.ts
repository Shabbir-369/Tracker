import type {
  CustomTodoItem,
  DailyTaskCompletion,
  LogsCollection,
  UserDatabase,
} from '../types/logs';
import type { ProblemStatus, SessionRecord } from '../types/tracker';
import { todayIST, toISTDateKey } from '../engine/dates';
import {
  extractSlug,
  indexCurriculumBySlug,
  isCountedSolved,
  PLACEMENT_PLAN_SOURCE,
  PLACEMENT_PLAN_SUBTOPIC_ID,
  PLACEMENT_PLAN_TOPIC_ID,
  summarizeProblemSessions,
} from '../engine/dsa';

export type LogInput =
  | {
      kind: 'dsa';
      date?: string;
      taskId?: string;
      problemId?: string | null;
      slug?: string;
      problemName: string;
      url?: string;
      topicId?: string;
      subtopicId?: string;
      status: ProblemStatus;
      durationSeconds: number;
      startedAt?: number;
      notes?: string;
      mistakeNote?: string;
      mode?: 'live' | 'manual';
    }
  | {
      kind: 'study';
      date?: string;
      taskId?: string;
      topicId: string;
      subtopicId: string;
      label: string;
      durationSeconds: number;
      startedAt?: number;
      notes?: string;
      mode?: 'live' | 'manual';
    }
  | {
      kind: 'development';
      date?: string;
      taskId?: string;
      module: string;
      minutes: number;
      featureShipped?: string;
      repoOrLiveUrl?: string;
    }
  | {
      kind: 'recording';
      date?: string;
      taskId?: string;
      fillerWpm?: number;
      oneFix?: string;
      minutes?: number;
    }
  | {
      kind: 'core_cs';
      date?: string;
      taskId?: string;
      subject: 'OOP' | 'DBMS' | 'OS' | 'CN';
      topic: string;
      answeredAloud: boolean;
      notes?: string;
      minutes?: number;
    }
  | {
      kind: 'aptitude';
      date?: string;
      taskId?: string;
      topic: string;
      attempted: number;
      correct: number;
      minutes: number;
    }
  | {
      kind: 'sql';
      date?: string;
      taskId?: string;
      problemName: string;
      url?: string;
      solvedWithoutHelp: boolean;
      notes?: string;
      minutes?: number;
    }
  | {
      kind: 'pr';
      date?: string;
      taskId?: string;
      repo: string;
      title: string;
      url?: string;
      status: 'open' | 'merged';
      minutes?: number;
    }
  | {
      kind: 'mock';
      date?: string;
      taskId?: string;
      mockKind: 'dsa_mock' | 'oa_mock' | 'system_design_mock' | 'hr_mock';
      scorePct: number;
      notes?: string;
      minutes?: number;
    }
  | {
      kind: 'task_status';
      date: string;
      taskId: string;
      status: DailyTaskCompletion['status'];
      reason?: string;
      rescheduledTo?: string;
      minutes?: number;
    }
  | {
      kind: 'add_todo';
      date: string;
      todo: CustomTodoItem;
    }
  | {
      kind: 'remove_task';
      date: string;
      taskId: string;
    }
  | {
      kind: 'reorder_tasks';
      date: string;
      taskOrder: string[];
    }
  | {
      kind: 'set_day_budget';
      date: string;
      availableMinutes: number;
    }
  | {
      kind: 'apply_week_split';
      days: {
        date: string;
        busy: boolean;
        availableMinutes: number;
        todos: CustomTodoItem[];
      }[];
    }
  | {
      kind: 'apply_restart_day';
      date: string;
      todos: CustomTodoItem[];
      removeTaskIds: string[];
    };

export interface UndoToken {
  sessionId?: string;
  problemId?: string;
  logBucket?: keyof LogsCollection;
  logId?: string;
  dailyDate?: string;
  taskId?: string;
  previousRecording?: UserDatabase['daily'][string]['recording'];
}

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface SaveLogResult {
  nextDb: UserDatabase;
  undo: UndoToken;
  patches: Record<string, unknown>; // relative to users/{uid}/
}

/**
 * Pure, single entry point for applying any log mutation to `UserDatabase`.
 * Returns the updated `UserDatabase`, an `UndoToken`, and the exact Firebase RTDB
 * multi-path `patches` relative to `users/{uid}/`.
 */
export function applySaveLog(
  db: UserDatabase,
  input: LogInput,
  nowMs: number = Date.now()
): SaveLogResult {
  const nextDb: UserDatabase = JSON.parse(JSON.stringify(db)) as UserDatabase;
  const patches: Record<string, unknown> = {};
  const undo: UndoToken = {};

  const defaultStatus =
    nextDb.settings.statuses[0] || 'Not Touched';

  const markTaskDone = (dateKey: string, taskId: string | undefined, minutes?: number) => {
    if (!taskId) return;
    if (!nextDb.daily[dateKey]) {
      nextDb.daily[dateKey] = { date: dateKey, tasks: {}, minutesByArea: {} };
      patches[`daily/${dateKey}/date`] = dateKey;
    }
    const completion: DailyTaskCompletion = {
      taskId,
      status: 'done',
      completedAt: nowMs,
      minutes,
    };
    nextDb.daily[dateKey]!.tasks[taskId] = completion;
    patches[`daily/${dateKey}/tasks/${taskId}`] = completion;
    undo.dailyDate = dateKey;
    undo.taskId = taskId;
  };

  if (input.kind === 'dsa') {
    const startedAt = input.startedAt ?? nowMs;
    const dateKey = input.date || toISTDateKey(startedAt);
    const durationSeconds = Math.max(60, Math.round(input.durationSeconds));

    let topicId = input.topicId || '';
    let subtopicId = input.subtopicId || '';
    let problemId = input.problemId || '';
    let topicName = '';
    let subtopicName = '';
    let problemName = input.problemName.trim();

    // 1. Direct problemId match (fixes the timer slug bug!)
    if (problemId) {
      for (const [tid, t] of Object.entries(nextDb.curriculum || {})) {
        for (const [sid, s] of Object.entries(t.subtopics || {})) {
          const p = s.problems?.[problemId];
          if (p) {
            topicId = tid;
            subtopicId = sid;
            topicName = t.name;
            subtopicName = s.name;
            problemName = p.name;
            break;
          }
        }
        if (topicId) break;
      }
    }

    // 2. Slug match across curriculum
    if (!topicId) {
      const slug = extractSlug(input.slug || input.url || input.problemName);
      const bySlug = indexCurriculumBySlug(nextDb.curriculum);
      const matched = slug ? bySlug.get(slug) : undefined;
      if (matched) {
        topicId = matched.topicId;
        subtopicId = matched.subtopicId;
        problemId = matched.problemId;
        topicName = matched.topicName;
        subtopicName = matched.subtopicName;
        problemName = matched.problem.name;
      } else {
        // 3. Create under Placement Plan if not found
        const safeSlug = slug || extractSlug(problemName) || makeId('prob');
        const pid = `pp_${safeSlug.replace(/[^a-z0-9_-]/g, '_')}`;
        topicId = PLACEMENT_PLAN_TOPIC_ID;
        subtopicId = PLACEMENT_PLAN_SUBTOPIC_ID;
        topicName = 'Placement Plan';
        subtopicName = 'Plan Additions';
        problemId = pid;

        if (!nextDb.curriculum[topicId]) {
          nextDb.curriculum[topicId] = {
            name: topicName,
            order: Object.keys(nextDb.curriculum).length + 1,
            source: PLACEMENT_PLAN_SOURCE,
            subtopics: {},
            createdAt: nowMs,
            updatedAt: nowMs,
          };
          patches[`curriculum/${topicId}`] = nextDb.curriculum[topicId];
        }
        const topicObj = nextDb.curriculum[topicId]!;
        topicObj.subtopics = topicObj.subtopics || {};
        if (!topicObj.subtopics[subtopicId]) {
          topicObj.subtopics[subtopicId] = {
            name: subtopicName,
            order: 1,
            source: PLACEMENT_PLAN_SOURCE,
            problems: {},
            createdAt: nowMs,
            updatedAt: nowMs,
          };
          patches[`curriculum/${topicId}/subtopics/${subtopicId}`] =
            topicObj.subtopics[subtopicId];
        }
        const subObj = topicObj.subtopics[subtopicId]!;
        subObj.problems = subObj.problems || {};
        if (!subObj.problems[pid]) {
          subObj.problems[pid] = {
            name: problemName,
            difficulty: 'Medium',
            link: input.url || (slug ? `https://leetcode.com/problems/${slug}/` : ''),
            tags: ['placement-plan'],
            notes: '',
            order: Object.keys(subObj.problems).length + 1,
            source: PLACEMENT_PLAN_SOURCE,
            latestStatus: defaultStatus,
            createdAt: nowMs,
            updatedAt: nowMs,
          };
          patches[
            `curriculum/${topicId}/subtopics/${subtopicId}/problems/${pid}`
          ] = subObj.problems[pid];
        }
      }
    }

    const sessionId = makeId('sess');
    const session: SessionRecord = {
      type: 'problem',
      mode: input.mode || 'manual',
      problemId,
      topicId,
      subtopicId,
      topicName,
      subtopicName,
      problemName,
      status: input.status,
      startedAt,
      durationSeconds,
      notes: input.notes?.trim() || '',
      mistakeNote: input.mistakeNote?.trim() || '',
      clientMutationId: sessionId,
      createdAt: nowMs,
      updatedAt: nowMs,
    };

    nextDb.sessions[sessionId] = session;
    patches[`sessions/${sessionId}`] = session;

    const summaries = summarizeProblemSessions(
      nextDb.sessions,
      nextDb.settings.statusSemantics
    );
    const derived = summaries.get(problemId)?.latestStatus || input.status;
    const probNode =
      nextDb.curriculum[topicId]?.subtopics?.[subtopicId]?.problems?.[problemId];
    if (probNode) {
      probNode.latestStatus = derived;
      patches[
        `curriculum/${topicId}/subtopics/${subtopicId}/problems/${problemId}/latestStatus`
      ] = derived;
    }

    if (input.taskId && isCountedSolved(input.status, nextDb.settings.statusSemantics)) {
      markTaskDone(dateKey, input.taskId, Math.round(durationSeconds / 60));
    }

    undo.sessionId = sessionId;
    undo.problemId = problemId;
  } else if (input.kind === 'study') {
    const startedAt = input.startedAt ?? nowMs;
    const sessionId = makeId('sess');
    const tName = nextDb.curriculum[input.topicId]?.name || '';
    const sName =
      nextDb.curriculum[input.topicId]?.subtopics?.[input.subtopicId]?.name || '';
    const session: SessionRecord = {
      type: 'study',
      mode: input.mode || 'manual',
      problemId: null,
      topicId: input.topicId,
      subtopicId: input.subtopicId,
      topicName: tName,
      subtopicName: sName,
      problemName: null,
      label: input.label.trim() || 'General Study',
      status: null,
      startedAt,
      durationSeconds: Math.max(60, Math.round(input.durationSeconds)),
      notes: input.notes?.trim() || '',
      clientMutationId: sessionId,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
    nextDb.sessions[sessionId] = session;
    patches[`sessions/${sessionId}`] = session;
    undo.sessionId = sessionId;
    markTaskDone(
      input.date || toISTDateKey(startedAt),
      input.taskId,
      Math.round(input.durationSeconds / 60)
    );
  } else if (input.kind === 'development') {
    const dateKey = input.date || todayIST(nowMs);
    const id = makeId('dev');
    const item = {
      id,
      date: dateKey,
      module: input.module.trim(),
      minutes: Math.max(1, input.minutes),
      featureShipped: input.featureShipped?.trim() || '',
      repoOrLiveUrl: input.repoOrLiveUrl?.trim() || '',
      createdAt: nowMs,
    };
    nextDb.logs.development[id] = item;
    patches[`logs/development/${id}`] = item;
    undo.logBucket = 'development';
    undo.logId = id;
    markTaskDone(dateKey, input.taskId, input.minutes);
  } else if (input.kind === 'recording') {
    const dateKey = input.date || todayIST(nowMs);
    if (!nextDb.daily[dateKey]) {
      nextDb.daily[dateKey] = { date: dateKey, tasks: {}, minutesByArea: {} };
      patches[`daily/${dateKey}/date`] = dateKey;
    }
    undo.previousRecording = nextDb.daily[dateKey]!.recording;
    const rec = {
      done: true,
      wpm: input.fillerWpm,
      fillerWpm: input.fillerWpm,
      oneFix: input.oneFix?.trim() || '',
      minutes: input.minutes ?? 10,
    };
    nextDb.daily[dateKey]!.recording = rec;
    patches[`daily/${dateKey}/recording`] = rec;
    undo.dailyDate = dateKey;
    markTaskDone(dateKey, input.taskId, input.minutes ?? 10);
  } else if (input.kind === 'core_cs') {
    const dateKey = input.date || todayIST(nowMs);
    const id = makeId('cs');
    const item = {
      id,
      date: dateKey,
      subject: input.subject,
      topic: input.topic.trim(),
      answeredAloud: input.answeredAloud,
      notes: input.notes?.trim() || '',
      minutes: input.minutes ?? 30,
      createdAt: nowMs,
    };
    nextDb.logs.coreCs[id] = item;
    patches[`logs/coreCs/${id}`] = item;
    undo.logBucket = 'coreCs';
    undo.logId = id;
    markTaskDone(dateKey, input.taskId, input.minutes ?? 30);
  } else if (input.kind === 'aptitude') {
    const dateKey = input.date || todayIST(nowMs);
    const id = makeId('apt');
    const item = {
      id,
      date: dateKey,
      topic: input.topic.trim(),
      attempted: Math.max(0, input.attempted),
      correct: Math.max(0, input.correct),
      minutes: Math.max(1, input.minutes),
      createdAt: nowMs,
    };
    nextDb.logs.aptitude[id] = item;
    patches[`logs/aptitude/${id}`] = item;
    undo.logBucket = 'aptitude';
    undo.logId = id;
    markTaskDone(dateKey, input.taskId, input.minutes);
  } else if (input.kind === 'sql') {
    const dateKey = input.date || todayIST(nowMs);
    const id = makeId('sql');
    const item = {
      id,
      date: dateKey,
      problemName: input.problemName.trim(),
      url: input.url?.trim() || '',
      solvedWithoutHelp: input.solvedWithoutHelp,
      notes: input.notes?.trim() || '',
      minutes: input.minutes ?? 25,
      createdAt: nowMs,
    };
    nextDb.logs.sql[id] = item;
    patches[`logs/sql/${id}`] = item;
    undo.logBucket = 'sql';
    undo.logId = id;
    markTaskDone(dateKey, input.taskId, input.minutes ?? 25);
  } else if (input.kind === 'pr') {
    const dateKey = input.date || todayIST(nowMs);
    const id = makeId('pr');
    const item = {
      id,
      date: dateKey,
      repo: input.repo.trim(),
      title: input.title.trim(),
      url: input.url?.trim() || '',
      status: input.status,
      minutes: input.minutes ?? 30,
      createdAt: nowMs,
    };
    nextDb.logs.prs[id] = item;
    patches[`logs/prs/${id}`] = item;
    undo.logBucket = 'prs';
    undo.logId = id;
    markTaskDone(dateKey, input.taskId, input.minutes ?? 30);
  } else if (input.kind === 'mock') {
    const dateKey = input.date || todayIST(nowMs);
    const id = makeId('mock');
    const item = {
      id,
      date: dateKey,
      kind: input.mockKind,
      scorePct: Math.min(100, Math.max(0, input.scorePct)),
      notes: input.notes?.trim() || '',
      minutes: input.minutes ?? 60,
      createdAt: nowMs,
    };
    nextDb.logs.mocks[id] = item;
    patches[`logs/mocks/${id}`] = item;
    undo.logBucket = 'mocks';
    undo.logId = id;
    markTaskDone(dateKey, input.taskId, input.minutes ?? 60);
  } else if (input.kind === 'task_status') {
    const dateKey = input.date;
    if (!nextDb.daily[dateKey]) {
      nextDb.daily[dateKey] = { date: dateKey, tasks: {}, minutesByArea: {} };
      patches[`daily/${dateKey}/date`] = dateKey;
    }
    const completion: DailyTaskCompletion = {
      taskId: input.taskId,
      status: input.status,
      reason: input.reason,
      rescheduledTo: input.rescheduledTo,
      completedAt: nowMs,
      minutes: input.minutes,
    };
    nextDb.daily[dateKey]!.tasks[input.taskId] = completion;
    patches[`daily/${dateKey}/tasks/${input.taskId}`] = completion;
    undo.dailyDate = dateKey;
    undo.taskId = input.taskId;
  } else if (input.kind === 'add_todo') {
    const dateKey = input.date;
    if (!nextDb.daily[dateKey]) {
      nextDb.daily[dateKey] = { date: dateKey, tasks: {}, minutesByArea: {} };
      patches[`daily/${dateKey}/date`] = dateKey;
    }
    const cur = nextDb.daily[dateKey]!;
    const nextTodos = [...(cur.customTodos || []), input.todo];
    cur.customTodos = nextTodos;
    patches[`daily/${dateKey}/customTodos`] = nextTodos;
  } else if (input.kind === 'remove_task') {
    const dateKey = input.date;
    if (!nextDb.daily[dateKey]) {
      nextDb.daily[dateKey] = { date: dateKey, tasks: {}, minutesByArea: {} };
      patches[`daily/${dateKey}/date`] = dateKey;
    }
    const cur = nextDb.daily[dateKey]!;
    const isCustomItem = (cur.customTodos || []).some((c) => c.id === input.taskId);
    if (isCustomItem) {
      const nextTodos = (cur.customTodos || []).filter((c) => c.id !== input.taskId);
      cur.customTodos = nextTodos;
      patches[`daily/${dateKey}/customTodos`] = nextTodos;
    } else {
      const nextRemoved = [...new Set([...(cur.removedTaskIds || []), input.taskId])];
      cur.removedTaskIds = nextRemoved;
      patches[`daily/${dateKey}/removedTaskIds`] = nextRemoved;
    }
  } else if (input.kind === 'reorder_tasks') {
    const dateKey = input.date;
    if (!nextDb.daily[dateKey]) {
      nextDb.daily[dateKey] = { date: dateKey, tasks: {}, minutesByArea: {} };
      patches[`daily/${dateKey}/date`] = dateKey;
    }
    nextDb.daily[dateKey]!.taskOrder = input.taskOrder;
    patches[`daily/${dateKey}/taskOrder`] = input.taskOrder;
  } else if (input.kind === 'set_day_budget') {
    const dateKey = input.date;
    if (!nextDb.daily[dateKey]) {
      nextDb.daily[dateKey] = { date: dateKey, tasks: {}, minutesByArea: {} };
      patches[`daily/${dateKey}/date`] = dateKey;
    }
    nextDb.daily[dateKey]!.availableMinutes = input.availableMinutes;
    patches[`daily/${dateKey}/availableMinutes`] = input.availableMinutes;
  } else if (input.kind === 'apply_week_split') {
    for (const d of input.days) {
      if (!nextDb.daily[d.date]) {
        nextDb.daily[d.date] = { date: d.date, tasks: {}, minutesByArea: {} };
        patches[`daily/${d.date}/date`] = d.date;
      }
      const cur = nextDb.daily[d.date]!;
      // Keep user's own custom todos (isCustom: true), replace previous split todos
      const userCustoms = (cur.customTodos || []).filter((c) => c.isCustom);
      const nextTodos = [...userCustoms, ...d.todos];
      cur.busy = d.busy;
      cur.availableMinutes = d.availableMinutes;
      cur.customTodos = nextTodos;
      patches[`daily/${d.date}/busy`] = d.busy;
      patches[`daily/${d.date}/availableMinutes`] = d.availableMinutes;
      patches[`daily/${d.date}/customTodos`] = nextTodos;
    }
  } else if (input.kind === 'apply_restart_day') {
    const dateKey = input.date;
    if (!nextDb.daily[dateKey]) {
      nextDb.daily[dateKey] = { date: dateKey, tasks: {}, minutesByArea: {} };
      patches[`daily/${dateKey}/date`] = dateKey;
    }
    const cur = nextDb.daily[dateKey]!;
    const nextRemoved = [...new Set([...(cur.removedTaskIds || []), ...input.removeTaskIds])];
    const nextTodos = [...(cur.customTodos || []), ...input.todos];
    cur.removedTaskIds = nextRemoved;
    cur.customTodos = nextTodos;
    patches[`daily/${dateKey}/removedTaskIds`] = nextRemoved;
    patches[`daily/${dateKey}/customTodos`] = nextTodos;
  }

  return { nextDb, undo, patches };
}

/**
 * Pure reversal of `applySaveLog` using its `UndoToken`.
 */
export function applyUndoLog(
  db: UserDatabase,
  undo: UndoToken,
  nowMs: number = Date.now()
): { nextDb: UserDatabase; patches: Record<string, unknown> } {
  const nextDb: UserDatabase = JSON.parse(JSON.stringify(db)) as UserDatabase;
  const patches: Record<string, unknown> = {};
  const defaultStatus = nextDb.settings.statuses[0] || 'Not Touched';

  if (undo.sessionId && nextDb.sessions[undo.sessionId]) {
    nextDb.sessions[undo.sessionId]!.deletedAt = nowMs;
    patches[`sessions/${undo.sessionId}/deletedAt`] = nowMs;

    if (undo.problemId) {
      const summaries = summarizeProblemSessions(
        nextDb.sessions,
        nextDb.settings.statusSemantics
      );
      const derived = summaries.get(undo.problemId)?.latestStatus || defaultStatus;
      for (const [tid, t] of Object.entries(nextDb.curriculum || {})) {
        for (const [sid, s] of Object.entries(t.subtopics || {})) {
          if (s.problems?.[undo.problemId]) {
            s.problems[undo.problemId]!.latestStatus = derived;
            patches[
              `curriculum/${tid}/subtopics/${sid}/problems/${undo.problemId}/latestStatus`
            ] = derived;
          }
        }
      }
    }
  }

  if (undo.logBucket && undo.logId && nextDb.logs[undo.logBucket]) {
    const bucket = nextDb.logs[undo.logBucket] as Record<string, unknown>;
    delete bucket[undo.logId];
    patches[`logs/${undo.logBucket}/${undo.logId}`] = null;
  }

  if (undo.dailyDate && undo.taskId && nextDb.daily[undo.dailyDate]) {
    const pending: DailyTaskCompletion = {
      taskId: undo.taskId,
      status: 'pending',
    };
    nextDb.daily[undo.dailyDate]!.tasks[undo.taskId] = pending;
    patches[`daily/${undo.dailyDate}/tasks/${undo.taskId}`] = pending;
  }

  if (undo.dailyDate && undo.previousRecording !== undefined && nextDb.daily[undo.dailyDate]) {
    nextDb.daily[undo.dailyDate]!.recording = undo.previousRecording;
    patches[`daily/${undo.dailyDate}/recording`] = undo.previousRecording ?? null;
  }

  return { nextDb, patches };
}
