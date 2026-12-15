import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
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

// A short landscape viewport scrolls the whole sheet, including its toolbar.
function scrollPane(body: HTMLDivElement) {
  return getComputedStyle(body).overflowY === 'visible' ? body.parentElement! : body;
}

function Identity({ person, dossier = false }: { person: Advisor; dossier?: boolean }) {
  const Name = dossier ? 'h3' : 'strong';
  const Container = dossier ? 'div' : 'span';
  const name = L(person);
  return <Container className="roster-profile">
    <Container className="roster-identity">
      <span className={'roster-portrait' + (!person.active && !person.unlocked ? ' is-locked' : '')}>
        {person.portrait
          ? <img src={assetUrl(person.portrait)} alt="" />
          : <span aria-hidden="true">{name.slice(0, 1)}</span>}
        {person.active && <span className="advslot__seat">{Core.roman(person.seat)} {t('adv.assigned')}</span>}
      </span>
      <Name className="roster-name">{I18N.lang === 'zh'
        ? name.split('·').map((part: string, i: number, parts: string[]) =>
            <span key={i}>{part}{i < parts.length - 1 ? '·' : ''}</span>)
        : name}</Name>
    </Container>
    <span className="roster-faction" style={{ color: person.factionColor }}>{faction(person)}</span>
  </Container>;
}

function CallingCard({ person, inspect }: { person: Advisor; inspect: () => void }) {
  const count = person.actions.length;
  return <button type="button" className="roster-card" data-advisor={person.id} onClick={inspect}>
    <span className="roster-card__caption">
      <Identity person={person} />
      <span className="roster-card__bio">{L(person.bio)}</span>
    </span>
    <span className="roster-card__meta">
      {!person.active && <span>{t(person.unlocked ? 'adv.candidate' : 'adv.lockedPerson')}</span>}
      <span>{t(count === 1 ? 'adv.single' : 'adv.options', { n: count })}</span>
    </span>
  </button>;
}

function Dossier({ person, full }: { person: Advisor; full: boolean }) {
  const { actions } = useGame();
  const limits = person.limits;
  return <>
    <div className="roster-file__identity">
      <Identity person={person} dossier />
      <div className="roster-file__summary">
        {(!person.active || !person.external) && <div className="roster-file__tag">
          {!person.active && <span>{t(!person.unlocked ? 'adv.lockedPerson' : full ? 'adv.candidate' : 'adv.eligible')}</span>}
          {!person.external && <span>{t('adv.dissent', { n: person.dissent })}</span>}
        </div>}
        <p className="roster-file__bio">{L(person.bio)}</p>
      </div>
    </div>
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
  const [selection, setSelection] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const bookmark = useRef<{ id: string; top: number } | null>(null);
  const selected = groups[tab].find(a => a.id === selection);
  const full = seated.length >= 3;

  // Reading a file should not lose the player's place in the filtered list.
  useLayoutEffect(() => {
    if (!body.current) return;
    const panel = scrollPane(body.current);
    panel.scrollTop = 0;
    if (selection) {
      back.current?.focus({ preventScroll: true });
    } else if (bookmark.current) {
      const { id, top } = bookmark.current;
      panel.scrollTop = top;
      panel.querySelector<HTMLButtonElement>(`[data-advisor="${id}"]`)?.focus({ preventScroll: true });
      bookmark.current = null;
    }
  }, [tab, selection]);

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (selected) setSelection(null);
      else actions.closeAdvisorDeck();
      return;
    }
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
    <div className={'modal modal--roster' + (selected ? ' is-reading' : '')}
      role="dialog" aria-modal="true" aria-labelledby="roster-title" lang={I18N.lang}>
      <div className="roster-heading">
        <h2 id="roster-title">{t('adv.roster')}</h2>
        <span className="roster-tally">{t('adv.seated', { a: seated.length, b: 3 })}</span>
        <button className="roster-close" aria-label={t('ui.close')} onClick={actions.closeAdvisorDeck}>×</button>
      </div>
      <div className="roster-toolbar">
        {selected
          ? <button className="roster-file__back" ref={back} onClick={() => setSelection(null)}>
              <span aria-hidden="true">←</span> {t('adv.backList')}
            </button>
          : <div className="roster-tabs">
            {(Object.keys(groups) as Array<keyof typeof groups>).map(k =>
              <button key={k} data-filter={k} aria-pressed={tab === k} disabled={!groups[k].length}
                onClick={() => setTab(k)}>{t('adv.' + k)} <b>{groups[k].length}</b></button>)}
          </div>}
        {legacyToReact(Views.advisorClock(state), refresh, 'roster-clock')}
      </div>
      <div className="modal__bd" ref={body}>
        {selected
          ? <article className="roster-file" aria-live="polite"><Dossier person={selected} full={full} /></article>
          : <div className="roster-grid">
              {groups[tab].map(a => <CallingCard key={a.id} person={a} inspect={() => {
                bookmark.current = { id: a.id, top: body.current ? scrollPane(body.current).scrollTop : 0 };
                setSelection(a.id);
              }} />)}
            </div>}
      </div>
    </div>
  </div>;
}
