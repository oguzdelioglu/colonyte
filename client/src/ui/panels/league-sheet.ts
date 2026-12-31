// The honey league in a window, for screens without room for it beside the start screen.
import type { Session } from '../../game/session.ts';
import { League } from '../league.ts';
import { backButton, sheet } from './sheet.ts';

export function leagueSheet(session: Session, onTap: () => void) {
  let league: League;
  const updateMenu = session.onRanking;
  session.onRanking = (ranking) => {
    updateMenu(ranking);
    league.update(ranking);
  };
  sheet(
    () => {
      league = new League(session.ranking);
      league.onTap = onTap;
      return [league.root, backButton()];
    },
    () => {
      session.onRanking = updateMenu;
    },
  );
}
