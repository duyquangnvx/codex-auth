import { type IncomingHttpHeaders, createServer } from "node:http";

import { afterEach } from "vitest";

/**
 * `headers` are sent beside the content type; `body` is sent as JSON; `raw` is sent verbatim, for an answer that is not JSON; `partial` is sent
 * after the headers, `onSent` is called once it has gone, and the connection is dropped once `cutOff`
 * settles.
 */
export type TokenReply = {
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
} & (
  | { readonly body: unknown }
  | { readonly raw: string }
  | {
      readonly partial: string;
      readonly cutOff: Promise<void>;
      readonly onSent?: () => void;
    }
);

interface RecordedRefresh {
  readonly headers: IncomingHttpHeaders;
  readonly body: unknown;
}

export type TokenHandler = (body: unknown) => TokenReply | Promise<TokenReply>;

export interface TokenRoute {
  readonly tokenURL: string;
  readonly requests: readonly RecordedRefresh[];
  close(): Promise<void>;
}

const SERVER_FAILED = 599;

const open = new Set<TokenRoute>();

afterEach(async () => {
  await Promise.all([...open].map((route) => route.close()));
});

/** What auth.openai.com answers when it turns a refresh token down. */
export function refused(code: string, status = 401): TokenReply {
  return { status, body: { error: { code, message: `refresh refused: ${code}` } } };
}

/** A token route on a local port, closed after the test; `handler` runs once per refresh. */
export async function tokenRoute(handler: TokenHandler): Promise<TokenRoute> {
  const requests: RecordedRefresh[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body: unknown = JSON.parse(Buffer.concat(chunks).toString());
      requests.push({ headers: request.headers, body });
      Promise.resolve(handler(body)).then(
        async (reply) => {
          response.writeHead(reply.status ?? 200, {
            ...reply.headers,
            "content-type": "application/json",
          });
          if ("partial" in reply) {
            await new Promise<void>((sent) => response.write(reply.partial, () => sent()));
            reply.onSent?.();
            await reply.cutOff;
            response.destroy();
            return;
          }
          response.end("raw" in reply ? reply.raw : JSON.stringify(reply.body));
        },
        (error: unknown) => {
          response.writeHead(SERVER_FAILED, { "content-type": "text/plain" });
          response.end(`the fake token route failed: ${String(error)}`);
        },
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The fake token route did not bind to a port.");
  }
  const route: TokenRoute = {
    tokenURL: `http://127.0.0.1:${address.port}/oauth/token`,
    requests,
    close: () => {
      open.delete(route);
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
  open.add(route);
  return route;
}

/** A handler that answers only once `release` is called, and tells when it was asked. */
export function heldReply(reply: TokenReply): {
  handler: TokenHandler;
  wasAsked: Promise<void>;
  release: () => void;
} {
  const asked = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();
  return {
    handler: async () => {
      asked.resolve();
      await released.promise;
      return reply;
    },
    wasAsked: asked.promise,
    release: () => released.resolve(),
  };
}
