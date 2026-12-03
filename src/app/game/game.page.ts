import { Component, OnInit, effect, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonButton,
} from '@ionic/angular';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { UserService } from '../services/user.service';
import { MatchService } from '../services/match.service';
import { BluetoothService, type GameMessage } from '../services/bluetooth.service';
import { type UserData } from '../models/user';
import { type MatchResult } from '../models/match';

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
    IonButton,
  ],
})
export class GamePage implements OnInit {
  private readonly userService = inject(UserService);
  private readonly matchService = inject(MatchService);
  private readonly bluetoothService = inject(BluetoothService);

  readonly availableSizes = [3, 5, 7];
  sizeChosen = false;
  boardSize = 3;
  board: CellValue[] = [];
  currentPlayer: Player = 'X';
  winner: Player | null = null;
  isDraw = false;
  winningCells: number[] = [];
  winLine: WinLineStyle | null = null;
  private resultRecorded = false;
  private lastProcessedMessage: GameMessage | null = null;

  constructor() {
    this.resetBoard();

    effect(() => {
      const msg = this.bluetoothService.lastMessage();
      if (!msg || msg === this.lastProcessedMessage) {
        return;
      }
      this.lastProcessedMessage = msg;

      if (msg.t === 'move') {
        const index = msg.y * this.boardSize + msg.x;
        this.applyMove(index, false);
      }
    });
  }

  async ngOnInit(): Promise<void> {
    await this.userService.initialize();
    await this.matchService.initialize();
  }

  private get localPlayer(): Player {
    if (!this.bluetoothService.connected()) {
      return 'X';
    }
    return this.bluetoothService.currentMode === 'central' ? 'O' : 'X';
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

  get currentPlayerName(): string {
    const localName = this.userService.user()?.name || 'X';
    const connectedPeer = this.bluetoothService.connected()
      ? this.bluetoothService.peers()[0]
      : undefined;
    const remoteName = connectedPeer?.name || 'O';

    if (!this.bluetoothService.connected()) {
      return this.currentPlayer === 'X' ? localName : 'O';
    }

    return this.currentPlayer === this.localPlayer ? localName : remoteName;
  }

  chooseSize(size: number): void {
    if (!this.availableSizes.includes(size)) {
      return;
    }

    this.boardSize = size;
    this.resetBoard();
    this.sizeChosen = true;

    if (this.bluetoothService.connected() && this.bluetoothService.currentMode === 'peripheral') {
      void this.bluetoothService.send({ t: 'start' }).catch((err) => {
        console.error('Failed to send start over Bluetooth:', err);
      });
    }
  }

  backToSizeSelection(): void {
    this.sizeChosen = false;
    this.resetBoard();
  }

  makeMove(index: number): void {
    if (this.bluetoothService.connected() && this.currentPlayer !== this.localPlayer) {
      return;
    }

    this.applyMove(index, true);
  }

  private applyMove(index: number, sendOverBluetooth: boolean): void {
    if (
      this.winner ||
      this.isDraw ||
      index < 0 ||
      index >= this.board.length ||
      this.board[index] !== ''
    ) {
      return;
    }

    const movePlayer = this.currentPlayer;
    this.board[index] = movePlayer;
    void this.vibrateMove();

    if (sendOverBluetooth && this.bluetoothService.connected()) {
      const x = index % this.boardSize;
      const y = Math.floor(index / this.boardSize);
      void this.bluetoothService.send({ t: 'move', x, y }).catch((err) => {
        console.error('Failed to send move over Bluetooth:', err);
      });
    }

    const win = this.findWinningLine(index, movePlayer);
    if (win) {
      this.winner = movePlayer;
      this.winningCells = win.cells;
      this.winLine = this.buildWinLine(win.cells);
      void this.vibrateEndGame(movePlayer === this.localPlayer ? 'win' : 'loss');
      this.recordGameResult('win', movePlayer);
      return;
    }

    if (this.board.every((cell) => cell !== '')) {
      this.isDraw = true;
      void this.vibrateEndGame('draw');
      this.recordGameResult('draw');
      return;
    }

    this.currentPlayer = movePlayer === 'X' ? 'O' : 'X';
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

  private async vibrateMove(): Promise<void> {
    try {
      await Haptics.impact({ style: ImpactStyle.Light });
    } catch {
      // V prohlížeči nebo na zařízení bez haptiky ignorujeme
    }
  }

  private async vibrateEndGame(outcome: 'win' | 'loss' | 'draw'): Promise<void> {
    try {
      if (outcome === 'win') {
        await Haptics.notification({ type: NotificationType.Success });
      } else if (outcome === 'loss') {
        await Haptics.notification({ type: NotificationType.Warning });
      } else {
        await Haptics.impact({ style: ImpactStyle.Medium });
      }
    } catch {
      // V prohlížeči nebo na zařízení bez haptiky ignorujeme
    }
  }

  private recordGameResult(type: 'win' | 'draw', winner?: Player): void {
    if (this.resultRecorded) {
      return;
    }
    this.resultRecorded = true;

    void this.saveMatchResult(type, winner);
  }

  private async saveMatchResult(type: 'win' | 'draw', winner?: Player): Promise<void> {
    await this.userService.initialize();
    await this.matchService.initialize();

    const savedUser = this.userService.user();
    const localUser: UserData = savedUser?.name
      ? { id: savedUser.id, name: savedUser.name }
      : { id: 'local-user', name: 'Player X' };

    const connectedPeer = this.bluetoothService.connected()
      ? this.bluetoothService.peers()[0]
      : undefined;

    const adversaryUser: UserData = connectedPeer
      ? {
          id: connectedPeer.deviceId,
          name: connectedPeer.name || 'Bluetooth Player',
        }
      : {
          id: 'local-opponent',
          name: winner === 'O' ? 'Player O' : 'Opponent',
        };

    const result: MatchResult =
      type === 'draw' ? 'draw' : winner === 'X' ? 'win' : 'loss';

    await this.matchService.update(localUser, adversaryUser, result);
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