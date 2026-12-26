// Optional, short touch feedback; unsupported devices keep the visual effect.
if (['127.0.0.1','localhost'].includes(location.hostname)) {
  document.addEventListener('click', event => {
    if (event.pointerType !== 'touch' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const button = event.target.closest?.('button.fp-cta,button.province-card,button.hero-cta,button.fullmap-goto-btn,button[data-research-mode],button[data-hs-im-mode],button[data-pv-tab]');
    if (button && !button.disabled && button.getAttribute('aria-disabled') !== 'true') navigator.vibrate?.(10);
  });
}
