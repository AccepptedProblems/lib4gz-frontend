import Phaser from 'phaser';
import { FisherRoom } from '../../../shared/models';
import { bridgeOf } from '../bridge';
import { Status } from '../engine/room';
import { RoomVisit } from '../visit';
import { SCENE } from './keys';

/** The one thing a board offers: try the server again, start a new visit in this tab, or sign in. */
export type BoardAction = 'retry' | 'play-here' | 'sign-in';

export interface BoardWords {
  text: string;
  minor: string | null;
  action: { caption: string; kind: BoardAction } | null;
}

/**
 * What the lobby and the round scene say for a visit that is not in the room: still connecting, or over and why.
 * Every status has words, an unknown one included, so no board fails on a state it did not expect.
 */
export function boardWords(status: Status): BoardWords {
  const say = (text: string, minor: string | null = null, action: BoardWords['action'] = null): BoardWords => ({ text, minor, action });
  switch (status.kind) {
    case 'idle':
    case 'connecting':
      return say('Connecting…');
    case 'waking':
      return say('Waking up…', 'The first game after a quiet spell can take about 20 seconds.');
    case 'signing-in':
      return say('Signing in…');
    case 'choosing':
      // the lobby draws the fish screen itself; a board elsewhere sends the person back to it
      return say('The game asks you to pick a fish.', 'Go back and join again to pick one.');
    case 'reconnecting':
      return say('Reconnecting…', 'Your points are kept. The game goes on while you are away.');
    case 'in-room':
      return say('');
    case 'over':
      break;
    default:
      return say('Connecting…');
  }
  switch (status.why) {
    case 'unreachable':
      return say('The game server did not answer.', 'Check your connection and try again.', { caption: 'Try again', kind: 'retry' });
    case 'other-tab':
      return say('You are playing in another tab.', 'Play here to move the game to this tab. The other tab stops.', { caption: 'Play here', kind: 'play-here' });
    case 'refused':
      return say(status.reason || 'The room did not let you in.');
    case 'room-closed':
      return say('The room was closed.');
    case 'not-understood':
      return say('This page is out of date.', 'Reload the page to play.');
    case 'signed-out':
      return say('You are signed out.', 'Sign in again to play.', { caption: 'Sign in', kind: 'sign-in' });
    case 'left':
      return say('You left the room.');
    case 'ended':
      return say('The game is over.');
    default:
      return say('This visit to the room is over.');
  }
}

/** Does what a board's button offers. Play here starts the lobby again on the same room: a new visit, the old one closed. */
export function runBoardAction(scene: Phaser.Scene, kind: BoardAction, visit: RoomVisit | null, room: FisherRoom | null): void {
  if (kind === 'retry') visit?.live.retry();
  else if (kind === 'sign-in') bridgeOf(scene).intent('signIn');
  else if (room) scene.scene.start(SCENE.lobby, { room });
}
