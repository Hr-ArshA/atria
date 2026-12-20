import { useState } from 'preact/hooks';
import { saveImage } from '../../core/image.ts';
import { MAX_VEIL, type BackgroundSettings, type Settings } from '../../core/settings.ts';
import type { ChangeSettings } from '../hooks.ts';
import { Choice, Section, Toggle } from './fields.tsx';

const SWATCHES = ['#e8e4ee', '#a9c3d9', '#5b7c99', '#3f6b5f', '#7a3b4a', '#2a2540', '#000000'];
const STOPS = [0, 50, 100];
const NAMES = {
  x: { 0: 'left', 50: 'center', 100: 'right' },
  y: { 0: 'Top', 50: 'Middle', 100: 'Bottom' },
} as Record<'x' | 'y', Record<number, string>>;

interface Props {
  settings: Settings;
  onChange: ChangeSettings;
}

export function AppearanceTab({ settings, onChange }: Props) {
  const { background } = settings;
  // "Image" only takes effect once there is one, so the choice is kept here until then.
  const [kind, setKind] = useState(background.kind);
  const setBackground = (values: Partial<BackgroundSettings>) =>
    onChange((current) => ({ ...current, background: { ...current.background, ...values } }));

  return (
    <>
      <Section title="Theme">
        <Choice
          label="Theme"
          hideLabel
          value={settings.theme}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          onChange={(theme) => onChange((current) => ({ ...current, theme }))}
        />
      </Section>

      <Section title="Background">
        <Choice
          label="Background"
          hideLabel
          value={kind}
          options={[
            { value: 'default', label: 'Open sky' },
            { value: 'color', label: 'Color' },
            { value: 'image', label: 'Image' },
          ]}
          onChange={(next) => {
            setKind(next);
            if (next !== 'image' || background.imageId) setBackground({ kind: next });
          }}
        />
        {kind === 'color' && (
          <ColorField color={background.color} onChange={(color) => setBackground({ color })} />
        )}
        {kind === 'image' && <ImageFields background={background} onChange={setBackground} />}
      </Section>

      <Section title="Page">
        <Toggle
          label="Hide the settings button"
          hint="It appears when you point at the bottom right corner or press Tab."
          checked={settings.interface.quietSettingsButton}
          onChange={(quietSettingsButton) =>
            onChange((current) => ({
              ...current,
              interface: { ...current.interface, quietSettingsButton },
            }))
          }
        />
      </Section>
    </>
  );
}

function ColorField({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  return (
    <div class="swatches" role="group" aria-label="Background color">
      {SWATCHES.map((swatch) => (
        <button
          key={swatch}
          type="button"
          class="swatch"
          style={{ background: swatch }}
          aria-label={swatch}
          aria-pressed={swatch === color}
          onClick={() => onChange(swatch)}
        />
      ))}
      <label class="text-button">
        Custom
        <input
          type="color"
          value={color}
          onInput={(event) => onChange(event.currentTarget.value)}
        />
      </label>
    </div>
  );
}

function ImageFields(props: {
  background: BackgroundSettings;
  onChange: (values: Partial<BackgroundSettings>) => void;
}) {
  const { background, onChange } = props;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const { id, luminance } = await saveImage(file);
      onChange({ kind: 'image', imageId: id, imageLuminance: luminance });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The image could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <label class="button">
        {busy ? 'Saving image' : background.imageId ? 'Replace image' : 'Choose an image'}
        <input
          type="file"
          accept="image/*"
          class="visually-hidden"
          disabled={busy}
          onChange={(event) => {
            void upload(event.currentTarget.files?.[0]);
            event.currentTarget.value = '';
          }}
        />
      </label>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      {background.imageId && (
        <>
          <Choice
            label="Size"
            value={background.fit}
            options={[
              { value: 'cover', label: 'Fill' },
              { value: 'contain', label: 'Fit' },
              { value: 'tile', label: 'Tile' },
            ]}
            onChange={(fit) => onChange({ fit })}
          />
          {background.fit === 'contain' && (
            <ColorField color={background.color} onChange={(color) => onChange({ color })} />
          )}
          <PositionField position={background.position} onChange={onChange} />
          <label class="field field-row">
            <span>
              Overlay
              <small>Softens the image so the page stays readable.</small>
            </span>
            <input
              type="range"
              min="0"
              max={MAX_VEIL}
              step="5"
              value={background.veil}
              onInput={(event) => onChange({ veil: event.currentTarget.valueAsNumber })}
            />
          </label>
        </>
      )}
    </>
  );
}

function PositionField(props: {
  position: BackgroundSettings['position'];
  onChange: (values: Pick<BackgroundSettings, 'position'>) => void;
}) {
  return (
    <fieldset class="field field-row">
      <legend>Focus on</legend>
      <div class="position-grid">
        {STOPS.flatMap((y) =>
          STOPS.map((x) => (
            <input
              key={`${x}-${y}`}
              type="radio"
              name="position"
              aria-label={`${NAMES.y[y]} ${NAMES.x[x]}`}
              checked={props.position.x === x && props.position.y === y}
              onChange={() => props.onChange({ position: { x, y } })}
            />
          )),
        )}
      </div>
    </fieldset>
  );
}
