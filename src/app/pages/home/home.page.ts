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
  bluetooth,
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
export class HomePage {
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
    if (this.bluetooth.busy()) return;
    this.errorMessage = '';
    this.mode = 'hosting';

    try {
      const name = this.userService.user()?.name;
      if (!name) {
        throw new Error('Your player profile has not loaded yet.');
      }

      await this.bluetooth.startHosting(name);
    } catch (error) {
      this.mode = 'idle';
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  async findGames(): Promise<void> {
    if (this.bluetooth.busy()) return;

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

    this.errorMessage = '';
    this.mode = 'connecting';

    try {
      await this.bluetooth.connectToPeer(peer.deviceId);
      this.mode = 'connected';
    } catch (error) {
      this.mode = 'searching';
      this.errorMessage = this.getErrorMessage(error);
    }
  }

  async stop(): Promise<void> {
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
    return error instanceof Error
      ? error.message
      : 'Something went wrong. Please try again.';
  }
}

