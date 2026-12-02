import { Component, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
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
export class HomePage implements OnDestroy {
  readonly bluetooth = inject(BluetoothService);
  private readonly userService = inject(UserService);

  mode: HomeMode = 'idle';
  errorMessage = '';

  constructor() {
    addIcons({
      bluetoothOutline,
      radioOutline,
      searchOutline,
      closeOutline,
      gameControllerOutline,
    });
  }

  async hostGame(): Promise<void> {
    if (!this.bluetooth.active() || !this.userService.user()?.id) {
      return;
    }

    this.errorMessage = '';

    try {
      const name = this.userService.user()?.name ?? 'failed';
      if (name === 'failed') {
        this.errorMessage = "Failed to load username.";
      }

      await this.bluetooth.startHosting(name);
      this.mode = 'hosting';
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  async findGames(): Promise<void> {
    if (!this.bluetooth.active() || !this.userService.user()?.id) {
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
    if (!this.bluetooth.active() || !this.userService.user()?.id) {
      return;
    }

    this.errorMessage = '';
    this.mode = 'connecting';

    try {
      await this.bluetooth.connectToPeer(peer.deviceId);
      this.mode = 'connected';
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error);
      this.mode = 'searching';
    }
  }

  async stop(): Promise<void> {
    if (!this.bluetooth.active() || !this.userService.user()?.id) {
      return;
    }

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
    if (!this.bluetooth.active() || !this.userService.user()?.id) {
      return;
    }

    if (this.mode !== 'idle') {
      void this.stop();
    }
  }
}

