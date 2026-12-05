import { Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { BluetoothLowEnergy } from '@capgo/capacitor-bluetooth-low-energy';

export interface BluetoothPeer {
  deviceId: string;
  userId?: string;
  name: string;
  rssi?: number;
}

export type GameMessage =
  | { t: 'move'; x: number; y: number }
  | { t: 'ready' }
  | { t: 'start'; size?: number; starterIsSelf?: boolean }
  | { t: 'rematch' }
  | { t: 'hello'; name: string }
  | { t: 'identify'; id: string }
  | { t: 'leave' };

export type BluetoothRole = 'central' | 'peripheral' | null;

type ListenerHandle = {
  remove: () => Promise<void>;
};

@Injectable({ providedIn: 'root' })
export class BluetoothService {
  private readonly serviceUuid = '71c7ac70-e5e8-41ce-a1b2-123456789abc';
  private readonly characteristicUuid = '71c7ac70-ec6a-8ac7-e8b2-123456789abc';
  private readonly cccdUuid = '00002902-0000-1000-8000-00805f9b34fb';

  private readonly peersState = signal<BluetoothPeer[]>([]);
  private readonly connectedPeerState = signal<BluetoothPeer | null>(null);
  private readonly connectedState = signal(false);
  private readonly messageState = signal<GameMessage | null>(null);
  private readonly roleState = signal<BluetoothRole>(null);
  private readonly busyState = signal(false);

  readonly peers = this.peersState.asReadonly();
  readonly connectedPeer = this.connectedPeerState.asReadonly();
  readonly connected = this.connectedState.asReadonly();
  readonly lastMessage = this.messageState.asReadonly();
  readonly role = this.roleState.asReadonly();
  readonly busy = this.busyState.asReadonly();

  private connectedDeviceId: string | null = null;
  private listeners: ListenerHandle[] = [];
  private gattServiceAdded = false;
  private initializedRole: BluetoothRole = null;
  private operationInProgress = false;

  get currentRole(): BluetoothRole {
    return this.roleState();
  }

  private async initialize(role: 'central' | 'peripheral'): Promise<void> {
    if (Capacitor.getPlatform() !== 'android') {
      throw new Error('Bluetooth multiplayer is only supported on Android.');
    }
    await BluetoothLowEnergy.initialize({ mode: role });
    this.initializedRole = role;

    const availability = await BluetoothLowEnergy.isAvailable();
    if (!availability.available) {
      throw new Error('Bluetooth is not available on this device.');
    }

    const enabled = await BluetoothLowEnergy.isEnabled();
    if (!enabled.enabled) {
      throw new Error('Please turn on Bluetooth and try again.');
    }

    const permissions = await BluetoothLowEnergy.requestPermissions();

    if (permissions.bluetooth !== 'granted') {
      throw new Error('Bluetooth permissions were not granted.');
    }
  }

  async startHosting(playerName: string): Promise<void> {
    if (this.operationInProgress) return;
    this.operationInProgress = true;
    this.busyState.set(true);

    try {
      await this.cleanupCurrentSession();

      const name = playerName.trim();

      if (!name) {
        throw new Error('Set a player name before hosting a game.');
      }

      await this.initialize('peripheral');
      this.roleState.set('peripheral');
      await this.addPeripheralListeners();

      await BluetoothLowEnergy.addGattService({
        service: this.serviceUuid,
        characteristics: [{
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
          descriptors: [{
            uuid: this.cccdUuid,
            value: [0, 0],
          }],
        }],
      });

      this.gattServiceAdded = true;

      await BluetoothLowEnergy.startAdvertising({
        name: name.slice(0, 20),
        services: [this.serviceUuid],
        includeName: true,
      });
    } catch (error) {
      await this.cleanupCurrentSession();
      throw error;
    } finally {
      this.busyState.set(false);
      this.operationInProgress = false;
    }
  }

  async startSearching(): Promise<void> {
    if (this.operationInProgress) return;

    this.operationInProgress = true;
    this.busyState.set(true);

    try {
      await this.cleanupCurrentSession();
      await this.initialize('central');

      this.roleState.set('central');
      await this.addCentralListeners();

      await BluetoothLowEnergy.startScan({
        services: [this.serviceUuid],
        timeout: 0,
        allowDuplicates: true,
      });
    } catch (error) {
      await this.cleanupCurrentSession();
      throw error;
    } finally {
      this.busyState.set(false);
      this.operationInProgress = false;
    }
  }

  async connectToPeer(deviceId: string): Promise<void> {
    if (this.roleState() !== 'central') {
      throw new Error('Start searching for games before connecting.');
    }

    if (this.operationInProgress) return;

    this.operationInProgress = true;
    this.busyState.set(true);

    try {
      const peer =
        this.peersState().find(item => item.deviceId === deviceId) ?? {
          deviceId,
          name: 'Host',
        };

      await BluetoothLowEnergy.stopScan();
      await this.withTimeout(
        BluetoothLowEnergy.connect({ deviceId }),
        12000,
        'Bluetooth connection timed out. Please try again.',
      );

      await BluetoothLowEnergy.discoverServices({ deviceId });

      await BluetoothLowEnergy.startCharacteristicNotifications({
        deviceId,
        service: this.serviceUuid,
        characteristic: this.characteristicUuid,
      });

      this.connectedDeviceId = deviceId;
      this.connectedPeerState.set(peer);
      this.connectedState.set(true);
    } catch (error) {
      this.connectedDeviceId = null;
      this.connectedPeerState.set(null);
      this.connectedState.set(false);

      try {
        await BluetoothLowEnergy.disconnect({ deviceId });
      } catch (disconnectError) {
        console.log('Error while disconnecting: ', disconnectError);
      }

      throw error;
    } finally {
      this.busyState.set(false);
      this.operationInProgress = false;
    }
  }

  private withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(message)), ms);
      promise.then(
        value => {
          clearTimeout(timer);
          resolve(value);
        },
        err => {
          clearTimeout(timer);
          reject(err);
        },
      );
    });
  }

  async send(message: GameMessage): Promise<void> {
    if (!this.connectedState()) {
      throw new Error('There is no connected player.');
    }

    const value = this.encodeMessage(message);

    if (this.roleState() === 'central') {
      if (!this.connectedDeviceId) {
        throw new Error('The host connection is no longer available.');
      }

      await BluetoothLowEnergy.writeCharacteristic({
        deviceId: this.connectedDeviceId,
        service: this.serviceUuid,
        characteristic: this.characteristicUuid,
        value,
        type: 'withResponse',
      });

      return;
    }

    if (this.roleState() === 'peripheral') {
      await BluetoothLowEnergy.notifyGattCharacteristicChanged({
        service: this.serviceUuid,
        characteristic: this.characteristicUuid,
        value,
        deviceId: this.connectedDeviceId ?? undefined,
      });

      return;
    }

    throw new Error('Bluetooth is not connected.');
  }

  async stopSearching(): Promise<void> {
    if (this.roleState() !== 'central') return;

    await BluetoothLowEnergy.stopScan();
    this.peersState.set([]);
  }

  async disconnect(): Promise<void> {
    await this.cleanupCurrentSession();
  }

  private async addPeripheralListeners(): Promise<void> {
    await this.removeListeners();

    this.listeners.push(
      await BluetoothLowEnergy.addListener('centralConnected', event => {
        this.connectedDeviceId = event.deviceId;

        this.connectedPeerState.set({
          deviceId: event.deviceId,
          name: 'Connected player',
        });

        this.connectedState.set(true);
      }),
    );

    this.listeners.push(
      await BluetoothLowEnergy.addListener('centralDisconnected', event => {
        if (event.deviceId === this.connectedDeviceId) {
          this.connectedDeviceId = null;
          this.connectedPeerState.set(null);
          this.connectedState.set(false);
        }
      }),
    );

    this.listeners.push(
      await BluetoothLowEnergy.addListener('gattCharacteristicWriteRequest', event => {
        if (
          event.service.toLowerCase() !== this.serviceUuid ||
          event.characteristic.toLowerCase() !== this.characteristicUuid ||
          (this.connectedDeviceId && event.deviceId !== this.connectedDeviceId)
        ) {
          return;
        }

        this.handleMessage(event.value);
      }),
    );
  }

  private async addCentralListeners(): Promise<void> {
    await this.removeListeners();

    this.listeners.push(
      await BluetoothLowEnergy.addListener('deviceScanned', event => {
        const device = event.device;
        const scannedName = device.name?.trim();

        this.peersState.update(peers => {
          const existing = peers.find(
            item => item.deviceId === device.deviceId
          );

          const peer: BluetoothPeer = {
            deviceId: device.deviceId,
            name: scannedName || existing?.name || 'Unknown player',
            rssi: device.rssi,
          };

          return [
            ...peers.filter(item => item.deviceId !== peer.deviceId),
            peer,
          ];
        });
      }),
    );

    this.listeners.push(
      await BluetoothLowEnergy.addListener('characteristicChanged', event => {
        if (
          event.service.toLowerCase() !== this.serviceUuid ||
          event.characteristic.toLowerCase() !== this.characteristicUuid
        ) {
          return;
        }
        this.handleMessage(event.value);
      }),
    );

    this.listeners.push(
      await BluetoothLowEnergy.addListener('deviceDisconnected', event => {
        if (event.deviceId === this.connectedDeviceId) {
          this.connectedDeviceId = null;
          this.connectedPeerState.set(null);
          this.connectedState.set(false);
        }
      }),
    );
  }

  /**
   * Způsob komunikace:
   * [1, x, y]        = move
   * [2]              = ready
   * [3, ...]         = start
   * [4]              = rematch
   * [5, ...utf8]     = hello (name)
   * [6, ...16 bytes] = identify (user ID)
   * [7]              = leave (odchod / nechci hrát dál)
   */
  private encodeMessage(message: GameMessage): number[] {
    switch (message.t) {
      case 'move':
        if (
          !Number.isInteger(message.x) ||
          !Number.isInteger(message.y) ||
          message.x < 0 ||
          message.x > 8 ||
          message.y < 0 ||
          message.y > 8
        ) {
          throw new Error('Invalid move coordinates.');
        }

        return [1, message.x, message.y];
      case 'ready':
        return [2];
      case 'start':
        if (message.size !== undefined) {
          if (!Number.isInteger(message.size) || message.size < 3 || message.size > 7) {
            throw new Error('Invalid board size.');
          }
          if (message.starterIsSelf !== undefined) {
            return [3, message.size, message.starterIsSelf ? 1 : 0];
          }
          return [3, message.size];
        }
        return [3];
      case 'rematch':
        return [4];
      case 'hello':
        return [5, ...new TextEncoder().encode(message.name).slice(0, 19)];
      case 'identify': {
        const hex = message.id.replace(/-/g, '');

        if (!/^[0-9a-fA-F]{32}$/.test(hex)) {
          throw new Error('Invalid user ID.');
        }

        const bytes = hex.match(/.{2}/g)!;
        return [6, ...bytes.map(byte => parseInt(byte, 16))];
      }
      case 'leave':
        return [7];
    }
  }

  private handleMessage(bytes: number[]): void {
    if (!Array.isArray(bytes) || bytes.length === 0) return;

    const [type, x, y] = bytes;

    if (
      type === 1 && bytes.length === 3 &&
      Number.isInteger(x) && Number.isInteger(y) &&
      x >= 0 && x <= 8 && y >= 0 && y <= 8
    ) {
      this.messageState.set({ t: 'move', x, y });
    } else if (type === 2 && bytes.length === 1) {
      this.messageState.set({ t: 'ready' });
    } else if (
      type === 3 &&
      (bytes.length === 1 ||
        (bytes.length === 2 && Number.isInteger(x) && x >= 3 && x <= 7) ||
        (bytes.length === 3 &&
          Number.isInteger(x) &&
          x >= 3 &&
          x <= 7 &&
          (y === 0 || y === 1)))
    ) {
      if (bytes.length === 1) {
        this.messageState.set({ t: 'start' });
      } else if (bytes.length === 2) {
        this.messageState.set({ t: 'start', size: x });
      } else {
        // Odesílatel poslal starterIsSender (1 = on je X, 0 = on je O); z pohledu příjemce je to tedy opak.
        this.messageState.set({
          t: 'start',
          size: x,
          starterIsSelf: y === 0,
        });
      }
    } else if (type === 4 && bytes.length === 1) {
      this.messageState.set({ t: 'rematch' });
    } else if (type === 5 && bytes.length > 1) {
      const name = new TextDecoder()
        .decode(new Uint8Array(bytes.slice(1)))
        .trim();

      if (name) {
        this.connectedPeerState.update(peer =>
          peer ? { ...peer, name } : peer
        );
      }
    } else if (type === 6 && bytes.length === 17) {
      const hex = bytes
        .slice(1)
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');

      const userId = [
        hex.slice(0, 8),
        hex.slice(8, 12),
        hex.slice(12, 16),
        hex.slice(16, 20),
        hex.slice(20, 32),
      ].join('-');

      this.connectedPeerState.update(peer =>
        peer ? { ...peer, userId } : peer
      );
    } else if (type === 7 && bytes.length === 1) {
      this.messageState.set({ t: 'leave' });
    }
  }

  private async removeListeners(): Promise<void> {
    const handles = this.listeners.splice(0);

    await Promise.all(
      handles.map(handle => handle.remove().catch(console.warn)),
    );
  }

  private async cleanupCurrentSession(): Promise<void> {
    const role = this.initializedRole ?? this.roleState();
    const deviceId = this.connectedDeviceId;

    this.connectedState.set(false);
    this.connectedDeviceId = null;
    this.connectedPeerState.set(null);
    this.peersState.set([]);
    this.messageState.set(null);

    if (role === 'central') {
      await BluetoothLowEnergy.stopScan().catch(console.warn);
      if (deviceId) {
        await BluetoothLowEnergy.disconnect({ deviceId }).catch(console.warn);
      }
    }

    if (role === 'peripheral') {
      await BluetoothLowEnergy.stopAdvertising().catch(console.warn);
      if (this.gattServiceAdded) {
        await BluetoothLowEnergy.removeGattService({
          service: this.serviceUuid,
        }).catch(console.warn);
      }
    }

    await this.removeListeners();

    this.gattServiceAdded = false;
    this.initializedRole = null;
    this.roleState.set(null);
  }
}