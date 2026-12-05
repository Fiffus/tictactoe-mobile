import { CommonModule } from '@angular/common';
import { Component, effect, inject, type OnDestroy, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonCard,
  IonCardContent,
  IonButton,
  IonIcon,
  IonList,
  IonItem,
  IonLabel,
  IonSpinner,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  radioOutline,
  searchOutline,
  closeOutline,
  gameControllerOutline,
  bluetooth,
} from 'ionicons/icons';

import { BluetoothService, type BluetoothPeer } from '../../services/bluetooth.service';
import { UserService } from '../../services/user.service';

type HomeMode = 'idle' | 'hosting' | 'searching' | 'connecting' | 'connected';

@Component({
  selector: 'app-home',
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
  standalone: true,
  imports: [
    CommonModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonCard,
    IonCardContent,
    IonButton,
    IonIcon,
    IonList,
    IonItem,
    IonLabel,
    IonSpinner,
  ],
})
export class HomePage implements OnInit, OnDestroy {
  readonly bluetooth = inject(BluetoothService);
  private readonly userService = inject(UserService);
  private readonly router = inject(Router);

  mode: HomeMode = 'idle';
  errorMessage = '';
  private goingToGame = false;

  constructor() {
    addIcons({
      bluetoothOutline,
      radioOutline,
      searchOutline,
      closeOutline,
      gameControllerOutline,
      bluetooth,
    });

    effect(() => {
      const connected = this.bluetooth.connected();
      const role = this.bluetooth.role();

      if (connected && role === 'peripheral' && this.mode === 'hosting' && !this.goingToGame) {
        this.goingToGame = true;
        this.mode = 'connected';
        void this.router.navigateByUrl('/tabs/game');
      } else if (!connected && (this.mode === 'connected' || this.goingToGame)) {
        this.goingToGame = false;
        this.mode = 'idle';
      }
    });
  }

  async ngOnInit(): Promise<void> {
    await this.userService.initialize();
  }

  async hostGame(): Promise<void> {
    if (this.bluetooth.busy()) return;

    await this.userService.initialize();
    if (!this.userService.user()?.id) {
      return;
    }

    this.errorMessage = '';
    this.goingToGame = false;
    this.mode = 'hosting';

    try {
      const name = this.userService.user()?.name?.trim();
      if (!name || name === 'failed') {
        this.mode = 'idle';
        this.errorMessage = 'Failed to load username.';
        return;
      }

      await this.bluetooth.startHosting(name);
    } catch (error) {
      this.mode = 'idle';
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  async findGames(): Promise<void> {
    if (this.bluetooth.busy()) return;

    await this.userService.initialize();
    if (!this.userService.user()?.id) {
      return;
    }

    this.errorMessage = '';
    this.mode = 'searching';

    try {
      await this.bluetooth.startSearching();
    } catch (error) {
      this.mode = 'idle';
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  async joinGame(peer: BluetoothPeer): Promise<void> {
    if (this.bluetooth.busy()) return;

    await this.userService.initialize();
    if (!this.userService.user()?.id) {
      return;
    }

    this.errorMessage = '';
    this.mode = 'connecting';

    try {
      await this.bluetooth.connectToPeer(peer.deviceId);

      const user = this.userService.user();

      if (!user) {
        throw new Error('Player not initialized');
      }
      await this.bluetooth.send({ t: 'hello', name: user.name });

      this.mode = 'connected';
      this.goingToGame = true;
      await this.router.navigateByUrl('/tabs/game');
    } catch (error) {
      this.mode = 'idle';
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  async stop(): Promise<void> {
    this.goingToGame = false;
    this.errorMessage = '';
    this.mode = 'idle';

    try {
      await this.bluetooth.disconnect();
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  get statusText(): string {
    if (this.bluetooth.connected()) {
      return 'Connected to opponent!';
    }
    switch (this.mode) {
      case 'hosting':
        return 'Waiting for another player...';
      case 'searching':
        return 'Searching for nearby games...';
      case 'connecting':
        return 'Connecting...';
      case 'connected':
        return 'Connected to opponent!';
      default:
        return 'Ready to play?';
    }
  }

  private getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  }

  ngOnDestroy(): void {
    if (!this.goingToGame && this.mode !== 'idle' && !this.bluetooth.connected()) {
      void this.stop();
    }
  }
}
