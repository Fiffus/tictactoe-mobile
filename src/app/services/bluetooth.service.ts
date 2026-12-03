import { Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { BluetoothLowEnergy, IsEnabledResult } from '@capgo/capacitor-bluetooth-low-energy';

export interface BluetoothPeer {
  deviceId: string;
  name: string;
  rssi?: number;
}

export type GameMessage =
  | { t: 'move'; x: number; y: number }
  | { t: 'ready' }
  | { t: 'start' };

type BluetoothMode = 'central' | 'peripheral';

@Injectable({
  providedIn: 'root',
})
export class BluetoothService {
  private readonly serviceUuid = '71c7ac70-e5e8-41ce-a1b2-123456789abc';
  private readonly characteristicUuid = '71c7ac70-ec6a-8ac7-e8b2-123456789abc';

  private readonly peersState = signal<BluetoothPeer[]>([]);
  private readonly connectedState = signal(false);
  private readonly messageState = signal<GameMessage | null>(null);

  readonly peers = this.peersState.asReadonly();
  readonly connected = this.connectedState.asReadonly();
  readonly lastMessage = this.messageState.asReadonly();

  private mode: BluetoothMode | null = null;
  private connectedUserId: string | null = null;
  private listeners: { remove: () => Promise<void> }[] = [];

  get currentMode(): BluetoothMode | null {
    return this.mode;
  }

  private async initialize(mode: BluetoothMode): Promise<void> {
    if (Capacitor.getPlatform() !== 'android') {
      throw new Error('Buy Android bruv.');
    }

    await BluetoothLowEnergy.initialize({ mode });

    const availability = await BluetoothLowEnergy.isAvailable();
    if (!availability.available) {
      throw new Error('Bluetooth is not available on this device.');
    }

    const enabled = await BluetoothLowEnergy.isEnabled();
    if (!enabled.enabled) {
      throw new Error('Please enable Bluetooth.');
    }

    const permissions = await BluetoothLowEnergy.requestPermissions();

    if (permissions.bluetooth !== 'granted') {
      throw new Error('Bluetooth permissions were not granted.');
    }

    this.mode = mode;
  }

  async enable(): Promise<void> {
    const available = await BluetoothLowEnergy.isAvailable();

    if (!available.available) {
      throw new Error('Bluetooth is not available on this device.');
    }

    const enabled = await BluetoothLowEnergy.isEnabled();

    if (enabled.enabled) {
      return;
    }

    await BluetoothLowEnergy.openBluetoothSettings();
  }

  async startHosting(playerName: string): Promise<void> {
    await this.initialize('peripheral');

    await this.addListeners();

    await BluetoothLowEnergy.addGattService({
      service: this.serviceUuid,
      characteristics: [
        {
          uuid: this.characteristicUuid,
          properties: {
            read: true,
            write: true,
            writeWithoutResponse: false,
            notify: true,
            indicate: false,
            broadcast: false,
            authenticatedSignedWrites: false,
            extendedProperties: false,
          },
          value: [],
          descriptors: [
            {
              uuid: '00002902-0000-1000-8000-00805f9b34fb',
              value: [0, 0],
            },
          ],
        },
      ],
    });

    await BluetoothLowEnergy.startAdvertising({
      name: playerName,
      services: [this.serviceUuid],
      includeName: true,
    });
  }

  async active(): Promise<boolean> {
    const enabled: IsEnabledResult = await BluetoothLowEnergy.isEnabled();
    return enabled.enabled;
  }

  async startSearching(): Promise<void> {
    await this.initialize('central');

    this.peersState.set([]);

    await this.addListeners();

    await BluetoothLowEnergy.startScan({
      services: [this.serviceUuid],
      timeout: 0,
      allowDuplicates: false,
    });
  }

  async connectToPeer(deviceId: string): Promise<void> {
    if (this.mode !== 'central') {
      throw new Error('Start searching before connecting.');
    }

    await BluetoothLowEnergy.stopScan();

    await BluetoothLowEnergy.connect({ deviceId });

    this.connectedUserId = deviceId;

    await BluetoothLowEnergy.discoverServices({ deviceId });

    await BluetoothLowEnergy.requestMtu({
      deviceId,
      mtu: 247,
    });

    await BluetoothLowEnergy.startCharacteristicNotifications({
      deviceId,
      service: this.serviceUuid,
      characteristic: this.characteristicUuid,
    });

    this.connectedState.set(true);
  }

  async send(message: GameMessage): Promise<void> {
    const data = new TextEncoder().encode(JSON.stringify(message));

    if (data.length > 200) {
      throw new Error('Message is too large for the current BLE transport.');
    }

    if (this.mode === 'central' && this.connectedUserId && this.connectedState()) {
      await BluetoothLowEnergy.writeCharacteristic({
        deviceId: this.connectedUserId,
        service: this.serviceUuid,
        characteristic: this.characteristicUuid,
        value: Array.from(data),
        type: 'withResponse',
      });

      return;
    }

    if (this.mode === 'peripheral' && this.connectedState()) {
      await BluetoothLowEnergy.notifyGattCharacteristicChanged({
        service: this.serviceUuid,
        characteristic: this.characteristicUuid,
        value: Array.from(data),
      });

      return;
    }

    throw new Error('No connected player.');
  }

  async stopSearching(): Promise<void> {
    if (this.mode === 'central') {
      await BluetoothLowEnergy.stopScan();
    }

    this.peersState.set([]);
  }

  async disconnect(): Promise<void> {
    if (this.mode === 'central' && this.connectedUserId) {
      await BluetoothLowEnergy.disconnect({
        deviceId: this.connectedUserId,
      });
    }

    if (this.mode === 'peripheral') {
      await BluetoothLowEnergy.stopAdvertising();
    }

    this.connectedUserId = null;
    this.connectedState.set(false);
    this.mode = null;

    await this.removeListeners();
  }

  private async addListeners(): Promise<void> {
    await this.removeListeners();

    if (this.mode === 'peripheral') {
      this.listeners.push(
        await BluetoothLowEnergy.addListener(
          'centralConnected',
          () => {
            this.connectedState.set(true);
          },
        ),
      );

      this.listeners.push(
        await BluetoothLowEnergy.addListener(
          'centralDisconnected',
          () => {
            this.connectedState.set(false);
          },
        ),
      );

      this.listeners.push(
        await BluetoothLowEnergy.addListener(
          'gattCharacteristicWriteRequest',
          event => {
            if (
              event.service !== this.serviceUuid ||
              event.characteristic !== this.characteristicUuid
            ) {
              return;
            }

            this.handleMessage(event.value);
          },
        ),
      );
    }

    if (this.mode === 'central') {
      this.listeners.push(
        await BluetoothLowEnergy.addListener(
          'deviceScanned',
          event => {
            const device = event.device;

            if (!device.serviceUuids?.includes(this.serviceUuid)) {
              return;
            }

            this.peersState.update(peers => {
              const peer: BluetoothPeer = {
                deviceId: device.deviceId,
                name: device.name ?? 'Unknown player',
                rssi: device.rssi,
              };

              return [
                ...peers.filter(p => p.deviceId !== peer.deviceId),
                peer,
              ];
            });
          },
        ),
      );

      this.listeners.push(
        await BluetoothLowEnergy.addListener(
          'characteristicChanged',
          event => {
            if (
              event.service !== this.serviceUuid ||
              event.characteristic !== this.characteristicUuid
            ) {
              return;
            }

            this.handleMessage(event.value);
          },
        ),
      );

      this.listeners.push(
        await BluetoothLowEnergy.addListener(
          'deviceDisconnected',
          event => {
            if (event.deviceId === this.connectedUserId) {
              this.connectedUserId = null;
              this.connectedState.set(false);
            }
          },
        ),
      );
    }
  }

  private handleMessage(bytes: number[]): void {
    try {
      const json = new TextDecoder().decode(new Uint8Array(bytes));
      const message = JSON.parse(json) as GameMessage;

      if (
        message.t === 'move' &&
        Number.isInteger(message.x) &&
        message.x >= 0 &&
        message.x <= 8 &&
        Number.isInteger(message.y) &&
        message.y >= 0 &&
        message.y <= 8
      ) {
        this.messageState.set(message);
      } else if (message.t === 'ready' || message.t === 'start') {
        this.messageState.set(message);
      }
    } catch (error) {
      console.error('Invalid Bluetooth message.', error);
    }
  }

  private async removeListeners(): Promise<void> {
    await Promise.all(this.listeners.map(listener => listener.remove()));
    this.listeners = [];
  }
}