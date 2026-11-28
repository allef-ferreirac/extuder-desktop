// Assistente "+ Nova matéria" — 4 passos (EXTUDER_INSTRUCOES.md, <telas_e_fluxos>).
import { Fragment, useMemo, useState } from 'react';
import { cargaHoraria, formatarData, formatarNumero, Horario, limiteFaltas, SLOTS_UFOP } from './lib/calculos';
import { NovoBloco, Periodo, salvarMateria } from './lib/db';
import { hojeISO, lerNumero, numeroParaCampo } from './lib/util';
import CampoData from './CampoData';

const CORES = ['#3B5BDB', '#2B8A3E', '#9C36B5', '#C2255C', '#E8590C', '#0C8599', '#5F3DC4', '#495057'];
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PASSOS = ['Matéria e horários', 'Pontos e avaliações', 'Notas já tiradas', 'Aulas e faltas'];
const NOME_BLOCO = { provas: 'Provas', trabalhos: 'Trabalhos', extras: 'Extras' } as const;

type Categoria = 'provas' | 'trabalhos' | 'extras';

interface AvaliacaoForm {
  chave: number;
  nome: string;
  data: string;
  hora: string;
  valor: string;
  conteudo: string;
  nota: string;
}

interface BlocoForm {
  categoria: Categoria;
  valor: string;
  pontos: string;
  modo: 'soma' | 'media';
  avaliacoes: AvaliacaoForm[];
}

let contador = 0;
const novaAvaliacao = (nome: string): AvaliacaoForm => ({
  chave: ++contador, nome, data: '', hora: '', valor: '', conteudo: '', nota: '',
});

const BLOCOS_INICIAIS: BlocoForm[] = [
  { categoria: 'provas', valor: '6', pontos: '100', modo: 'soma', avaliacoes: [] },
  { categoria: 'trabalhos', valor: '3', pontos: '', modo: 'media', avaliacoes: [] },
  { categoria: 'extras', valor: '1', pontos: '', modo: 'soma', avaliacoes: [] },
];

/** Nota máxima de uma avaliação na escala dela: pontos (soma), 10 (média) ou o teto dos extras. */
function notaMaxima(bloco: BlocoForm, a: AvaliacaoForm): number {
  if (bloco.categoria === 'extras') return lerNumero(a.valor) ?? lerNumero(bloco.valor) ?? 0;
  return bloco.modo === 'soma' ? lerNumero(a.valor) ?? 0 : 10;
}

