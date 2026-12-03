import { Component, effect, inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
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
} from 'ionicons/icons';

import { BluetoothService, BluetoothPeer } from '../../services/bluetooth.service';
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
    });

    effect(() => {
      if (this.mode === 'hosting' && this.bluetooth.connected() && !this.goingToGame) {
        this.goingToGame = true;
        this.mode = 'connected';
        void this.router.navigateByUrl('/tabs/game');
      }
    });
  }

  async ngOnInit(): Promise<void> {
    await this.userService.initialize();
  }

  async hostGame(): Promise<void> {
    await this.userService.initialize();
    if (!this.userService.user()?.id) {
      return;
    }

    this.errorMessage = '';
    this.goingToGame = false;

    try {
      const name = this.userService.user()?.name ?? 'failed';
      if (name === 'failed') {
        this.errorMessage = 'Failed to load username.';
        return;
      }

      await this.bluetooth.startHosting(name);
      this.mode = 'hosting';
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  async findGames(): Promise<void> {
    await this.userService.initialize();
    if (!this.userService.user()?.id) {
      return;
    }

    this.errorMessage = '';

    try {
      await this.bluetooth.startSearching();
      this.mode = 'searching';
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  async joinGame(peer: BluetoothPeer): Promise<void> {
    await this.userService.initialize();
    if (!this.userService.user()?.id) {
      return;
    }

    this.errorMessage = '';
    this.mode = 'connecting';

    try {
      await this.bluetooth.connectToPeer(peer.deviceId);
      this.mode = 'connected';
      this.goingToGame = true;
      await this.router.navigateByUrl('/tabs/game');
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error);
      this.mode = 'searching';
    }
  }

  async stop(): Promise<void> {
    this.goingToGame = false;

    try {
      await this.bluetooth.disconnect();
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error);
    } finally {
      this.mode = 'idle';
    }
  }

  get statusText(): string {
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
    return error instanceof Error
      ? error.message
      : 'Something went wrong. Please try again.';
  }

  ngOnDestroy(): void {
    if (!this.goingToGame && this.mode !== 'idle' && !this.bluetooth.connected()) {
      void this.stop();
    }
  }
}