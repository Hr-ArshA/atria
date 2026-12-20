import { useState } from 'preact/hooks';
import { ENGINE_IDS, ENGINES, isSearchTemplate, type EngineId } from '../../core/engines.ts';
import type { Settings } from '../../core/settings.ts';
import type { ChangeSettings } from '../hooks.ts';
import { Section, Select, Toggle } from './fields.tsx';

const OPTIONS = ENGINE_IDS.map((id) => ({ value: id, label: ENGINES[id].name }));

export function SearchTab(props: { search: Settings['search']; onChange: ChangeSettings }) {
  const { search } = props;
  // "Custom" is only saved once its address works, so the choice is kept here until then.
  const [engine, setEngine] = useState<EngineId>(search.engine);
  const [customUrl, setCustomUrl] = useState(search.customUrl);
  const [showError, setShowError] = useState(false);
  const isValid = isSearchTemplate(customUrl);

  const change = (values: Partial<Settings['search']>) =>
    props.onChange((current) => ({ ...current, search: { ...current.search, ...values } }));

  return (
    <Section title="Search">
      {globalThis.STORE_EDITION ? (
        <p class="hint">Atria searches with your browser’s default search engine.</p>
      ) : (
        <Select
          label="Search engine"
          value={engine}
          options={OPTIONS}
          onChange={(next) => {
            setEngine(next);
            if (next !== 'custom' || isValid) change({ engine: next });
          }}
        />
      )}
      {!globalThis.STORE_EDITION && engine === 'custom' && (
        <label class="field">
          <span>
            Search address
            <small>Put %s where the search text goes.</small>
          </span>
          <input
            type="url"
            value={customUrl}
            placeholder="https://example.com/search?q=%s"
            aria-invalid={showError && !isValid}
            onInput={(event) => {
              const { value } = event.currentTarget;
              setCustomUrl(value);
              if (isSearchTemplate(value)) change({ engine: 'custom', customUrl: value });
            }}
            onBlur={() => setShowError(true)}
          />
          {showError && !isValid && (
            <p class="error" role="alert">
              Enter an address that starts with https:// and contains %s.
            </p>
          )}
        </label>
      )}
      <Toggle
        label="Open in a new tab"
        hint="Ctrl+Enter always opens a new tab."
        checked={search.newTab}
        onChange={(newTab) => change({ newTab })}
      />
    </Section>
  );
}
