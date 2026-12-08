# Versão com três botões (CIMA / BAIXO / OK)

Até a troca pelo joystick ([ADR-0002](../../adr/0002-entrada-por-joystick.md)), a sala navegava com
três botões físicos. Esta pasta guarda essa versão como referência. Ela não é compilada.

| Arquivo             | Era                                                                    |
| ------------------- | ---------------------------------------------------------------------- |
| `Botao.h.txt`       | `src/adaptadores/entrada/Botao.h`: interrupção, debounce e repetição ao segurar |
| `Botao.cpp.txt`     | `src/adaptadores/entrada/Botao.cpp`                                    |
| `main.cpp.txt`      | `src/main.cpp`: três `Botao` e o reinício com CIMA + BAIXO por 5 s     |
| `diagram.json.txt`  | `diagram.json` do Wokwi com os três botões                             |

Os pinos eram, no `src/config/Config.h`:

```cpp
#define PIN_BTN_CIMA      13
#define PIN_BTN_BAIXO     12
#define PIN_BTN_OK        14
```

Para voltar aos botões, copie `Botao.h.txt` e `Botao.cpp.txt` de volta (tirando o `.txt`),
recoloque os três pinos no `Config.h` e troque o joystick pelos três `Botao` no `main.cpp`. O
`main.cpp.txt` é de quando ainda havia LEDs e buzzer: use dele só a parte dos botões. O
`MenuController` aceita os mesmos eventos de antes (`aoMover` e `aoSelecionar`). O histórico
completo também está no git, antes do commit que removeu o `Botao`.
