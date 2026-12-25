import { migrateSave, type SaveData } from './saveMigrations';

export const SAVE_CODE_PREFIX = 'PKP1.';
const MAX_ENCODED_CODE_LENGTH = 32_768;
const MAX_DECOMPRESSED_BYTES = 131_072;

export type SaveCodeErrorCode =
  | 'empty'
  | 'invalid-prefix'
  | 'too-large'
  | 'invalid-encoding'
  | 'checksum-mismatch'
  | 'decompress-failed'
  | 'invalid-schema'
  | 'unsupported-stream';

export type DecodeSaveResult =
  | { readonly ok: true; readonly save: SaveData }
  | { readonly ok: false; readonly error: SaveCodeErrorCode; readonly message: string };

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let bit = 0; bit < 8; bit += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * Computes standard IEEE 802.3 unsigned 32-bit CRC32 checksum.
 */
export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  if (padLen === 3) return null;
  try {
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function readStreamWithLimit(
  readable: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array> {
  const reader = readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('decompressed payload exceeds size limit');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function deflateRaw(rawBytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('CompressionStream is not supported in this browser');
  }
  const stream = new CompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const outputPromise = readStreamWithLimit(stream.readable, MAX_DECOMPRESSED_BYTES);
  // Copy into a standalone ArrayBuffer-backed view so TypeScript strict BufferSource checks pass cleanly.
  const copy = new Uint8Array(rawBytes.byteLength);
  copy.set(rawBytes);
  await writer.write(copy);
  await writer.close();
  return outputPromise;
}

async function inflateRaw(compressedBytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported in this browser');
  }
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const outputPromise = readStreamWithLimit(stream.readable, MAX_DECOMPRESSED_BYTES);
  const copy = new Uint8Array(compressedBytes.byteLength);
  copy.set(compressedBytes);
  const writePromise = writer
    .write(copy)
    .then(() => writer.close())
    .catch(() => {
      // Handled via outputPromise rejection on malformed streams.
    });
  const [result] = await Promise.all([outputPromise, writePromise]);
  return result;
}

/**
 * Encodes a validated SaveData object into a portable `PKP1.<base64url>` string
 * using native CompressionStream('deflate-raw') + 4-byte big-endian CRC32 header.
 */
export async function encodeSaveCode(save: SaveData): Promise<string> {
  const normalized = migrateSave(save);
  if (!normalized) {
    throw new Error('Cannot encode invalid save payload');
  }
  const jsonBytes = new TextEncoder().encode(JSON.stringify(normalized));
  const compressed = await deflateRaw(jsonBytes);
  const crc = computeCrc32(compressed);

  const framed = new Uint8Array(4 + compressed.byteLength);
  framed[0] = (crc >>> 24) & 0xff;
  framed[1] = (crc >>> 16) & 0xff;
  framed[2] = (crc >>> 8) & 0xff;
  framed[3] = crc & 0xff;
  framed.set(compressed, 4);

  return `${SAVE_CODE_PREFIX}${bytesToBase64Url(framed)}`;
}

/**
 * Validates either a raw backup JSON save payload or a `PKP1.` base64url + CRC32 + deflate-raw
 * save code, normalizing the result through `migrateSave`.
 */
export async function decodeSaveCode(rawInput: string): Promise<DecodeSaveResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'empty', message: '请先粘贴 PKP1. 存档码或备份 JSON' };
  }

  if (trimmed.startsWith('{')) {
    if (trimmed.length > MAX_DECOMPRESSED_BYTES) {
      return {
        ok: false,
        error: 'too-large',
        message: '备份 JSON 过长，请确认未粘贴多余文本',
      };
    }
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(trimmed);
    } catch {
      return {
        ok: false,
        error: 'invalid-schema',
        message: '备份 JSON 格式损坏，无法解析',
      };
    }
    const migratedJson = migrateSave(parsedJson);
    if (!migratedJson) {
      return {
        ok: false,
        error: 'invalid-schema',
        message: '备份 JSON 存档结构无效或版本不受支持',
      };
    }
    return { ok: true, save: migratedJson };
  }

  const compact = trimmed.replace(/\s+/g, '');
  if (!compact.startsWith(SAVE_CODE_PREFIX)) {
    return {
      ok: false,
      error: 'invalid-prefix',
      message: '存档格式不正确，需粘贴 PKP1. 存档码或备份 JSON',
    };
  }
  if (compact.length > MAX_ENCODED_CODE_LENGTH) {
    return {
      ok: false,
      error: 'too-large',
      message: '存档码过长，请确认未粘贴多余文本',
    };
  }

  const encodedBody = compact.slice(SAVE_CODE_PREFIX.length);
  const framed = base64UrlToBytes(encodedBody);
  if (!framed || framed.byteLength < 6) {
    return {
      ok: false,
      error: 'invalid-encoding',
      message: '存档码包含无效字符或内容已被截断',
    };
  }

  const expectedCrc =
    ((framed[0]! << 24) | (framed[1]! << 16) | (framed[2]! << 8) | framed[3]!) >>> 0;
  const compressed = framed.subarray(4);
  const actualCrc = computeCrc32(compressed);
  if (expectedCrc !== actualCrc) {
    return {
      ok: false,
      error: 'checksum-mismatch',
      message: '存档码校验失败（CRC32 不匹配），可能复制不完整',
    };
  }

  if (typeof DecompressionStream === 'undefined') {
    return {
      ok: false,
      error: 'unsupported-stream',
      message: '当前浏览器不支持原生 deflate-raw 解压（需 iOS 16.4+ 或现代浏览器）',
    };
  }

  let jsonBytes: Uint8Array;
  try {
    jsonBytes = await inflateRaw(compressed);
  } catch {
    return {
      ok: false,
      error: 'decompress-failed',
      message: '存档码解压失败，请重新导出后再试',
    };
  }

  let parsed: unknown;
  try {
    const jsonText = new TextDecoder().decode(jsonBytes);
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      error: 'invalid-schema',
      message: '存档 JSON 格式损坏',
    };
  }

  const migrated = migrateSave(parsed);
  if (!migrated) {
    return {
      ok: false,
      error: 'invalid-schema',
      message: '存档数据结构无效或版本不受支持',
    };
  }

  return { ok: true, save: migrated };
}
