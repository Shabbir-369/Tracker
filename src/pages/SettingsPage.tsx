import React, { useEffect, useState } from 'react';
import { useTracker } from '../data/Repository';
import { Badge, Button, Card } from '../ui/components/Primitives';

export const SettingsPage: React.FC = () => {
  const {
    account,
    loading,
    saveStatus,
    pendingMutations,
    adapterMode,
    updateProfile,
    setTheme,
    exportBackup
  } = useTracker();

  const [name, setName] = useState('');
  const [passingYear, setPassingYear] = useState('2028');
  const [institution, setInstitution] = useState('');
  const [course, setCourse] = useState('');
  const [offerTarget, setOfferTarget] = useState('');
  const [weekdayMinutes, setWeekdayMinutes] = useState('220');
  const [weekendMinutes, setWeekendMinutes] = useState('495');
  const [internshipMode, setInternshipMode] = useState(false);

  useEffect(() => {
    if (!account) return;
    setName(account.profile.name);
    setPassingYear(String(account.profile.passingYear));
    setInstitution(account.profile.institution);
    setCourse(account.profile.course);
    setOfferTarget(account.profile.offerTarget);
    setWeekdayMinutes(String(account.profile.weekdayMinutes));
    setWeekendMinutes(String(account.profile.weekendMinutes));
    setInternshipMode(account.profile.internshipMode);
  }, [account]);

  if (loading || !account) {
    return (
      <Card>
        <p className="muted-text" style={{ margin: 0 }}>
          Loading account settings...
        </p>
      </Card>
    );
  }

  const commits = Object.values(account.commits).sort((a, b) => b.seq - a.seq);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedYear = Number(passingYear);
    const safeYear =
      Number.isInteger(parsedYear) && parsedYear >= 2020 && parsedYear <= 2035 ? parsedYear : 2028;

    await updateProfile({
      name: name.trim(),
      passingYear: safeYear,
      institution: institution.trim(),
      course: course.trim(),
      offerTarget: offerTarget.trim(),
      weekdayMinutes: Math.max(0, Math.min(1440, Number(weekdayMinutes) || 0)),
      weekendMinutes: Math.max(0, Math.min(1440, Number(weekendMinutes) || 0)),
      internshipMode
    });
  };

  const handleDownloadBackup = async () => {
    const json = await exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tracker-backup-seq-${account.meta.commitCount}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Profile preferences, availability, theme, and local commit history.
          </p>
        </div>
        <Badge tone="neutral">
          {adapterMode === 'local' ? 'Local Adapter Active' : 'Firebase Connected'}
        </Badge>
      </div>

      <div className="grid-2">
        <Card>
          <h2 className="section-title" style={{ marginBottom: 12 }}>
            Profile & Routine Defaults
          </h2>
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <label className="field">
              <span className="field-label">Your name (leave empty to use Google account name later)</span>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter display name"
              />
            </label>

            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Passing year (Roadmap remains Jan–Aug 2027)</span>
                <input
                  className="input tabular"
                  type="number"
                  min={2020}
                  max={2035}
                  value={passingYear}
                  onChange={(e) => setPassingYear(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Target offer (optional, e.g. X LPA)</span>
                <input
                  className="input"
                  value={offerTarget}
                  onChange={(e) => setOfferTarget(e.target.value)}
                  placeholder="Optional custom goal"
                />
              </label>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Institution</span>
                <input
                  className="input"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="e.g. Medicaps University"
                />
              </label>
              <label className="field">
                <span className="field-label">Course</span>
                <input
                  className="input"
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                  placeholder="e.g. B.Tech IT"
                />
              </label>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Weekday capacity (minutes)</span>
                <input
                  className="input tabular"
                  type="number"
                  min={0}
                  max={1440}
                  value={weekdayMinutes}
                  onChange={(e) => setWeekdayMinutes(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Weekend day capacity (minutes)</span>
                <input
                  className="input tabular"
                  type="number"
                  min={0}
                  max={1440}
                  value={weekendMinutes}
                  onChange={(e) => setWeekendMinutes(e.target.value)}
                />
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={internshipMode}
                onChange={(e) => setInternshipMode(e.target.checked)}
              />
              <span>Internship mode (15h/wk: 60m weekday / 300m weekend from Jun–Aug)</span>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 4 }}>
              <Button
                type="submit"
                variant="primary"
                disabled={pendingMutations > 0 || saveStatus === 'saving'}
              >
                {pendingMutations > 0 ? 'Saving...' : 'Save profile'}
              </Button>
              {pendingMutations === 0 && saveStatus === 'saved' && (
                <Badge tone="positive">Saved</Badge>
              )}
              {saveStatus === 'failed' && <Badge tone="danger">Save failed</Badge>}
            </div>
          </form>
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <h2 className="section-title" style={{ marginBottom: 10 }}>
              Appearance & Data Backup
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <Button
                variant={account.profile.theme === 'light' ? 'primary' : 'secondary'}
                onClick={() => void setTheme('light')}
              >
                Light theme
              </Button>
              <Button
                variant={account.profile.theme === 'dark' ? 'primary' : 'secondary'}
                onClick={() => void setTheme('dark')}
              >
                Dark theme
              </Button>
              <Button variant="secondary" onClick={() => void handleDownloadBackup()}>
                Export JSON backup
              </Button>
            </div>
            <div className="muted-text mono" style={{ fontSize: 12 }}>
              schemaVersion: {account.meta.schemaVersion} · commitCount: {account.meta.commitCount}
              <br />
              lastCommitId: {account.meta.lastCommitId}
            </div>
          </Card>

          <Card>
            <h2 className="section-title" style={{ marginBottom: 10 }}>
              Commit History ({commits.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {commits.map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: 10,
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                    fontSize: 13
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong>
                      #{c.seq} · {c.summary}
                    </strong>
                    <Badge tone="neutral">{c.actionType}</Badge>
                  </div>
                  <div className="muted-text mono" style={{ fontSize: 11, marginTop: 4 }}>
                    id: {c.id} · base: {c.baseCommitId}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
};
