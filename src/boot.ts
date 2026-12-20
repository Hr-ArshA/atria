import { applyPaint, cachedPaint, paintFrom } from './core/paint.ts';
import { DEFAULT_SETTINGS } from './core/settings.ts';

applyPaint(cachedPaint() ?? paintFrom(DEFAULT_SETTINGS));
