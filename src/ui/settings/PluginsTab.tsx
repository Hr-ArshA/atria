import { useEffect, useState } from 'preact/hooks';
import { requestDevelopmentAccess } from '../../plugins/permissions.ts';
import type { InstalledPlugin } from '../../plugins/registry.ts';
import type { PluginStatus } from '../../plugins/runtime.ts';
import {
  bundledReader,
  folderReader,
  listBundledIds,
  parseDevelopmentUrl,
  readPackage,
  urlReader,
  type PluginPackage,
  type PluginSource,
} from '../../plugins/sources.ts';
import { Section } from './fields.tsx';
import { PluginIcon, PluginItem } from './PluginItem.tsx';
import { PluginReview } from './PluginReview.tsx';

export interface Candidate {
  pkg: PluginPackage;
  source: PluginSource;
}

interface Props {
  plugins: InstalledPlugin[];
  status: Record<string, PluginStatus>;
}

export function PluginsTab({ plugins, status }: Props) {
  const bundled = useBundledPlugins();
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [error, setError] = useState('');

  const review = async (source: PluginSource, read: () => Promise<PluginPackage>) => {
    setError('');
    try {
      const pkg = await read();
      if (
        source.type !== 'bundled' &&
        bundled.some(({ manifest }) => manifest.id === pkg.manifest.id)
      ) {
        throw new Error(`The id ${pkg.manifest.id} belongs to a plugin that comes with Atria.`);
      }
      setCandidate({ pkg, source });
    } catch (cause) {
      setError(
        cause instanceof TypeError
          ? 'Nothing answered at that address. Check that the plugin server is running.'
          : cause instanceof Error
            ? cause.message
            : String(cause),
      );
    }
  };

  if (candidate) {
    return (
      <PluginReview
        candidate={candidate}
        replaces={plugins.find(({ id }) => id === candidate.pkg.manifest.id)}
        onDone={() => setCandidate(null)}
      />
    );
  }

  const available = bundled.filter(
    ({ manifest }) => !plugins.some((plugin) => plugin.id === manifest.id),
  );

  return (
    <>
      <Section title="Installed">
        {plugins.length ? (
          <ul class="plugin-list">
            {plugins.map((plugin) => (
              <PluginItem
                key={plugin.id}
                plugin={plugin}
                status={status[plugin.id]}
                onReview={(pkg) => setCandidate({ pkg, source: plugin.source })}
              />
            ))}
          </ul>
        ) : (
          <p class="hint">No plugins yet. Add one below to put it on your page.</p>
        )}
      </Section>

      {available.length > 0 && (
        <Section title="Comes with Atria">
          <ul class="plugin-list">
            {available.map((pkg) => (
              <li key={pkg.manifest.id} class="plugin">
                <div class="plugin-summary">
                  <PluginIcon name={pkg.manifest.name} icon={pkg.icon} />
                  <div>
                    <strong>{pkg.manifest.name}</strong>
                    <p>{pkg.manifest.description}</p>
                  </div>
                  <button
                    type="button"
                    class="button"
                    aria-label={`Add ${pkg.manifest.name}`}
                    onClick={() => setCandidate({ pkg, source: { type: 'bundled' } })}
                  >
                    Add
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!globalThis.STORE_EDITION && (
        <Section title="Add your own">
          <FolderPicker
            onPick={(files) => review({ type: 'folder' }, () => readPackage(folderReader(files)))}
          />
          <DevelopmentForm
            onLoad={(url) =>
              review({ type: 'development', url }, () => readPackage(urlReader(url)))
            }
            onError={setError}
          />
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
        </Section>
      )}
    </>
  );
}

function useBundledPlugins(): PluginPackage[] {
  const [packages, setPackages] = useState<PluginPackage[]>([]);
  useEffect(() => {
    listBundledIds()
      .then((ids) => Promise.all(ids.map((id) => readPackage(bundledReader(id)))))
      .then(setPackages, (error: unknown) => console.error(error));
  }, []);
  return packages;
}

function FolderPicker({ onPick }: { onPick: (files: File[]) => void }) {
  return (
    <label class="button">
      Add from a folder
      <input
        type="file"
        // Standard in every browser but missing from Preact's types.
        {...{ webkitdirectory: true }}
        class="visually-hidden"
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = '';
          if (files.length) onPick(files);
        }}
      />
    </label>
  );
}

function DevelopmentForm(props: {
  onLoad: (url: string) => void;
  onError: (text: string) => void;
}) {
  const [address, setAddress] = useState('');
  return (
    <details class="disclosure">
      <summary>Load a plugin you are developing</summary>
      <form
        class="inline-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const url = parseDevelopmentUrl(address);
          if (!url) return props.onError('Enter an address that starts with http://localhost.');
          if (await requestDevelopmentAccess(url)) props.onLoad(url);
          else props.onError('Atria needs access to localhost to load the plugin.');
        }}
      >
        <input
          type="text"
          aria-label="Plugin address"
          placeholder="http://localhost:4321/"
          value={address}
          onInput={(event) => setAddress(event.currentTarget.value)}
        />
        <button type="submit" class="button">
          Load
        </button>
      </form>
      <p class="hint">Atria loads it again every time you open a tab.</p>
    </details>
  );
}
