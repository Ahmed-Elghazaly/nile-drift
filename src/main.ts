import { App } from './app/App.ts';
import './styles.css';

const base = new URL('./data/', document.baseURI);
const app = new App(base);
app.start().catch((err: unknown) => {
  const el = document.getElementById('loading-text');
  if (el) el.textContent = `The map could not start: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});
