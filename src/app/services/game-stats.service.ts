import { Injectable } from '@angular/core';

export interface GameStats {
  gamesPlayed: number;
  xWins: number;
  oWins: number;
  draws: number;
}

const STORAGE_KEY = 'tictactoe_stats_v1';

const DEFAULT_STATS: GameStats = {
  gamesPlayed: 0,
  xWins: 0,
  oWins: 0,
  draws: 0,
};

@Injectable({
  providedIn: 'root',
})
export class GameStatsService {
  getStats(): GameStats {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { ...DEFAULT_STATS };
      }
      return { ...DEFAULT_STATS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_STATS };
    }
  }

  recordWin(winner: 'X' | 'O'): GameStats {
    const stats = this.getStats();
    stats.gamesPlayed += 1;
    if (winner === 'X') {
      stats.xWins += 1;
    } else {
      stats.oWins += 1;
    }
    this.save(stats);
    return stats;
  }

  recordDraw(): GameStats {
    const stats = this.getStats();
    stats.gamesPlayed += 1;
    stats.draws += 1;
    this.save(stats);
    return stats;
  }

  resetStats(): GameStats {
    const fresh = { ...DEFAULT_STATS };
    this.save(fresh);
    return fresh;
  }

  private save(stats: GameStats): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch {
      // ignoruj chyby storage (např. privátní režim)
    }
  }
}