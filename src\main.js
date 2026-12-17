import { Game } from './game/game.js';
import { UI } from './ui/ui.js';

const loading = document.querySelector('#loading');

try {
  const ui = new UI();
  const game = new Game(document.querySelector('#game-canvas'), ui);
  ui.setGame(game);
  window.breakwater = { game, ui };
  window.setTimeout(() => loading.classList.add('done'), 650);
  window.setTimeout(() => loading.remove(), 1100);
} catch (error) {
  console.error('BREAKWATER initialization failed:', error);
  loading.innerHTML = `<div class="load-error"><strong>НЕ УДАЛОСЬ ЗАПУСТИТЬ ИГРУ</strong><span></span><small>Откройте проект через <code>node server.mjs</code> при подключении к интернету.</small></div>`;
  loading.querySelector('.load-error span').textContent = error?.message || 'WebGL не поддерживается этим браузером.';
}


