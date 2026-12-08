// Hook PostToolUse do Claude Code: formata com o Prettier o arquivo que acabou de ser editado.
// Formatação é conveniência: qualquer falha aqui é ignorada para não bloquear a edição.
import { execFileSync } from "node:child_process";

let input = "";
for await (const chunk of process.stdin) input += chunk;

try {
  const filePath = JSON.parse(input)?.tool_input?.file_path;
  if (typeof filePath === "string" && filePath.length > 0) {
    const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
    execFileSync("pnpm", ["exec", "prettier", "--write", "--ignore-unknown", filePath], {
      cwd: root,
      stdio: "ignore",
    });
  }
} catch {
  // Sem formatação desta vez.
}
