import { Globe2, Layers, Pickaxe, Wallet } from 'lucide-react';
import { cn } from '../lib/format.js';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', Icon: Globe2 },
  { id: 'jobs', label: 'Jobs', Icon: Layers },
  { id: 'earnings', label: 'Earnings', Icon: Wallet },
  { id: 'mining', label: 'Mining', Icon: Pickaxe },
];

export function MobileNav({ route, navigate, activeJobs }) {
  return (
    <nav className="mobile-nav" aria-label="Main mobile">
      {TABS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={cn(route === id && 'active')}
          aria-current={route === id ? 'page' : undefined}
          onClick={() => navigate(id)}
        >
          <span className="mobile-nav-icon-wrap">
            <Icon size={19} strokeWidth={1.9} />
            {id === 'jobs' && activeJobs > 0 && <span className="mobile-nav-badge">{activeJobs}</span>}
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}
