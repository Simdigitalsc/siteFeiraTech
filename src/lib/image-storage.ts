import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { imageLimits } from "./admin-validation";

export interface ImageStorage {
  put(data: Buffer): Promise<{ key: string; url: string }>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

export async function prepareProductImage(file: { type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<Buffer> {
  if (!new Set(["image/jpeg", "image/png", "image/webp"]).has(file.type)) throw new Error("Envie apenas imagens JPG, PNG ou WebP.");
  if (!file.size || file.size > imageLimits.bytes) throw new Error("Cada imagem deve ter até 5 MB.");
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.byteLength !== file.size || buffer.byteLength > imageLimits.bytes) throw new Error("Tamanho de imagem inválido.");
  try {
    const image = sharp(buffer, { limitInputPixels: 25_000_000, animated: false });
    const metadata = await image.metadata();
    const expected = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" }[file.type];
    if (metadata.format !== expected || (metadata.pages ?? 1) > 1) throw new Error("Formato inválido.");
    // Reencoda e remove metadados; nunca publica o arquivo original fornecido.
    return await image.rotate().resize(1800, 1800, { fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
  } catch {
    throw new Error("Imagem inválida ou muito grande em dimensões. Envie JPG, PNG ou WebP válido.");
  }
}

export class LocalImageStorage implements ImageStorage {
  constructor(private readonly directory = process.env.IMAGE_STORAGE_PATH ?? "./storage/product-images") {}
  private filePath(key: string) {
    if (!/^[a-f0-9-]{36}\.webp$/.test(key)) throw new Error("Chave de imagem inválida.");
    return path.join(path.resolve(this.directory), key);
  }
  async put(data: Buffer) {
    const key = `${randomUUID()}.webp`;
    await mkdir(path.resolve(this.directory), { recursive: true });
    await writeFile(this.filePath(key), data, { flag: "wx" });
    return { key, url: `/media/products/${key}` };
  }
  read(key: string) { return readFile(this.filePath(key)); }
  async remove(key: string) {
    try { await unlink(this.filePath(key)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
}
