import { useLayoutEffect, useRef, useState } from 'react';
import { useGame } from '../game/GameContext';
import { legacyUI } from '../legacy/ui/runtime';
import { legacyToReact } from '../lib/legacyReact';

type Effect = { text: string; tone: 'up' | 'dn' | '' };
type Choice = { id: string; effects: Effect[] };

/** The sheet is keyed by event so each decision starts at the top of the story. */
export function EventLayer() {
  const { state, actions, refresh } = useGame();
  const paper = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<Choice | null>(null);
  const t = legacyUI.UI.T;

  useLayoutEffect(() => {
    paper.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    if (preview) dialog.current?.showModal();
  }, [preview]);

  function pick(id: string, effects: Effect[]) {
    if (effects.length && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      setPreview({ id, effects });
    } else {
      actions.resolveEvent(id);
    }
  }

  const sheet = legacyUI.Views.eventModal(state, { resolveEvent: pick });
  return <div className="event-overlay">
    <div className="inline-event" ref={paper} tabIndex={-1}>
      {legacyToReact(sheet, refresh)}
    </div>
    {preview && <dialog ref={dialog} className="effect-float event-inspect" aria-label={t('ui.preview')}
      onClose={() => setPreview(null)}>
      <div className="effect-float__heading">
        {t('ui.preview')} · EFFETTI
        <button type="button" aria-label={t('ui.close')} onClick={() => dialog.current?.close()}>×</button>
      </div>
      <div className="event-inspect__list">
        {preview.effects.map((line, i) =>
          <div key={i} className={`effect-float__line ${line.tone}`}>{line.text}</div>)}
      </div>
      <button type="button" className="btn btn--primary" onClick={() => actions.resolveEvent(preview.id)}>
        {t('evboard.choice')}
      </button>
    </dialog>}
  </div>;
}
