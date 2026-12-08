// O banco do teste de ponta a ponta. O servidor.ts o recria a cada rodada; os testes só o usam para
// voltar uma conta ao estado de primeiro acesso (o tutorial ainda não visto).
import pg from "pg";

export const URL_BANCO =
  process.env.E2E_DATABASE_URL ?? "postgres://botoeira:botoeira@localhost:5433/botoeira_e2e_teste";

/** Esquece os tutoriais que a pessoa viu: o próximo login é como o primeiro. */
export async function esquecerTutoriais(email: string) {
  const c = new pg.Client({ connectionString: URL_BANCO });
  await c.connect();
  try {
    await c.query(
      "DELETE FROM tutoriais_vistos WHERE usuario_id = (SELECT id FROM usuarios WHERE email = $1)",
      [email],
    );
  } finally {
    await c.end();
  }
}
