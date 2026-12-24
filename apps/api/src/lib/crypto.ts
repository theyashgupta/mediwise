import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const fieldVersion = "v1";
export const fieldPrefix = `${fieldVersion}:`;
const tagLength = 16;

export const encryptedShape =
  "^v1:[A-Za-z0-9_-]{8}:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]*:[A-Za-z0-9_-]{22}$";
const encryptedPattern = new RegExp(encryptedShape);
const algorithm = "aes-256-gcm";

export type DataKey = { id: string; key: Buffer };

export class CipherError extends Error {
  override name = "CipherError";
}

const encode = (bytes: Buffer) => bytes.toString("base64url");
const decode = (text: string) => Buffer.from(text, "base64url");

function seal(key: Buffer, plaintext: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv(algorithm, key, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return [nonce, ciphertext, cipher.getAuthTag()].map(encode);
}

/** Replace Node errors with fixed text to keep decryption details out of logs. */
function open(key: Buffer, [nonce, ciphertext, tag]: string[]) {
  try {
    const decipher = createDecipheriv(algorithm, key, decode(nonce!), { authTagLength: tagLength });
    decipher.setAuthTag(decode(tag!));
    return Buffer.concat([decipher.update(decode(ciphertext!)), decipher.final()]);
  } catch {
    throw new CipherError("An encrypted value failed authentication.");
  }
}

export function newDataKey(): DataKey {
  return { id: encode(randomBytes(6)), key: randomBytes(32) };
}

export function wrapKey(key: Buffer, masterId: string, master: Buffer) {
  return [masterId, ...seal(master, key)].join(".");
}

/** Fail closed on removed master keys so unreadable values never appear absent. */
export function unwrapKey(wrapped: string, masters: ReadonlyMap<string, Buffer>) {
  const [masterId, ...parts] = wrapped.split(".");
  const master = masters.get(masterId!);
  if (!master) throw new CipherError("A wrapped data key names a master key that is not set.");
  if (parts.length !== 3) throw new CipherError("A wrapped data key is malformed.");
  return open(master, parts);
}

/** A plaintext note can start with v1:, so backfill checks the full ciphertext shape. */
export const isEncrypted = (value: string) => encryptedPattern.test(value);

export function encryptField({ id, key }: DataKey, text: string) {
  return [fieldVersion, id, ...seal(key, Buffer.from(text, "utf8"))].join(":");
}

/** Allow legacy plaintext during backfill but fail closed on a mismatched key ID. */
export function decryptField({ id, key }: DataKey, value: string) {
  if (!value.startsWith(fieldPrefix)) return value;
  const [, keyId, ...parts] = value.split(":");
  if (parts.length !== 3) throw new CipherError("An encrypted value is malformed.");
  if (keyId !== id) throw new CipherError("An encrypted value belongs to another data key.");
  return open(key, parts).toString("utf8");
}
