import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonSegment,
  IonSegmentButton,
  IonLabel,
  IonButton,
} from '@ionic/angular';

type CellValue = 'X' | 'O' | '';

@Component({
  selector: 'app-game',
  templateUrl: './game.page.html',
  styleUrls: ['./game.page.scss'],
  standalone: true,
  imports: [
    CommonModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonButton,
  ],
})
export class GamePage {
  readonly availableSizes = [3, 5, 7];
  boardSize = 3;
  board: CellValue[] = [];
  currentPlayer: 'X' | 'O' = 'X';

  constructor() {
    this.resetBoard();
  }

  onSizeChange(event: CustomEvent): void {
    const nextSize = Number(event.detail.value);
    if (this.availableSizes.includes(nextSize)) {
      this.boardSize = nextSize;
      this.resetBoard();
    }
  }

  makeMove(index: number): void {
    if (this.board[index] !== '') {
      return;
    }

    this.board[index] = this.currentPlayer;
    this.currentPlayer = this.currentPlayer === 'X' ? 'O' : 'X';
  }

  resetBoard(): void {
    this.board = Array(this.boardSize * this.boardSize).fill('');
    this.currentPlayer = 'X';
  }
}