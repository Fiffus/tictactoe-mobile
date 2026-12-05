import { Injectable } from '@angular/core';

export type MatchOutcome = 'win' | 'loss' | 'draw';

export interface MatchRecord {
  id: string;
  adversary: {
    name: string;
  };
  result: MatchOutcome;
  playedAt: number;
}

const STORAGE_KEY = 'tictactoe_match_history_v1';

@Injectable({
  providedIn: 'root',
})
export class GameStatsService {
  getHistory(): MatchRecord[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  recordMatch(result: MatchOutcome, adversaryName = 'Local / Bluetooth'): MatchRecord[] {
    const history = this.getHistory();
    const newEntry: MatchRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      adversary: { name: adversaryName },
      result,
      playedAt: Date.now(),
    };

    const updated = [newEntry, ...history];
    this.save(updated);
    return updated;
  }

  getTotalGames(): number {
    return this.getHistory().length;
  }

  getTotalWins(): number {
    return this.getHistory().filter((m) => m.result === 'win').length;
  }

  getWinRate(): number {
    const total = this.getTotalGames();
    if (total === 0) {
      return 0;
    }
    return Math.round((this.getTotalWins() / total) * 100);
  }

  clearHistory(): void {
    this.save([]);
  }

  private save(history: MatchRecord[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
      // ignoruj chyby storage
    }
  }
}
