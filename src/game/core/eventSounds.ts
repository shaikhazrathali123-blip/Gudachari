import { useCase } from '../missions/caseStore';
import { fetchSounds, found, mistake, objective, paper, solved, tap } from './sound';
import { useGame } from './store';

const PAPERS = new Set(['board', 'map']);

/** Plays a sound for each thing that happens in a case, and for each button. Returns a function that stops. */
export function startEventSounds(): () => void {
  fetchSounds();
  const stopCase = useCase.subscribe((now, before) => {
    const [a, b] = [now.state, before.state];
    // Loading a save is not finding everything again.
    if (a === b || now.round !== before.round || !now.content) return;
    if (a.deductions.length > b.deductions.length) solved();
    else if (a.wrongLinks > b.wrongLinks || (a.faceoff && b.faceoff && a.faceoff.wrong > b.faceoff.wrong)) mistake();
    else if (a.clues.length > b.clues.length) found();
    else if (a.details.length > b.details.length) solved();
    else if (a.objective > b.objective) objective();
  });
  const stopGame = useGame.subscribe((now, before) => {
    if (now.panel !== before.panel && now.panel && PAPERS.has(now.panel)) paper();
  });
  const onClick = (e: MouseEvent) => {
    if ((e.target as Element | null)?.closest?.('button, a')) tap();
  };
  document.addEventListener('click', onClick, { capture: true });
  return () => {
    stopCase();
    stopGame();
    document.removeEventListener('click', onClick, { capture: true });
  };
}
