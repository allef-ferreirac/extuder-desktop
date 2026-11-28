// Acesso ao banco local (extuder.db, ao lado do .exe).
// Mesmo modelo de dados do EXTUDER_INSTRUCOES.md (<modelo_de_dominio>).

import { invoke } from '@tauri-apps/api/core';

export type Linha = Record<string, unknown>;

export async function consultar<T = Linha>(sql: string, params: unknown[] = []): Promise<T[]> {
  return invoke<T[]>('db_consultar', { sql, params });
}

export async function executar(sql: string, params: unknown[] = []): Promise<{ linhas: number; ultimo_id: number }> {
  return invoke('db_executar', { sql, params });
}

async function lote(sql: string): Promise<void> {
  return invoke('db_lote', { sql });
}

export interface InfoApp {
  pasta: string;
  banco: string;
  ultimo_backup: string | null;
  total_backups: number;
  erro_backup: string | null;
}

export async function infoApp(): Promise<InfoApp> {
  return invoke<InfoApp>('info_app');
}

export function novoId(): string {
  return crypto.randomUUID();
}

const USUARIO = 'local';

// ---------- Esquema (versão 1) ----------

const ESQUEMA_V1 = `
CREATE TABLE IF NOT EXISTS periodos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'local',
  nome TEXT NOT NULL,
  data_inicio TEXT NOT NULL,
  data_fim TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS materias (
  id TEXT PRIMARY KEY,
  periodo_id TEXT NOT NULL REFERENCES periodos(id) ON DELETE CASCADE,
  codigo TEXT NOT NULL,
  turma TEXT,
  nome TEXT NOT NULL,
  predio TEXT,
  cor TEXT NOT NULL DEFAULT '#3B5BDB',
  media_aprovacao REAL NOT NULL DEFAULT 6.0,
  total_aulas_calculado INTEGER NOT NULL DEFAULT 0,
  total_aulas INTEGER NOT NULL DEFAULT 0,
  limite_faltas_pct REAL NOT NULL DEFAULT 25,
  faltas_iniciais INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS horarios (
  id TEXT PRIMARY KEY,
  materia_id TEXT NOT NULL REFERENCES materias(id) ON DELETE CASCADE,
  dia_semana INTEGER NOT NULL CHECK (dia_semana BETWEEN 1 AND 6),
  slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 16),
  tipo TEXT NOT NULL CHECK (tipo IN ('T','P'))
);
CREATE TABLE IF NOT EXISTS blocos (
  id TEXT PRIMARY KEY,
  materia_id TEXT NOT NULL REFERENCES materias(id) ON DELETE CASCADE,
  categoria TEXT NOT NULL CHECK (categoria IN ('provas','trabalhos','extras')),
  valor_na_nota REAL NOT NULL DEFAULT 0,
  pontos_totais REAL NOT NULL DEFAULT 0,
  modo TEXT NOT NULL DEFAULT 'soma' CHECK (modo IN ('soma','media'))
);
CREATE TABLE IF NOT EXISTS avaliacoes (
  id TEXT PRIMARY KEY,
  bloco_id TEXT NOT NULL REFERENCES blocos(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  data TEXT,
  hora TEXT,
  valor_pontos REAL NOT NULL DEFAULT 0,
  conteudo TEXT,
  nota REAL
);
CREATE TABLE IF NOT EXISTS faltas (
  id TEXT PRIMARY KEY,
  materia_id TEXT NOT NULL REFERENCES materias(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  quantidade INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS preferencias_notificacao (
  user_id TEXT PRIMARY KEY,
  avaliacoes_chegando INTEGER NOT NULL DEFAULT 1,
  lancar_nota INTEGER NOT NULL DEFAULT 1,
  risco_faltas INTEGER NOT NULL DEFAULT 1,
  resumo_diario INTEGER NOT NULL DEFAULT 1,
  aula_comecando INTEGER NOT NULL DEFAULT 1,
  hora_resumo TEXT NOT NULL DEFAULT '07:00'
);
CREATE TABLE IF NOT EXISTS notificacoes_enviadas (
  chave TEXT PRIMARY KEY,
  enviada_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_materias_periodo ON materias(periodo_id);
CREATE INDEX IF NOT EXISTS idx_horarios_materia ON horarios(materia_id);
CREATE INDEX IF NOT EXISTS idx_blocos_materia ON blocos(materia_id);
CREATE INDEX IF NOT EXISTS idx_avaliacoes_bloco ON avaliacoes(bloco_id);
CREATE INDEX IF NOT EXISTS idx_faltas_materia ON faltas(materia_id);
INSERT OR IGNORE INTO preferencias_notificacao (user_id) VALUES ('local');
`;

