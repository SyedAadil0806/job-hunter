import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, Stats, token } from './api';
import { JobDrawer } from './components/JobDrawer';
import { JobsView } from './components/JobsView';
import { Login } from './components/Login';
import { Leads } from './components/Leads';
import { People } from './components/People';
import { RunNow } from './components/RunNow';
import { SkillsToLearn } from './components/SkillsToLearn';
import { Tracker } from './components/Tracker';

type Tab = 'ready' | 'matches' | 'skipped' | 'tracker' | 'learn' | 'people' | 'leads';

const TABS: { id: Tab; label: string }[] = [
  { id: 'ready', label: 'Ready to apply' },
  { id: 'matches', label: 'All matches' },
  { id: 'tracker', label: 'Applied' },
  { id: 'people', label: 'People' },
  { id: 'leads', label: 'Startup leads' },
  { id: 'learn', label: 'Skills to learn' },
  { id: 'skipped', label: 'Skipped' },
];

export function App() {
  // On the homelab the web server adds the token itself (VITE_NO_LOGIN), so there is no login screen.
  const [authed, setAuthed] = useState(import.meta.env.VITE_NO_LOGIN === 'true' || Boolean(token.get()));
  // Links from Telegram can open a tab directly: /?tab=leads
  const [tab, setTab] = useState<Tab>(() => {
    const asked = new URLSearchParams(window.location.search).get('tab');
    return TABS.some((t) => t.id === asked) ? (asked as Tab) : 'ready';
  });
  const [stats, setStats] = useState<Stats | null>(null);
  const [sources, setSources] = useState<Record<string, string>>({});
  // Links from Telegram open one job directly: /?job=<id>
  const [linkedJob, setLinkedJob] = useState(() => new URLSearchParams(window.location.search).get('job'));
  const closeLinkedJob = () => {
    setLinkedJob(null);
    window.history.replaceState(null, '', window.location.pathname);
  };

  const refreshStats = useCallback(() => {
    api
      .stats()
      .then(setStats)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) {
          token.clear();
          setAuthed(false);
        }
      });
  }, []);

  useEffect(() => {
    if (!authed) return;
    refreshStats();
    api.sources().then(setSources).catch(() => undefined);
  }, [authed, refreshStats]);

  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  const count = (t: Tab) =>
    t === 'ready'
      ? stats?.jobs.READY
      : t === 'matches'
        ? (stats?.jobs.SCORED ?? 0) + (stats?.jobs.READY ?? 0)
        : t === 'tracker'
          ? stats?.jobs.APPLIED
          : t === 'skipped'
            ? stats?.jobs.SKIPPED
            : undefined;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>◎</span>
          <span>Job Hunter</span>
        </div>
        {stats?.lastRun && (
          <p className="last-run">
            Last run {new Date(stats.lastRun.startedAt).toLocaleString()} · {stats.lastRun.newJobs} new · {stats.lastRun.scored} scored ·{' '}
            {stats.lastRun.tailored} CVs
            {stats.lastRun.errors.length > 0 && (
              <span className="warn" title={stats.lastRun.errors.join('\n')}>
                {' '}
                · {stats.lastRun.errors.length} warnings
              </span>
            )}
          </p>
        )}
        <RunNow onFinished={refreshStats} />
        <button
          className="btn ghost small"
          onClick={() => {
            token.clear();
            setAuthed(false);
          }}
        >
          Log out
        </button>
      </header>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}>
            {t.label}
            {count(t.id) ? <span className="count">{count(t.id)}</span> : null}
          </button>
        ))}
      </nav>

      <main>
        {tab === 'ready' && <JobsView key="ready" status="READY" sources={sources} onChange={refreshStats} empty="No tailored CVs yet. They appear here after the morning run." />}
        {tab === 'matches' && <JobsView key="matches" sources={sources} onChange={refreshStats} showFilters empty="No scored jobs yet." />}
        {tab === 'skipped' && <JobsView key="skipped" status="SKIPPED" sources={sources} onChange={refreshStats} empty="Nothing skipped." />}
        {tab === 'tracker' && <Tracker sources={sources} onChange={refreshStats} />}
        {tab === 'learn' && <SkillsToLearn onOpenJob={setLinkedJob} />}
        {tab === 'people' && <People onOpenJob={setLinkedJob} />}
        {tab === 'leads' && <Leads />}
      </main>
      {linkedJob && <JobDrawer id={linkedJob} sourceLabel={(s) => sources[s] ?? s} onClose={closeLinkedJob} onChange={refreshStats} />}
    </div>
  );
}
