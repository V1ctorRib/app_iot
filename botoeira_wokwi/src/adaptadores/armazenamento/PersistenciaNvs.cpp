#include "adaptadores/armazenamento/PersistenciaNvs.h"
#include "config/Log.h"

static const char* const NAMESPACE      = "botoeira";
static const char* const CH_CHAMADO     = "chamado";
static const char* const CH_CANCELAR    = "cancelar";
static const char* const CH_CONTADOR    = "contador";

void PersistenciaNvs::iniciar() {
  aberto_ = prefs_.begin(NAMESPACE, false);
  if (!aberto_) LOG("[FLASH] Falha ao abrir a NVS: o chamado nao sobrevive a um reinicio.");
}

// Le um bloco gravado. Confere a chave antes (ler uma chave que nao existe gera erro no log da NVS)
// e o tamanho (gravacao de outra versao do firmware e descartada).
bool PersistenciaNvs::lerBloco(const char* chave, void* destino, size_t tamanho) {
  if (!aberto_ || !prefs_.isKey(chave)) return false;
  if (prefs_.getBytesLength(chave) != tamanho) return false;
  return prefs_.getBytes(chave, destino, tamanho) == tamanho;
}

void PersistenciaNvs::apagar(const char* chave) {
  if (aberto_ && prefs_.isKey(chave)) prefs_.remove(chave);
}

bool PersistenciaNvs::lerChamado(ChamadoSalvo& c) {
  if (!lerBloco(CH_CHAMADO, &c, sizeof(c))) return false;
  c.codigo[sizeof(c.codigo) - 1] = '\0';
  c.id[sizeof(c.id) - 1] = '\0';
  return true;
}

void PersistenciaNvs::salvarChamado(const ChamadoSalvo& c) {
  if (aberto_) prefs_.putBytes(CH_CHAMADO, &c, sizeof(c));
}

void PersistenciaNvs::apagarChamado() { apagar(CH_CHAMADO); }

bool PersistenciaNvs::lerCancelamento(CancelamentoSalvo& c) {
  if (!lerBloco(CH_CANCELAR, &c, sizeof(c))) return false;
  c.codigo[sizeof(c.codigo) - 1] = '\0';
  c.id[sizeof(c.id) - 1] = '\0';
  return true;
}

void PersistenciaNvs::salvarCancelamento(const CancelamentoSalvo& c) {
  if (aberto_) prefs_.putBytes(CH_CANCELAR, &c, sizeof(c));
}

void PersistenciaNvs::apagarCancelamento() { apagar(CH_CANCELAR); }

uint32_t PersistenciaNvs::lerContador() {
  return aberto_ ? prefs_.getUInt(CH_CONTADOR, 0) : 0;
}

void PersistenciaNvs::salvarContador(uint32_t n) {
  if (aberto_) prefs_.putUInt(CH_CONTADOR, n);
}
