/** Faux WebSocket scripté : chaque message envoyé par le client passe par
 *  `respond`, dont les réponses sont livrées de façon asynchrone. */

type Json = Record<string, unknown>;
export type Responder = (msg: Json, socket: FakeWebSocket) => Json[];

export class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  static respond: Responder = () => [];
  /** false = la connexion ne s'ouvre jamais (serveur injoignable). */
  static autoOpen = true;

  readonly url: string;
  readyState = FakeWebSocket.CONNECTING;
  sent: Json[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => {
      if (!FakeWebSocket.autoOpen || this.readyState !== FakeWebSocket.CONNECTING) return;
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.({});
    });
  }

  send(data: string): void {
    if (this.readyState !== FakeWebSocket.OPEN) throw new Error("socket not open");
    const msg = JSON.parse(data) as Json;
    this.sent.push(msg);
    for (const reply of FakeWebSocket.respond(msg, this)) this.receive(reply);
  }

  /** Message poussé par le « serveur ». */
  receive(msg: Json): void {
    queueMicrotask(() => this.onmessage?.({ data: JSON.stringify(msg) }));
  }

  /** Coupure côté serveur. */
  drop(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({});
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
  }

  static install(respond: Responder = () => [], { autoOpen = true } = {}): void {
    FakeWebSocket.instances = [];
    FakeWebSocket.respond = respond;
    FakeWebSocket.autoOpen = autoOpen;
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
  }

  static sentTypes(): string[] {
    return FakeWebSocket.instances.flatMap((s) => s.sent.map((m) => String(m.type)));
  }
}
