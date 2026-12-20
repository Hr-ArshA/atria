import type { ComponentChildren, CSSProperties } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { KEYS, read } from '../../core/storage.ts';
import type { Placement, SettingField, SettingValues } from '../../plugin-api/types.ts';
import { isValidValue, resolveConfig } from '../../plugins/manifest.ts';
import {
  load,
  setConfigValue,
  setEnabled,
  setPlacement,
  uninstall,
  type InstalledPlugin,
} from '../../plugins/registry.ts';
import { placementOf, type PluginStatus } from '../../plugins/runtime.ts';
import type { PluginPackage } from '../../plugins/sources.ts';
import { Select, Toggle } from './fields.tsx';

const PLACEMENT_OPTIONS: { value: Placement; label: string }[] = [
  { value: 'above-search', label: 'Above search' },
  { value: 'below-search', label: 'Below search' },
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' },
];

export function PluginIcon({ name, icon }: { name: string; icon: string | undefined }) {
  return (
    <span class="plugin-icon" aria-hidden="true">
      {icon ? <img src={icon} alt="" /> : name.charAt(0)}
    </span>
  );
}

interface Props {
  plugin: InstalledPlugin;
  status: PluginStatus | undefined;
  onReview: (pkg: PluginPackage) => void;
  handle: ComponentChildren;
  style: CSSProperties | undefined;
  dragged: boolean;
}

export function PluginItem({ plugin, status, onReview, handle, style, dragged }: Props) {
  const { id, manifest, icon, enabled } = plugin;
  return (
    <li class="plugin" style={style} data-dragged={dragged ? '' : undefined}>
      <div class="plugin-summary">
        {handle}
        <PluginIcon name={manifest.name} icon={icon} />
        <div>
          <strong>{manifest.name}</strong>
          <p>{manifest.description}</p>
        </div>
        <input
          type="checkbox"
          role="switch"
          class="switch"
          aria-label={`Turn on ${manifest.name}`}
          checked={enabled}
          onChange={(event) => void setEnabled(id, event.currentTarget.checked)}
        />
      </div>
      {status?.state === 'failed' && (
        <p class="error">
          {manifest.name} stopped: {status.message}
        </p>
      )}
      {status?.state === 'needs-approval' && (
        <div class="notice">
          <p>This plugin asks for access you have not allowed yet.</p>
          <button
            type="button"
            class="button"
            onClick={() => void load(plugin).then(onReview, console.error)}
          >
            Review
          </button>
        </div>
      )}
      <details class="disclosure">
        <summary aria-label={`Options for ${manifest.name}`}>Options</summary>
        {manifest.widget && (
          <Select
            label="Position"
            value={placementOf(plugin)}
            options={PLACEMENT_OPTIONS}
            onChange={(placement) => void setPlacement(id, placement)}
          />
        )}
        <PluginConfig id={id} fields={manifest.settings} />
        <p class="hint">
          Version {manifest.version}
          {manifest.author && ` by ${manifest.author}`}
          {plugin.source.type === 'development' && `, loaded from ${plugin.source.url}`}
        </p>
        <RemoveButton name={manifest.name} onRemove={() => void uninstall(id)} />
      </details>
    </li>
  );
}

/** Asks once more in place, because removing also deletes what the plugin stored. */
function RemoveButton({ name, onRemove }: { name: string; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" class="text-button" onClick={() => setAsking(true)}>
        Remove {name}
      </button>
    );
  }
  return (
    <div class="actions">
      <button type="button" class="button button-danger" onClick={onRemove}>
        Remove and delete its data
      </button>
      <button type="button" class="text-button" onClick={() => setAsking(false)}>
        Keep
      </button>
    </div>
  );
}

function PluginConfig({ id, fields }: { id: string; fields: SettingField[] }) {
  const [values, setValues] = useState<SettingValues | null>(null);
  useEffect(() => {
    void read(KEYS.pluginConfig(id)).then((stored) => setValues(resolveConfig(fields, stored)));
  }, [id, fields]);
  if (!values) return null;

  return fields.map((field) => {
    const value = values[field.key]!;
    const change = (next: string | number | boolean) => {
      if (!isValidValue(field, next)) return;
      setValues({ ...values, [field.key]: next });
      void setConfigValue(id, field.key, next);
    };
    switch (field.type) {
      case 'boolean':
        return (
          <Toggle
            key={field.key}
            label={field.label}
            hint={field.description}
            checked={value as boolean}
            onChange={change}
          />
        );
      case 'select':
        return (
          <Select
            key={field.key}
            label={field.label}
            value={value as string}
            options={field.options}
            onChange={change}
          />
        );
      case 'number':
      case 'text':
        return (
          <label key={field.key} class="field field-row">
            <span>
              {field.label}
              {field.description && <small>{field.description}</small>}
            </span>
            <input
              {...(field.type === 'number'
                ? { type: 'number' as const, min: field.min, max: field.max }
                : { type: 'text' as const })}
              value={value as string | number}
              onChange={({ currentTarget }) =>
                change(field.type === 'number' ? currentTarget.valueAsNumber : currentTarget.value)
              }
            />
          </label>
        );
    }
  });
}
