import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  OfflineTelemetryQueueService,
  DB_NAME,
  LEGACY_DB_NAME,
  QUEUE_STORAGE_KEY,
  LEGACY_QUEUE_STORAGE_KEY,
} from '../services/offlineTelemetryQueue.service';

const mockRemove = vi.fn(async () => {});
let networkChangeCallback: ((status: { connected: boolean; connectionType: string }) => void) | null =
  null;

vi.mock('@capacitor/network', () => ({
  Network: {
    getStatus: vi.fn(async () => ({ connected: false, connectionType: 'none' })),
    addListener: vi.fn(async (_event: string, cb: any) => {
      networkChangeCallback = cb;
      return { remove: mockRemove };
    }),
  },
}));

describe('Stage R12: Native Android APK Release Hardening & Capacitor Network Queue Sync', () => {
  const rootAppDir = path.resolve(__dirname, '../..');

  beforeEach(() => {
    vi.clearAllMocks();
    networkChangeCallback = null;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('unifies IndexedDB names to bayniks_rider_db and migrates legacy lagosexpress queue entries safely', async () => {
    expect(DB_NAME).toBe('bayniks_rider_db');
    expect(LEGACY_DB_NAME).toBe('lagosexpress_db');
    expect(QUEUE_STORAGE_KEY).toBe('bayniks_rider:offline_pings_v1');

    const svc = new OfflineTelemetryQueueService();
    // Seed legacy in-memory queue storage and confirm migration copies it cleanly into bayniks queue
    await (svc as any).memoryStore.set(LEGACY_QUEUE_STORAGE_KEY, [
      { lat: 6.5933, lng: 3.3421, bearing: 90, speed: 24, accuracy: 5, timestamp: 1710000001000 },
    ]);

    const pings = await svc.getQueuedPings();
    expect(pings).toHaveLength(1);
    expect(pings[0]?.lat).toBe(6.5933);
    expect(await (svc as any).memoryStore.get(LEGACY_QUEUE_STORAGE_KEY)).toBeUndefined();
  });

  it('wires @capacitor/network listener into OfflineTelemetryQueueService connectivity monitoring', async () => {
    const svc = new OfflineTelemetryQueueService();
    const events: boolean[] = [];

    const stop = await svc.startNetworkMonitoring((connected) => {
      events.push(connected);
    });

    expect(events).toEqual([false]);
    expect(networkChangeCallback).not.toBeNull();

    networkChangeCallback?.({ connected: true, connectionType: 'cellular' });
    expect(events).toEqual([false, true]);

    await stop();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it('hardens AndroidManifest.xml, build.gradle (R8 + release signing), strings.xml, and MainActivity under com.bayniks.rider', () => {
    const gradleSrc = fs.readFileSync(path.join(rootAppDir, 'android/app/build.gradle'), 'utf8');
    const manifestSrc = fs.readFileSync(
      path.join(rootAppDir, 'android/app/src/main/AndroidManifest.xml'),
      'utf8'
    );
    const stringsSrc = fs.readFileSync(
      path.join(rootAppDir, 'android/app/src/main/res/values/strings.xml'),
      'utf8'
    );
    const newMainActivity = path.join(
      rootAppDir,
      'android/app/src/main/java/com/bayniks/rider/MainActivity.java'
    );
    const oldMainActivity = path.join(
      rootAppDir,
      'android/app/src/main/java/com/lagosexpress/rider/MainActivity.java'
    );
    const fcmGuidePath = path.join(rootAppDir, 'android/FIREBASE_FCM_SETUP.md');
    const googleServicesExamplePath = path.join(rootAppDir, 'android/app/google-services.example.json');
    const pkgJson = JSON.parse(fs.readFileSync(path.join(rootAppDir, 'package.json'), 'utf8'));

    expect(pkgJson.dependencies['@capacitor/network']).toBeDefined();
    expect(gradleSrc).toContain('applicationId "com.bayniks.rider"');
    expect(gradleSrc).toContain('namespace = "com.bayniks.rider"');
    expect(gradleSrc).toContain('minifyEnabled true');
    expect(gradleSrc).toContain('shrinkResources true');
    expect(gradleSrc).toContain('BAYNIKS_KEYSTORE_PATH');
    expect(gradleSrc).toContain('usesCleartextTraffic: "false"');
    expect(manifestSrc).toContain('android:usesCleartextTraffic="${usesCleartextTraffic}"');
    expect(manifestSrc).not.toContain('android:usesCleartextTraffic="true"');
    expect(stringsSrc).toContain('<string name="app_name">Bayniks Rider</string>');
    expect(stringsSrc).toContain('<string name="package_name">com.bayniks.rider</string>');
    expect(fs.existsSync(newMainActivity)).toBe(true);
    expect(fs.readFileSync(newMainActivity, 'utf8')).toContain('package com.bayniks.rider;');
    expect(fs.existsSync(oldMainActivity)).toBe(false);
    expect(fs.existsSync(fcmGuidePath)).toBe(true);
    expect(fs.existsSync(googleServicesExamplePath)).toBe(true);
  });
});

