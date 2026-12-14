import { useRef, useState } from 'react';
import { useGame } from '../game/GameContext';
import { legacyUI } from '../legacy/ui/runtime';
import { legacyToReact } from '../lib/legacyReact';
import { ArtDecoHarpCanvas } from '../ui/harp/ArtDecoHarp';
import { computeHarpStringGeometry } from '../ui/harp/geometry';
import {
  buildActiveLevels,
  buildHarpLaws,
  buildMetrics,
  type FiumeLawLike,
} from '../ui/harp/adapter';
import { harpAudio } from '../ui/harp/harpAudio';
import '../ui/harp/harp.css';

/* The laws tab, rebuilt around the imported Art Deco harp panel: intro, the
   charter frieze, the instrument, then the dossier. The frieze and the dossier
   are still the legacy renderers, handed to React as elements, so their logic
   stays in one place. */
export function LawScreen() {
  const { state, ui, actions, refresh } = useGame();
  const laws: FiumeLawLike[] = legacyUI.Sel.laws(state);
  const charter = legacyUI.Sel.charter(state);
  const focused = laws.filter((law) => law.id === ui.lawFocus)[0] || laws[0];
  const lang: string = legacyUI.I18N.lang;

  const harpLaws = buildHarpLaws(laws, lang);
  const activeLevels = buildActiveLevels(harpLaws, state);
  const geometry = computeHarpStringGeometry(activeLevels, 'CONCERT_ARCH', harpLaws);
  const metrics = buildMetrics(charter);
  const stringNumber = harpLaws.findIndex((law) => law.id === focused.id) + 1;

  const [plucked, setPlucked] = useState<string | null>(null);
  const clearRef = useRef<number | null>(null);
  const [muted, setMuted] = useState<boolean>(() => {
    try { return window.localStorage.getItem('fiume.harp.muted') === '1'; } catch (e) { return false; }
  });
  harpAudio.setMuted(muted);

  function pluck(lawId: string, level?: number) {
    const law = harpLaws.filter((entry) => entry.id === lawId)[0];
    if (!law) return;
    const tier = level || activeLevels[law.id] || 1;
    const levelObj = law.levels.filter((entry) => entry.level === tier)[0] || law.levels[0];
    try {
      harpAudio.pluckString(law.baseFreqHz, levelObj ? levelObj.pitchMultiplier : 1);
    } catch (e) {
      /* Audio is decorative: a blocked or unavailable AudioContext must never
         stop the selection that follows. */
    }
    setPlucked(law.id);
    if (clearRef.current) window.clearTimeout(clearRef.current);
    clearRef.current = window.setTimeout(() => setPlucked(null), 550);
  }

  function toggleMute() {
    const next = !muted;
    harpAudio.setMuted(next);
    setMuted(next);
    try { window.localStorage.setItem('fiume.harp.muted', next ? '1' : '0'); } catch (e) { /* private mode */ }
  }

  const advanced = laws.filter((law) => law.level > 0).length;
  const complete = laws.filter((law) => law.level === law.max).length;

  const frieze = legacyToReact(legacyUI.Views.charterFrieze(charter, actions), refresh, 'frieze');
  const dossier = legacyToReact(
    legacyUI.Views.lawDossier(focused, actions, charter.programmed, stringNumber),
    refresh,
    'dossier',
  );

  return (
    <div className="frame">
      <div className="banner">
        <div className="banner__t">{legacyUI.I18N.t('leg.title')}</div>
        <div className="banner__s">{legacyUI.I18N.t('leg.sub')}</div>
      </div>
      <div className="laws-atlas">
        <div className="laws-atlas__intro">
          <div>
            <div className="laws-atlas__eyebrow">{legacyUI.I18N.t('leg.atlas')}</div>
            <p>{legacyUI.I18N.t('leg.intro')}</p>
          </div>
          <div className="laws-atlas__stats">
            <div><strong>{laws.length}</strong><span>{legacyUI.I18N.t('leg.laws')}</span></div>
            <div><strong>{advanced}</strong><span>{legacyUI.I18N.t('leg.advanced')}</span></div>
            <div><strong>{complete}</strong><span>{legacyUI.I18N.t('leg.complete')}</span></div>
          </div>
        </div>

        {frieze}

        <div className="harp-panel">
          <ArtDecoHarpCanvas
            t={legacyUI.I18N.t}
            laws={harpLaws}
            geometry={geometry}
            activeLevels={activeLevels}
            selectedLawId={focused.id}
            silhouette="CONCERT_ARCH"
            lineWeight={1}
            glowIntensity={1}
            metrics={metrics}
            lastPluckedStringId={plucked}
            muted={muted}
            onToggleMute={toggleMute}
            onSelectLaw={(lawId) => {
              pluck(lawId);
              actions.setLawFocus(lawId);
            }}
            onSelectLawLevel={(lawId, level) => {
              pluck(lawId, level);
              actions.setLawFocus(lawId);
            }}
          />
        </div>

        {dossier}
      </div>
    </div>
  );
}
