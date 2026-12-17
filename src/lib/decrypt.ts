/**
 * Removes PDF encryption. AES-256 (V5) goes through @pdfsmaller/pdf-decrypt; RC4 and AES-128
 * (V1, V2 and V4, the "Acrobat 7 and later" setting used by many bank statements) are handled
 * here, including files whose objects sit inside encrypted object streams.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFObjectStreamParser,
  PDFParser,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';

export class PasswordError extends Error {}

const PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00,
  0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

const key = (n: string) => PDFName.of(n);

/* ───────── MD5 and RC4 (small, dependency-free) ───────── */

const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

export function md5(input: Uint8Array): Uint8Array {
  const length = input.length;
  const padded = new Uint8Array(((length + 72) >>> 6) << 6);
  padded.set(input);
  padded[length] = 0x80;
  const bits = length * 8;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bits >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bits / 2 ** 32), true);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const m = new Uint32Array(16);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let j = 0; j < 16; j++) m[j] = view.getUint32(offset + j * 4, true);
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) [f, g] = [(b & c) | (~b & d), i];
      else if (i < 32) [f, g] = [(d & b) | (~d & c), (5 * i + 1) % 16];
      else if (i < 48) [f, g] = [b ^ c ^ d, (3 * i + 5) % 16];
      else [f, g] = [c ^ (b | ~d), (7 * i) % 16];
      const sum = (a + f + K[i] + m[g]) >>> 0;
      const shift = S[(i >> 4) * 4 + (i % 4)];
      [a, d, c] = [d, c, b];
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => ov.setUint32(i * 4, v, true));
  return out;
}

