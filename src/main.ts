import './style.css';
import './cards.css';
import { createCardsScreen } from './ui/cards';
import { el, setStatus } from './ui/dom';
import { createSingScreen } from './ui/sing';

type SectionName = 'sing' | 'cards';

function init(): void {
  const sing = createSingScreen();
  const cards = createCardsScreen();
  const singSection = el('sing');
  const cardsSection = el('cards');

  function showSection(name: SectionName): void {
    const target = name;
    if (target !== 'sing') sing.leave();
    if (target !== 'cards') cards.leave();
    singSection.hidden = target !== 'sing';
    cardsSection.hidden = target !== 'cards';
    document.body.dataset.section = target;
    document.querySelectorAll<HTMLButtonElement>('.bottom-nav button').forEach((button) => {
      const on = button.dataset.nav === target;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    });
    if (target === 'cards') cards.enter();
    if (target === 'sing') sing.enter();
  }

  el('singTab').addEventListener('click', () => showSection('sing'));
  el('cardsTab').addEventListener('click', () => showSection('cards'));

  showSection('sing');
  sing.loadChant().catch((e: unknown) => {
    setStatus(e instanceof Error ? e.message : String(e), 'bad');
  });

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((e: unknown) => {
        console.warn('SW registration failed:', e);
      });
    });
  }
  if (!window.isSecureContext) {
    const warning = document.getElementById('warning');
    if (warning) {
      warning.textContent += ' Микрофон недоступен: нужен HTTPS.';
      warning.style.display = 'block';
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
