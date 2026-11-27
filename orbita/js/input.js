// Управление: тап по экрану, клик мышью или пробел на клавиатуре.
// pointerdown срабатывает сразу при касании — без задержки, как у click.

function setupInput(onTap) {
  window.addEventListener('pointerdown', (e) => {
    // Кнопки обрабатывают нажатия сами
    if (e.target.closest && e.target.closest('button, a')) return;
    e.preventDefault();
    onTap();
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat) onTap();
    }
  });

  // Не даём iOS прокручивать и зумить страницу
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
