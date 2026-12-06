// Entrar, aceitar um convite e redefinir a senha. As três abrem fora do casco, sem sessão.
import { mensagemDeErro } from "@botoeira/cliente-api";
import { Banner, Botao, Campo, Card, Entrada as CampoTexto } from "@botoeira/design-system";
import { endpoints } from "@botoeira/contrato";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { cliente } from "../../api";
import { useSessao } from "../../sessao";

function Moldura({ titulo, children }: { titulo: ReactNode; children: ReactNode }) {
  return (
    <main className="raiz ceu grid min-h-screen place-items-center p-6">
      <Card className="w-full max-w-sm gap-5 p-8 shadow-float">
        <div className="flex flex-col gap-3">
          <span className="tile tile-g bg-ink font-bold text-on-ink">B</span>
          <h1 className="t-headline">
            Botoeira <span className="text-ink-muted-sky">Hub Goiás</span>
          </h1>
          <p className="t-corpo-sm suave">{titulo}</p>
        </div>
        {children}
      </Card>
    </main>
  );
}

/** Regras da senha, iguais às do servidor (que confere de novo). */
const senhaFraca = (s: string) => (s.length < 8 ? "Use pelo menos 8 caracteres." : null);

export function Entrar() {
  const { eu, entrar } = useSessao();
  const navegar = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (eu) return <Navigate to="/" replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await entrar(email, senha);
      navegar("/", { replace: true });
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Moldura titulo="Console da operação e da gestão">
      <form className="flex flex-col gap-4" onSubmit={enviar}>
        <Campo rotulo="E-mail">
          <CampoTexto
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Campo>
        <Campo rotulo="Senha">
          <CampoTexto
            type="password"
            autoComplete="current-password"
            required
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
          />
        </Campo>
        {erro && (
          <p className="t-corpo-sm texto-vermelho" role="alert">
            {erro}
          </p>
        )}
        <Botao type="submit" variante="primario" grande disabled={enviando}>
          {enviando ? "Entrando…" : "Entrar"}
        </Botao>
      </form>
      <p className="t-legenda">
        Esqueceu a senha? Peça ao administrador um link de redefinição. Painel de parede?{" "}
        <Link to="/painel">Entre com o código</Link>.
      </p>
    </Moldura>
  );
}

/** Convite (definir a primeira senha) ou redefinição: o token vem no link. */
function DefinirSenha({ tipo }: { tipo: "convite" | "redefinicao" }) {
  const [busca] = useSearchParams();
  const token = busca.get("token") ?? "";
  const { recarregar } = useSessao();
  const navegar = useNavigate();
  const [senha, setSenha] = useState("");
  const [repetida, setRepetida] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const fraca = senhaFraca(senha);
    if (fraca) return setErro(fraca);
    if (senha !== repetida) return setErro("As duas senhas não são iguais.");
    setErro(null);
    try {
      if (tipo === "convite") {
        await cliente.adotar(
          await cliente.chamar(endpoints.aceitarConvite, { corpo: { token, senha } }),
        );
        await recarregar();
        navegar("/", { replace: true });
      } else {
        await cliente.chamar(endpoints.redefinirSenha, { corpo: { token, senha } });
        setPronto(true);
      }
    } catch (err) {
      setErro(mensagemDeErro(err));
    }
  }

  if (!token)
    return (
      <Moldura titulo="Link incompleto">
        <Banner
          cor="laranja"
          titulo="Falta o código do link"
          texto="Abra o link inteiro que você recebeu, ou peça outro ao administrador."
        />
      </Moldura>
    );
  if (pronto)
    return (
      <Moldura titulo="Senha redefinida">
        <Banner
          cor="verde"
          titulo="Pronto"
          texto="Entre com a senha nova. As outras sessões foram encerradas."
        />
        <Link className="btn btn-primario" to="/entrar">
          Entrar
        </Link>
      </Moldura>
    );
  return (
    <Moldura
      titulo={tipo === "convite" ? "Crie a sua senha para começar" : "Escolha uma senha nova"}
    >
      <form className="flex flex-col gap-4" onSubmit={enviar}>
        <Campo rotulo="Senha" ajuda="Pelo menos 8 caracteres.">
          <CampoTexto
            type="password"
            autoComplete="new-password"
            required
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
          />
        </Campo>
        <Campo rotulo="Repita a senha">
          <CampoTexto
            type="password"
            autoComplete="new-password"
            required
            value={repetida}
            onChange={(e) => setRepetida(e.target.value)}
          />
        </Campo>
        {erro && (
          <p className="t-corpo-sm texto-vermelho" role="alert">
            {erro}
          </p>
        )}
        <Botao type="submit" variante="primario" grande>
          {tipo === "convite" ? "Criar senha e entrar" : "Salvar a senha"}
        </Botao>
      </form>
    </Moldura>
  );
}

export const AceitarConvite = () => <DefinirSenha tipo="convite" />;
export const RedefinirSenha = () => <DefinirSenha tipo="redefinicao" />;
