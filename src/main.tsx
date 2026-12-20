import { render } from 'preact';
import { cachedLanguage, setLanguage } from './core/i18n.ts';
import { App } from './ui/App.tsx';

setLanguage(cachedLanguage());
render(<App />, document.body);