/** Cria/atualiza as tabelas. Cada versão nova do esquema entra aqui, sem apagar dados. */
export async function prepararBanco(): Promise<void> {
  const [{ user_version }] = await consultar<{ user_version: number }>('PRAGMA user_version');
  if (user_version < 1) {
    await lote(`BEGIN; ${ESQUEMA_V1} PRAGMA user_version = 1; COMMIT;`);
  }
}

// ---------- Períodos ----------

export interface Periodo {
  id: string;
  nome: string;
  data_inicio: string;
  data_fim: string;
  ativo: number;
}

export async function listarPeriodos(): Promise<Periodo[]> {
  return consultar<Periodo>('SELECT id, nome, data_inicio, data_fim, ativo FROM periodos ORDER BY data_inicio DESC');
}

export async function ativarPeriodo(id: string): Promise<void> {
  await lote('BEGIN;');
  try {
    await executar('UPDATE periodos SET ativo = 0 WHERE user_id = ?', [USUARIO]);
    await executar('UPDATE periodos SET ativo = 1 WHERE id = ?', [id]);
    await lote('COMMIT;');
  } catch (e) {
    await lote('ROLLBACK;');
    throw e;
  }
}

/** Cria um período e o deixa ativo. Opcionalmente copia matérias e horários de outro (sem avaliações, notas e faltas). */
export async function criarPeriodo(
  dados: { nome: string; data_inicio: string; data_fim: string },
  copiarDe: string | null,
): Promise<string> {
  const id = novoId();
  await lote('BEGIN;');
  try {
    await executar('UPDATE periodos SET ativo = 0 WHERE user_id = ?', [USUARIO]);
    await executar(
      'INSERT INTO periodos (id, user_id, nome, data_inicio, data_fim, ativo) VALUES (?, ?, ?, ?, ?, 1)',
      [id, USUARIO, dados.nome, dados.data_inicio, dados.data_fim],
    );
    if (copiarDe) {
      const materias = await consultar<Linha>('SELECT * FROM materias WHERE periodo_id = ?', [copiarDe]);
      for (const m of materias) {
        const novaMateria = novoId();
        await executar(
          `INSERT INTO materias (id, periodo_id, codigo, turma, nome, predio, cor, media_aprovacao,
             total_aulas_calculado, total_aulas, limite_faltas_pct, faltas_iniciais)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0)`,
          [novaMateria, id, m.codigo, m.turma, m.nome, m.predio, m.cor, m.media_aprovacao, m.limite_faltas_pct],
        );
        const horarios = await consultar<Linha>('SELECT dia_semana, slot, tipo FROM horarios WHERE materia_id = ?', [m.id]);
        for (const h of horarios) {
          await executar('INSERT INTO horarios (id, materia_id, dia_semana, slot, tipo) VALUES (?, ?, ?, ?, ?)', [
            novoId(),
            novaMateria,
            h.dia_semana,
            h.slot,
            h.tipo,
          ]);
        }
      }
    }
    await lote('COMMIT;');
  } catch (e) {
    await lote('ROLLBACK;');
    throw e;
  }
  return id;
}

// ---------- Leituras usadas pelas telas ----------

export interface MateriaResumo {
  id: string;
  codigo: string;
  turma: string | null;
  nome: string;
  predio: string | null;
  cor: string;
}

