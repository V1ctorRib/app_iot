// RF10: cadastro de usuarios, areas, salas e rotas (somente administrador). Funciona no app e na web.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, mensagemDeErro } from "../../../api/cliente";
import type { AreaResumo, Perfil, UsuarioDto as Usuario } from "@botoeira/contrato";
import {
  Botao,
  Campo,
  Cartao,
  Mensagem,
  Segmentos,
  Selo,
  Titulo,
  Vazio,
  estilos,
} from "../../../componentes/ui";
import { useSessao } from "../../../sessao/SessaoContext";
import { cores, espaco, raio } from "../../../tema";

type Secao = "usuarios" | "areas" | "salas" | "rotas";
type Area = AreaResumo & { ativa: boolean };
type Sala = { id: string; codigo: string; nome: string; ativa: boolean };
type Rota = { id: string; padrao: string; prioridadeMinima: string | null; area: AreaResumo };

export default function Admin() {
  const { usuario } = useSessao();
  const [secao, setSecao] = useState<Secao>("usuarios");
  if (usuario?.perfil !== "administrador")
    return <Vazio icone="lock-closed" texto="Somente administradores" />;
  return (
    <ScrollView
      style={estilos.tela}
      contentContainerStyle={[estilos.conteudo, { maxWidth: 960 }]}
      keyboardShouldPersistTaps="handled"
    >
      <Titulo subtitulo="Usuários, áreas, salas e rotas dos pedidos">Cadastros</Titulo>
      <Segmentos<Secao>
        valor={secao}
        aoMudar={setSecao}
        opcoes={[
          { valor: "usuarios", rotulo: "Usuários", icone: "people" },
          { valor: "areas", rotulo: "Áreas", icone: "layers" },
          { valor: "salas", rotulo: "Salas", icone: "business" },
          { valor: "rotas", rotulo: "Rotas", icone: "git-branch" },
        ]}
      />
      {secao === "usuarios" && <Usuarios />}
      {secao === "areas" && <Areas />}
      {secao === "salas" && <Salas />}
      {secao === "rotas" && <Rotas />}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
function useAdmin<T>(chave: string) {
  return useQuery({
    queryKey: ["admin", chave],
    queryFn: () => api.requisicao<T[]>("GET", `/admin/${chave}`),
  });
}

function useSalvar(chave: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { metodo: "POST" | "PATCH" | "DELETE"; caminho: string; corpo?: unknown }) =>
      api.requisicao(v.metodo, v.caminho, v.corpo),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["areas"] });
      qc.invalidateQueries({ queryKey: ["botoeiras"] });
    },
    meta: { chave },
  });
}

