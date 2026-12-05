#include "adaptadores/armazenamento/PersistenciaNvs.h"
#include "config/Log.h"

static const char* const NAMESPACE   = "botoeira";
static const char* const CH_CHAMADO  = "chamado";
static const char* const CH_CONTADOR = "contador";

void PersistenciaNvs::iniciar() {
  aberto_ = prefs_.begin(NAMESPACE, false);
  if (!aberto_) LOG("[FLASH] Falha ao abrir a NVS: o chamado nao sobrevive a um reinicio.");
}

bool PersistenciaNvs::lerChamado(ChamadoSalvo& c) {
  if (!aberto_ || prefs_.getBytesLength(CH_CHAMADO) != sizeof(ChamadoSalvo)) return false;
  if (prefs_.getBytes(CH_CHAMADO, &c, sizeof(c)) != sizeof(c)) return false;
  c.codigo[sizeof(c.codigo) - 1] = '\0';
  c.id[sizeof(c.id) - 1] = '\0';
  return true;
}

void PersistenciaNvs::salvarChamado(const ChamadoSalvo& c) {
  if (aberto_) prefs_.putBytes(CH_CHAMADO, &c, sizeof(c));
}

void PersistenciaNvs::apagarChamado() {
  if (aberto_ && prefs_.isKey(CH_CHAMADO)) prefs_.remove(CH_CHAMADO);
}

uint32_t PersistenciaNvs::lerContador() {
  return aberto_ ? prefs_.getUInt(CH_CONTADOR, 0) : 0;
}

void PersistenciaNvs::salvarContador(uint32_t n) {
  if (aberto_) prefs_.putUInt(CH_CONTADOR, n);
}
