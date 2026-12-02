import { Component, inject } from '@angular/core';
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
import { GameStatsService } from '../services/game-stats.service';

type CellValue = 'X' | 'O' | '';
type Player = 'X' | 'O';

export interface WinLineStyle {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface WinResult {
  cells: number[];
}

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
  private readonly statsService = inject(GameStatsService);

  readonly availableSizes = [3, 5, 7];
  boardSize = 3;
  board: CellValue[] = [];
  currentPlayer: Player = 'X';
  winner: Player | null = null;
  isDraw = false;
  winningCells: number[] = [];
  winLine: WinLineStyle | null = null;
  private resultRecorded = false;

  constructor() {
    this.resetBoard();
  }

  get winLength(): number {
    if (this.boardSize === 3) {
      return 3;
    }
    if (this.boardSize === 5) {
      return 4;
    }
    return 5;
  }

  onSizeChange(event: CustomEvent): void {
    const nextSize = Number(event.detail.value);
    if (this.availableSizes.includes(nextSize)) {
      this.boardSize = nextSize;
      this.resetBoard();
    }
  }

  makeMove(index: number): void {
    if (this.winner || this.isDraw || this.board[index] !== '') {
      return;
    }

    this.board[index] = this.currentPlayer;

    const win = this.findWinningLine(index, this.currentPlayer);
    if (win) {
      this.winner = this.currentPlayer;
      this.winningCells = win.cells;
      this.winLine = this.buildWinLine(win.cells);
      this.recordGameResult('win', this.currentPlayer);
      return;
    }

    if (this.board.every((cell) => cell !== '')) {
      this.isDraw = true;
      this.recordGameResult('draw');
      return;
    }

    this.currentPlayer = this.currentPlayer === 'X' ? 'O' : 'X';
  }

  resetBoard(): void {
    this.board = Array(this.boardSize * this.boardSize).fill('');
    this.currentPlayer = 'X';
    this.winner = null;
    this.isDraw = false;
    this.winningCells = [];
    this.winLine = null;
    this.resultRecorded = false;
  }

  private recordGameResult(type: 'win' | 'draw', winner?: Player): void {
    if (this.resultRecorded) {
      return;
    }
    this.resultRecorded = true;

    if (type === 'win' && winner) {
      this.statsService.recordWin(winner);
    } else {
      this.statsService.recordDraw();
    }
  }

  private findWinningLine(lastIndex: number, player: Player): WinResult | null {
    const startRow = Math.floor(lastIndex / this.boardSize);
    const startCol = lastIndex % this.boardSize;
    const needed = this.winLength;

    const directions: { dr: number; dc: number }[] = [
      { dr: 0, dc: 1 },  // vodorovně
      { dr: 1, dc: 0 },  // svisle
      { dr: 1, dc: 1 },  // diagonála \
      { dr: 1, dc: -1 }, // diagonála /
    ];

    for (const { dr, dc } of directions) {
      const forward = this.collectInDirection(startRow, startCol, dr, dc, player);
      const backward = this.collectInDirection(startRow, startCol, -dr, -dc, player);
      const line = [...backward.reverse(), lastIndex, ...forward];

      if (line.length >= needed) {
        return { cells: line };
      }
    }

    return null;
  }

  private collectInDirection(
    startRow: number,
    startCol: number,
    dr: number,
    dc: number,
    player: Player
  ): number[] {
    let r = startRow + dr;
    let c = startCol + dc;
    const matched: number[] = [];

    while (r >= 0 && r < this.boardSize && c >= 0 && c < this.boardSize) {
      const idx = r * this.boardSize + c;
      if (this.board[idx] !== player) {
        break;
      }
      matched.push(idx);
      r += dr;
      c += dc;
    }

    return matched;
  }

  private buildWinLine(cells: number[]): WinLineStyle | null {
    if (cells.length < 2) {
      return null;
    }

    const first = cells[0];
    const last = cells[cells.length - 1];

    const centerPercent = (index: number) => {
      const row = Math.floor(index / this.boardSize);
      const col = index % this.boardSize;
      return {
        x: ((col + 0.5) / this.boardSize) * 100,
        y: ((row + 0.5) / this.boardSize) * 100,
      };
    };

    const p1 = centerPercent(first);
    const p2 = centerPercent(last);

    return {
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
    };
  }
}