function Escolha<T extends string>({
  opcoes,
  valor,
  aoMudar,
}: {
  opcoes: { valor: T; rotulo: string }[];
  valor: T[];
  aoMudar: (v: T[]) => void;
}) {
  return (
    <View style={estilos.linha}>
      {opcoes.map((o) => {
        const marcado = valor.includes(o.valor);
        return (
          <Pressable
            key={o.valor}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: marcado }}
            onPress={() =>
              aoMudar(marcado ? valor.filter((x) => x !== o.valor) : [...valor, o.valor])
            }
            style={[
              s.chip,
              marcado && { backgroundColor: cores.primaria, borderColor: cores.primaria },
            ]}
          >
            <Text style={{ color: marcado ? "#FFF" : cores.texto, fontWeight: "600" }}>
              {marcado ? "✓ " : ""}
              {o.rotulo}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
function Usuarios() {
  const usuarios = useAdmin<Usuario>("usuarios");
  const areas = useAdmin<Area>("areas");
  const salvar = useSalvar("usuarios");
  const [editando, setEditando] = useState<Usuario | "novo" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  if (editando)
    return (
      <FormUsuario
        usuario={editando === "novo" ? null : editando}
        areas={areas.data ?? []}
        aoFechar={(texto) => {
          setEditando(null);
          setMsg(texto ?? null);
        }}
      />
    );

  return (
    <View style={{ gap: espaco.m }}>
      <Botao titulo="+ Novo usuário" onPress={() => setEditando("novo")} />
      <Mensagem texto={msg} tipo="sucesso" />
      <Mensagem texto={usuarios.error ? mensagemDeErro(usuarios.error) : null} />
      {(usuarios.data ?? []).map((u) => (
        <Cartao key={u.id} estilo={!u.ativo ? { opacity: 0.6 } : undefined}>
          <Text style={estilos.textoForte}>{u.nome}</Text>
          <Text style={estilos.textoSuave}>{u.email}</Text>
          <View style={estilos.linha}>
            <Selo texto={u.perfil} cor={cores.primaria} fundo="#E0F2F5" />
            {!u.ativo && <Selo texto="Inativo" cor={cores.perigo} fundo={cores.perigoFundo} />}
            {u.areas.map((a) => (
              <Selo key={a.id} texto={a.nome} cor={cores.suave} fundo="#EAECF0" />
            ))}
          </View>
          <View style={estilos.linha}>
            <Botao titulo="Editar" variante="secundaria" onPress={() => setEditando(u)} />
            <Botao
              titulo={u.ativo ? "Desativar" : "Reativar"}
              variante={u.ativo ? "perigo" : "sucesso"}
              carregando={salvar.isPending}
              onPress={() =>
                salvar.mutate(
                  {
                    metodo: "PATCH",
                    caminho: `/admin/usuarios/${u.id}`,
                    corpo: { ativo: !u.ativo },
                  },
                  { onError: (e) => setMsg(mensagemDeErro(e)) },
                )
              }
            />
          </View>
        </Cartao>
      ))}
    </View>
  );
}

function FormUsuario({
  usuario,
  areas,
  aoFechar,
}: {
  usuario: Usuario | null;
  areas: Area[];
  aoFechar: (msg?: string) => void;
}) {
  const salvar = useSalvar("usuarios");
  const [nome, setNome] = useState(usuario?.nome ?? "");
  const [email, setEmail] = useState(usuario?.email ?? "");
  const [senha, setSenha] = useState("");
  const [perfil, setPerfil] = useState<Perfil>(usuario?.perfil ?? "agente");
  const [areaIds, setAreaIds] = useState<string[]>(usuario?.areas.map((a) => a.id) ?? []);
  const [erro, setErro] = useState<string | null>(null);

  function enviar() {
    setErro(null);
    const corpo = usuario
      ? { nome, perfil, areaIds, ...(senha ? { senha } : {}) }
      : { nome, email, senha, perfil, areaIds };
    salvar.mutate(
      {
        metodo: usuario ? "PATCH" : "POST",
        caminho: usuario ? `/admin/usuarios/${usuario.id}` : "/admin/usuarios",
        corpo,
      },
      {
        onSuccess: () => aoFechar(usuario ? "Usuário atualizado." : "Usuário criado."),
        onError: (e) => setErro(mensagemDeErro(e)),
      },
    );
  }

  return (
    <Cartao>
      <Text style={estilos.textoForte}>{usuario ? "Editar usuário" : "Novo usuário"}</Text>
      <Campo rotulo="Nome" value={nome} onChangeText={setNome} />
      {!usuario && (
        <Campo
          rotulo="E-mail"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
      )}
      <Campo
        rotulo={usuario ? "Nova senha (deixe vazio para manter)" : "Senha (mín. 8 caracteres)"}
        value={senha}
        onChangeText={setSenha}
        secureTextEntry
      />
      <Text style={estilos.textoNormal}>Perfil</Text>
      <Segmentos<Perfil>
        valor={perfil}
        aoMudar={setPerfil}
        opcoes={[
          { valor: "agente", rotulo: "Agente" },
          { valor: "gestor", rotulo: "Gestor" },
          { valor: "administrador", rotulo: "Admin" },
        ]}
      />
      <Text style={estilos.textoNormal}>Áreas que atende</Text>
      <Escolha
        valor={areaIds}
        aoMudar={setAreaIds}
        opcoes={areas.filter((a) => a.ativa).map((a) => ({ valor: a.id, rotulo: a.nome }))}
      />
      <Text style={estilos.textoSuave}>
        Agente só vê os chamados dessas áreas. Gestor e administrador veem todas; a área define quem
        recebe push.
      </Text>
      <Mensagem texto={erro} />
      <View style={estilos.linha}>
        <Botao titulo="Salvar" onPress={enviar} carregando={salvar.isPending} />
        <Botao titulo="Cancelar" variante="secundaria" onPress={() => aoFechar()} />
      </View>
    </Cartao>
  );
}

// ---------------------------------------------------------------------------
function Areas() {
  const areas = useAdmin<Area>("areas");
  const salvar = useSalvar("areas");
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  return (
    <View style={{ gap: espaco.m }}>
      <Cartao>
        <Text style={estilos.textoForte}>Nova área</Text>
        <Campo
          rotulo="Código (ex.: recepcao)"
          value={codigo}
          onChangeText={setCodigo}
          autoCapitalize="none"
        />
        <Campo rotulo="Nome" value={nome} onChangeText={setNome} />
        <Mensagem texto={erro} />
        <Botao
          titulo="Criar área"
          carregando={salvar.isPending}
          onPress={() =>
            salvar.mutate(
              { metodo: "POST", caminho: "/admin/areas", corpo: { codigo, nome } },
              {
                onSuccess: () => {
                  setCodigo("");
                  setNome("");
                  setErro(null);
                },
                onError: (e) => setErro(mensagemDeErro(e)),
              },
            )
          }
        />
      </Cartao>
      {(areas.data ?? []).map((a) => (
        <Cartao key={a.id} estilo={!a.ativa ? { opacity: 0.6 } : undefined}>
          <View style={s.linhaEntre}>
            <View>
              <Text style={estilos.textoForte}>{a.nome}</Text>
              <Text style={estilos.textoSuave}>
                {a.codigo}
                {a.ativa ? "" : " • inativa"}
              </Text>
            </View>
            {!["triagem", "gestao"].includes(a.codigo) && (
              <Botao
                titulo={a.ativa ? "Desativar" : "Ativar"}
                variante="secundaria"
                onPress={() =>
                  salvar.mutate(
                    {
                      metodo: "PATCH",
                      caminho: `/admin/areas/${a.id}`,
                      corpo: { ativa: !a.ativa },
                    },
                    { onError: (e) => setErro(mensagemDeErro(e)) },
                  )
                }
              />
            )}
          </View>
        </Cartao>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
function Salas() {
  const salas = useAdmin<Sala>("salas");
  const salvar = useSalvar("salas");
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  return (
    <View style={{ gap: espaco.m }}>
      <Cartao>
        <Text style={estilos.textoForte}>Nova sala</Text>
        <Campo
          rotulo="Código (igual ao SALA_ID da botoeira, ex.: sala-04)"
          value={codigo}
          onChangeText={setCodigo}
          autoCapitalize="none"
        />
        <Campo
          rotulo="Nome exibido (máx. 8 caracteres)"
          value={nome}
          onChangeText={setNome}
          maxLength={8}
        />
        <Mensagem texto={erro} />
        <Botao
          titulo="Criar sala"
          carregando={salvar.isPending}
          onPress={() =>
            salvar.mutate(
              { metodo: "POST", caminho: "/admin/salas", corpo: { codigo, nome } },
              {
                onSuccess: () => {
                  setCodigo("");
                  setNome("");
                  setErro(null);
                },
                onError: (e) => setErro(mensagemDeErro(e)),
              },
            )
          }
        />
      </Cartao>
      {(salas.data ?? []).map((x) => (
        <Cartao key={x.id} estilo={!x.ativa ? { opacity: 0.6 } : undefined}>
          <View style={s.linhaEntre}>
            <View>
              <Text style={estilos.textoForte}>{x.nome}</Text>
              <Text style={estilos.textoSuave}>
                {x.codigo}
                {x.ativa ? "" : " • inativa"}
              </Text>
            </View>
            <Botao
              titulo={x.ativa ? "Desativar" : "Ativar"}
              variante="secundaria"
              onPress={() =>
                salvar.mutate({
                  metodo: "PATCH",
                  caminho: `/admin/salas/${x.id}`,
                  corpo: { ativa: !x.ativa },
                })
              }
            />
          </View>
        </Cartao>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
function Rotas() {
  const rotas = useAdmin<Rota>("rotas");
  const areas = useAdmin<Area>("areas");
  const salvar = useSalvar("rotas");
  const [padrao, setPadrao] = useState("");
  const [areaIds, setAreaIds] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  async function criar() {
    setErro(null);
    if (!padrao.trim() || !areaIds.length)
      return setErro("Informe o código do pedido e pelo menos uma área.");
    try {
      for (const areaId of areaIds)
        await salvar.mutateAsync({
          metodo: "POST",
          caminho: "/admin/rotas",
          corpo: { padrao, areaId },
        });
      setPadrao("");
      setAreaIds([]);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }

  return (
    <View style={{ gap: espaco.m }}>
      <Cartao>
        <Text style={estilos.textoForte}>Nova rota</Text>
        <Text style={estilos.textoSuave}>
          Liga o código enviado pela botoeira (ex.: limpeza) ou um prefixo (ex.: manut_*) a uma ou
          mais áreas. Pedido sem rota vai para a Triagem.
        </Text>
        <Campo
          rotulo="Código ou prefixo"
          value={padrao}
          onChangeText={setPadrao}
          autoCapitalize="none"
          placeholder="ex.: ar_*"
        />
        <Escolha
          valor={areaIds}
          aoMudar={setAreaIds}
          opcoes={(areas.data ?? [])
            .filter((a) => a.ativa)
            .map((a) => ({ valor: a.id, rotulo: a.nome }))}
        />
        <Mensagem texto={erro} />
        <Botao titulo="Criar rota" onPress={criar} carregando={salvar.isPending} />
      </Cartao>
      {(rotas.data ?? []).map((r) => (
        <Cartao key={r.id}>
          <View style={s.linhaEntre}>
            <View style={{ flex: 1 }}>
              <Text style={estilos.textoForte}>{r.padrao}</Text>
              <Text style={estilos.textoNormal}>
                → {r.area.nome}
                {r.prioridadeMinima === "alta" ? " (só prioridade alta)" : ""}
              </Text>
            </View>
            <Botao
              titulo="Remover"
              variante="perigo"
              onPress={() => salvar.mutate({ metodo: "DELETE", caminho: `/admin/rotas/${r.id}` })}
            />
          </View>
        </Cartao>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  chip: {
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio,
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: "center",
    backgroundColor: cores.cartao,
  },
  linhaEntre: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: espaco.m,
  },
});
