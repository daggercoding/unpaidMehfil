/**
 * BottomNav — Persistent mobile-first navigation bar with iOS safe-area padding.
 * Uses CSS theme tokens so it adapts instantly to Dark, Light, and Custom themes.
 */
import { Compass, Library, Settings } from 'lucide-react';
import { NAV_TABS } from '../constants/appConstants.js';

const NAV_ITEMS = [
  { id: NAV_TABS.DISCOVER, label: 'Discover', icon: Compass },
  { id: NAV_TABS.LIBRARY, label: 'Library', icon: Library },
  { id: NAV_TABS.SETTINGS, label: 'Settings', icon: Settings },
];

export default function BottomNav({ activeTab, onChangeTab }) {
  return (
    <nav
      aria-label="Primary navigation"
      className="glass-nav fixed right-0 bottom-0 left-0 z-30 pb-safe"
    >
      <div className="mx-auto flex max-w-xl items-center justify-around px-2 pt-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className="relative flex min-w-[76px] flex-col items-center gap-1 rounded-2xl px-4 py-1.5 transition-all duration-150 active:scale-95"
              style={{
                color: isActive ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl"
                  style={{ background: 'var(--accent-soft)' }}
                />
              )}
              <Icon className="relative h-5 w-5" strokeWidth={isActive ? 2.4 : 1.9} />
              <span className="relative text-[11px] font-medium tracking-wide">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
