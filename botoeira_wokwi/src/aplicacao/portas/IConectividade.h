#pragma once
// Porta de SAIDA (consulta): estado da conexao, usado por tela e LEDs.

class IConectividade {
 public:
  virtual ~IConectividade() {}
  virtual bool wifiConectado() = 0;
  virtual bool brokerConectado() = 0;
};
