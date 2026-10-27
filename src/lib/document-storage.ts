import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

export interface DocumentStorage {
  put(data: Buffer): Promise<string>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}
export class LocalDocumentStorage implements DocumentStorage {
  constructor(private readonly directory = process.env.DOCUMENT_STORAGE_PATH ?? "./storage/documents") {
    const resolved = path.resolve(/* turbopackIgnore: true */ directory); const publicRoot = path.resolve("public");
    const comparable = (value: string) => process.platform === "win32" ? value.toLowerCase() : value;
    if (comparable(resolved) === comparable(publicRoot) || comparable(resolved).startsWith(comparable(publicRoot) + path.sep)) throw new Error("Documentos privados não podem ser armazenados dentro de public.");
  }
  private file(key: string) {
    if (!/^[a-f0-9-]{36}\.pdf$/.test(key)) throw new Error("Chave de documento inválida.");
    return path.join(path.resolve(this.directory), key);
  }
  async put(data: Buffer) {
    const key = `${randomUUID()}.pdf`;
    await mkdir(path.resolve(this.directory), { recursive: true });
    try { await writeFile(this.file(key), data, { flag: "wx", mode: 0o600 }); }
    catch (error) {
      // Uma gravação interrompida pode deixar um arquivo parcial sem chave retornada.
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") await this.remove(key);
      throw error;
    }
    return key;
  }
  read(key: string) { return readFile(this.file(key)); }
  async remove(key: string) {
    try { await unlink(this.file(key)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
}
