import { CommonModule, DatePipe, TitleCasePipe } from '@angular/common';
import { Component, type OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonModal,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { type MatchBoardSnapshot } from '../../models/match';
import { GameStatsService, type MatchRecord } from '../../services/game-stats.service';
import { MatchService } from '../../services/match.service';

export type MatchHistoryEntry = MatchRecord & {
  snapshot?: MatchBoardSnapshot;
};

@Component({
  selector: 'app-statistics',
  templateUrl: './statistics.page.html',
  styleUrls: ['./statistics.page.scss'],
  standalone: true,
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonModal,
    IonTitle,
    IonToolbar,
    CommonModule,
    FormsModule,
    IonCard,
    IonCardContent,
    DatePipe,
    TitleCasePipe,
  ],
})
export class StatisticsPage implements OnInit {
  private readonly matchService = inject(MatchService);
  private readonly gameStatsService = inject(GameStatsService);

  readonly selectedMatch = signal<MatchHistoryEntry | null>(null);

  async ngOnInit(): Promise<void> {
    await this.matchService.initialize();
  }

  async ionViewWillEnter(): Promise<void> {
    await this.matchService.initialize();
  }

  get history(): MatchHistoryEntry[] {
    const serviceHistory = this.gameStatsService.getHistory();
    const externalHistory = (this.matchService.history?.() ?? []) as MatchHistoryEntry[];
    return [...serviceHistory, ...externalHistory];
  }

  get totalGames(): number {
    return this.history.length;
  }

  get totalWins(): number {
    return this.history.filter((m) => m.result === 'win').length;
  }

  get winRate(): number {
    if (this.totalGames === 0) {
      return 0;
    }
    return Math.round((this.totalWins / this.totalGames) * 100);
  }

  openMatch(match: MatchHistoryEntry): void {
    this.selectedMatch.set(match);
  }

  closeMatch(): void {
    this.selectedMatch.set(null);
  }
}
