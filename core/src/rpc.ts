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
  /** Primer nodo que responde (los errores pasan al siguiente). */
  call<T = unknown>(method: string, params: unknown[]): Promise<T>;
  /**
   * Pregunta a los nodos en orden hasta que uno dé una respuesta que `accept` acepte (p. ej. un
   * recibo no nulo): un nodo atrasado no tiene la última palabra. Si ninguno la acepta devuelve la
   * última respuesta obtenida; si ninguno responde, `RpcUnavailableError`.
   */
  callFirst<T = unknown>(method: string, params: unknown[], accept: (r: T) => boolean): Promise<T>;
  /** Respuestas de TODOS los nodos que contestan (para saber hasta qué bloque llegó cada uno). */
  callAll<T = unknown>(method: string, params: unknown[]): Promise<T[]>;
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

  async function one<T>(url: string, method: string, params: unknown[]): Promise<T> {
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
    } finally {
      clearTimeout(timer);
    }
  }
  const why = (url: string, e: unknown) => {
    let host = 'invalid-url';
    try {
      host = new URL(url).host;
    } catch {
      /* url inválida */
    }
    return `${host}: ${(e as Error)?.name === 'AbortError' ? 'timeout' : (e as Error)?.message}`;
  };

  return {
    async call<T>(method: string, params: unknown[]): Promise<T> {
      const attempts: string[] = [];
      for (const url of opts.urls) {
        try {
          return await one<T>(url, method, params);
        } catch (e) {
          attempts.push(why(url, e));
        }
      }
      throw new RpcUnavailableError(attempts);
    },
    async callFirst<T>(method: string, params: unknown[], accept: (r: T) => boolean): Promise<T> {
      const attempts: string[] = [];
      let answered = false;
      let last: T | undefined;
      for (const url of opts.urls) {
        try {
          const r = await one<T>(url, method, params);
          answered = true;
          last = r;
          if (accept(r)) return r;
        } catch (e) {
          attempts.push(why(url, e));
        }
      }
      if (!answered) throw new RpcUnavailableError(attempts);
      return last as T;
    },
    async callAll<T>(method: string, params: unknown[]): Promise<T[]> {
      const out: T[] = [];
      for (const url of opts.urls) {
        try {
          out.push(await one<T>(url, method, params));
        } catch {
          /* ese nodo no contestó */
        }
      }
      return out;
    },
  };
}
