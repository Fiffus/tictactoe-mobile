import { type UserData } from './user';

export type MatchResult = 'win' | 'loss' | 'draw';

export interface MatchBoardSnapshot {
  boardSize: number;
  board: ('X' | 'O' | '')[];
  winningCells: number[];
  winLine: { x1: number; y1: number; x2: number; y2: number } | null;
  localPlayer: 'X' | 'O';
}

export interface MatchData {
  id: string;
  local: UserData;
  adversary: UserData;
  result: MatchResult;
  playedAt: number;
  snapshot?: MatchBoardSnapshot;
}
