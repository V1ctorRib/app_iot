import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Db } from "./db.js";

const PASTA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations");

/** Aplica, em ordem, os arquivos .sql de apps/api/migrations ainda nao aplicados. */
export async function migrar(
  db: Db,
  log: (msg: string) => void = () => undefined,
): Promise<string[]> {
  await db.query(`CREATE TABLE IF NOT EXISTS migracoes (
    nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())`);
  const feitas = new Set(
    (await db.query<{ nome: string }>("SELECT nome FROM migracoes")).rows.map((r) => r.nome),
  );
  const arquivos = (await readdir(PASTA)).filter((f) => f.endsWith(".sql")).sort();
  const aplicadas: string[] = [];

  for (const nome of arquivos) {
    if (feitas.has(nome)) continue;
    const sql = await readFile(join(PASTA, nome), "utf8");
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query(sql);
      await c.query("INSERT INTO migracoes (nome) VALUES ($1)", [nome]);
      await c.query("COMMIT");
      log(`migracao aplicada: ${nome}`);
      aplicadas.push(nome);
    } catch (e) {
      await c.query("ROLLBACK").catch(() => undefined);
      throw new Error(`Falha na migracao ${nome}: ${(e as Error).message}`);
    } finally {
      c.release();
    }
  }
  return aplicadas;
}
