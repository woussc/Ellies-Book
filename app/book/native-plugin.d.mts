export declare const FenuNative: {
  syncSnapshot(options: { json: string }): Promise<void>;
  listIncomingDrafts(): Promise<{ drafts: unknown[] }>;
  acknowledgeIncomingDraft(options: { id: string }): Promise<void>;
  readIncomingSource(options: { id: string }): Promise<{ base64: string }>;
  discardIncomingSource(options: { id: string }): Promise<void>;
  setBadge(options: { count: number }): Promise<{ granted: boolean }>;
  startMcp(options: { allowLan: boolean; allowProposals?: boolean; allowNotes?: boolean }): Promise<{
    running: boolean;
    allowLan: boolean;
    port: number;
    host: string;
    url: string;
    tokenScope: "read" | "read+notes" | "propose" | "propose+notes";
    allowProposals: boolean;
    allowNotes: boolean;
    tokenExpiresAt: string;
  }>;
  stopMcp(): Promise<{
    running: boolean;
    allowLan: boolean;
    port: number;
    host: string;
    url: string;
    tokenScope: "read" | "read+notes" | "propose" | "propose+notes";
    allowProposals: boolean;
    allowNotes: boolean;
    tokenExpiresAt: string;
  }>;
  getMcpStatus(): Promise<{
    running: boolean;
    allowLan: boolean;
    port: number;
    host: string;
    url: string;
    tokenScope: "read" | "read+notes" | "propose" | "propose+notes";
    allowProposals: boolean;
    allowNotes: boolean;
    tokenExpiresAt: string;
  }>;
  rotateMcp(): Promise<{
    running: boolean;
    allowLan: boolean;
    port: number;
    host: string;
    url: string;
    tokenScope: "read" | "read+notes" | "propose" | "propose+notes";
    allowProposals: boolean;
    allowNotes: boolean;
    tokenExpiresAt: string;
  }>;
  copyMcpSetup(): Promise<void>;
  aiRequest(options: { url: string; method: string; headers: Record<string, string>; body: string }): Promise<{ status: number; body: string }>;
  saveSecret(options: { account: string; secret: string }): Promise<void>;
  readSecret(options: { account: string }): Promise<{ secret: string }>;
  deleteSecret(options: { account: string }): Promise<void>;
  readBookFile(): Promise<{ json: string }>;
  writeBookFile(options: { json: string }): Promise<void>;
  getCapabilities(): Promise<{
    secureKeychain: boolean;
    widgets: boolean;
    badge: boolean;
    liveActivities: boolean;
    adaptiveWideLayout: boolean;
    mcpConnector: boolean;
    bookFileStore?: boolean;
  }>;
};
