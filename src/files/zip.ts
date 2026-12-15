/**
 * The total unpacked size a zip declares, read from its central directory without
 * unpacking anything (spec 0019: guards XLSX files that expand hugely). Pure. Null when
 * the bytes are not a readable zip.
 */
const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;

export const MAX_UNZIPPED_BYTES = 100 * 1024 * 1024;

export const zipUnpackedSize = (bytes: Uint8Array): number | null => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end record sits in the last 22 + 65,535 bytes (its comment is at most 64 KB).
  const floor = Math.max(0, bytes.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= floor; i--)
    if (view.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  if (eocd < 0) return null;
  const entries = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== CENTRAL)
      return null;
    const unpacked = view.getUint32(at + 24, true);
    // 0xffffffff means a zip64 size: far past our cap either way.
    if (unpacked === 0xffffffff) return Number.POSITIVE_INFINITY;
    total += unpacked;
    at +=
      46 +
      view.getUint16(at + 28, true) +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }
  return total;
};
