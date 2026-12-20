import type { BackgroundSettings } from '../core/settings.ts';
import { useBackgroundImage } from './hooks.ts';

const SIZES = { cover: 'cover', contain: 'contain', tile: 'auto' } as const;

export function Background({ settings }: { settings: BackgroundSettings }) {
  const image = useBackgroundImage(settings);
  const { kind, fit, position, veil } = settings;

  if (kind === 'default') return <OpenSky />;
  return (
    <div class="background" aria-hidden="true">
      {kind === 'image' && image && (
        <div
          class="background-image"
          style={{
            backgroundImage: `url("${image}")`,
            backgroundSize: SIZES[fit],
            backgroundRepeat: fit === 'tile' ? 'repeat' : 'no-repeat',
            backgroundPosition: `${position.x}% ${position.y}%`,
          }}
        />
      )}
      {kind === 'image' && <div class="background-veil" style={{ opacity: veil / 100 }} />}
    </div>
  );
}

/** The view looking up through an atrium: four walls around an opening to the sky. */
function OpenSky() {
  return (
    <div class="background open-sky" aria-hidden="true">
      <div class="wall wall-top" />
      <div class="wall wall-right" />
      <div class="wall wall-bottom" />
      <div class="wall wall-left" />
      <div class="sky" />
    </div>
  );
}
