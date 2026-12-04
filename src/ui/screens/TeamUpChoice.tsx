import { Icon } from './InfoScreens';
import { LiveCount, peopleNow } from '../LiveCount';

/**
 * Team Up, first choice: play the teams on one device (pass and play), or create a Team Up room
 * that the players join from their own devices.
 */
export function TeamUpChoice({
  live,
  onBack,
  onPassAndPlay,
  onOnline,
}: {
  /** Team Up players right now (pass and play plus online). Null when unavailable. */
  live: number | null;
  onBack: () => void;
  onPassAndPlay: () => void;
  onOnline: () => void;
}) {
  return (
    <main className="screen">
      <button type="button" className="online-back" onClick={onBack} aria-label="Back">
        ‹ Back
      </button>
      <h1>Team Up</h1>
      <p className="muted">Players share a team. Choose how the teams play.</p>
      <LiveCount count={live} text={peopleNow('playing Team Up')} />
      <div className="home-choices team-choices">
        <button type="button" className="choice" onClick={onPassAndPlay}>
          <span className="choice-icon">{Icon.team}</span>
          <span className="choice-label">Pass and play</span>
          <span className="choice-note">One device, teams take turns</span>
        </button>
        <button type="button" className="choice" onClick={onOnline}>
          <span className="choice-icon">{Icon.online}</span>
          <span className="choice-label">Play online</span>
          <span className="choice-note">Create a team room</span>
        </button>
      </div>
    </main>
  );
}
