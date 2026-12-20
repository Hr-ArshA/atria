import { useState } from 'preact/hooks';
import { describePermissions, requestBrowserPermissions } from '../../plugins/permissions.ts';
import { install, type InstalledPlugin } from '../../plugins/registry.ts';
import { PluginIcon } from './PluginItem.tsx';
import type { Candidate } from './PluginsTab.tsx';

interface Props {
  candidate: Candidate;
  replaces: InstalledPlugin | undefined;
  onDone: () => void;
}

/** The only path to installing a plugin: says what it can do before it can do it. */
export function PluginReview({ candidate, replaces, onDone }: Props) {
  const { pkg, source } = candidate;
  const { manifest } = pkg;
  const [error, setError] = useState('');
  const permissions = describePermissions(manifest);

  const add = async () => {
    try {
      if (!(await requestBrowserPermissions(manifest))) {
        setError(`${manifest.name} was not added because the browser permission was declined.`);
        return;
      }
      await install(pkg, source);
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <section class="section review">
      <div class="plugin-summary">
        <PluginIcon name={manifest.name} icon={pkg.icon} />
        <div>
          <h3>{manifest.name}</h3>
          <p>
            Version {manifest.version}
            {manifest.author && ` by ${manifest.author}`}
          </p>
        </div>
      </div>
      {manifest.description && <p>{manifest.description}</p>}
      {permissions.length ? (
        <>
          <p>This plugin will be able to:</p>
          <ul class="permissions">
            {permissions.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </>
      ) : (
        <p>This plugin asks for no special access.</p>
      )}
      {source.type !== 'bundled' && (
        <p class="hint">Atria has not checked this plugin. Add it only if you trust its author.</p>
      )}
      {replaces && (
        <p class="hint">
          It replaces version {replaces.manifest.version} and keeps its settings and data.
        </p>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="actions">
        <button type="button" class="button button-primary" onClick={add}>
          {replaces ? 'Replace plugin' : 'Add plugin'}
        </button>
        <button type="button" class="text-button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </section>
  );
}
