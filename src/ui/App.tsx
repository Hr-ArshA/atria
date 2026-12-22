import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { markFirstRun } from '../core/first-run.ts';
import { setLanguage, t } from '../core/i18n.ts';
import { Arrange } from './Arrange.tsx';
import { Background } from './Background.tsx';
import { usePaint, usePlugins, useSettings } from './hooks.ts';
import { SearchBar } from './SearchBar.tsx';
import { SettingsPanel, type Tab } from './settings/SettingsPanel.tsx';
import { SettingsIcon } from './icons.tsx';
import { Welcome } from './Welcome.tsx';

export function App() {
  const [settings, changeSettings] = useSettings();
  // Before anything below renders, so that all of it is in one language.
  if (settings) setLanguage(settings.language);
  const { installed, status, repaint } = usePlugins(settings?.language);
  const [panelOpen, setPanelOpen] = useState<Tab | false>(false);
  const [arranging, setArranging] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const hadPanelOpen = useRef(false);
  usePaint(settings, repaint);
  useTypeToSearch(searchInput);
  const welcome = settings?.welcome === true;
  const closeWelcome = useCallback(
    () => void changeSettings((current) => ({ ...current, welcome: false })),
    [changeSettings],
  );
  useEffect(() => void markFirstRun().catch(console.error), []);
  // Once there is a plugin, the page is no longer new, in this tab or another.
  useEffect(() => {
    if (welcome && installed.length > 0) closeWelcome();
  }, [welcome, installed.length, closeWelcome]);
  useEffect(() => {
    if (!welcome) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeWelcome();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [welcome, closeWelcome]);

  // The native dialog restores focus to the Settings button, which would swallow the next keys.
  // Layout timing puts focus in the search bar before the closed panel can be observed.
  useLayoutEffect(() => {
    if (panelOpen) {
      hadPanelOpen.current = true;
      return;
    }
    if (!hadPanelOpen.current) return;
    hadPanelOpen.current = false;
    searchInput.current?.focus();
  }, [panelOpen]);

  return (
    <>
      {settings && <Background settings={settings.background} />}
      <main class="page">
        <div class="slot slot-top-left" data-slot="top-left" />
        <div class="slot slot-top-right" data-slot="top-right" />
        <div class="slot slot-above" data-slot="above-search" />
        <SearchBar inputRef={searchInput} search={settings?.search ?? null} />
        <div class="slot slot-below" data-slot="below-search" />
        {welcome && !arranging && !panelOpen && (
          <Welcome
            onClose={closeWelcome}
            onChoosePlugins={() => {
              closeWelcome();
              setPanelOpen('plugins');
            }}
          />
        )}
        <div class="slot slot-free" data-slot="free" />
        <div class="slot slot-bottom-left" data-slot="bottom-left" />
        <div class="slot slot-bottom-right" data-slot="bottom-right" />
      </main>
      <button
        type="button"
        class="settings-button"
        data-quiet={settings?.interface.quietSettingsButton}
        aria-label={t('settings')}
        title={t('settings')}
        onClick={() => setPanelOpen('appearance')}
      >
        <SettingsIcon />
      </button>
      {panelOpen && settings && (
        <SettingsPanel
          settings={settings}
          onChange={changeSettings}
          plugins={installed}
          pluginStatus={status}
          onArrange={() => {
            setPanelOpen(false);
            setArranging(true);
          }}
          onClose={() => setPanelOpen(false)}
          tab={panelOpen}
        />
      )}
      {arranging && <Arrange plugins={installed} onClose={() => setArranging(false)} />}
    </>
  );
}

/** Typing anywhere on the page goes to the search bar; "/" only moves the focus there. */
function useTypeToSearch(input: { current: HTMLInputElement | null }): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return;
      if (document.activeElement !== document.body || document.querySelector('dialog[open]'))
        return;
      if (event.key === '/') event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [input]);
}