export default function AssistenteMateria({ periodo, fechar, salvo }: { periodo: Periodo; fechar: () => void; salvo: () => void }) {
  const [passo, setPasso] = useState(1);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Passo 1
  const [codigo, setCodigo] = useState('');
  const [turma, setTurma] = useState('');
  const [nome, setNome] = useState('');
  const [predio, setPredio] = useState('');
  const [cor, setCor] = useState(CORES[0]);
  const [grade, setGrade] = useState<Record<string, 'T' | 'P'>>({});

  // Passo 2
  const [media, setMedia] = useState('6');
  const [blocos, setBlocos] = useState<BlocoForm[]>(BLOCOS_INICIAIS);

  // Passo 4
  const [totalAulas, setTotalAulas] = useState('');
  const [corrigindo, setCorrigindo] = useState(false);
  const [limitePct, setLimitePct] = useState('25');
  const [faltasIniciais, setFaltasIniciais] = useState('0');

  const horarios: Horario[] = useMemo(
    () =>
      Object.entries(grade).map(([k, tipo]) => {
        const [d, s] = k.split('-').map(Number);
        return { dia_semana: d, slot: s, tipo };
      }),
    [grade],
  );
  const totalCalculado = useMemo(() => cargaHoraria(horarios, periodo.data_inicio, periodo.data_fim), [horarios, periodo]);
  const hoje = hojeISO();

  function alternarCelula(dia: number, slot: number) {
    const k = `${dia}-${slot}`;
    setGrade((g) => {
      const n = { ...g };
      if (!n[k]) n[k] = 'T';
      else if (n[k] === 'T') n[k] = 'P';
      else delete n[k];
      return n;
    });
  }

  function alterarBloco(i: number, mudanca: Partial<BlocoForm>) {
    setBlocos((bs) => bs.map((b, j) => (j === i ? { ...b, ...mudanca } : b)));
  }
  function alterarAvaliacao(i: number, chave: number, mudanca: Partial<AvaliacaoForm>) {
    setBlocos((bs) =>
      bs.map((b, j) => (j === i ? { ...b, avaliacoes: b.avaliacoes.map((a) => (a.chave === chave ? { ...a, ...mudanca } : a)) } : b)),
    );
  }
  function adicionarAvaliacao(i: number) {
    setBlocos((bs) =>
      bs.map((b, j) => {
        if (j !== i) return b;
        const prefixo = b.categoria === 'provas' ? 'P' : b.categoria === 'trabalhos' ? 'T' : 'Extra ';
        return { ...b, avaliacoes: [...b.avaliacoes, novaAvaliacao(`${prefixo}${b.avaliacoes.length + 1}`)] };
      }),
    );
  }
  function removerAvaliacao(i: number, chave: number) {
    setBlocos((bs) => bs.map((b, j) => (j === i ? { ...b, avaliacoes: b.avaliacoes.filter((a) => a.chave !== chave) } : b)));
  }

  // Conferências do passo 2
  const valores = blocos.map((b) => lerNumero(b.valor) ?? 0);
  const somaValores = valores.reduce((s, v) => s + v, 0);
  const distribuicaoOk = Math.abs(somaValores - 10) < 1e-6;
  const avisosPontos = blocos
    .filter((b) => b.categoria !== 'extras' && b.modo === 'soma' && b.avaliacoes.length > 0)
    .filter((b) => {
      const soma = b.avaliacoes.reduce((s, a) => s + (lerNumero(a.valor) ?? 0), 0);
      return Math.abs(soma - (lerNumero(b.pontos) ?? 0)) > 1e-6;
    })
    .map((b) => NOME_BLOCO[b.categoria]);

  const avaliacoesPassadas = blocos.flatMap((b, i) =>
    b.avaliacoes
      .filter((a) => b.categoria === 'extras' || (a.data !== '' && a.data <= hoje))
      .map((a) => ({ bloco: b, i, a })),
  );

  function validar(p: number): string | null {
    if (p === 1) {
      if (!codigo.trim()) return 'Informe o código da matéria (ex.: MTM122).';
      if (!nome.trim()) return 'Informe o nome da matéria.';
      if (horarios.length === 0) return 'Marque pelo menos um horário na grade.';
    }
    if (p === 2) {
      const m = lerNumero(media);
      if (m === null || m < 0 || m > 10) return 'Média de aprovação deve ficar entre 0 e 10.';
      for (const [i, b] of blocos.entries()) {
        const v = valores[i];
        if (v < 0 || v > 10) return `${NOME_BLOCO[b.categoria]}: valor na nota deve ficar entre 0 e 10.`;
        if (b.categoria !== 'extras' && b.modo === 'soma' && b.avaliacoes.length > 0 && !(lerNumero(b.pontos)! > 0))
          return `${NOME_BLOCO[b.categoria]}: informe o total de pontos.`;
        for (const a of b.avaliacoes) {
          if (!a.nome.trim()) return `${NOME_BLOCO[b.categoria]}: toda avaliação precisa de nome.`;
          if (b.categoria !== 'extras' && b.modo === 'soma' && !(lerNumero(a.valor)! > 0))
            return `${a.nome}: informe quantos pontos vale.`;
        }
      }
    }
    if (p === 3) {
      for (const { bloco, a } of avaliacoesPassadas) {
        if (a.nota.trim() === '') continue;
        const n = lerNumero(a.nota);
        const max = notaMaxima(bloco, a);
        if (n === null || n < 0 || n > max) return `${a.nome}: a nota deve ficar entre 0 e ${formatarNumero(max)}.`;
      }
    }
    if (p === 4) {
      const t = corrigindo ? lerNumero(totalAulas) : totalCalculado;
      if (t === null || t < 0 || !Number.isInteger(t)) return 'Total de aulas deve ser um número inteiro.';
      const l = lerNumero(limitePct);
      if (l === null || l < 0 || l > 100) return 'Limite de faltas deve ficar entre 0 e 100%.';
      const f = lerNumero(faltasIniciais);
      if (f === null || f < 0 || !Number.isInteger(f)) return 'Faltas já tidas deve ser um número inteiro.';
    }
    return null;
  }

  function avancar() {
    const e = validar(passo);
    if (e) return setErro(e);
    setErro(null);
    setPasso(passo + 1);
  }

  async function salvar() {
    const e = validar(4);
    if (e) return setErro(e);
    setSalvando(true);
    try {
      const blocosSalvar: NovoBloco[] = blocos
        .map((b, i) => ({
          categoria: b.categoria,
          valor_na_nota: valores[i],
          modo: b.categoria === 'extras' ? ('soma' as const) : b.modo,
          pontos_totais: b.categoria !== 'extras' && b.modo === 'soma' ? lerNumero(b.pontos) ?? 0 : 0,
          avaliacoes: b.avaliacoes.map((a) => ({
            nome: a.nome.trim(),
            data: a.data || null,
            hora: a.hora || null,
            valor_pontos: b.categoria !== 'extras' && b.modo === 'media' ? 10 : lerNumero(a.valor) ?? 0,
            conteudo: a.conteudo.trim() || null,
            nota: lerNumero(a.nota),
          })),
        }))
        .filter((b) => b.valor_na_nota > 0 || b.avaliacoes.length > 0);
      await salvarMateria({
        periodo_id: periodo.id,
        codigo: codigo.trim().toUpperCase(),
        turma: turma.trim() || null,
        nome: nome.trim(),
        predio: predio.trim() || null,
        cor,
        media_aprovacao: lerNumero(media) ?? 6,
        total_aulas_calculado: totalCalculado,
        total_aulas: corrigindo ? lerNumero(totalAulas) ?? totalCalculado : totalCalculado,
        limite_faltas_pct: lerNumero(limitePct) ?? 25,
        faltas_iniciais: lerNumero(faltasIniciais) ?? 0,
        horarios,
        blocos: blocosSalvar,
      });
      salvo();
    } catch (err) {
      setErro(String(err));
      setSalvando(false);
    }
  }

  const total = corrigindo ? lerNumero(totalAulas) ?? totalCalculado : totalCalculado;
  const limite = limiteFaltas(total, lerNumero(limitePct) ?? 25);

  return (
    <div className="janela-fundo" role="dialog" aria-modal="true" aria-labelledby="titulo-assistente">
      <div className="janela larga">
        <div className="assistente-topo">
          <h2 id="titulo-assistente">Nova matéria</h2>
          <span className="subtitulo">{periodo.nome}</span>
        </div>
        <ol className="passos">
          {PASSOS.map((p, i) => (
            <li key={p} className={i + 1 === passo ? 'atual' : i + 1 < passo ? 'feito' : ''}>
              <span>{i + 1}</span>
              {p}
            </li>
          ))}
        </ol>

        <div className="assistente-corpo">
          {passo === 1 && (
            <>
              <div className="linha">
                <label className="campo">
                  Código
                  <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="MTM122" autoFocus />
                </label>
                <label className="campo">
                  Turma
                  <input value={turma} onChange={(e) => setTurma(e.target.value)} placeholder="11" />
                </label>
                <label className="campo">
                  Prédio
                  <input value={predio} onChange={(e) => setPredio(e.target.value)} />
                </label>
              </div>
              <label className="campo">
                Nome da disciplina
                <input value={nome} onChange={(e) => setNome(e.target.value)} />
              </label>
              <div className="campo">
                Cor
                <div className="cores" role="radiogroup" aria-label="Cor da matéria">
                  {CORES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={cor === c}
                      aria-label={`Cor ${c}`}
                      className={`cor ${cor === c ? 'escolhida' : ''}`}
                      style={{ background: c }}
                      onClick={() => setCor(c)}
                    />
                  ))}
                </div>
              </div>
              <div className="campo">
                Horários — clique: 1x teórica (T), 2x prática (P), 3x limpa
                <div className="mini-grade">
                  <div />
                  {DIAS.map((d) => (
                    <div key={d} className="dia">{d}</div>
                  ))}
                  {SLOTS_UFOP.map((s) => (
                    <Fragment key={s.slot}>
                      <div className="hora"><span className="hora-num">{s.slot}</span> {s.inicio}–{s.fim}</div>
                      {DIAS.map((d, i) => {
                        const t = grade[`${i + 1}-${s.slot}`];
                        return (
                          <button
                            key={d}
                            type="button"
                            className="slot"
                            style={t ? { background: cor, color: '#fff' } : undefined}
                            aria-label={`${d} slot ${s.slot}${t ? `, ${t === 'T' ? 'teórica' : 'prática'}` : ''}`}
                            onClick={() => alternarCelula(i + 1, s.slot)}
                          >
                            {t ?? ''}
                          </button>
                        );
                      })}
                    </Fragment>
                  ))}
                </div>
                <span className="subtitulo">{horarios.length} aulas por semana marcadas</span>
              </div>
            </>
          )}

          {passo === 2 && (
            <>
              <div className="linha">
                <label className="campo" style={{ maxWidth: 200 }}>
                  Média para aprovar
                  <input value={media} onChange={(e) => setMedia(e.target.value)} inputMode="decimal" />
                </label>
                <div className={`conferencia ${distribuicaoOk ? 'ok' : 'aviso'}`}>
                  {valores.map((v) => formatarNumero(v)).join(' + ')} = {formatarNumero(somaValores)}
                  {distribuicaoOk ? ' ✓' : ' — a soma deveria dar 10'}
                </div>
              </div>
              {blocos.map((b, i) => (
                <div key={b.categoria} className="bloco">
                  <div className="bloco-topo">
                    <strong>{NOME_BLOCO[b.categoria]}</strong>
                    <label className="campo pequeno">
                      {b.categoria === 'extras' ? 'Teto na nota' : 'Vale na nota'}
                      <input value={b.valor} onChange={(e) => alterarBloco(i, { valor: e.target.value })} inputMode="decimal" />
                    </label>
                    {b.categoria !== 'extras' && (
                      <>
                        <div className="alternar" role="group" aria-label={`Forma de cálculo de ${NOME_BLOCO[b.categoria]}`}>
                          <button type="button" className={b.modo === 'soma' ? 'ativo' : ''} onClick={() => alterarBloco(i, { modo: 'soma' })}>
                            Soma de pontos
                          </button>
                          <button type="button" className={b.modo === 'media' ? 'ativo' : ''} onClick={() => alterarBloco(i, { modo: 'media' })}>
                            Média (0–10)
                          </button>
                        </div>
                        {b.modo === 'soma' && (
                          <label className="campo pequeno">
                            Total de pontos
                            <input value={b.pontos} onChange={(e) => alterarBloco(i, { pontos: e.target.value })} inputMode="decimal" />
                          </label>
                        )}
                      </>
                    )}
                  </div>
                  {b.avaliacoes.map((a) => (
                    <div key={a.chave} className="avaliacao-linha">
                      <input aria-label="Nome" value={a.nome} onChange={(e) => alterarAvaliacao(i, a.chave, { nome: e.target.value })} style={{ width: 90 }} />
                      <CampoData rotulo="Data" valor={a.data} aoMudar={(iso) => alterarAvaliacao(i, a.chave, { data: iso })} style={{ width: 110 }} />
                      <input aria-label="Hora" type="time" value={a.hora} onChange={(e) => alterarAvaliacao(i, a.chave, { hora: e.target.value })} />
                      {(b.categoria === 'extras' || b.modo === 'soma') && (
                        <input
                          aria-label="Pontos"
                          placeholder="pontos"
                          value={a.valor}
                          onChange={(e) => alterarAvaliacao(i, a.chave, { valor: e.target.value })}
                          inputMode="decimal"
                          style={{ width: 70 }}
                        />
                      )}
                      <input
                        aria-label="Conteúdo"
                        placeholder="conteúdo"
                        value={a.conteudo}
                        onChange={(e) => alterarAvaliacao(i, a.chave, { conteudo: e.target.value })}
                        style={{ flex: 1, minWidth: 120 }}
                      />
                      <button type="button" className="remover" aria-label={`Remover ${a.nome}`} onClick={() => removerAvaliacao(i, a.chave)}>
                        ✕
                      </button>
                    </div>
                  ))}
                  <button type="button" className="link-botao" onClick={() => adicionarAvaliacao(i)}>
                    + Adicionar
                  </button>
                </div>
              ))}
              {avisosPontos.length > 0 && (
                <div className="erro-texto">
                  Aviso: em {avisosPontos.join(' e ')}, a soma dos pontos das avaliações não bate com o total de pontos.
                </div>
              )}
            </>
          )}

          {passo === 3 && (
            <>
              {avaliacoesPassadas.length === 0 ? (
                <div className="vazio">Nenhuma avaliação com data até hoje. Pode avançar.</div>
              ) : (
                <>
                  <span className="subtitulo">Preencha só as que já têm nota. Deixe em branco o que ainda não saiu.</span>
                  {avaliacoesPassadas.map(({ bloco, i, a }) => {
                    const max = notaMaxima(bloco, a);
                    return (
                      <div key={a.chave} className="nota-linha">
                        <span>
                          <strong>{a.nome}</strong> · {NOME_BLOCO[bloco.categoria]}
                          {a.data && ` · ${formatarData(a.data)}`}
                        </span>
                        <input
                          aria-label={`Nota de ${a.nome}`}
                          value={a.nota}
                          onChange={(e) => alterarAvaliacao(i, a.chave, { nota: e.target.value })}
                          inputMode="decimal"
                          style={{ width: 80 }}
                        />
                        <span className="subtitulo">de {formatarNumero(max)}</span>
                      </div>
                    );
                  })}
                </>
              )}
            </>
          )}

          {passo === 4 && (
            <>
              <div className="card destaque">
                <div className="subtitulo">
                  Pelos horários marcados e pelo período ({formatarData(periodo.data_inicio)} a {formatarData(periodo.data_fim)})
                </div>
                <div className="numero-grande">{totalCalculado} aulas no período</div>
                {!corrigindo ? (
                  <button type="button" className="link-botao" onClick={() => { setTotalAulas(String(totalCalculado)); setCorrigindo(true); }}>
                    Corrigir pelo plano de ensino
                  </button>
                ) : (
                  <label className="campo" style={{ maxWidth: 220 }}>
                    Total de aulas (plano de ensino)
                    <input value={totalAulas} onChange={(e) => setTotalAulas(e.target.value)} inputMode="numeric" />
                  </label>
                )}
              </div>
              <div className="linha">
                <label className="campo">
                  Limite de faltas (%)
                  <input value={limitePct} onChange={(e) => setLimitePct(e.target.value)} inputMode="decimal" />
                </label>
                <label className="campo">
                  Quantas faltas você já tem?
                  <input value={faltasIniciais} onChange={(e) => setFaltasIniciais(e.target.value)} inputMode="numeric" />
                </label>
              </div>
              <div className="subtitulo">
                Limite: {limite} faltas ({numeroParaCampo(lerNumero(limitePct) ?? 25)}% de {total} aulas, arredondado para baixo).
              </div>
            </>
          )}
        </div>

        {erro && <div className="erro-texto">{erro}</div>}
        <div className="acoes">
          <button className="botao" onClick={fechar}>Cancelar</button>
          {passo > 1 && (
            <button className="botao" onClick={() => { setErro(null); setPasso(passo - 1); }}>
              Voltar
            </button>
          )}
          {passo < 4 ? (
            <button className="botao primario" onClick={avancar}>Avançar</button>
          ) : (
            <button className="botao primario" onClick={salvar} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar matéria'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
