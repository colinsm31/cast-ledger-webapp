// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'acestock.locationId';
let deviceStore: typeof import('./deviceStore');

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  deviceStore = await import('./deviceStore');
});
afterEach(() => vi.restoreAllMocks());

describe('the remembered store', () => {
  it('is remembered on the device and can be forgotten', () => {
    expect(deviceStore.deviceLocationId()).toBeNull();
    deviceStore.rememberLocation('main');
    expect(deviceStore.deviceLocationId()).toBe('main');
    expect(localStorage.getItem(KEY)).toBe('main');
    deviceStore.forgetLocation();
    expect(deviceStore.deviceLocationId()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('still works for the tab when the browser blocks storage', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked');
      });
    }
    expect(deviceStore.deviceLocationId()).toBeNull();
    deviceStore.rememberLocation('main');
    expect(deviceStore.deviceLocationId()).toBe('main');
    deviceStore.forgetLocation();
    expect(deviceStore.deviceLocationId()).toBeNull();
  });

  it('keeps this tab on its store until it follows a switch made in another tab', () => {
    deviceStore.rememberLocation('main');
    const followed = vi.fn();
    const stop = deviceStore.onLocationSwitchedElsewhere(followed);
    localStorage.setItem(KEY, 'east');
    expect(deviceStore.deviceLocationId()).toBe('main');
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: 'east' }));
    expect(followed).toHaveBeenCalledWith('east');
    followed.mockClear();
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: 'main' }));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: null }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: 'east' }));
    stop();
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: 'east' }));
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('naming the store on requests', () => {
  const sent = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response());
  beforeEach(() => sent.mockClear());

  it('adds it to database requests, keeping the other headers', async () => {
    deviceStore.rememberLocation('main');
    const send = deviceStore.withDeviceLocation(sent);
    await send('https://x.test/rest/v1/rpc/record_sale', { method: 'POST', headers: { apikey: 'k' } });
    await send(new Request('https://x.test/rest/v1/sales', { headers: { apikey: 'k2' } }));
    const headers = sent.mock.calls.map(([, init]) => init?.headers as Headers);
    expect(headers.map((h) => [h.get('x-acestock-location'), h.get('apikey')])).toEqual([['main', 'k'], ['main', 'k2']]);
    expect(sent.mock.calls[0][1]?.method).toBe('POST');
  });

  it('leaves the store a request already names', async () => {
    deviceStore.rememberLocation('east');
    await deviceStore.withDeviceLocation(sent)('https://x.test/rest/v1/rpc/record_sale', { headers: { 'x-acestock-location': 'main' } });
    expect(new Headers(sent.mock.calls[0][1]?.headers).get('x-acestock-location')).toBe('main');
  });

  it('leaves sign-in and Edge Functions alone, and everything until the store is known', async () => {
    const send = deviceStore.withDeviceLocation(sent);
    await send('https://x.test/rest/v1/locations', {});
    deviceStore.rememberLocation('main');
    await send('https://x.test/functions/v1/send-notifications', {});
    await send(new URL('https://x.test/auth/v1/token'), {});
    expect(sent.mock.calls.map(([, init]) => init)).toEqual([{}, {}, {}]);
  });
});

describe('atLocation', () => {
  it('narrows to this store, another store, or nothing until the store is known', () => {
    const query = { eq: vi.fn((column: string, value: string) => `${column}=${value}`) };
    expect(deviceStore.atLocation(query)).toBe(query);
    deviceStore.rememberLocation('main');
    expect(deviceStore.atLocation(query)).toBe('location_id=main');
    expect(deviceStore.atLocation(query, 'east')).toBe('location_id=east');
    expect(deviceStore.atLocation(query, null)).toBe(query);
  });
});
