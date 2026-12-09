export declare const FenuNative: {
  saveSecret(options: { id: string; secret: string }): Promise<void>;
  deleteSecret(options: { id: string }): Promise<void>;
  request(options: {
    url: string;
    headers: Record<string, string>;
    body: string;
    secretId: string;
    authHeader: string;
    authPrefix: string;
  }): Promise<{ status: number; body: string }>;
  syncSnapshot(options: { json: string }): Promise<void>;
  setBadge(options: { count: number }): Promise<{ granted: boolean }>;
  startLiveActivity(options: { json: string }): Promise<{ id: string; updated: boolean }>;
  stopLiveActivity(): Promise<{ stopped: boolean }>;
  getCapabilities(): Promise<{
    secureKeychain: boolean;
    widgets: boolean;
    badge: boolean;
    liveActivities: boolean;
    adaptiveWideLayout: boolean;
  }>;
};
