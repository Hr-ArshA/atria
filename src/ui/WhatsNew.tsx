import { t } from '../core/i18n.ts';
import { newsKey, RELEASES } from '../core/news.ts';

interface Props {
  version: string;
  onClose: () => void;
}

/**
 * What a new version brings, once, beside the settings button where most of it is found. It takes
 * no focus and covers nothing that matters; Got it or Escape ends it for good, in every tab.
 */
export function WhatsNew({ version, onClose }: Props) {
  const items = t(newsKey(version)).split('\n').filter(Boolean);
  // 0.4 rather than 0.4.0, as people speak of a release.
  const shown = version.replace(/\.0$/, '');
  return (
    <aside class="whats-new" aria-labelledby="whats-new-title">
      <h2 id="whats-new-title">{t('news.title', { version: shown })}</h2>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <div class="actions">
        <button type="button" class="button button-primary" onClick={onClose}>
          {t('news.done')}
        </button>
        <a class="text-button" href={`${RELEASES}${version}`} target="_blank" rel="noreferrer">
          {t('news.all')}
        </a>
      </div>
    </aside>
  );
}
