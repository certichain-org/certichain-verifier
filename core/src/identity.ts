/**
 * identity.ts — Identidad que el verificador EXIGE (docs/PROTOCOL.md §3, v1.0).
 *
 * No se confía en lo que diga un Paquete de Evidencia: el ZIP aporta datos, la identidad la fija
 * el verificador. Un evento con la misma huella emitido por otro contrato, otra red u otra wallet
 * NO valida. Se puede sobrescribir (p. ej. redes de prueba) pasando otra `ExpectedIdentity`.
 *
 * Rotaciones: se AGREGA la entrada nueva y se pone `valid_to` a la anterior; nunca se borra
 * (la evidencia antigua sigue validando con la clave/emisor de su época).
 */

import type { KeyRecord } from './keys.ts';

export interface IssuerRecord {
  address: string;
  chain_id: number;
  contract_address: string;
  valid_from: string | null;
  valid_to: string | null;
}

export interface ExpectedIdentity {
  chainId: number;
  contract: string;
  issuers: IssuerRecord[];
  keys: KeyRecord[];
}

export const POLYGON_MAINNET_CHAIN_ID = 137;
export const B2C_REGISTRY_POLYGON = '0x7397DAa4150539E8a0Ee65EF6A04F149EDd34644';

export const DEFAULT_IDENTITY: Readonly<ExpectedIdentity> = Object.freeze({
  chainId: POLYGON_MAINNET_CHAIN_ID,
  contract: B2C_REGISTRY_POLYGON,
  issuers: [
    {
      address: '0xE46B3ecb0ea056641258428ce2a5b0b395056027',
      chain_id: POLYGON_MAINNET_CHAIN_ID,
      contract_address: B2C_REGISTRY_POLYGON,
      valid_from: '2026-11-20T00:00:00.000Z',
      valid_to: null,
    },
  ],
  keys: [
    {
      key_id: 'ed25519:c6b3334ff402a4dd',
      algorithm: 'Ed25519',
      public_key_pem: '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAqwIWelDH6QItmBmzqNW2US1g2359glRSWBEMwSX/rxw=\n-----END PUBLIC KEY-----\n',
      valid_from: '2026-11-20T00:00:00.000Z',
      valid_to: null,
      status: 'ACTIVE',
    },
  ],
});

/** Public Polygon RPCs used by default, in fallback order (PROTOCOL.md §6). Any can be replaced. */
export const DEFAULT_POLYGON_RPCS: readonly string[] = Object.freeze([
  'https://polygon-bor-rpc.publicnode.com',
  'https://polygon.drpc.org',
  'https://1rpc.io/matic',
]);
