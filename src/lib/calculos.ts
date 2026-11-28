// Regras de cálculo do Extuder — funções puras, idênticas em todas as versões.
// Fonte: EXTUDER_INSTRUCOES.md, seção <regras_de_calculo>.

export type Categoria = 'provas' | 'trabalhos' | 'extras';
export type Modo = 'soma' | 'media';

export interface Horario {
  dia_semana: number; // 1=seg … 6=sáb
  slot: number; // 1–16
  tipo: 'T' | 'P';
}

export interface Avaliacao {
  id: string;
  nome: string;
  data: string | null; // aaaa-mm-dd
  valor_pontos: number;
  nota: number | null;
}

export interface Bloco {
  id: string;
  categoria: Categoria;
  valor_na_nota: number;
  pontos_totais: number;
  modo: Modo;
  avaliacoes: Avaliacao[];
}

export const SLOTS_UFOP: { slot: number; inicio: string; fim: string }[] = [
  { slot: 1, inicio: '07:30', fim: '08:20' },
  { slot: 2, inicio: '08:20', fim: '09:10' },
  { slot: 3, inicio: '09:20', fim: '10:10' },
  { slot: 4, inicio: '10:10', fim: '11:00' },
  { slot: 5, inicio: '11:10', fim: '12:00' },
  { slot: 6, inicio: '12:00', fim: '12:50' },
  { slot: 7, inicio: '13:30', fim: '14:20' },
  { slot: 8, inicio: '14:20', fim: '15:10' },
  { slot: 9, inicio: '15:20', fim: '16:10' },
  { slot: 10, inicio: '16:10', fim: '17:00' },
  { slot: 11, inicio: '17:10', fim: '18:00' },
  { slot: 12, inicio: '18:00', fim: '18:50' },
  { slot: 13, inicio: '19:00', fim: '19:50' },
  { slot: 14, inicio: '19:50', fim: '20:40' },
  { slot: 15, inicio: '21:00', fim: '21:50' },
  { slot: 16, inicio: '21:50', fim: '22:40' },
];

const EPS = 1e-9;

// ---------- Datas (sem fuso: trabalha com aaaa-mm-dd como data civil) ----------

