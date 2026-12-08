/** Relogio injetavel: os testes andam no tempo sem esperar (agendador, escalonamento, turnos). */
export interface Relogio {
  agora(): Date;
}

export const relogioDoSistema: Relogio = { agora: () => new Date() };
