/**
 * jcs.ts — JSON Canonicalization Scheme (RFC 8785) para el subconjunto del protocolo
 * CertiChain-Evidence v1.0: objetos, arreglos, cadenas, booleanos, null y ENTEROS seguros.
 *
 * - Claves ordenadas por unidades de código UTF-16 (el orden de `Array.prototype.sort`).
 * - Cadenas con la serialización de ECMAScript (`JSON.stringify`), que es la que exige RFC 8785.
 * - El protocolo no usa números con decimales: se rechazan (en vez de canonicalizarlos), igual
 *   que hace el emisor. Así nunca hay dos formas de escribir el mismo valor.
 */

export function canonicalize(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error('JCS: only safe integers are allowed by CertiChain-Evidence v1.0');
    return String(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys
      .map((k) => {
        if (obj[k] === undefined) throw new Error(`JCS: undefined value at "${k}"`);
        return `${JSON.stringify(k)}:${canonicalize(obj[k])}`;
      })
      .join(',')}}`;
  }
  throw new Error(`JCS: unsupported type (${typeof value})`);
}

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
