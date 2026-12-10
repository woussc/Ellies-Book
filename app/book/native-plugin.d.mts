export declare const FenuNative: {
  syncSnapshot(options: { json: string }): Promise<void>;
  setBadge(options: { count: number }): Promise<{ granted: boolean }>;
  startLiveActivity(options: { json: string }): Promise<{ id: string; updated: boolean }>;
  stopLiveActivity(): Promise<{ stopped: boolean }>;
  startMcp(options: { allowLan: boolean }): Promise<{
    running: boolean;
    allowLan: boolean;
    port: number;
    host: string;
    url: string;
    token: string;
  }>;
  stopMcp(): Promise<{
    running: boolean;
    allowLan: boolean;
    port: number;
    host: string;
    url: string;
    token: string;
  }>;
  getMcpStatus(): Promise<{
    running: boolean;
    allowLan: boolean;
    port: number;
    host: string;
    url: string;
    token: string;
  }>;
  getCapabilities(): Promise<{
    secureKeychain: boolean;
    widgets: boolean;
    badge: boolean;
    liveActivities: boolean;
    adaptiveWideLayout: boolean;
    mcpConnector: boolean;
  }>;
};
