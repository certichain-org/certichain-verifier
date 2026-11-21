/**
 * rpc.ts — Cliente JSON-RPC mínimo con respaldo entre nodos (sin ethers).
 *
 * Prueba los nodos EN ORDEN con un tiempo límite por llamada. Cualquier fallo de un nodo (red,
 * timeout, HTTP no 2xx, error JSON-RPC, respuesta sin `result`) pasa al siguiente. Si todos fallan,
 * lanza `RpcUnavailableError`: el verificador lo traduce a "red no disponible", NUNCA a "inválido".
 */

export class RpcUnavailableError extends Error {
  constructor(readonly attempts: string[]) {
    super(`all RPC endpoints failed: ${attempts.join('; ')}`);
    this.name = 'RpcUnavailableError';
  }
}

export interface RpcClient {
  call<T = unknown>(method: string, params: unknown[]): Promise<T>;
}

export interface RpcOptions {
  urls: readonly string[];
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export function createRpcClient(opts: RpcOptions): RpcClient {
  const timeoutMs = opts.timeoutMs ?? 8_000;
  // Nunca se invoca como método de `opts` (en navegadores daría "Illegal invocation").
  const doFetch: typeof fetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
  let id = 0;
  return {
    async call<T>(method: string, params: unknown[]): Promise<T> {
      const attempts: string[] = [];
      for (const url of opts.urls) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const res = await doFetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
            signal: ctrl.signal,
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
          if (body && typeof body === 'object' && body.error) throw new Error(`rpc error: ${body.error.message ?? 'unknown'}`);
          if (!body || typeof body !== 'object' || !('result' in body)) throw new Error('no result');
          return body.result as T;
        } catch (e) {
          attempts.push(`${new URL(url).host}: ${(e as Error)?.name === 'AbortError' ? 'timeout' : (e as Error)?.message}`);
        } finally {
          clearTimeout(timer);
        }
      }
      throw new RpcUnavailableError(attempts);
    },
  };
}
