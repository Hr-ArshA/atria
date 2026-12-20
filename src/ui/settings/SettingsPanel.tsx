import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Settings } from '../../core/settings.ts';
import type { InstalledPlugin } from '../../plugins/registry.ts';
import type { PluginStatus } from '../../plugins/runtime.ts';
import type { ChangeSettings } from '../hooks.ts';
import { CloseIcon } from '../icons.tsx';
import { AppearanceTab } from './AppearanceTab.tsx';
import { BackupTab } from './BackupTab.tsx';
import { PluginsTab } from './PluginsTab.tsx';
import { SearchTab } from './SearchTab.tsx';

const TABS = ['Appearance', 'Search', 'Plugins', 'Backup'] as const;

interface Props {
  settings: Settings;
  onChange: ChangeSettings;
  plugins: InstalledPlugin[];
  pluginStatus: Record<string, PluginStatus>;
  onClose: () => void;
}

/** A modal dialog without a backdrop, so every change is visible on the page behind it. */
export function SettingsPanel({ settings, onChange, plugins, pluginStatus, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Appearance');
  useLayoutEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      class="panel"
      aria-label="Settings"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current?.close();
      }}
    >
      <div class="panel-body">
        <header class="panel-header">
          <nav class="tabs" aria-label="Settings sections">
            {TABS.map((name) => (
              <button
                key={name}
                type="button"
                aria-current={name === tab ? 'page' : undefined}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          <button
            type="button"
            class="icon-button"
            aria-label="Close settings"
            onClick={() => dialog.current?.close()}
          >
            <CloseIcon />
          </button>
        </header>
        {tab === 'Appearance' && <AppearanceTab settings={settings} onChange={onChange} />}
        {tab === 'Search' && <SearchTab search={settings.search} onChange={onChange} />}
        {tab === 'Plugins' && <PluginsTab plugins={plugins} status={pluginStatus} />}
        {tab === 'Backup' && <BackupTab />}
      </div>
    </dialog>
  );
}
