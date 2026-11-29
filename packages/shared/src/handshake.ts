export interface HelloMessage {
  type: "pixcode-hello";
  version: string;
  platform: string;
  arch: string;
  pid: number;
}

export interface HelloAckMessage {
  type: "pixcode-hello-ack";
  version: string;
  clientId: string;
}
