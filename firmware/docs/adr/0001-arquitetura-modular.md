# ADR-0001: Arquitetura modular (monólito modular + portas e adaptadores)

- **Status:** aceito
- **Data:** 2026-12-03

## Contexto

O firmware da botoeira nasceu como um único arquivo de ~650 linhas, misturando regra de negócio (ciclo do chamado), interface (TFT), hardware (botões, LEDs, buzzer) e rede (Wi-Fi/MQTT). Forças que pesam na decisão:

| Força | Peso |
|---|---|
| Evolução: novos tipos de ajuda, novas salas, trocar display/broker, futuro painel da segurança | alto |
| Testabilidade: hoje só dá para testar no simulador | alto |
| Memória/CPU do ESP32 (sem heap pesado, sem frameworks) | médio |
| Equipe pequena, domínio ainda em descoberta (fase de protótipo) | alto |
| Simplicidade de build no Wokwi/PlatformIO | alto |

## Decisão

**Monólito modular** (um único firmware, módulos com fronteiras explícitas) usando **portas e adaptadores** (hexagonal pragmática):

```
src/
  main.cpp                 raiz de composição: instancia e liga os módulos (sem regra de negócio)
  config/                  Config.h (sala, rede, pinos, tempos), Log.h   -> transversal
  dominio/                 regras puras, sem Arduino: Estado, Menu/Catalogo, Navegacao
  aplicacao/               casos de uso: ChamadoService, MenuController
    portas/                interfaces: IMensageria, IRelogio, IConectividade,
                           ITela, IChamadoEventos, IEventosRede
  adaptadores/             tudo que toca hardware/rede (implementa as portas)
    entrada/               Joystick (ver ADR-0002; antes, Botao com interrupção + debounce)
    saida/                 TelaLvgl e PainelIli9341 (ADR-0004; os LEDs e o buzzer saíram, ADR-0002)
    rede/                  Rede (Wi-Fi + MQTT), RelogioNtp
test/                      testes no PC (env:native): test_navegacao, test_chamado, stubs/
tools/                     verificar_arquitetura.py (fitness function)
docs/adr/                  decisões de arquitetura
docs/legado/               versão monolítica original (referência, não compilada)
```

**Regra de dependência** (sempre para dentro): `adaptadores → aplicacao → dominio`. `config/` é transversal. `dominio` não inclui nada de plataforma (`Arduino.h`, WiFi, TFT…). `aplicacao` só conhece **interfaces** (portas). Um adaptador **não** inclui outro adaptador.

### Onde mexer para cada mudança

| Quero... | Mexo em |
|---|---|
| Novo tipo de ajuda / mudar texto do menu | `dominio/Catalogo.cpp` |
| Mudar regra (anti-spam, reenvios, fluxo do chamado) | `aplicacao/ChamadoService.cpp` |
| Mudar navegação/telas | `aplicacao/MenuController.cpp`, `dominio/Navegacao.cpp` |
| Mudar visual do display | `adaptadores/saida/TelaLvgl.cpp` (confira com `tools/previa_tela/gerar.sh`) |
| Trocar MQTT por outro protocolo/broker | novo adaptador de `IMensageria` em `adaptadores/rede/` |
| Trocar display (ex.: OLED) | novo `Painel` em `adaptadores/saida/` (ou um adaptador de `ITela`) |
| Outra sala, pinos, tempos, rede | `config/Config.h` |
| Onde o chamado fica guardado entre reinícios | novo adaptador de `IPersistencia` em `adaptadores/armazenamento/` |

## Alternativas consideradas

1. **Arquivo único (.ino/main.cpp)** — mais simples agora, mas já era difícil de testar e de alterar sem efeitos colaterais. *Rejeitada.*
2. **Camadas simples sem portas** (ex.: `ui/`, `rede/`, `logica/` chamando-se diretamente) — menos código, porém a lógica continua acoplada a Arduino/MQTT/TFT e não roda em teste no PC. *Rejeitada.*
3. **Bibliotecas PlatformIO (`lib/`) por módulo + FreeRTOS tasks** — fronteiras impostas pelo build, mas mais complexidade de configuração para o ganho atual. *Adiável:* a estrutura atual permite migrar cada pasta para `lib/` depois sem mudar o código.

## Consequências

**Positivas**
- Regra de negócio testável no PC sem placa (`pio test -e native`).
- Trocar tela, broker ou hardware não toca na regra do chamado.
- Cada pasta tem uma responsabilidade; fácil achar onde mexer.

**Negativas / custos**
- Mais arquivos e interfaces (chamadas virtuais) que o monólito — custo de CPU/RAM desprezível para este uso.
- Fluxo de eventos indireto (service → `IChamadoEventos` → controller) exige ler o contrato das portas.
- Quem adicionar código precisa respeitar a regra de dependência.

**Riscos e mitigação**
- Erosão da arquitetura com o tempo → `python tools/verificar_arquitetura.py` (fitness function) deve rodar no CI/pre-commit e falha se `dominio`/`aplicacao` incluírem plataforma ou se a direção das dependências for violada.

## Nota (Fase 2): memória que sobrevive ao reinício

Para o chamado não se perder numa queda de energia, entrou a porta `IPersistencia`, com o
adaptador `PersistenciaNvs` (NVS do ESP32, via `Preferences`). Segue a mesma regra das outras
portas: o `ChamadoService` decide **o que** guardar e **quando** (chamado ativo, cancelamento
pendente e contador de ids), e o adaptador só grava. Os blocos gravados levam `VERSAO_MEMORIA`:
mudou o formato, sobe a versão, e a gravação antiga é descartada ao ligar. `Preferences` e `nvs` entraram na lista de plataforma do
`verificar_arquitetura.py`, então `dominio` e `aplicacao` não podem incluí-los. Os testes nativos
usam uma `FakePersistencia` (`test/fakes/PortasFalsas.h`) e simulam o reinício criando um
`ChamadoService` novo sobre a mesma memória falsa.

A NVS distribui as gravações pela flash. No pior caso (reenvio a cada 2 min sem resposta), são
cerca de 720 gravações por dia, bem dentro do que a NVS suporta.

## Evolução prevista (não implementar ainda — YAGNI)

- **Painel da segurança / backend**: módulo irmão no repositório (ex.: `painel/`), comunicando só pelo contrato MQTT (tópicos e JSON descritos em `adaptadores/rede/Rede.h`). Registrar novo ADR quando começar.
- Versionar o payload JSON (`"v":1`) antes de existirem firmwares em campo.
- Autenticação por dispositivo (mTLS/usuário MQTT) ao sair do broker público.
