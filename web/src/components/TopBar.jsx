import { BrandMark, GitHubMark } from './GitHubMark.jsx';
import { GITHUB_URL } from '../lib/constants.js';
import { cn } from '../lib/format.js';

const TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'jobs', label: 'Jobs board' },
  { id: 'earnings', label: 'Earnings' },
  { id: 'mining', label: 'Mining' },
];

export function TopBar({ route, navigate, demo, onToggleDemo, activeJobs }) {
  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <a className="brand" href="#/dashboard" aria-label="RigShare dashboard">
          <BrandMark />
          <span className="brand-name">RigShare</span>
          <span className="brand-micro">COMMUNITY COMPUTE</span>
        </a>

        <nav className="nav-tabs" aria-label="Main">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={cn('nav-tab', route === tab.id && 'active')}
              aria-current={route === tab.id ? 'page' : undefined}
              onClick={() => navigate(tab.id)}
            >
              {tab.label}
              {tab.id === 'jobs' && activeJobs > 0 && <span className="nav-count">{activeJobs}</span>}
            </button>
          ))}
        </nav>

        <div className="topbar-actions">
          <button
            type="button"
            className={cn('demo-toggle', demo && 'is-on')}
            role="switch"
            aria-checked={demo}
            aria-label="Show demo data"
            title="Show or hide the sample nodes, jobs and credits"
            onClick={onToggleDemo}
          >
            <span className="demo-toggle-text">
              <span className="demo-dot" aria-hidden="true" />
              <span className="demo-long">Demo data</span>
              <span className="demo-short">Demo</span>
            </span>
            <span className="switch" aria-hidden="true"><span className="switch-knob" /></span>
          </button>
          <a className="icon-btn" href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="RigShare on GitHub">
            <GitHubMark size={17} />
          </a>
        </div>
      </div>
    </header>
  );
}
