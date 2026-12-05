import { ChangeDetectorRef, Component, OnInit, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonButton,
  IonSpinner,
} from '@ionic/angular';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { UserService } from '../services/user.service';
import { MatchService } from '../services/match.service';
import { BluetoothService, type GameMessage } from '../services/bluetooth.service';
import { type UserData } from '../models/user';
import { type MatchBoardSnapshot, type MatchResult } from '../models/match';

type CellValue = 'X' | 'O' | '';
type Player = 'X' | 'O';
type RematchSizeChooser = 'self' | 'peer' | null;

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
    IonSpinner,
  ],
})
export class GamePage implements OnInit {
  private readonly userService = inject(UserService);
  private readonly matchService = inject(MatchService);
  private readonly bluetoothService = inject(BluetoothService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly availableSizes = [3, 5, 7];

  private readonly sizeChosenState = signal(false);
  private readonly boardSizeState = signal(3);
  private readonly boardState = signal<CellValue[]>([]);
  private readonly currentPlayerState = signal<Player>('X');
  private readonly winnerState = signal<Player | null>(null);
  private readonly isDrawState = signal(false);
  private readonly winningCellsState = signal<number[]>([]);
  private readonly winLineState = signal<WinLineStyle | null>(null);

  private readonly localPlayerState = signal<Player>('X');
  private readonly localRematchConfirmedState = signal(false);
  private readonly peerRematchConfirmedState = signal(false);
  private readonly rematchSizeChooserState = signal<RematchSizeChooser>(null);
  private isRematchCycle = false;
  private isLeaving = false;

  private resultRecorded = false;
  private lastProcessedMessage: GameMessage | null = null;
  private wasConnected = false;

  get sizeChosen(): boolean {
    return this.sizeChosenState();
  }

  get boardSize(): number {
    return this.boardSizeState();
  }

  get board(): CellValue[] {
    return this.boardState();
  }

  get currentPlayer(): Player {
    return this.currentPlayerState();
  }

  get winner(): Player | null {
    return this.winnerState();
  }

  get isDraw(): boolean {
    return this.isDrawState();
  }

  get winningCells(): number[] {
    return this.winningCellsState();
  }

  get winLine(): WinLineStyle | null {
    return this.winLineState();
  }

  get waitingForRematchConfirmation(): boolean {
    if (!this.bluetoothService.connected() || !this.isRematchCycle || this.sizeChosenState()) {
      return false;
    }
    return !(this.localRematchConfirmedState() && this.peerRematchConfirmedState());
  }

  constructor() {
    this.resetBoard();

    effect(() => {
      const connected = this.bluetoothService.connected();
      if (this.wasConnected && !connected) {
        this.resetFullSession('X');
        this.lastProcessedMessage = null;
        this.cdr.detectChanges();
        void this.router.navigateByUrl('/tabs/home');
      } else if (!this.wasConnected && connected) {
        this.isLeaving = false;
        const initialLocal: Player =
          this.bluetoothService.currentRole === 'central' ? 'O' : 'X';

        this.resetFullSession(initialLocal);
        this.lastProcessedMessage = null;
        this.cdr.detectChanges();

        void this.finishConnecting();
      }
      this.wasConnected = connected;
    });

    effect(() => {
      const msg = this.bluetoothService.lastMessage();
      if (!msg || msg === this.lastProcessedMessage) {
        return;
      }
      this.lastProcessedMessage = msg;

      if (msg.t === 'leave') {
        void this.leaveToHome();
        return;
      }

      if (msg.t === 'ready') {
        if (
          this.bluetoothService.connected() &&
          this.bluetoothService.currentRole === 'peripheral' &&
          this.sizeChosenState()
        ) {
          void this.bluetoothService
            .send({
              t: 'start',
              size: this.boardSizeState(),
              starterIsSelf: this.localPlayerState() === 'X',
            })
            .catch((err) => {
              console.error('Failed to send start over Bluetooth:', err);
            });
        }
        return;
      }

      if (msg.t === 'start') {
        if (this.bluetoothService.connected()) {
          const nextSize =
            msg.size !== undefined && this.availableSizes.includes(msg.size)
              ? msg.size
              : 3;

          if (msg.starterIsSelf !== undefined) {
            this.localPlayerState.set(msg.starterIsSelf ? 'X' : 'O');
          } else if (!this.isRematchCycle) {
            this.localPlayerState.set(
              this.bluetoothService.currentRole === 'central' ? 'O' : 'X'
            );
          }

          this.isRematchCycle = false;
          this.localRematchConfirmedState.set(false);
          this.peerRematchConfirmedState.set(false);
          this.rematchSizeChooserState.set(null);

          this.boardSizeState.set(nextSize);
          this.resetBoard();
          this.sizeChosenState.set(true);
          this.cdr.detectChanges();
        }
        return;
      }

      if (msg.t === 'rematch') {
        if (this.bluetoothService.connected()) {
          // Pokud už hra běží na zvolené mřížce a nejde o aktivní odvetný cyklus, opožděný rematch ignorujeme.
          if (this.sizeChosenState() && !this.isRematchCycle) {
            return;
          }

          const alreadyConfirmedByPeer = this.peerRematchConfirmedState();
          this.isRematchCycle = true;
          this.peerRematchConfirmedState.set(true);

          // Pokud ještě nepotvrdila ani lokální strana a nejsme už po konci hry, vyčistíme desku do stavu odvety.
          if (!this.localRematchConfirmedState() && !this.winnerState() && !this.isDrawState()) {
            this.sizeChosenState.set(false);
            this.resetBoard();
          }

          // Pokud lokální strana už potvrdila jako první, vybírá plochu soupeř (ten, kdo poslal rematch později).
          if (
            !alreadyConfirmedByPeer &&
            this.localRematchConfirmedState() &&
            this.rematchSizeChooserState() === null
          ) {
            this.rematchSizeChooserState.set('peer');
          }

          this.cdr.detectChanges();
        }
        return;
      }

      if (msg.t === 'move') {
        const size = this.boardSizeState();
        if (
          !this.bluetoothService.connected() ||
          !this.sizeChosenState() ||
          this.winnerState() !== null ||
          this.isDrawState() ||
          msg.x < 0 ||
          msg.x >= size ||
          msg.y < 0 ||
          msg.y >= size ||
          this.currentPlayerState() === this.localPlayer
        ) {
          return;
        }
        const index = msg.y * size + msg.x;
        this.applyMove(index, false);
        this.cdr.markForCheck();
      }
    });
  }

  async ngOnInit(): Promise<void> {
    await this.userService.initialize();
    await this.matchService.initialize();
    if (this.bluetoothService.connected()) {
      void this.sendIdentity();
    }
    this.notifyReadyIfJoiner();
  }

  ionViewWillEnter(): void {
    if (this.bluetoothService.connected()) {
      void this.sendIdentity();
    }
    this.notifyReadyIfJoiner();
  }

  get isConnected(): boolean {
    return this.bluetoothService.connected();
  }

  private async finishConnecting(): Promise<void> {
    await this.sendIdentity();
    this.notifyReadyIfJoiner();
  }

  private async sendIdentity(): Promise<void> {
    await this.userService.initialize();

    const user = this.userService.user();

    if (!user || !this.bluetoothService.connected()) {
      return;
    }

    try {
      if (user.name?.trim()) {
        await this.bluetoothService.send({
          t: 'hello',
          name: user.name.trim(),
        });
      }

      if (user.id) {
        await this.bluetoothService.send({
          t: 'identify',
          id: user.id,
        });
      }
    } catch (error) {
      console.error('Failed to send player identity:', error);
    }
  }

  get canChooseSize(): boolean {
    if (!this.bluetoothService.connected() || !this.bluetoothService.connectedPeer()) {
      return false;
    }

    if (this.isRematchCycle) {
      return (
        this.localRematchConfirmedState() &&
        this.peerRematchConfirmedState() &&
        this.rematchSizeChooserState() === 'self'
      );
    }

    return this.bluetoothService.currentRole === 'peripheral';
  }

  private notifyReadyIfJoiner(): void {
    if (
      this.bluetoothService.connected() &&
      this.bluetoothService.currentRole === 'central' &&
      !this.sizeChosenState() &&
      !this.isRematchCycle
    ) {
      void this.bluetoothService.send({ t: 'ready' }).catch((err) => {
        console.error('Failed to send ready over Bluetooth:', err);
      });
    }
  }

  get localPlayer(): Player {
    return this.localPlayerState();
  }

  get opponentSymbol(): Player {
    return this.localPlayer === 'X' ? 'O' : 'X';
  }

  get isMyTurn(): boolean {
    return (
      this.bluetoothService.connected() &&
      this.currentPlayerState() === this.localPlayer
    );
  }

  get localPlayerName(): string {
    return this.userService.user()?.name?.trim() || this.localPlayer;
  }

  get opponentName(): string | null {
    if (!this.bluetoothService.connected()) {
      return null;
    }
    return this.bluetoothService.connectedPeer()?.name || null;
  }

  get winLength(): number {
    const size = this.boardSizeState();
    if (size === 3) {
      return 3;
    }
    if (size === 5) {
      return 4;
    }
    return 5;
  }

  chooseSize(size: number): void {
    if (
      !this.bluetoothService.connected() ||
      !this.bluetoothService.connectedPeer() ||
      !this.canChooseSize ||
      !this.availableSizes.includes(size)
    ) {
      return;
    }

    if (this.sizeChosenState() && !this.isRematchCycle) {
      return;
    }

    const choosesOwnStarter = this.isRematchCycle;
    if (choosesOwnStarter) {
      this.localPlayerState.set('X');
    }

    this.isRematchCycle = false;
    this.localRematchConfirmedState.set(false);
    this.peerRematchConfirmedState.set(false);
    this.rematchSizeChooserState.set(null);

    this.boardSizeState.set(size);
    this.resetBoard();
    this.sizeChosenState.set(true);
    this.cdr.detectChanges();

    void this.bluetoothService
      .send({
        t: 'start',
        size,
        starterIsSelf: this.localPlayerState() === 'X',
      })
      .catch((err) => {
        console.error('Failed to send start over Bluetooth:', err);
      });
  }

  makeMove(index: number): void {
    if (
      !this.bluetoothService.connected() ||
      !this.sizeChosenState() ||
      this.currentPlayerState() !== this.localPlayer
    ) {
      return;
    }

    this.applyMove(index, true);
  }

  private applyMove(index: number, sendOverBluetooth: boolean): void {
    const currentBoard = this.boardState();
    if (
      this.winnerState() ||
      this.isDrawState() ||
      index < 0 ||
      index >= currentBoard.length ||
      currentBoard[index] !== ''
    ) {
      return;
    }

    const movePlayer = this.currentPlayerState();
    const nextBoard = [...currentBoard];
    nextBoard[index] = movePlayer;
    this.boardState.set(nextBoard);
    void this.vibrateMove();

    if (sendOverBluetooth && this.bluetoothService.connected()) {
      const size = this.boardSizeState();
      const x = index % size;
      const y = Math.floor(index / size);
      void this.bluetoothService.send({ t: 'move', x, y }).catch((err) => {
        console.error('Failed to send move over Bluetooth:', err);
      });
    }

    const win = this.findWinningLine(nextBoard, index, movePlayer);
    if (win) {
      this.winnerState.set(movePlayer);
      this.winningCellsState.set(win.cells);
      this.winLineState.set(this.buildWinLine(win.cells));
      void this.vibrateEndGame(movePlayer === this.localPlayer ? 'win' : 'loss');
      this.recordGameResult('win', movePlayer);
      return;
    }

    if (nextBoard.every((cell) => cell !== '')) {
      this.isDrawState.set(true);
      void this.vibrateEndGame('draw');
      this.recordGameResult('draw');
      return;
    }

    this.currentPlayerState.set(movePlayer === 'X' ? 'O' : 'X');
  }

  playAgain(): void {
    if (!this.bluetoothService.connected()) {
      void this.leaveToHome();
      return;
    }

    // Zabrání opakovanému odeslání rematch při zběsilém poklikávání.
    if (
      this.localRematchConfirmedState() &&
      this.isRematchCycle &&
      !this.winnerState() &&
      !this.isDrawState()
    ) {
      return;
    }

    this.isRematchCycle = true;
    this.localRematchConfirmedState.set(true);

    // Pokud soupeř ještě nepotvrdil, ten kdo klikl na Hrát znovu jako první, převezme volbu nové plochy.
    if (!this.peerRematchConfirmedState()) {
      this.rematchSizeChooserState.set('self');
    } else if (this.rematchSizeChooserState() === null) {
      this.rematchSizeChooserState.set('peer');
    }

    this.sizeChosenState.set(false);
    this.resetBoard();
    this.cdr.detectChanges();

    void this.bluetoothService.send({ t: 'rematch' }).catch((err) => {
      console.error('Failed to send rematch over Bluetooth:', err);
    });
  }

  async leaveToHome(): Promise<void> {
    if (this.isLeaving) {
      return;
    }
    this.isLeaving = true;

    try {
      if (this.bluetoothService.connected()) {
        try {
          await this.bluetoothService.send({ t: 'leave' });
        } catch {
          // Spojení už mohlo spadnout, pokračujeme v odpojení
        }
        try {
          await this.bluetoothService.disconnect();
        } catch (err) {
          console.error('Failed to disconnect Bluetooth:', err);
        }
      }

      this.resetFullSession('X');
      await this.router.navigateByUrl('/tabs/home');
    } finally {
      this.isLeaving = false;
    }
  }

  resetBoard(): void {
    const size = this.boardSizeState();
    this.boardState.set(Array(size * size).fill(''));
    this.currentPlayerState.set('X');
    this.winnerState.set(null);
    this.isDrawState.set(false);
    this.winningCellsState.set([]);
    this.winLineState.set(null);
    this.resultRecorded = false;
  }

  private resetFullSession(defaultLocalPlayer: Player): void {
    this.localPlayerState.set(defaultLocalPlayer);
    this.isRematchCycle = false;
    this.localRematchConfirmedState.set(false);
    this.peerRematchConfirmedState.set(false);
    this.rematchSizeChooserState.set(null);
    this.sizeChosenState.set(false);
    this.resetBoard();
  }

  private async vibrateMove(): Promise<void> {
    try {
      await Haptics.impact({ style: ImpactStyle.Heavy });
    } catch {
      try {
        await Haptics.vibrate({ duration: 60 });
      } catch {
        // V prohlížeči nebo na zařízení bez haptiky ignorujeme
      }
    }
  }

  private async vibrateEndGame(outcome: 'win' | 'loss' | 'draw'): Promise<void> {
    try {
      if (outcome === 'win') {
        await Haptics.notification({ type: NotificationType.Success });
        await Haptics.vibrate({ duration: 140 });
      } else if (outcome === 'loss') {
        await Haptics.notification({ type: NotificationType.Warning });
        await Haptics.vibrate({ duration: 120 });
      } else {
        await Haptics.impact({ style: ImpactStyle.Heavy });
        await Haptics.vibrate({ duration: 80 });
      }
    } catch {
      try {
        await Haptics.vibrate({ duration: outcome === 'draw' ? 80 : 140 });
      } catch {
        // Ignorujeme na zařízeních bez haptiky
      }
    }
  }

  private recordGameResult(type: 'win' | 'draw', winner?: Player): void {
    if (this.resultRecorded) {
      return;
    }
    this.resultRecorded = true;

    const snapshot: MatchBoardSnapshot = {
      boardSize: this.boardSizeState(),
      board: [...this.boardState()],
      winningCells: [...this.winningCellsState()],
      winLine: this.winLineState(),
      localPlayer: this.localPlayer,
    };

    void this.saveMatchResult(type, winner, snapshot);
  }

  private async saveMatchResult(
    type: 'win' | 'draw',
    winner: Player | undefined,
    snapshot: MatchBoardSnapshot
  ): Promise<void> {
    try {
      await this.userService.initialize();
      await this.matchService.initialize();

      const savedUser = this.userService.user();

      const localUser: UserData = savedUser?.name
        ? { id: savedUser.id, name: savedUser.name }
        : { id: 'local-user', name: 'Player X' };

      const connectedPeer = this.bluetoothService.connected()
        ? this.bluetoothService.connectedPeer()
        : null;

      const adversaryUser: UserData = {
        id:
          connectedPeer?.userId ||
          connectedPeer?.deviceId ||
          'bluetooth-opponent',
        name: connectedPeer?.name || 'Bluetooth Player',
      };

      const result: MatchResult =
        type === 'draw'
          ? 'draw'
          : winner === this.localPlayer
            ? 'win'
            : 'loss';

      await this.matchService.update(
        localUser,
        adversaryUser,
        result,
        snapshot
      );

      console.log('Match successfully recorded:', {
        localUser,
        adversaryUser,
        result,
      });
    } catch (error) {
      console.error('Failed to record match:', error);
    }
  }

  private findWinningLine(
    board: CellValue[],
    lastIndex: number,
    player: Player
  ): WinResult | null {
    const size = this.boardSizeState();
    const startRow = Math.floor(lastIndex / size);
    const startCol = lastIndex % size;
    const needed = this.winLength;

    const directions: { dr: number; dc: number }[] = [
      { dr: 0, dc: 1 }, // vodorovně
      { dr: 1, dc: 0 }, // svisle
      { dr: 1, dc: 1 }, // diagonála \
      { dr: 1, dc: -1 }, // diagonála /
    ];

    for (const { dr, dc } of directions) {
      const forward = this.collectInDirection(board, startRow, startCol, dr, dc, player);
      const backward = this.collectInDirection(board, startRow, startCol, -dr, -dc, player);
      const line = [...backward.reverse(), lastIndex, ...forward];

      if (line.length >= needed) {
        return { cells: line };
      }
    }

    return null;
  }

  private collectInDirection(
    board: CellValue[],
    startRow: number,
    startCol: number,
    dr: number,
    dc: number,
    player: Player
  ): number[] {
    const size = this.boardSizeState();
    let r = startRow + dr;
    let c = startCol + dc;
    const matched: number[] = [];

    while (r >= 0 && r < size && c >= 0 && c < size) {
      const idx = r * size + c;
      if (board[idx] !== player) {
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

    const size = this.boardSizeState();
    const first = cells[0];
    const last = cells[cells.length - 1];

    const centerPercent = (index: number) => {
      const row = Math.floor(index / size);
      const col = index % size;
      return {
        x: ((col + 0.5) / size) * 100,
        y: ((row + 0.5) / size) * 100,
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