// Telas Hoje, Notas e Faltas com dados reais (etapa 4).
import { useState } from 'react';
import {
  agruparAulasDoDia,
  aindaEmJogo,
  contribuicaoBloco,
  diaSemana,
  diasAte,
  distribuicaoOk,
  formatarData,
  formatarNota,
  formatarNumero,
  limiteFaltas,
  notaParcial,
  precisaTirar,
  situacaoFaltas,
  textoPrecisaTirar,
} from './lib/calculos';
import {
  AvaliacaoCompleta,
  BlocoCompleto,
  HorarioComMateria,
  lancarNota,
  MateriaCompleta,
  Periodo,
  registrarFalta,
  removerUmaFalta,
} from './lib/db';
import { hojeISO, lerNumero, numeroParaCampo } from './lib/util';

const NOME_BLOCO = { provas: 'Provas', trabalhos: 'Trabalhos', extras: 'Extras' } as const;
const COR_SITUACAO = { verde: '#2B8A3E', laranja: '#D9480F', vermelho: '#C92A2A' } as const;
const TEXTO_SITUACAO = { verde: '#2B8A3E', laranja: '#A23A06', vermelho: '#C92A2A' } as const;

function notaMaxima(b: BlocoCompleto, a: AvaliacaoCompleta): number {
  if (b.categoria === 'extras') return a.valor_pontos > 0 ? a.valor_pontos : b.valor_na_nota;
  return b.modo === 'soma' ? a.valor_pontos : 10;
}

function faltasDaMateria(m: MateriaCompleta) {
  const usadas = m.faltas_iniciais + m.faltas_lancadas;
  const limite = limiteFaltas(m.total_aulas, m.limite_faltas_pct);
  return { usadas, limite, situacao: situacaoFaltas(usadas, limite) };
}

interface Situacao {
  texto: string;
  cor: string;
}

function situacaoNota(m: MateriaCompleta): Situacao {
  const r = precisaTirar(m.blocos, m.media_aprovacao);
  if (r.tipo === 'nota') return { texto: textoPrecisaTirar(r), cor: '#A23A06' };
  if (r.tipo === 'ja_atingiu') return { texto: 'Média garantida', cor: '#2B8A3E' };
  if (r.tipo === 'impossivel') return { texto: 'Não alcança mais a média', cor: '#C92A2A' };
  return notaParcial(m.blocos) >= m.media_aprovacao - 1e-9
    ? { texto: 'Aprovado', cor: '#2B8A3E' }
    : { texto: 'Abaixo da média', cor: '#C92A2A' };
}

function textoDias(d: number): string {
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  return `em ${d} dias`;
}

// ---------- Janela para lançar/editar nota ----------

export interface NotaParaLancar {
  materia: MateriaCompleta;
  bloco: BlocoCompleto;
  avaliacao: AvaliacaoCompleta;
}

export function JanelaNota({ alvo, fechar, salvo }: { alvo: NotaParaLancar; fechar: () => void; salvo: () => void }) {
  const { materia, bloco, avaliacao } = alvo;
  const max = notaMaxima(bloco, avaliacao);
  const [texto, setTexto] = useState(avaliacao.nota === null ? '' : numeroParaCampo(avaliacao.nota));
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(valor: number | null) {
    if (valor !== null && (valor < 0 || valor > max)) return setErro(`A nota deve ficar entre 0 e ${formatarNumero(max)}.`);
    await lancarNota(avaliacao.id, valor);
    salvo();
  }

  return (
    <div className="janela-fundo" role="dialog" aria-modal="true" aria-labelledby="titulo-nota">
      <div className="janela">
        <h2 id="titulo-nota">
          {avaliacao.nome} — {materia.codigo}
        </h2>
        <div className="subtitulo">
          {NOME_BLOCO[bloco.categoria]}
          {avaliacao.data ? ` · ${formatarData(avaliacao.data)}` : ''}
          {avaliacao.conteudo ? ` · ${avaliacao.conteudo}` : ''}
        </div>
        <label className="campo">
          Nota (de 0 a {formatarNumero(max)})
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            inputMode="decimal"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') salvar(lerNumero(texto));
            }}
          />
        </label>
        {erro && <div className="erro-texto">{erro}</div>}
        <div className="acoes">
          {avaliacao.nota !== null && (
            <button className="botao" onClick={() => salvar(null)}>
              Apagar nota
            </button>
          )}
          <button className="botao" onClick={fechar}>Cancelar</button>
          <button
            className="botao primario"
            onClick={() => {
              const n = lerNumero(texto);
              if (n === null) return setErro('Digite a nota (ex.: 7,5).');
              salvar(n);
            }}
          >
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Hoje ----------