export function rc4(keyBytes: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + keyBytes[i % keyBytes.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = new Uint8Array(data.length);
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    out[n] = data[n] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/* ───────── Standard security handler, revisions 2 to 4 ───────── */

type Method = 'rc4' | 'aes' | 'none';

interface Params {
  revision: number;
  length: number;
  owner: Uint8Array;
  user: Uint8Array;
  permissions: number;
  fileId: Uint8Array;
  encryptMetadata: boolean;
  streams: Method;
  strings: Method;
}

const bytesOf = (o: PDFObject | undefined) =>
  o instanceof PDFString || o instanceof PDFHexString ? o.asBytes() : undefined;
const numberOf = (o: PDFObject | undefined, fallback: number) => (o instanceof PDFNumber ? o.asNumber() : fallback);

const padPassword = (password: Uint8Array) => concat(password.slice(0, 32), PADDING.slice(0, Math.max(0, 32 - password.length)));

/** Algorithm 2: the file key for a user password. */
function fileKey(p: Params, password: Uint8Array): Uint8Array {
  const perms = new Uint8Array(4);
  new DataView(perms.buffer).setInt32(0, p.permissions, true);
  const parts = [padPassword(password), p.owner.slice(0, 32), perms, p.fileId];
  if (p.revision >= 4 && !p.encryptMetadata) parts.push(new Uint8Array([255, 255, 255, 255]));
  let hash = md5(concat(...parts));
  if (p.revision >= 3) for (let i = 0; i < 50; i++) hash = md5(hash.slice(0, p.length));
  return hash.slice(0, p.length);
}

const xorKey = (k: Uint8Array, n: number) => k.map((b) => b ^ n);

/** Algorithms 4 and 5: checks a user password and returns the file key. */
function checkUser(p: Params, password: Uint8Array): Uint8Array | null {
  const k = fileKey(p, password);
  if (p.revision === 2) {
    const u = rc4(k, PADDING);
    return u.every((b, i) => b === p.user[i]) ? k : null;
  }
  let u = rc4(k, md5(concat(PADDING, p.fileId)));
  for (let i = 1; i <= 19; i++) u = rc4(xorKey(k, i), u);
  return u.every((b, i) => b === p.user[i]) ? k : null;
}

/** Algorithm 7: recovers the user password from the owner password, then checks it. */
function checkOwner(p: Params, password: Uint8Array): Uint8Array | null {
  let hash = md5(padPassword(password));
  if (p.revision >= 3) for (let i = 0; i < 50; i++) hash = md5(hash);
  const k = hash.slice(0, p.length);
  let user: Uint8Array = p.owner.slice(0, 32);
  if (p.revision === 2) user = rc4(k, user);
  else for (let i = 19; i >= 0; i--) user = rc4(xorKey(k, i), user);
  return checkUser(p, user);
}

function cryptMethod(encrypt: PDFDict, filter: PDFObject | undefined, version: number): Method {
  if (version < 4) return 'rc4';
  if (!(filter instanceof PDFName) || filter === key('Identity')) return 'none';
  const cf = encrypt.lookupMaybe(key('CF'), PDFDict)?.lookupMaybe(filter, PDFDict);
  const cfm = cf?.get(key('CFM'));
  if (cfm === key('AESV2')) return 'aes';
  if (cfm === key('V2')) return 'rc4';
  if (cfm === key('None') || !cfm) return 'none';
  throw new Error(`This PDF uses the ${cfm.toString().slice(1)} encryption method, which is not supported.`);
}

function objectKey(k: Uint8Array, ref: PDFRef, aes: boolean): Uint8Array {
  const n = ref.objectNumber;
  const g = ref.generationNumber;
  const extra = [n & 255, (n >> 8) & 255, (n >> 16) & 255, g & 255, (g >> 8) & 255];
  const salt = aes ? [0x73, 0x41, 0x6c, 0x54] : [];
  return md5(concat(k, new Uint8Array([...extra, ...salt]))).slice(0, Math.min(k.length + 5, 16));
}

async function decryptBytes(method: Method, k: Uint8Array, ref: PDFRef, data: Uint8Array): Promise<Uint8Array> {
  if (method === 'none') return data;
  const objKey = objectKey(k, ref, method === 'aes');
  if (method === 'rc4') return rc4(objKey, data);
  if (data.length < 32 || data.length % 16) return data.length === 16 ? new Uint8Array(0) : data;
  try {
    const cryptoKey = await crypto.subtle.importKey('raw', objKey as BufferSource, 'AES-CBC', false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: data.slice(0, 16) }, cryptoKey, data.slice(16));
    return new Uint8Array(plain);
  } catch {
    // A few writers leave some objects unencrypted; keep those as they are.
    return data;
  }
}

async function decryptStrings(obj: PDFObject, method: Method, k: Uint8Array, ref: PDFRef): Promise<void> {
  if (obj instanceof PDFDict) {
    for (const [name, value] of obj.entries()) {
      if (value instanceof PDFString || value instanceof PDFHexString) {
        const plain = await decryptBytes(method, k, ref, value.asBytes());
        obj.set(name, PDFHexString.of(Array.from(plain, (b) => b.toString(16).padStart(2, '0')).join('')));
      } else await decryptStrings(value, method, k, ref);
    }
  } else if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i++) {
      const value = obj.get(i);
      if (value instanceof PDFString || value instanceof PDFHexString) {
        const plain = await decryptBytes(method, k, ref, value.asBytes());
        obj.set(i, PDFHexString.of(Array.from(plain, (b) => b.toString(16).padStart(2, '0')).join('')));
      } else await decryptStrings(value, method, k, ref);
    }
  }
}

/**
 * pdf-lib unpacks object streams while it parses, before anything could decrypt them. This
 * holds them back, together with their object numbers, so they can be decrypted first.
 */
async function loadHoldingObjectStreams(bytes: Uint8Array) {
  const held: [PDFRef, PDFRawStream][] = [];
  const parser = PDFParser.prototype as any;
  const header = parser.parseIndirectObjectHeader;
  const forStream = PDFObjectStreamParser.forStream;
  let last: PDFRef | undefined;
  parser.parseIndirectObjectHeader = function (this: unknown) {
    last = header.call(this);
    return last;
  };
  (PDFObjectStreamParser as any).forStream = (stream: PDFRawStream) => {
    if (last) held.push([last, stream]);
    return { parseIntoContext: async () => undefined };
  };
  try {
    // Parse without building a document: the catalog itself may still be inside a held stream.
    const context = await PDFParser.forBytesWithOptions(bytes).parseDocument();
    return { context, held };
  } finally {
    parser.parseIndirectObjectHeader = header;
    (PDFObjectStreamParser as any).forStream = forStream;
  }
}

