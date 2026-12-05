
import { Component, OnInit, ChangeDetectorRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonCard,
  IonCardContent,
  IonButton,
  IonInput,
  IonIcon,
  IonToggle
} from '@ionic/angular';

import { addIcons } from 'ionicons';
import {
  personOutline,
  fingerPrintOutline,
  bluetoothOutline
} from 'ionicons/icons';

import { UserService } from '../../services/user.service';
import { BluetoothService } from '../../services/bluetooth.service';

@Component({
  selector: 'app-settings',
  templateUrl: './settings.page.html',
  styleUrls: ['./settings.page.scss'],
  standalone: true,
  imports: [
    FormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonCard,
    IonCardContent,
    IonButton,
    IonInput,
    IonIcon,
    IonToggle
  ],
})
export class SettingsPage implements OnInit {
  private readonly cdr = inject(ChangeDetectorRef);
  readonly userService = inject(UserService);
  readonly bluetooth = inject(BluetoothService);

  playerName = '';
  saving = false;

  constructor() {
    addIcons({
      personOutline,
      fingerPrintOutline,
      bluetoothOutline
    });
  }

  async ngOnInit(): Promise<void> {
    await this.userService.initialize();

    this.playerName = this.userService.user()?.name ?? '';
  }

  async saveName(): Promise<void> {
    const name = this.playerName.trim();

    console.log("[SETTINGS] NAME: ", name);
    if (!name || this.saving || name === this.userService.user()?.name) {
      return;
    }

    this.saving = true;

    try {
      await this.userService.new(name);
      console.log("[SETTINGS] CREATED NEW USER");
      this.playerName = this.userService.user()?.name ?? '';
      console.log("[SETTINGS] PLAYER NAME HAS BEEN SET");
    } catch (error) {
      console.error('Could not save player name.', error);
    }
    this.saving = false;
    this.cdr.detectChanges();
    console.log("[SETTINGS] FINISHED SAVING");
  }
}

