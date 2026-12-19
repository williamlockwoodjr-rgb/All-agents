export function startPageCdpProxy(upstreamEndpoint: string): Promise<{
  endpoint: string;
  disconnectClients(): void;
  close(): Promise<void>;
}>;
