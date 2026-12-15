import { useGame } from '../game/GameContext';
import { legacyUI } from '../legacy/ui/runtime';
import { TopBar } from './TopBar';
import { SidePanel } from './SidePanel';
import { MainArea } from './MainArea';
import { MapView } from '../map/MapView';
import { EventBoard } from './EventBoard';
import { LawScreen } from './LawScreen';
import { Cabinet } from './Cabinet';
import { EventLayer } from './EventLayer';

export function GameScreen() {
  const { state, ui, actions, refresh } = useGame();
  if (!state) return null;
  const root = legacyUI.Views.game(state, ui, actions) as HTMLElement;
  const board = root.querySelector(':scope > .board');
  const top = Array.from(root.children).filter(node => !node.classList.contains('ornat') && !node.classList.contains('board'));
  const columns = board ? Array.from(board.children) : [];
  if (columns.length !== 3) throw new Error('Game board structure is incomplete');
  const pending = state.currentEvent;
  return <>
    <div className={ui.tab === 'leggi' ? 'app app--laws' : 'app'} inert={!!pending}>
      <TopBar nodes={top} refresh={refresh} />
      <div className="board">
        <SidePanel node={columns[0]} refresh={refresh} />
        <div className="col col--c">
          {ui.tab === 'arengo' && <Cabinet />}
          {ui.tab === 'mappa'
            ? <MapView node={columns[1]} refresh={refresh} />
            : ui.tab === 'leggi'
              ? <LawScreen />
              : <MainArea node={columns[1]} refresh={refresh} />}
        </div>
        <EventBoard node={columns[2]} refresh={refresh} />
      </div>
    </div>
    {pending && <EventLayer key={pending} />}
  </>;
}
