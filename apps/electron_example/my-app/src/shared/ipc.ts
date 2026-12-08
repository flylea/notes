export const IPC_CHANNELS = {
  ping: 'ping',
} as const;

export interface AppApi {
  ping: () => Promise<string>;
}

declare global {
  interface Window {
    api: AppApi;
  }
}