function parseData(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

/** Dia da semana no padrão do app: 1=seg … 7=dom. */
export function diaSemana(iso: string): number {
  const js = parseData(iso).getUTCDay(); // 0=dom
  return js === 0 ? 7 : js;
}

/** Quantas vezes o dia da semana (1=seg…7=dom) ocorre entre inicio e fim, inclusive. */
export function ocorrenciasDoDia(inicio: string, fim: string, dia: number): number {
  const a = parseData(inicio).getTime();
  const b = parseData(fim).getTime();
  if (b < a) return 0;
  const totalDias = Math.round((b - a) / 86400000) + 1;
  const primeiro = diaSemana(inicio);
  const desloc = (dia - primeiro + 7) % 7;
  if (desloc >= totalDias) return 0;
  return Math.floor((totalDias - 1 - desloc) / 7) + 1;
}

/** Data formatada dd/mm/aaaa. */
export function formatarData(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

// ---------- 1. Carga horária ----------

export function cargaHoraria(horarios: Horario[], inicio: string, fim: string): number {
  const slotsPorDia = new Map<number, number>();
  for (const h of horarios) slotsPorDia.set(h.dia_semana, (slotsPorDia.get(h.dia_semana) ?? 0) + 1);
  let total = 0;
  for (const [dia, slots] of slotsPorDia) total += ocorrenciasDoDia(inicio, fim, dia) * slots;
  return total;
}

// ---------- 2. Faltas ----------

export function limiteFaltas(totalAulas: number, limitePct: number): number {
  return Math.floor((totalAulas * limitePct) / 100 + EPS);
}

export function faltasUsadas(faltasIniciais: number, faltas: { quantidade: number }[]): number {
  return faltasIniciais + faltas.reduce((s, f) => s + f.quantidade, 0);
}

/** "Faltei": 1 falta por slot da matéria naquele dia da semana. */
export function faltasDoDia(horarios: Horario[], dia: number): number {
  return horarios.filter((h) => h.dia_semana === dia).length;
}

export type SituacaoFaltas = 'verde' | 'laranja' | 'vermelho';

export function situacaoFaltas(usadas: number, limite: number): SituacaoFaltas {
  if (limite <= 0) return usadas > 0 ? 'vermelho' : 'verde';
  const pct = usadas / limite;
  if (pct >= 1 - EPS) return 'vermelho';
  if (pct >= 0.75 - EPS) return 'laranja';
  return 'verde';
}

// ---------- 3. Distribuição ----------

export function somaDistribuicao(blocos: Pick<Bloco, 'valor_na_nota'>[]): number {
  return blocos.reduce((s, b) => s + b.valor_na_nota, 0);
}

export function distribuicaoOk(blocos: Pick<Bloco, 'valor_na_nota'>[]): boolean {
  return Math.abs(somaDistribuicao(blocos) - 10) < 1e-6;
}

/** Modo soma: aviso se Σ valor_pontos ≠ pontos_totais. */
export function pontosBatem(bloco: Bloco): boolean {
  if (bloco.categoria === 'extras' || bloco.modo !== 'soma') return true;
  const soma = bloco.avaliacoes.reduce((s, a) => s + a.valor_pontos, 0);
  return Math.abs(soma - bloco.pontos_totais) < 1e-6;
}

// ---------- 4 e 5. Contribuição dos blocos ----------

export function contribuicaoBloco(bloco: Bloco): number {
  const lancadas = bloco.avaliacoes.filter((a) => a.nota !== null).map((a) => a.nota as number);
  if (bloco.categoria === 'extras') {
    return Math.min(lancadas.reduce((s, n) => s + n, 0), bloco.valor_na_nota);
  }
  if (lancadas.length === 0) return 0;
  if (bloco.modo === 'soma') {
    if (bloco.pontos_totais <= 0) return 0;
    return (lancadas.reduce((s, n) => s + n, 0) / bloco.pontos_totais) * bloco.valor_na_nota;
  }
  const media = lancadas.reduce((s, n) => s + n, 0) / lancadas.length;
  return (media * bloco.valor_na_nota) / 10;
}

// ---------- 6. Nota parcial e "precisa tirar" ----------

export function notaParcial(blocos: Bloco[]): number {
  return blocos.reduce((s, b) => s + contribuicaoBloco(b), 0);
}

export type PrecisaTirar =
  | { tipo: 'sem_pendentes' }
  | { tipo: 'ja_atingiu'; avaliacao: Avaliacao }
  | { tipo: 'impossivel'; avaliacao: Avaliacao }
  | { tipo: 'nota'; avaliacao: Avaliacao; valor: number; escala: 'soma' | 'media'; maximo: number; texto: string };

/** Próxima avaliação pendente (sem nota), fora dos extras, pela data mais próxima. */
export function proximaPendente(blocos: Bloco[]): { bloco: Bloco; avaliacao: Avaliacao } | null {
  const pend: { bloco: Bloco; avaliacao: Avaliacao }[] = [];
  for (const b of blocos) {
    if (b.categoria === 'extras') continue;
    for (const a of b.avaliacoes) if (a.nota === null) pend.push({ bloco: b, avaliacao: a });
  }
  if (pend.length === 0) return null;
  pend.sort((x, y) => (x.avaliacao.data ?? '9999-12-31').localeCompare(y.avaliacao.data ?? '9999-12-31'));
  return pend[0];
}

/** Nota final num cenário: a avaliação alvo recebe x e as demais pendentes recebem zero. */
function notaNoCenario(blocos: Bloco[], alvoId: string, x: number): number {
  const cenario: Bloco[] = blocos.map((b) => ({
    ...b,
    avaliacoes: b.avaliacoes.map((a) => {
      if (a.id === alvoId) return { ...a, nota: x };
      if (a.nota === null && b.categoria !== 'extras') return { ...a, nota: 0 };
      return a;
    }),
  }));
  return notaParcial(cenario);
}

export function precisaTirar(blocos: Bloco[], mediaAprovacao: number): PrecisaTirar {
  const prox = proximaPendente(blocos);
  if (!prox) return { tipo: 'sem_pendentes' };
  const { bloco, avaliacao } = prox;
  const maximo = bloco.modo === 'soma' ? avaliacao.valor_pontos : 10;
  const alvo = mediaAprovacao - EPS;
  if (notaNoCenario(blocos, avaliacao.id, 0) >= alvo) return { tipo: 'ja_atingiu', avaliacao };
  if (notaNoCenario(blocos, avaliacao.id, maximo) < alvo) return { tipo: 'impossivel', avaliacao };
  let lo = 0;
  let hi = maximo;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (notaNoCenario(blocos, avaliacao.id, mid) >= alvo) hi = mid;
    else lo = mid;
  }
  const valor = Math.min(maximo, Math.ceil(hi * 10 - 1e-6) / 10);
  const escala = bloco.modo === 'soma' ? 'soma' : 'media';
  const texto = escala === 'soma' ? `${formatarNumero(valor)} de ${formatarNumero(maximo)}` : formatarNumero(valor);
  return { tipo: 'nota', avaliacao, valor, escala, maximo, texto };
}

export function textoPrecisaTirar(r: PrecisaTirar): string {
  switch (r.tipo) {
    case 'sem_pendentes':
      return 'Sem avaliações pendentes';
    case 'ja_atingiu':
      return 'Média garantida';
    case 'impossivel':
      return 'Não alcança mais a média';
    case 'nota':
      return `Precisa tirar ${r.texto} na ${r.avaliacao.nome}`;
  }
}

// ---------- Formatação pt-BR ----------

/** 7.5 → "7,5"; 31 → "31"; até 2 casas, sem zeros sobrando. */
export function formatarNumero(n: number): string {
  const arred = Math.round(n * 100) / 100;
  return arred.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

/** Nota com 2 casas fixas: 2.34 → "2,34". */
export function formatarNota(n: number): string {
  return (Math.round(n * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ---------- Aulas do dia (slots seguidos agrupados) ----------

export interface AulaAgrupada {
  materia_id: string;
  tipo: 'T' | 'P';
  slotInicio: number;
  slotFim: number;
  quantidade: number;
  inicio: string;
  fim: string;
}

export function agruparAulasDoDia(horarios: (Horario & { materia_id: string })[], dia: number): AulaAgrupada[] {
  const doDia = horarios.filter((h) => h.dia_semana === dia).sort((a, b) => a.slot - b.slot);
  const grupos: AulaAgrupada[] = [];
  for (const h of doDia) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.materia_id === h.materia_id && ultimo.tipo === h.tipo && ultimo.slotFim === h.slot - 1) {
      ultimo.slotFim = h.slot;
      ultimo.quantidade++;
      ultimo.fim = SLOTS_UFOP[h.slot - 1].fim;
    } else {
      grupos.push({
        materia_id: h.materia_id,
        tipo: h.tipo,
        slotInicio: h.slot,
        slotFim: h.slot,
        quantidade: 1,
        inicio: SLOTS_UFOP[h.slot - 1].inicio,
        fim: SLOTS_UFOP[h.slot - 1].fim,
      });
    }
  }
  return grupos;
}

/** Maior nota final possível: todas as avaliações pendentes (fora extras) com nota máxima. */
export function notaMaximaPossivel(blocos: Bloco[]): number {
  const cenario: Bloco[] = blocos.map((b) => ({
    ...b,
    avaliacoes: b.avaliacoes.map((a) => {
      if (a.nota !== null || b.categoria === 'extras') return a;
      return { ...a, nota: b.modo === 'soma' ? a.valor_pontos : 10 };
    }),
  }));
  return notaParcial(cenario);
}

/** Nota que ainda pode ser conquistada nas avaliações pendentes. */
export function aindaEmJogo(blocos: Bloco[]): number {
  return Math.max(0, notaMaximaPossivel(blocos) - notaParcial(blocos));
}

/** Dias corridos de hoje até a data (aaaa-mm-dd). */
export function diasAte(hoje: string, data: string): number {
  return Math.round((parseData(data).getTime() - parseData(hoje).getTime()) / 86400000);
}