async function decryptStandard(bytes: Uint8Array, password: string, version: number): Promise<Uint8Array> {
  const { context, held } = await loadHoldingObjectStreams(bytes);
  const encryptRef = context.trailerInfo.Encrypt;
  const encrypt = context.lookup(encryptRef);
  if (!(encrypt instanceof PDFDict)) throw new Error('The encryption settings of this PDF could not be read.');
  if (encrypt.get(key('Filter')) !== key('Standard')) {
    throw new Error('This PDF is locked to a certificate, not a password, so it cannot be unlocked here.');
  }
  const revision = numberOf(encrypt.get(key('R')), 2);
  const owner = bytesOf(encrypt.lookup(key('O')));
  const user = bytesOf(encrypt.lookup(key('U')));
  if (!owner || !user) throw new Error('The encryption settings of this PDF could not be read.');
  const id = context.trailerInfo.ID;
  const firstId = id instanceof PDFArray ? bytesOf(id.lookup(0)) : undefined;
  const meta = encrypt.get(key('EncryptMetadata'));
  const params: Params = {
    revision,
    length: version === 1 ? 5 : revision >= 4 ? 16 : numberOf(encrypt.get(key('Length')), 40) / 8,
    owner,
    user,
    permissions: numberOf(encrypt.get(key('P')), -1) | 0,
    fileId: firstId ?? new Uint8Array(0),
    encryptMetadata: meta === undefined || meta.toString() !== 'false',
    streams: cryptMethod(encrypt, encrypt.get(key('StmF')), version),
    strings: cryptMethod(encrypt, encrypt.get(key('StrF')), version),
  };
  const pw = new TextEncoder().encode(password);
  const k = checkUser(params, pw) ?? checkOwner(params, pw);
  if (!k) throw new PasswordError('Incorrect password.');

  // Object streams first; the objects inside them are not encrypted a second time.
  const before = new Set(context.enumerateIndirectObjects().map(([ref]) => ref.tag));
  for (const [ref, stream] of held) {
    (stream as any).contents = await decryptBytes(params.streams, k, ref, stream.contents);
    await PDFObjectStreamParser.forStream(stream).parseIntoContext();
  }
  const fromStreams = new Set(
    context
      .enumerateIndirectObjects()
      .map(([ref]) => ref.tag)
      .filter((tag) => !before.has(tag))
  );

  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    if (fromStreams.has(ref.tag) || (encryptRef instanceof PDFRef && ref === encryptRef)) continue;
    if (obj instanceof PDFRawStream) {
      const type = obj.dict.get(key('Type'));
      if (type === key('XRef') || type === key('Sig')) continue;
      if (!(type === key('Metadata') && !params.encryptMetadata)) {
        (obj as any).contents = await decryptBytes(params.streams, k, ref, obj.contents);
      }
      await decryptStrings(obj.dict, params.strings, k, ref);
    } else if (obj instanceof PDFDict) {
      if (obj.get(key('Type')) === key('Sig')) continue;
      await decryptStrings(obj, params.strings, k, ref);
    } else if (obj instanceof PDFArray) {
      await decryptStrings(obj, params.strings, k, ref);
    } else if (obj instanceof PDFString || obj instanceof PDFHexString) {
      const plain = await decryptBytes(params.strings, k, ref, obj.asBytes());
      context.assign(ref, PDFHexString.of(Array.from(plain, (b) => b.toString(16).padStart(2, '0')).join('')));
    }
  }
  if (encryptRef instanceof PDFRef) context.delete(encryptRef);
  delete context.trailerInfo.Encrypt;
  // PDFDocument has no public constructor for an existing context.
  const doc: PDFDocument = new (PDFDocument as any)(context, false, false);
  return doc.save({ useObjectStreams: false });
}

/** Encryption version (V) of a file, or 0 when it is not encrypted. */
async function encryptionVersion(bytes: Uint8Array): Promise<number> {
  const { context } = await loadHoldingObjectStreams(bytes);
  const encrypt = context.lookup(context.trailerInfo.Encrypt);
  if (!(encrypt instanceof PDFDict)) return 0;
  return numberOf(encrypt.get(key('V')), 0);
}

export async function isEncrypted(bytes: Uint8Array): Promise<boolean> {
  return (await encryptionVersion(bytes)) > 0;
}

/** Returns the file without encryption. Throws PasswordError when the password does not fit. */
export async function decrypt(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const version = await encryptionVersion(bytes);
  if (!version) return bytes;
  if (version === 5) {
    const { decryptPDF } = await import('@pdfsmaller/pdf-decrypt');
    try {
      return await decryptPDF(bytes, password);
    } catch (err: any) {
      if (/incorrect password/i.test(err?.message ?? '')) throw new PasswordError('Incorrect password.');
      throw err;
    }
  }
  if (version > 5) throw new Error(`This PDF uses an encryption type (V${version}) that is not supported.`);
  return decryptStandard(bytes, password, version);
}
