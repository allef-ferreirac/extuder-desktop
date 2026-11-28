import { describe, expect, it } from 'vitest';
import {
  agruparAulasDoDia,
  Bloco,
  cargaHoraria,
  contribuicaoBloco,
  diaSemana,
  distribuicaoOk,
  faltasDoDia,
  formatarNota,
  Horario,
  limiteFaltas,
  notaParcial,
  pontosBatem,
  precisaTirar,
  situacaoFaltas,
  textoPrecisaTirar,
} from './calculos';

// Caso de teste obrigatório (EXTUDER_INSTRUCOES.md)
const MTM122: Horario[] = [
  { dia_semana: 1, slot: 13, tipo: 'T' },
  { dia_semana: 1, slot: 14, tipo: 'T' },
  { dia_semana: 3, slot: 15, tipo: 'T' },
  { dia_semana: 3, slot: 16, tipo: 'T' },
  { dia_semana: 5, slot: 13, tipo: 'T' },
  { dia_semana: 5, slot: 14, tipo: 'T' },
];

const provasSoma: Bloco = {
  id: 'b1',
  categoria: 'provas',
  valor_na_nota: 6,
  pontos_totais: 100,
  modo: 'soma',
  avaliacoes: [
    { id: 'p1', nome: 'P1', data: '2026-09-10', valor_pontos: 30, nota: 21 },
    { id: 'p2', nome: 'P2', data: '2026-10-20', valor_pontos: 30, nota: 18 },
    { id: 'p3', nome: 'P3', data: '2026-12-03', valor_pontos: 40, nota: null },
  ],
};

describe('caso obrigatório MTM122', () => {
  it('03/08/2026 é segunda-feira', () => {
    expect(diaSemana('2026-08-03')).toBe(1);
  });

  it('carga horária = 108 aulas', () => {
    expect(cargaHoraria(MTM122, '2026-08-03', '2026-12-05')).toBe(108);
  });

  it('limite de faltas = 27', () => {
    expect(limiteFaltas(108, 25)).toBe(27);
  });

  it('provas modo soma (21 + 18 de 100, vale 6) = 2,34', () => {
    expect(formatarNota(contribuicaoBloco(provasSoma))).toBe('2,34');
  });

  it('provas modo média (7,0 e 6,0, vale 6) = 3,90', () => {
    const media: Bloco = {
      ...provasSoma,
      modo: 'media',
      avaliacoes: [
        { id: 'a', nome: 'P1', data: '2026-09-10', valor_pontos: 10, nota: 7 },
        { id: 'b', nome: 'P2', data: '2026-10-20', valor_pontos: 10, nota: 6 },
      ],
    };
    expect(formatarNota(contribuicaoBloco(media))).toBe('3,90');
  });

  it('"Faltei" na segunda (slots 13–14) = 2 faltas', () => {
    expect(faltasDoDia(MTM122, 1)).toBe(2);
  });
});

describe('demais regras', () => {
  it('extras somam direto, limitados ao teto', () => {
    const extras: Bloco = {
      id: 'e',
      categoria: 'extras',
      valor_na_nota: 1,
      pontos_totais: 0,
      modo: 'soma',
      avaliacoes: [
        { id: 'x1', nome: 'Lista 1', data: null, valor_pontos: 0.5, nota: 0.5 },
        { id: 'x2', nome: 'Lista 2', data: null, valor_pontos: 0.8, nota: 0.8 },
      ],
    };
    expect(contribuicaoBloco(extras)).toBe(1);
  });

  it('aviso de distribuição e de pontos', () => {
    expect(distribuicaoOk([{ valor_na_nota: 6 }, { valor_na_nota: 3 }, { valor_na_nota: 1 }])).toBe(true);
    expect(distribuicaoOk([{ valor_na_nota: 6 }, { valor_na_nota: 3 }])).toBe(false);
    expect(pontosBatem(provasSoma)).toBe(true);
    expect(pontosBatem({ ...provasSoma, pontos_totais: 90 })).toBe(false);
  });

  it('precisa tirar na escala da avaliação (soma)', () => {
    const trabalhos: Bloco = {
      id: 'b2',
      categoria: 'trabalhos',
      valor_na_nota: 4,
      pontos_totais: 10,
      modo: 'media',
      avaliacoes: [{ id: 't1', nome: 'T1', data: '2026-09-01', valor_pontos: 10, nota: 8 }],
    };
    const blocos = [provasSoma, trabalhos];
    expect(formatarNota(notaParcial(blocos))).toBe('5,54');
    const r = precisaTirar(blocos, 6);
    expect(r.tipo).toBe('nota');
    expect(textoPrecisaTirar(r)).toBe('Precisa tirar 7,7 de 40 na P3');
  });

  it('não alcança mais a média', () => {
    expect(textoPrecisaTirar(precisaTirar([provasSoma], 6))).toBe('Não alcança mais a média');
  });

  it('cores das faltas', () => {
    expect(situacaoFaltas(20, 27)).toBe('verde');
    expect(situacaoFaltas(21, 27)).toBe('laranja');
    expect(situacaoFaltas(27, 27)).toBe('vermelho');
  });

  it('slots seguidos viram um card só', () => {
    const h = MTM122.map((x) => ({ ...x, materia_id: 'm1' }));
    const seg = agruparAulasDoDia(h, 1);
    expect(seg).toHaveLength(1);
    expect(seg[0]).toMatchObject({ inicio: '19:00', fim: '20:40', quantidade: 2 });
  });
});

import { lerNumero } from './util';
describe('números digitados em pt-BR', () => {
  it('aceita vírgula e ponto', () => {
    expect(lerNumero('7,5')).toBe(7.5);
    expect(lerNumero('7.5')).toBe(7.5);
    expect(lerNumero('')).toBeNull();
    expect(lerNumero('abc')).toBeNull();
  });
});

import { aindaEmJogo, diasAte } from './calculos';
describe('ainda em jogo e dias', () => {
  it('P3 de 40 pontos vale 2,40 na nota (bloco de 6)', () => {
    expect(formatarNota(aindaEmJogo([provasSoma]))).toBe('2,40');
  });
  it('dias até a prova', () => {
    expect(diasAte('2026-11-28', '2026-12-03')).toBe(5);
  });
});
