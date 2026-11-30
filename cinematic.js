/* Fine-pointer parallax: small compositor-friendly translations, no PNG changes. */
(() => {
  const fineMotion = window.matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)');
  const layers = [
    { surface: document.querySelector('#landing'), target: document.querySelector('.floating-stage'), amount: 10 },
    { surface: document.querySelector('#workspaceApp'), target: document.querySelector('.workspace-image'), amount: 8 }
  ].filter(layer => layer.surface && layer.target);

  layers.forEach(layer => {
    let x = 0, y = 0, targetX = 0, targetY = 0, frame = 0;
    const tick = () => {
      frame = 0;
      if (!fineMotion.matches || document.hidden) {
        x = y = targetX = targetY = 0;
        layer.target.style.removeProperty('translate');
        return;
      }
      x += (targetX - x) * 0.11;
      y += (targetY - y) * 0.11;
      layer.target.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
      if (Math.abs(targetX - x) > 0.03 || Math.abs(targetY - y) > 0.03) {
        frame = requestAnimationFrame(tick);
      }
    };
    const schedule = () => { if (!frame && fineMotion.matches) frame = requestAnimationFrame(tick); };
    layer.surface.addEventListener('pointermove', event => {
      if (!fineMotion.matches || event.pointerType === 'touch') return;
      const bounds = layer.surface.getBoundingClientRect();
      const w = Math.max(bounds.width, 1), h = Math.max(window.innerHeight, 1);
      targetX = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / w * 2 - 1)) * layer.amount;
      targetY = Math.max(-1, Math.min(1, event.clientY / h * 2 - 1)) * layer.amount * 0.65;
      schedule();
    }, { passive: true });
    layer.surface.addEventListener('pointerleave', () => { targetX = targetY = 0; schedule(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (frame) cancelAnimationFrame(frame); frame = 0; x = y = targetX = targetY = 0; layer.target.style.removeProperty('translate'); }
    });
    fineMotion.addEventListener('change', () => {
      if (!fineMotion.matches) { if (frame) cancelAnimationFrame(frame); frame = 0; x = y = targetX = targetY = 0; layer.target.style.removeProperty('translate'); }
    });
  });
})();
