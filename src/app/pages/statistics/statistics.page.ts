import { Component, OnInit } from '@angular/core';
import { CommonModule, DatePipe, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonButton, IonCard, IonCardContent, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { MatchService } from '../../services/match.service';
import { inject } from '@angular/core';
import { GameStatsService, MatchRecord } from '../../services/game-stats.service';

@Component({
  selector: 'app-statistics',
  templateUrl: './statistics.page.html',
  styleUrls: ['./statistics.page.scss'],
  imports: [IonContent, IonHeader, IonTitle, IonToolbar, CommonModule, FormsModule, IonCard, IonCardContent, DatePipe, TitleCasePipe],
})
export class StatisticsPage {
  private readonly matchService = inject(MatchService);
  private readonly gameStatsService = inject(GameStatsService);

  get history() {
    const serviceHistory = this.gameStatsService.getHistory();
    const externalHistory = (this.matchService.history?.() ?? []) as MatchRecord[];
    return [...serviceHistory, ...externalHistory]; 
  }

  get totalGames() {
    return this.history.length;
  }

  get totalWins() {
    return this.history.filter((m) => m.result === 'win').length;
  }

  get winRate() {
    if (this.totalGames === 0) {
      return 0;
    }
    return Math.round((this.totalWins / this.totalGames) * 100);
  }
}
