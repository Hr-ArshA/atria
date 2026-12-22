import { useEffect, useState } from 'preact/hooks';
import { listNames, t } from '../core/i18n.ts';
import { localizeManifest } from '../plugins/manifest.ts';
import { requestBrowserPermissions } from '../plugins/permissions.ts';
import { install } from '../plugins/registry.ts';
import { readStarters, type PluginPackage } from '../plugins/sources.ts';
import { CloseIcon } from './icons.tsx';

interface Props {
  onClose: () => void;
  onChoosePlugins: () => void;
}

/** Chromium-based browsers show a footer on new tab pages of extensions; Firefox does not. */
const showsFooter = 'userAgentData' in navigator;

/**
 * Says once what Atria is and where the plugins are. The page stays as it is unless the user picks
 * something: adding any plugin, closing this or pressing Escape ends it for good.
 */
export function Welcome({ onClose, onChoosePlugins }: Props) {
  const [starters, setStarters] = useState<PluginPackage[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void readStarters().then(setStarters, console.error);
  }, []);
  const names = starters.map(({ manifest }) => localizeManifest(manifest).name);

  const addStarters = async () => {
    setAdding(true);
    setError('');
    try {
      for (const pkg of starters) {
        if (await requestBrowserPermissions(pkg.manifest)) await install(pkg, { type: 'bundled' });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setAdding(false);
    }
  };

  return (
    <section class="welcome" aria-labelledby="welcome-title">
      <div class="welcome-head">
        <h2 id="welcome-title">{t('welcome.title')}</h2>
        <button
          type="button"
          class="icon-button"
          aria-label={t('welcome.close')}
          title={t('welcome.close')}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      <p>{t('welcome.text')}</p>
      <p class="hint">
        {t('welcome.keep')}
        {showsFooter && ` ${t('welcome.footer')}`}
      </p>
      <div class="actions">
        {starters.length > 0 && (
          <button
            type="button"
            class="button button-primary"
            disabled={adding}
            onClick={() => void addStarters()}
          >
            {t('welcome.start', { names: listNames(names) })}
          </button>
        )}
        <button type="button" class="button" onClick={onChoosePlugins}>
          {t('welcome.choose')}
        </button>
      </div>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
