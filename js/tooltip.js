/**
 * tooltip.js
 * Small helper for details-on-demand tooltips.
 *
 * Usage:
 *   Tooltip.show(event, "<strong>Label</strong><br>Value");
 *   Tooltip.move(event);
 *   Tooltip.hide();
 */
const Tooltip = (() => {
  const el = document.getElementById("tooltip");
  const OFFSET = 12; // px from cursor

  function show(event, html) {
    el.innerHTML = html;
    el.hidden = false;
    move(event);
  }

  function move(event) {
    // Keep the tooltip inside the viewport.
    const { innerWidth, innerHeight } = window;
    const rect = el.getBoundingClientRect();
    let x = event.clientX + OFFSET;
    let y = event.clientY + OFFSET;
    if (x + rect.width > innerWidth) x = event.clientX - rect.width - OFFSET;
    if (y + rect.height > innerHeight) y = event.clientY - rect.height - OFFSET;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }

  function hide() {
    el.hidden = true;
  }

  return { show, move, hide };
})();