export function TelaHoje({
  ativo,
  materias,
  horarios,
  abrirNovoPeriodo,
  abrirAssistente,
  abrirNota,
  recarregar,
}: {
  ativo: Periodo | null;
  materias: MateriaCompleta[];
  horarios: HorarioComMateria[];
  abrirNovoPeriodo: () => void;
  abrirAssistente: () => void;
  abrirNota: (n: NotaParaLancar) => void;
  recarregar: () => Promise<void>;
}) {
  const hoje = hojeISO();
  const porId = new Map(materias.map((m) => [m.id, m]));
  const aulasHoje = agruparAulasDoDia(horarios, diaSemana(hoje));

  const pendentes = materias.flatMap((m) =>
    m.blocos
      .filter((b) => b.categoria !== 'extras')
      .flatMap((b) => b.avaliacoes.filter((a) => a.nota === null && a.data).map((a) => ({ materia: m, bloco: b, avaliacao: a }))),
  );
  const futuras = pendentes.filter((p) => p.avaliacao.data! >= hoje).sort((x, y) => x.avaliacao.data!.localeCompare(y.avaliacao.data!));
  const proxima = futuras[0];
  const semNota = pendentes.filter((p) => p.avaliacao.data! < hoje);
  const alertas = materias.map((m) => ({ m, ...faltasDaMateria(m) })).filter((x) => x.situacao !== 'verde');

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="subtitulo">
            {new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date())}
          </div>
          <h1>{formatarData(hoje)}</h1>
        </div>
        <button className="botao primario" onClick={abrirAssistente} disabled={!ativo} title={ativo ? undefined : 'Crie um período primeiro'}>
          + Nova matéria
        </button>
      </div>
      {!ativo ? (
        <div className="vazio">
          <strong>Comece criando o período letivo</strong>
          <span>Informe o nome (ex.: 2026/2) e as datas de início e fim das aulas.</span>
          <button className="botao primario" onClick={abrirNovoPeriodo}>
            Criar período
          </button>
        </div>
      ) : materias.length === 0 ? (
        <div className="vazio">
          <strong>Nenhuma matéria em {ativo.nome}</strong>
          <span>Cadastre suas matérias no botão "+ Nova matéria".</span>
        </div>
      ) : (
        <div className="duas-colunas">
          <div className="coluna">
            {proxima ? (
              <div className="card prova">
                <div className="etiqueta">PRÓXIMA AVALIAÇÃO · {textoDias(diasAte(hoje, proxima.avaliacao.data!)).toUpperCase()}</div>
                <div className="prova-titulo">
                  {proxima.avaliacao.nome} — {proxima.materia.codigo}
                </div>
                <div className="subtitulo">
                  {formatarData(proxima.avaliacao.data!)}
                  {proxima.avaliacao.hora ? ` · ${proxima.avaliacao.hora}` : ''}
                  {proxima.bloco.modo === 'soma' ? ` · vale ${formatarNumero(proxima.avaliacao.valor_pontos)} pontos` : ''}
                </div>
                {proxima.avaliacao.conteudo && <div className="conteudo-prova">Conteúdo: {proxima.avaliacao.conteudo}</div>}
                {(() => {
                  const s = situacaoNota(proxima.materia);
                  return <div style={{ color: s.cor, fontWeight: 600, fontSize: 14 }}>{s.texto}</div>;
                })()}
              </div>
            ) : (
              <div className="card subtitulo">Nenhuma avaliação marcada daqui para frente.</div>
            )}
            {semNota.map((p) => (
              <div key={p.avaliacao.id} className="card linha-acao">
                <span>
                  Como foi a {p.avaliacao.nome} de {p.materia.codigo}?
                </span>
                <button className="botao contorno" onClick={() => abrirNota(p)}>
                  Lançar nota
                </button>
              </div>
            ))}
            {alertas.map(({ m, usadas, limite, situacao }) => (
              <div key={m.id} className="card alerta" style={{ borderColor: COR_SITUACAO[situacao] }}>
                <strong style={{ color: TEXTO_SITUACAO[situacao] }}>
                  {situacao === 'vermelho' ? 'Reprovado por falta' : 'Atenção às faltas'} — {m.codigo}
                </strong>
                <span className="subtitulo">
                  {usadas} de {limite} faltas usadas
                </span>
              </div>
            ))}
          </div>
          <div className="card">
            <h2 className="titulo-card">Aulas de hoje</h2>
            {aulasHoje.length === 0 ? (
              <div className="subtitulo">Sem aulas hoje.</div>
            ) : (
              aulasHoje.map((a) => {
                const m = porId.get(a.materia_id);
                if (!m) return null;
                return (
                  <div key={`${a.materia_id}-${a.slotInicio}`} className="aula">
                    <div className="faixa" style={{ background: m.cor }} />
                    <div style={{ flex: 1 }}>
                      <div className="aula-nome">
                        {m.codigo}·{a.tipo} — {m.nome}
                      </div>
                      <div className="subtitulo">
                        {a.inicio}–{a.fim} · {a.quantidade} {a.quantidade === 1 ? 'aula' : 'aulas'}
                        {m.predio ? ` · ${m.predio}` : ''}
                      </div>
                    </div>
                    {m.faltas_hoje > 0 ? (
                      <span className="subtitulo">Falta lançada ({m.faltas_hoje})</span>
                    ) : (
                      <button
                        className="botao"
                        onClick={async () => {
                          await registrarFalta(m.id, hoje, a.quantidade);
                          await recarregar();
                        }}
                      >
                        Faltei
                      </button>
                    )}
                  </div>
                );
              })
            )}
            <div className="subtitulo" style={{ marginTop: 8 }}>
              "Faltei" lança 1 falta por aula (slot) do horário.
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ---------- Notas ----------

export function TelaNotas({ materias, abrirNota }: { materias: MateriaCompleta[]; abrirNota: (n: NotaParaLancar) => void }) {
  const [aberta, setAberta] = useState<string | null>(null);
  if (materias.length === 0) return <div className="vazio">Nenhuma matéria cadastrada neste período.</div>;
  return (
    <div className="lista-notas">
      {materias.map((m) => {
        const parcial = notaParcial(m.blocos);
        const s = situacaoNota(m);
        const expandida = aberta === m.id;
        return (
          <div key={m.id} className={`card nota-materia ${expandida ? 'expandida' : ''}`}>
            <button className="nota-cabeca" aria-expanded={expandida} onClick={() => setAberta(expandida ? null : m.id)}>
              <span className="ponto" style={{ background: m.cor }} />
              <span className="nota-nome">
                {m.codigo} — {m.nome}
              </span>
              <span className="nota-valor">{formatarNota(parcial)}</span>
              <span className="nota-situacao" style={{ color: s.cor }}>
                {s.texto}
              </span>
            </button>
            {expandida && (
              <div className="nota-detalhe">
                <div className="blocos-grade">
                  {m.blocos.map((b) => {
                    const c = contribuicaoBloco(b);
                    const pct = b.valor_na_nota > 0 ? Math.min(100, (c / b.valor_na_nota) * 100) : 0;
                    return (
                      <div key={b.id} className="bloco-nota">
                        <div className="bloco-nota-topo">
                          <span>
                            {NOME_BLOCO[b.categoria]}
                            {b.categoria !== 'extras' ? ` (${b.modo === 'soma' ? 'soma' : 'média'})` : ''}
                          </span>
                          <strong>
                            {formatarNota(c)} de {formatarNumero(b.valor_na_nota)}
                          </strong>
                        </div>
                        <div className="barra">
                          <div style={{ width: `${pct}%`, background: m.cor }} />
                        </div>
                        <div className="avaliacoes-chips">
                          {b.avaliacoes.length === 0 && <span className="subtitulo">Nenhuma avaliação</span>}
                          {b.avaliacoes.map((a) => (
                            <button
                              key={a.id}
                              className="chip"
                              title={a.data ? formatarData(a.data) : undefined}
                              onClick={() => abrirNota({ materia: m, bloco: b, avaliacao: a })}
                            >
                              {a.nome} {a.nota === null ? '—' : formatarNumero(a.nota)}
                              {b.modo === 'soma' || b.categoria === 'extras' ? `/${formatarNumero(notaMaxima(b, a))}` : ''}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="nota-rodape">
                  <span className="subtitulo">
                    Ainda em jogo: {formatarNota(aindaEmJogo(m.blocos))} pontos · média para aprovar {formatarNumero(m.media_aprovacao)}
                  </span>
                  {!distribuicaoOk(m.blocos) && <span className="erro-texto">A soma dos valores dos blocos não dá 10.</span>}
                </div>
                <div className="subtitulo">Clique numa avaliação para lançar ou corrigir a nota.</div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Faltas ----------

export function TelaFaltas({ materias, recarregar }: { materias: MateriaCompleta[]; recarregar: () => Promise<void> }) {
  const [ocupado, setOcupado] = useState(false);
  if (materias.length === 0) return <div className="vazio">Nenhuma matéria cadastrada neste período.</div>;
  async function agir(f: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(true);
    try {
      await f();
      await recarregar();
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="grade-faltas">
      {materias.map((m) => {
        const { usadas, limite, situacao } = faltasDaMateria(m);
        const pct = limite > 0 ? Math.min(100, (usadas / limite) * 100) : usadas > 0 ? 100 : 0;
        const status =
          situacao === 'vermelho'
            ? 'Reprovado por falta'
            : `${situacao === 'laranja' ? 'Atenção' : 'Tranquilo'}: ${limite - usadas === 1 ? 'resta 1 falta' : `restam ${limite - usadas} faltas`}`;
        return (
          <div key={m.id} className="card falta-card">
            <div className="falta-topo">
              <span className="ponto" style={{ background: m.cor }} />
              <strong>
                {m.codigo} — {m.nome}
              </strong>
            </div>
            <div>
              <span className="numero-grande">{usadas}</span> <span className="subtitulo">de {limite} faltas</span>
            </div>
            <div className="barra">
              <div style={{ width: `${pct}%`, background: COR_SITUACAO[situacao] }} />
            </div>
            <div style={{ color: TEXTO_SITUACAO[situacao], fontWeight: 600, fontSize: 13 }}>{status}</div>
            <div className="falta-botoes">
              <button className="botao" aria-label={`Remover uma falta de ${m.codigo}`} disabled={usadas === 0 || ocupado} onClick={() => agir(() => removerUmaFalta(m.id))}>
                −
              </button>
              <button className="botao" aria-label={`Adicionar uma falta em ${m.codigo}`} disabled={ocupado} onClick={() => agir(() => registrarFalta(m.id, hojeISO(), 1))}>
                +
              </button>
            </div>
            <div className="subtitulo">{m.total_aulas} aulas no período</div>
          </div>
        );
      })}
    </div>
  );
}
