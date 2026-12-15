import { useEffect, useState } from 'react';
import { BottomBar, type BottomBarPopoverTarget } from './components/BottomBar';
import { ClockGreeting } from './components/ClockGreeting';
import { FocusSoundsPopover } from './components/FocusSoundsPopover';
import { LinksBar } from './components/LinksBar';
import { LiquidGlassProvider } from './components/LiquidGlassRegistry';
import { MediaNotch } from './components/MediaNotch';
import { NotesPopover } from './components/NotesPopover';
import { PomodoroPopover } from './components/PomodoroPopover';
import { SettingsPanel } from './components/SettingsPanel';
import { SiteBlockerPopover } from './components/SiteBlockerPopover';
import { TabStashPopover } from './components/TabStashPopover';
import { TasksPopover } from './components/TasksPopover';
import { WallpaperLayer } from './components/WallpaperLayer';
import { WeatherWidget } from './components/WeatherWidget';
import { useAppStore } from './store/useAppStore';

type ActivePopover = 'none' | 'links' | 'weather' | 'media' | BottomBarPopoverTarget;

export function App() {
  const hydrated = useAppStore((s) => s.hydrated);
  const hydrate = useAppStore((s) => s.hydrate);
  const showLinksBar = useAppStore((s) => s.settings.showLinksBar);
  const showWeather = useAppStore((s) => s.settings.showWeather);
  const focusMode = useAppStore((s) => s.settings.focusMode);
  const reducedTransparency = useAppStore((s) => s.settings.reducedTransparency);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const [activePopover, setActivePopover] = useState<ActivePopover>('none');

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Close distractor popovers automatically when entering Focus Mode
  useEffect(() => {
    if (
      focusMode &&
      (activePopover === 'links' ||
        activePopover === 'weather' ||
        activePopover === 'tasks' ||
        activePopover === 'notes' ||
        activePopover === 'stash')
    ) {
      setActivePopover('none');
    }
  }, [focusMode, activePopover]);

  const togglePopover = (target: Exclude<ActivePopover, 'none'>) => {
    setActivePopover((prev) => (prev === target ? 'none' : target));
  };

  const handleToggleFocusMode = () => {
    void updateSettings({ focusMode: !focusMode });
  };

  // Hold rendering until persisted state hydrates (~5-15ms) so Frame-0 #boot-lqip stays seamless
  // and default starter links/city/greeting/wallpaper never flash on F5 or new tab open.
  if (!hydrated) {
    return null;
  }

  return (
    <LiquidGlassProvider reducedTransparency={reducedTransparency}>
      <WallpaperLayer />

      {/* Top-center floating Liquid Glass Now Playing capsule (independent fixed layer) */}
      <MediaNotch
        isOpen={activePopover === 'media'}
        onOpen={() => setActivePopover('media')}
        onToggle={() => togglePopover('media')}
        onClose={() => setActivePopover('none')}
      />

      {/* Independent Hero Clock / Pomodoro + Top Task Layer: fixed & pointer-events-none so nothing shifts it */}
      <main
        className={`pointer-events-none fixed inset-0 z-10 grid place-items-center transition-opacity duration-200 ${
          activePopover !== 'none' && activePopover !== 'media'
            ? 'opacity-[0.22] xl:opacity-100'
            : 'opacity-100'
        }`}
      >
        <ClockGreeting />
      </main>

      {/* Top Chrome Layer: Links (left) & Weather trigger (right) — hidden in Focus Mode */}
      {!focusMode && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-4 px-4 pt-3.5">
          <div className="min-w-0 flex-1">
            {showLinksBar && (
              <LinksBar
                isOpen={activePopover === 'links'}
                onToggle={() => togglePopover('links')}
                onClose={() => setActivePopover('none')}
              />
            )}
          </div>
          <div className="pointer-events-auto shrink-0">
            {showWeather && (
              <WeatherWidget
                isOpen={activePopover === 'weather'}
                onToggle={() => togglePopover('weather')}
                onClose={() => setActivePopover('none')}
              />
            )}
          </div>
        </header>
      )}

      {/* Bottom Chrome Layer: Settings + Location (left), Quote (center), Focus/Pomodoro/Notes/Tasks (right) */}
      <BottomBar
        activePopover={activePopover}
        onTogglePopover={(target) => togglePopover(target)}
        onToggleFocusMode={handleToggleFocusMode}
      />

      {/* All Liquid Glass Popovers portaled as fixed onto document.body (zero layout impact) */}
      <SettingsPanel
        isOpen={activePopover === 'settings'}
        onClose={() => setActivePopover('none')}
      />
      <TasksPopover
        isOpen={activePopover === 'tasks'}
        onClose={() => setActivePopover('none')}
      />
      <NotesPopover
        isOpen={activePopover === 'notes'}
        onClose={() => setActivePopover('none')}
      />
      <PomodoroPopover
        isOpen={activePopover === 'pomodoro'}
        onClose={() => setActivePopover('none')}
      />
      <FocusSoundsPopover
        isOpen={activePopover === 'sounds'}
        onClose={() => setActivePopover('none')}
      />
      <SiteBlockerPopover
        isOpen={activePopover === 'blocker'}
        onClose={() => setActivePopover('none')}
      />
      <TabStashPopover
        isOpen={activePopover === 'stash'}
        onClose={() => setActivePopover('none')}
      />
    </LiquidGlassProvider>
  );
}
