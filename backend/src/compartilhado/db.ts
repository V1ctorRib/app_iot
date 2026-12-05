import pg from 'pg';

export type Db = pg.Pool;
export type Executor = pg.Pool | pg.PoolClient;

export function criarPool(url: string): Db {
  return new pg.Pool({ connectionString: url, max: 10 });
}

/** Executa `fn` dentro de uma transacao (COMMIT no sucesso, ROLLBACK no erro). */
export async function emTransacao<T>(db: Db, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

export function ehViolacaoUnica(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === '23505';
}