export async function listarMaterias(periodoId: string): Promise<MateriaResumo[]> {
  return consultar<MateriaResumo>(
    'SELECT id, codigo, turma, nome, predio, cor FROM materias WHERE periodo_id = ? ORDER BY codigo',
    [periodoId],
  );
}

export interface HorarioComMateria {
  materia_id: string;
  dia_semana: number;
  slot: number;
  tipo: 'T' | 'P';
}

export async function listarHorarios(periodoId: string): Promise<HorarioComMateria[]> {
  return consultar<HorarioComMateria>(
    `SELECT h.materia_id, h.dia_semana, h.slot, h.tipo
       FROM horarios h JOIN materias m ON m.id = h.materia_id
      WHERE m.periodo_id = ?`,
    [periodoId],
  );
}

// ---------- Cadastro de matéria (assistente "+") ----------

export interface NovaAvaliacao {
  nome: string;
  data: string | null;
  hora: string | null;
  valor_pontos: number;
  conteudo: string | null;
  nota: number | null;
}

export interface NovoBloco {
  categoria: 'provas' | 'trabalhos' | 'extras';
  valor_na_nota: number;
  pontos_totais: number;
  modo: 'soma' | 'media';
  avaliacoes: NovaAvaliacao[];
}

export interface NovaMateria {
  periodo_id: string;
  codigo: string;
  turma: string | null;
  nome: string;
  predio: string | null;
  cor: string;
  media_aprovacao: number;
  total_aulas_calculado: number;
  total_aulas: number;
  limite_faltas_pct: number;
  faltas_iniciais: number;
  horarios: { dia_semana: number; slot: number; tipo: 'T' | 'P' }[];
  blocos: NovoBloco[];
}

