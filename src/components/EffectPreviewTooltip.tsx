import { useEffect } from 'react';
import { legacyUI } from '../legacy/ui/runtime';

/** One pointer-led preview for both inline events and card decisions. The
 * source .opt__p remains in each option for touch layouts and live effect text. */
export function EffectPreviewTooltip() {
  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const float = document.createElement('div');
    float.className = 'effect-float';
    float.setAttribute('role', 'tooltip');
    float.style.display = 'none';
    document.body.appendChild(float);

    const gap = 4;
    let active: HTMLElement | null = null;

    function hide() {
      active?.removeEventListener('wheel', scrollPreview);
      active = null;
      float.style.display = 'none';
    }

    function dismissOutside(event: Event) {
      if (event.target instanceof Node && float.contains(event.target)) return;
      hide();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') hide();
    }

    // Keep the wheel on the choice working even before the pointer enters
    // the preview. At either end, don't pass the next tick to the event sheet.
    function scrollPreview(event: WheelEvent) {
      if (event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? float.clientHeight
        : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 18 : 1;
      float.scrollTop += event.deltaY * unit;
    }

    function fill(option: HTMLElement) {
      const source = option.querySelector<HTMLElement>('.opt__p');
      if (!source) return false;
      float.replaceChildren();
      const heading = document.createElement('div');
      heading.className = 'effect-float__heading';
      heading.textContent = legacyUI.UI.T('ui.preview') + ' · EFFETTI';
      float.appendChild(heading);
      source.querySelectorAll<HTMLElement>('.opt__pv').forEach(item => {
        const line = document.createElement('div');
        line.className = 'effect-float__line' +
          (item.classList.contains('up') ? ' up' : item.classList.contains('dn') ? ' dn' : '');
        line.textContent = item.textContent;
        float.appendChild(line);
      });
      return float.children.length > 1;
    }

    function move(event: PointerEvent) {
      if (!finePointer.matches) { hide(); return; }
      if (active?.isConnected && float.classList.contains('is-scrollable')) {
        // Bridge the gap so a slow move onto the scrollbar keeps its owner.
        const box = float.getBoundingClientRect();
        if (event.buttons || (event.clientX >= box.left && event.clientX < box.right &&
            event.clientY >= box.top - gap && event.clientY < box.bottom + gap)) return;
      }
      const underPointer = document.elementFromPoint(event.clientX, event.clientY);
      const option = underPointer?.closest<HTMLElement>('button.opt');
      if (!option) { hide(); return; }

      const rect = option.getBoundingClientRect();
      const width = Math.min(330, rect.width, window.innerWidth - 16);
      const minLeft = Math.max(8, rect.left);
      const maxLeft = Math.max(minLeft, Math.min(window.innerWidth - width - 8, rect.right - width));
      const left = Math.min(maxLeft, Math.max(minLeft, event.clientX - 24));
      float.style.left = left + 'px';
      if (option === active) return;

      hide();
      if (!fill(option)) return;
      active = option;
      const below = window.innerHeight - rect.bottom - gap - 8;
      const above = rect.top - gap - 8;
      const flip = below < 72 && above > below;
      float.style.width = width + 'px';
      float.style.maxHeight = (flip ? above : below) + 'px';
      float.style.display = 'flex';
      float.style.top = (flip ? rect.top - gap - float.offsetHeight : rect.bottom + gap) + 'px';
      float.scrollTop = 0;
      const scrollable = float.scrollHeight > float.clientHeight;
      float.classList.toggle('is-scrollable', scrollable);
      if (scrollable) option.addEventListener('wheel', scrollPreview, { passive: false });
    }

    document.addEventListener('pointermove', move, true);
    document.addEventListener('scroll', dismissOutside, true);
    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', hide);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('scroll', dismissOutside, true);
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', hide);
      window.removeEventListener('resize', hide);
      hide();
      float.remove();
    };
  }, []);
  return null;
}
