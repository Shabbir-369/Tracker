import { useEffect, useMemo, useRef, useState } from 'react';
import { useTracker } from '../data/repository';
import type { LogInput } from '../data/saveLog';
import { parseISTDateToUtcMs, todayIST } from '../engine/dates';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { useToast } from '../ui/Toast';

export type LogSheetKind =
  | 'dsa'
  | 'study'
  | 'development'
  | 'recording'
  | 'core_cs'
  | 'aptitude'
  | 'sql'
  | 'pr'
  | 'mock';

export interface LogSheetPrefill {
  kind?: LogSheetKind;
  date?: string;
  taskId?: string;
  problemId?: string | null;
  slug?: string;
  problemName?: string;
  url?: string;
  topicId?: string;
  subtopicId?: string;
  label?: string;
  title?: string;
  durationMinutes?: number;
  status?: string;
  notes?: string;
  fromTimer?: boolean;
}

interface LogSheetProps {
  open: boolean;
  prefill?: LogSheetPrefill | null;
  onClose: () => void;
}

export function LogSheet({ open, prefill, onClose }: LogSheetProps) {
  const { db, saveLog, clearActiveTimerAfterSave } = useTracker();
  const { showToast } = useToast();

  const statuses = db.settings.statuses;
  const defaultSolvedStatus =
    statuses.find((s) => db.settings.statusSemantics[s] === 'solved') ||
    statuses[0] ||
    'Not Touched';

  const [kind, setKind] = useState<LogSheetKind>('dsa');
  const [date, setDate] = useState(() => todayIST());
  const [problemSearch, setProblemSearch] = useState('');
  const [selectedProblemId, setSelectedProblemId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('25');
  const [status, setStatus] = useState(defaultSolvedStatus);
  const [notes, setNotes] = useState('');
  const [mistakeNote, setMistakeNote] = useState('');
  const [fillerWpm, setFillerWpm] = useState('');
  const [oneFix, setOneFix] = useState('');
  const [subject, setSubject] = useState<'OS' | 'DBMS' | 'CN' | 'OOP'>('OS');
  const [aptAttempted, setAptAttempted] = useState('20');
  const [aptCorrect, setAptCorrect] = useState('17');
  const [prRepo, setPrRepo] = useState('');
  const [prUrl, setPrUrl] = useState('');
  const [prStatus, setPrStatus] = useState<'open' | 'merged'>('merged');
  const [mockKind, setMockKind] = useState<
    'dsa_mock' | 'oa_mock' | 'system_design_mock' | 'hr_mock'
  >('dsa_mock');
  const [mockScore, setMockScore] = useState('75');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const allProblems = useMemo(() => {
    const out: {
      problemId: string;
      name: string;
      topicId: string;
      topicName: string;
      subtopicId: string;
      link?: string;
    }[] = [];
    for (const [tid, t] of Object.entries(db.curriculum || {})) {
      for (const [sid, s] of Object.entries(t.subtopics || {})) {
        for (const [pid, p] of Object.entries(s.problems || {})) {
          out.push({
            problemId: pid,
            name: p.name,
            topicId: tid,
            topicName: t.name,
            subtopicId: sid,
            link: p.link,
          });
        }
      }
    }
    return out;
  }, [db.curriculum]);

  const matchingProblems = useMemo(() => {
    const q = problemSearch.trim().toLowerCase();
    if (!q) return allProblems.slice(0, 12);
    return allProblems
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.topicName.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [allProblems, problemSearch]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSaving(false);
    savingRef.current = false;
    setKind(prefill?.kind || 'dsa');
    setDate(prefill?.date || todayIST());
    setSelectedProblemId(prefill?.problemId || '');
    setProblemSearch('');
    setTitle(prefill?.problemName || prefill?.title || prefill?.label || '');
    setMinutes(String(prefill?.durationMinutes ?? 25));
    setStatus(prefill?.status || defaultSolvedStatus);
    setNotes(prefill?.notes || '');
    setMistakeNote('');
    setFillerWpm('');
    setOneFix('');
    setSubject('OS');
    setAptAttempted('20');
    setAptCorrect('17');
    setPrRepo('');
    setPrUrl('');
    setPrStatus('merged');
    setMockKind('dsa_mock');
    setMockScore('75');
  }, [open, prefill, defaultSolvedStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || savingRef.current) return;
    setError('');

    const mins = Math.max(1, Number(minutes) || 25);
    let input: LogInput;

    if (kind === 'dsa') {
      const chosen = allProblems.find((p) => p.problemId === selectedProblemId);
      const name = chosen?.name || title.trim() || problemSearch.trim();
      if (!name) {
        setError('Enter or select a DSA problem.');
        return;
      }
      const startedAtMs =
        date === todayIST()
          ? Date.now()
          : parseISTDateToUtcMs(date) + 6 * 3600 * 1000;
      input = {
        kind: 'dsa',
        date,
        startedAt: startedAtMs,
        taskId: prefill?.taskId,
        problemId: chosen?.problemId || prefill?.problemId || null,
        slug: prefill?.slug,
        problemName: name,
        url: chosen?.link || prefill?.url,
        topicId: chosen?.topicId || prefill?.topicId,
        subtopicId: chosen?.subtopicId || prefill?.subtopicId,
        status,
        durationSeconds: mins * 60,
        notes,
        mistakeNote,
        mode: prefill?.fromTimer ? 'live' : 'manual',
      };
    } else if (kind === 'study') {
      const firstTopic = Object.keys(db.curriculum)[0] || 'general';
      const firstSub =
        Object.keys(db.curriculum[firstTopic]?.subtopics || {})[0] || 'general';
      const startedAtMs =
        date === todayIST()
          ? Date.now()
          : parseISTDateToUtcMs(date) + 6 * 3600 * 1000;
      input = {
        kind: 'study',
        date,
        startedAt: startedAtMs,
        taskId: prefill?.taskId,
        topicId: prefill?.topicId || firstTopic,
        subtopicId: prefill?.subtopicId || firstSub,
        label: title.trim() || 'General Study',
        durationSeconds: mins * 60,
        notes,
        mode: prefill?.fromTimer ? 'live' : 'manual',
      };
    } else if (kind === 'development') {
      if (!title.trim()) {
        setError('Enter the module or feature you worked on.');
        return;
      }
      input = {
        kind: 'development',
        date,
        taskId: prefill?.taskId,
        module: title.trim(),
        minutes: mins,
        featureShipped: notes.trim(),
      };
    } else if (kind === 'recording') {
      const wpmNum = fillerWpm.trim() ? Number(fillerWpm) : undefined;
      if (wpmNum !== undefined && (Number.isNaN(wpmNum) || wpmNum < 0)) {
        setError('Filler words per minute must be a non-negative number.');
        return;
      }
      input = {
        kind: 'recording',
        date,
        taskId: prefill?.taskId,
        fillerWpm: wpmNum,
        oneFix: oneFix.trim(),
        minutes: mins,
      };
    } else if (kind === 'core_cs') {
      if (!title.trim()) {
        setError('Enter the Core CS topic.');
        return;
      }
      input = {
        kind: 'core_cs',
        date,
        taskId: prefill?.taskId,
        subject,
        topic: title.trim(),
        answeredAloud: true,
        notes,
        minutes: mins,
      };
    } else if (kind === 'aptitude') {
      input = {
        kind: 'aptitude',
        date,
        taskId: prefill?.taskId,
        topic: title.trim() || 'Aptitude set',
        attempted: Number(aptAttempted) || 20,
        correct: Number(aptCorrect) || 0,
        minutes: mins,
      };
    } else if (kind === 'sql') {
      if (!title.trim()) {
        setError('Enter the SQL problem name.');
        return;
      }
      input = {
        kind: 'sql',
        date,
        taskId: prefill?.taskId,
        problemName: title.trim(),
        solvedWithoutHelp:
          db.settings.statusSemantics[status] === 'solved',
        notes,
        minutes: mins,
      };
    } else if (kind === 'pr') {
      if (!prRepo.trim() || !title.trim()) {
        setError('Enter repository and pull request title.');
        return;
      }
      input = {
        kind: 'pr',
        date,
        taskId: prefill?.taskId,
        repo: prRepo.trim(),
        title: title.trim(),
        url: prUrl.trim(),
        status: prStatus,
        minutes: mins,
      };
    } else {
      input = {
        kind: 'mock',
        date,
        taskId: prefill?.taskId,
        mockKind,
        scorePct: Number(mockScore) || 0,
        notes,
        minutes: mins,
      };
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const undo = await saveLog(input);
      if (prefill?.fromTimer) {
        await clearActiveTimerAfterSave();
      }
      showToast('Logged', { tone: 'success', undo });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save log.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={prefill?.fromTimer ? 'Complete session' : 'Log work'}
      subtitle="One place to log DSA, development, recordings, Core CS, aptitude, SQL, PRs, and mocks."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div className="px-3 py-2 text-[13px] text-[var(--status-red)] bg-[var(--status-red-bg)] border border-[var(--status-red)] rounded-[var(--radius)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Category</span>
            <Select
              value={kind}
              onChange={(e) => setKind(e.target.value as LogSheetKind)}
              disabled={!!prefill?.fromTimer}
            >
              <option value="dsa">DSA problem</option>
              <option value="study">General study</option>
              <option value="development">Development</option>
              <option value="recording">Speaking recording</option>
              <option value="core_cs">Core CS</option>
              <option value="aptitude">Aptitude</option>
              <option value="sql">SQL 50</option>
              <option value="pr">Pull request</option>
              <option value="mock">Mock test</option>
            </Select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Date</span>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>

        {kind === 'dsa' && (
          <>
            {!selectedProblemId && !prefill?.problemName && (
              <div className="space-y-1.5">
                <label className="text-[13px] text-[var(--text-muted)] block">
                  Search curriculum or type a problem name
                </label>
                <Input
                  autoFocus
                  placeholder="Search Two Sum, binary search, or type slug..."
                  value={problemSearch}
                  onChange={(e) => {
                    setProblemSearch(e.target.value);
                    setTitle(e.target.value);
                  }}
                />
                {problemSearch.trim() && matchingProblems.length > 0 && (
                  <div className="max-h-36 overflow-y-auto border border-[var(--border)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
                    {matchingProblems.map((p) => (
                      <button
                        key={p.problemId}
                        type="button"
                        onClick={() => {
                          setSelectedProblemId(p.problemId);
                          setTitle(p.name);
                          setProblemSearch('');
                        }}
                        className="w-full text-left px-3 py-1.5 text-[13px] hover:bg-[var(--surface-subtle)] flex justify-between"
                      >
                        <span className="font-medium truncate">{p.name}</span>
                        <span className="text-[var(--text-muted)] ml-2 shrink-0">
                          {p.topicName}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(selectedProblemId || prefill?.problemName) && (
              <div className="flex items-center justify-between px-3 py-2 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius)] text-[13px]">
                <span className="font-medium">{title}</span>
                {!prefill?.fromTimer && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProblemId('');
                      setTitle('');
                    }}
                    className="text-[var(--accent)] hover:underline"
                  >
                    Change
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">Status</span>
                <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">Minutes</span>
                <Input
                  type="number"
                  min={1}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">
                One-line mistake note (hidden until requested on re-solve)
              </span>
              <Input
                placeholder="What tripped you?"
                value={mistakeNote}
                onChange={(e) => setMistakeNote(e.target.value)}
              />
            </label>
          </>
        )}

        {kind === 'recording' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">
                Filler words per minute
              </span>
              <Input
                type="number"
                min={0}
                autoFocus
                placeholder="e.g. 4"
                value={fillerWpm}
                onChange={(e) => setFillerWpm(e.target.value)}
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">Minutes</span>
              <Input
                type="number"
                min={1}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </label>
            <label className="space-y-1 block col-span-2">
              <span className="text-[13px] text-[var(--text-muted)]">One fix for next time</span>
              <Input
                placeholder="Pause 1 second instead of saying 'um'"
                value={oneFix}
                onChange={(e) => setOneFix(e.target.value)}
              />
            </label>
          </div>
        )}

        {kind === 'pr' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">Repository</span>
                <Input
                  autoFocus
                  placeholder="owner/repo"
                  value={prRepo}
                  onChange={(e) => setPrRepo(e.target.value)}
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">PR Status</span>
                <Select
                  value={prStatus}
                  onChange={(e) => setPrStatus(e.target.value as 'open' | 'merged')}
                >
                  <option value="merged">Merged</option>
                  <option value="open">Open</option>
                </Select>
              </label>
            </div>
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">PR Title</span>
              <Input
                placeholder="Fix auth race condition"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">PR URL (optional)</span>
              <Input
                type="url"
                placeholder="https://github.com/..."
                value={prUrl}
                onChange={(e) => setPrUrl(e.target.value)}
              />
            </label>
          </>
        )}

        {['study', 'development', 'core_cs', 'aptitude', 'sql', 'mock'].includes(kind) && (
          <>
            {kind === 'core_cs' && (
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">Subject</span>
                <Select
                  value={subject}
                  onChange={(e) =>
                    setSubject(e.target.value as 'OS' | 'DBMS' | 'CN' | 'OOP')
                  }
                >
                  <option value="OS">OS</option>
                  <option value="DBMS">DBMS</option>
                  <option value="CN">CN</option>
                  <option value="OOP">OOP</option>
                </Select>
              </label>
            )}

            {kind === 'mock' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-[13px] text-[var(--text-muted)]">Mock type</span>
                  <Select
                    value={mockKind}
                    onChange={(e) =>
                      setMockKind(
                        e.target.value as
                          | 'dsa_mock'
                          | 'oa_mock'
                          | 'system_design_mock'
                          | 'hr_mock'
                      )
                    }
                  >
                    <option value="dsa_mock">DSA mock</option>
                    <option value="oa_mock">OA mock</option>
                    <option value="system_design_mock">System design mock</option>
                    <option value="hr_mock">HR mock</option>
                  </Select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-[13px] text-[var(--text-muted)]">Score (%)</span>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={mockScore}
                    onChange={(e) => setMockScore(e.target.value)}
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <label className="space-y-1 block col-span-2">
                <span className="text-[13px] text-[var(--text-muted)]">
                  {kind === 'development'
                    ? 'Module / feature'
                    : kind === 'sql'
                      ? 'SQL problem'
                      : 'Topic / label'}
                </span>
                <Input
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter title..."
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">Minutes</span>
                <Input
                  type="number"
                  min={1}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
            </div>

            {kind === 'sql' && (
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">Status</span>
                <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </label>
            )}

            {kind === 'aptitude' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-[13px] text-[var(--text-muted)]">Attempted</span>
                  <Input
                    type="number"
                    min={0}
                    value={aptAttempted}
                    onChange={(e) => setAptAttempted(e.target.value)}
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[13px] text-[var(--text-muted)]">Correct</span>
                  <Input
                    type="number"
                    min={0}
                    value={aptCorrect}
                    onChange={(e) => setAptCorrect(e.target.value)}
                  />
                </label>
              </div>
            )}
          </>
        )}

        {kind !== 'recording' && kind !== 'pr' && kind !== 'aptitude' && (
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Notes</span>
            <Textarea
              rows={2}
              placeholder="Optional notes or key takeaway..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