/** Grava a matéria inteira (horários, blocos e avaliações) numa única transação. */
export async function salvarMateria(m: NovaMateria): Promise<string> {
  const id = novoId();
  await lote('BEGIN;');
  try {
    await executar(
      `INSERT INTO materias (id, periodo_id, codigo, turma, nome, predio, cor, media_aprovacao,
         total_aulas_calculado, total_aulas, limite_faltas_pct, faltas_iniciais)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, m.periodo_id, m.codigo, m.turma, m.nome, m.predio, m.cor, m.media_aprovacao,
        m.total_aulas_calculado, m.total_aulas, m.limite_faltas_pct, m.faltas_iniciais,
      ],
    );
    for (const h of m.horarios) {
      await executar('INSERT INTO horarios (id, materia_id, dia_semana, slot, tipo) VALUES (?, ?, ?, ?, ?)', [
        novoId(), id, h.dia_semana, h.slot, h.tipo,
      ]);
    }
    for (const b of m.blocos) {
      const blocoId = novoId();
      await executar(
        'INSERT INTO blocos (id, materia_id, categoria, valor_na_nota, pontos_totais, modo) VALUES (?, ?, ?, ?, ?, ?)',
        [blocoId, id, b.categoria, b.valor_na_nota, b.pontos_totais, b.modo],
      );
      for (const a of b.avaliacoes) {
        await executar(
          'INSERT INTO avaliacoes (id, bloco_id, nome, data, hora, valor_pontos, conteudo, nota) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [novoId(), blocoId, a.nome, a.data, a.hora, a.valor_pontos, a.conteudo, a.nota],
        );
      }
    }
    await lote('COMMIT;');
  } catch (e) {
    await lote('ROLLBACK;');
    throw e;
  }
  return id;
}

// ---------- Leitura completa para as telas Hoje, Notas e Faltas ----------

export interface AvaliacaoCompleta {
  id: string;
  nome: string;
  data: string | null;
  hora: string | null;
  valor_pontos: number;
  conteudo: string | null;
  nota: number | null;
}

export interface BlocoCompleto {
  id: string;
  categoria: 'provas' | 'trabalhos' | 'extras';
  valor_na_nota: number;
  pontos_totais: number;
  modo: 'soma' | 'media';
  avaliacoes: AvaliacaoCompleta[];
}

export interface MateriaCompleta extends MateriaResumo {
  media_aprovacao: number;
  total_aulas: number;
  limite_faltas_pct: number;
  faltas_iniciais: number;
  faltas_lancadas: number;
  faltas_hoje: number;
  blocos: BlocoCompleto[];
}

export async function listarMateriasCompletas(periodoId: string, hoje: string): Promise<MateriaCompleta[]> {
  const materias = await consultar<Omit<MateriaCompleta, 'blocos' | 'faltas_lancadas' | 'faltas_hoje'>>(
    `SELECT id, codigo, turma, nome, predio, cor, media_aprovacao, total_aulas, limite_faltas_pct, faltas_iniciais
       FROM materias WHERE periodo_id = ? ORDER BY codigo`,
    [periodoId],
  );
  const blocos = await consultar<Omit<BlocoCompleto, 'avaliacoes'> & { materia_id: string }>(
    `SELECT b.id, b.materia_id, b.categoria, b.valor_na_nota, b.pontos_totais, b.modo
       FROM blocos b JOIN materias m ON m.id = b.materia_id WHERE m.periodo_id = ?
      ORDER BY CASE b.categoria WHEN 'provas' THEN 1 WHEN 'trabalhos' THEN 2 ELSE 3 END`,
    [periodoId],
  );
  const avaliacoes = await consultar<AvaliacaoCompleta & { bloco_id: string }>(
    `SELECT a.id, a.bloco_id, a.nome, a.data, a.hora, a.valor_pontos, a.conteudo, a.nota
       FROM avaliacoes a JOIN blocos b ON b.id = a.bloco_id JOIN materias m ON m.id = b.materia_id
      WHERE m.periodo_id = ? ORDER BY COALESCE(a.data, '9999-12-31'), a.nome`,
    [periodoId],
  );
  const faltas = await consultar<{ materia_id: string; total: number; hoje: number }>(
    `SELECT f.materia_id, SUM(f.quantidade) AS total, SUM(CASE WHEN f.data = ? THEN f.quantidade ELSE 0 END) AS hoje
       FROM faltas f JOIN materias m ON m.id = f.materia_id WHERE m.periodo_id = ? GROUP BY f.materia_id`,
    [hoje, periodoId],
  );
  return materias.map((m) => {
    const f = faltas.find((x) => x.materia_id === m.id);
    return {
      ...m,
      faltas_lancadas: f?.total ?? 0,
      faltas_hoje: f?.hoje ?? 0,
      blocos: blocos
        .filter((b) => b.materia_id === m.id)
        .map(({ materia_id: _m, ...b }) => ({
          ...b,
          avaliacoes: avaliacoes.filter((a) => a.bloco_id === b.id).map(({ bloco_id: _b, ...a }) => a),
        })),
    };
  });
}

/** Registra faltas numa data (o "Faltei" passa 1 por slot da aula). */
export async function registrarFalta(materiaId: string, data: string, quantidade: number): Promise<void> {
  await executar('INSERT INTO faltas (id, materia_id, data, quantidade) VALUES (?, ?, ?, ?)', [novoId(), materiaId, data, quantidade]);
}

/** Desfaz 1 falta: tira da falta lançada mais recente; se não houver, das faltas iniciais. */
export async function removerUmaFalta(materiaId: string): Promise<void> {
  const [ultima] = await consultar<{ id: string; quantidade: number }>(
    'SELECT id, quantidade FROM faltas WHERE materia_id = ? ORDER BY data DESC, rowid DESC LIMIT 1',
    [materiaId],
  );
  if (ultima) {
    if (ultima.quantidade > 1) await executar('UPDATE faltas SET quantidade = quantidade - 1 WHERE id = ?', [ultima.id]);
    else await executar('DELETE FROM faltas WHERE id = ?', [ultima.id]);
  } else {
    await executar('UPDATE materias SET faltas_iniciais = MAX(faltas_iniciais - 1, 0) WHERE id = ?', [materiaId]);
  }
}

export async function lancarNota(avaliacaoId: string, nota: number | null): Promise<void> {
  await executar('UPDATE avaliacoes SET nota = ? WHERE id = ?', [nota, avaliacaoId]);
}
