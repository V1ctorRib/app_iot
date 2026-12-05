// Cria um usuario de teste por area + um gestor (secao 12, "Como validar o isolamento", passo 1).
//   npm run seed:demo            -> senha padrao Demo@2026
//   npm run seed:demo -- MinhaSenha
import { carregarConfig } from "../src/compartilhado/config.js";
import { criarPool } from "../src/compartilhado/db.js";
import { migrar } from "../src/compartilhado/migrar.js";
import { gerarHashSenha } from "../src/modulos/autenticacao/senhas.js";

const senha = process.argv[2] ?? "Demo@2026";
const usuarios = [
  {
    nome: "Agente Segurança",
    email: "seguranca@demo.local",
    perfil: "agente",
    areas: ["seguranca"],
  },
  {
    nome: "Agente Manutenção",
    email: "manutencao@demo.local",
    perfil: "agente",
    areas: ["manutencao"],
  },
  { nome: "Agente Limpeza", email: "limpeza@demo.local", perfil: "agente", areas: ["limpeza"] },
  { nome: "Agente TI", email: "ti@demo.local", perfil: "agente", areas: ["ti"] },
  { nome: "Gestor", email: "gestor@demo.local", perfil: "gestor", areas: ["gestao", "triagem"] },
];

const db = criarPool(carregarConfig().DATABASE_URL);
await migrar(db);
const hash = await gerarHashSenha(senha);
for (const u of usuarios) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE SET nome = EXCLUDED.nome, senha_hash = EXCLUDED.senha_hash,
                                       perfil = EXCLUDED.perfil, ativo = true
     RETURNING id`,
    [u.nome, u.email, hash, u.perfil],
  );
  await db.query("DELETE FROM usuario_areas WHERE usuario_id = $1", [rows[0]!.id]);
  await db.query(
    "INSERT INTO usuario_areas (usuario_id, area_id) SELECT $1, id FROM areas WHERE codigo = ANY($2)",
    [rows[0]!.id, u.areas],
  );
  console.log(`  ${u.email.padEnd(24)} ${u.perfil.padEnd(8)} ${u.areas.join(", ")}`);
}
console.log(`\nUsuarios de demonstracao prontos. Senha: ${senha}`);
await db.end();
