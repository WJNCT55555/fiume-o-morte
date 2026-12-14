import { useGame } from '../game/GameContext';
import { legacyUI } from '../legacy/ui/runtime';

const { I18N, Sel, UI, World } = legacyUI;
const { t, L } = I18N;

type Name = { zh: string; it: string };
type Officer = Name & { portrait: string };
type Ministry = Name & {
  id: string;
  holder: string;
  heldByCommander: boolean;
  owner: string;
  ownerZh: string;
  ownerIt: string;
  color: string;
  mine: boolean;
  power: number;
};

function Office({ role, person }: { role: 'commander' | 'chief'; person: Officer }) {
  return <div className={'office office--' + role}>
    <div className="office__portrait">
      <img src={person.portrait} alt="" />
      <span className="office__plate">{t('cab.' + role)}</span>
    </div>
    <h2 className="office__caption"><strong>{L(person)}</strong></h2>
  </div>;
}

function Minister({ seat }: { seat: Ministry }) {
  const portrait = UI.HOLDER_AVATAR[seat.id];
  const separator = I18N.lang === 'it' ? ' ' : '·';
  const [given, ...surname] = seat.holder.split(separator);
  const party = L({ zh: seat.ownerZh, it: seat.ownerIt });
  const short = World.PARTY_BY_ID[seat.owner]?.short;
  const weight = (seat.power * 100).toFixed(0) + '%';
  return <li className="minister" data-office={seat.id}>
    <div className="minister__portrait">
      {portrait
        ? <img src={portrait} alt="" />
        : <span className="minister__seal" aria-hidden="true" />}
      {seat.heldByCommander && <small>{t('cab.shared')}</small>}
      <h4>{L(seat)}</h4>
    </div>
    <div className="minister__name">
      <span>{given}</span><span className="minister__separator">{separator}</span><strong>{surname.join(separator)}</strong>
    </div>
    <div className="minister__mandate">
      <span className={seat.mine ? 'is-mine' : ''} title={party} aria-label={party}>
        <i style={{ backgroundColor: seat.color }} />
        {short && party.length > 4 ? short : party}
      </span>
      <span title={t('cab.weight') + ' ' + weight}>{t('cab.weight')} <b>{weight}</b></span>
    </div>
  </li>;
}

export function Cabinet() {
  const { state } = useGame();
  if (!state) return null;
  const { commander, chief } = Sel.cabinetLeadership(state);
  const seats: Ministry[] = Sel.rettori(state);
  const allies = state.coalition.members.map((id: string) => L(World.PARTY_BY_ID[id] || id));

  return <section className="regency" lang={I18N.lang} aria-label={t('gab.sub')}>
    <div className="regency__executive">
      <Office role="commander" person={commander} />
      <img className="regency__arms" src={UI.IMG.emblema} alt="" />
      <Office role="chief" person={chief} />
    </div>
    <h3 className="regency__rule" id="cabinet-ministers">{t('cab.ministers')}</h3>
    <ul className="regency__ministers" aria-labelledby="cabinet-ministers">
      {seats.map(seat => <Minister key={seat.id} seat={seat} />)}
    </ul>
    <footer className="regency__coalition">
      <span>{t('cab.coalition')}<strong>{allies.join(' + ')}</strong></span>
      <span>{t('cab.cohesion')} <b>{state.coalition.cohesion.toFixed(0)}</b></span>
    </footer>
  </section>;
}
