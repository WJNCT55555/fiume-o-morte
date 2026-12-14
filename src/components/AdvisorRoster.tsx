import { useRef, useState, type KeyboardEvent } from 'react';
import { useGame } from '../game/GameContext';
import type { LocalizedText } from '../game/content/types';
import { legacyUI } from '../legacy/ui/runtime';
import { legacyToReact } from '../lib/legacyReact';
import { assetUrl } from '../lib/assetUrl';

const { Core, I18N, Sel, Views } = legacyUI;
const { t, L } = I18N;

type Advisor = LocalizedText & {
  id: string;
  bio: LocalizedText;
  portrait: string;
  active: boolean;
  seat: number;
  unlocked: boolean;
  hireReason: LocalizedText | null;
  external: boolean;
  factionZh: string;
  factionIt: string;
  factionColor: string;
  dissent: number;
  limits: Record<'pending' | 'ap' | 'dissent', LocalizedText | null>;
  actions: { id: string; text: LocalizedText; subtitle: LocalizedText; restriction: LocalizedText | null }[];
};

function faction(a: Advisor) {
  return L({ zh: a.factionZh, it: a.factionIt });
}

function status(a: Advisor, full: boolean) {
  if (a.seat) return Core.roman(a.seat) + ' ' + t('adv.assigned');
  if (!a.unlocked) return t('adv.locked');
  return t(full ? 'adv.candidate' : 'adv.eligible');
}

function Dossier({ person, full }: { person: Advisor; full: boolean }) {
  const { actions } = useGame();
  const limits = person.limits;
  return <>
    <div className="roster-file__tag">{status(person, full)}</div>
    <h3>{L(person)}</h3>
    <div className="roster-file__faction">
      <i className="advslot__faction-mark" style={{ background: person.factionColor }} />
      {faction(person)}
      {!person.external && <span>{t('adv.dissent', { n: person.dissent })}</span>}
    </div>
    <p className="roster-file__bio">{L(person.bio)}</p>
    {person.hireReason && <p className="roster-file__warning">{L(person.hireReason)}</p>}
    <div className="roster-file__heading">
      <b>{t(person.active ? 'adv.overview' : 'adv.afterHire')}</b><span>{t('adv.cost')}</span>
    </div>
    {[limits.pending, limits.ap, limits.dissent].map((reason, i) =>
      reason && <p key={i} className="roster-file__warning">{L(reason)}</p>)}
    {person.actions.map((option, index) => <div className="roster-file__option" key={option.id}>
      <b><span>{Core.roman(index + 1)}</span>{L(option.text)}</b>
      <p>{L(option.subtitle)}</p>
      {option.restriction && <p className="roster-file__warning">{L(option.restriction)}</p>}
    </div>)}
    {person.active
      ? <button className="btn btn--primary" onClick={() => actions.openAdvisor(person.id)}>{t('adv.inspect')}</button>
      : person.unlocked && full
        ? <p className="roster-file__warning">{t('adv.noRoom')}</p>
        : <button className="btn btn--primary roster-hire" disabled={!person.unlocked}
            onClick={() => actions.hireAdvisor(person.id)}>{t(person.unlocked ? 'btn.hire' : 'btn.locked')}</button>}
  </>;
}

export function AdvisorRoster() {
  const { state, actions, refresh } = useGame();
  const people: Advisor[] = Sel.advisors(state);
  const seated = people.filter(a => a.active).sort((a, b) => a.seat - b.seat);
  const candidates = people.filter(a => !a.active && a.unlocked);
  const locked = people.filter(a => !a.active && !a.unlocked);
  const groups = { unlocked: [...seated, ...candidates], assigned: seated, candidates, locked };
  const [tab, setTab] = useState<keyof typeof groups>(groups.unlocked.length ? 'unlocked' : 'locked');
  const [selection, setSelection] = useState(candidates[0]?.id);
  const file = useRef<HTMLElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const selected = groups[tab].find(a => a.id === selection) ?? groups[tab][0];
  const full = seated.length >= 3;

  function select(id: string) {
    setSelection(id);
    if (window.matchMedia('(max-width: 700px)').matches) {
      requestAnimationFrame(() => file.current?.scrollIntoView({ block: 'start' }));
    }
  }

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { actions.closeAdvisorDeck(); return; }
    if (event.key !== 'Tab') return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled');
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  return <div className="scrim show roster-scrim" onKeyDown={keys}
    onMouseDown={event => { if (event.target === event.currentTarget) actions.closeAdvisorDeck(); }}>
    <div className="modal modal--roster" role="dialog" aria-modal="true" aria-label={t('adv.roster')} lang={I18N.lang}>
      <div className="modal__hd">
        <h2 className="modal__ttl">{t('adv.roster')}</h2>
        <span>{t('adv.seated', { a: seated.length, b: 3 })}</span>
        <button className="roster-close" onClick={actions.closeAdvisorDeck}>{t('btn.back')}</button>
      </div>
      {legacyToReact(Views.advisorClock(state), refresh, 'roster-clock')}
      <div className="modal__bd">
        <div className="roster-list">
          <div className="roster-tabs" ref={tabs}>
            {(Object.keys(groups) as Array<keyof typeof groups>).map(k =>
              <button key={k} aria-pressed={tab === k} disabled={!groups[k].length}
                onClick={() => setTab(k)}>{t('adv.' + k)} {groups[k].length}</button>)}
          </div>
          <div className="roster-grid">
            {groups[tab].map(a => <button key={a.id} className="roster-card" data-advisor={a.id}
              aria-pressed={selected?.id === a.id} onClick={() => select(a.id)}>
              {a.portrait ? <img src={assetUrl(a.portrait)} alt="" /> : <span>{L(a).slice(0, 1)}</span>}
              <span className={a.active ? 'advslot__seat' : 'roster-card__tag'}>{status(a, full)}</span>
              <span className="roster-card__caption">
                <strong>{L(a)}</strong>
                <small><i className="advslot__faction-mark" style={{ background: a.factionColor }} />
                  {faction(a)} · {t(a.actions.length === 1 ? 'adv.single' : 'adv.count', { n: a.actions.length })}</small>
              </span>
            </button>)}
          </div>
        </div>
        {selected && <aside className="roster-file" ref={file} aria-live="polite">
          <Dossier person={selected} full={full} />
          <button className="roster-file__back" onClick={() => tabs.current?.scrollIntoView({ block: 'start' })}>
            {t('adv.backList')}
          </button>
        </aside>}
      </div>
    </div>
  </div>;
}
