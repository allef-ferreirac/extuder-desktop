import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  ativarPeriodo,
  criarPeriodo,
  HorarioComMateria,
  InfoApp,
  infoApp,
  listarHorarios,
  listarMaterias,
  listarPeriodos,
  MateriaResumo,
  Periodo,
  prepararBanco,
} from './lib/db';
import { agruparAulasDoDia, diaSemana, formatarData, SLOTS_UFOP } from './lib/calculos';
import { hojeISO } from './lib/util';
import AssistenteMateria from './AssistenteMateria';
import CampoData from './CampoData';

type Tela = 'hoje' | 'horarios' | 'notas' | 'faltas';

const TELAS: { id: Tela; nome: string }[] = [
  { id: 'hoje', nome: 'Hoje' },
  { id: 'horarios', nome: 'Horários' },
  { id: 'notas', nome: 'Notas' },
  { id: 'faltas', nome: 'Faltas' },
];

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function diaDaSemanaPorExtenso(): string {
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date());
}

/** "extuder-20261128-031500.db" → "28/11/2026 às 03:15" */
function textoBackup(nome: string): string {
  const m = nome.match(/extuder-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]}` : nome;
}

export default function App() {
  const [pronto, setPronto] = useState(false);
  const [erroFatal, setErroFatal] = useState<string | null>(null);
  const [info, setInfo] = useState<InfoApp | null>(null);
  const [periodos, setPeriodos] = useState<Periodo[]>([]);
  const [materias, setMaterias] = useState<MateriaResumo[]>([]);
  const [horarios, setHorarios] = useState<HorarioComMateria[]>([]);
  const [tela, setTela] = useState<Tela>('hoje');
  const [novoPeriodoAberto, setNovoPeriodoAberto] = useState(false);
  const [assistenteAberto, setAssistenteAberto] = useState(false);

  const ativo = periodos.find((p) => p.ativo === 1) ?? null;

  const recarregar = useCallback(async () => {
    const ps = await listarPeriodos();
    setPeriodos(ps);
    const a = ps.find((p) => p.ativo === 1);
    if (a) {
      setMaterias(await listarMaterias(a.id));
      setHorarios(await listarHorarios(a.id));
    } else {
      setMaterias([]);
      setHorarios([]);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await prepararBanco();
        setInfo(await infoApp());
        await recarregar();
        setPronto(true);
      } catch (e) {
        setErroFatal(String(e));
      }
    })();
  }, [recarregar]);

  if (erroFatal) {
    return (
      <div className="conteudo">
        <div className="vazio">
          <strong>Não foi possível abrir os dados do Extuder</strong>
          <span>{erroFatal}</span>
        </div>
      </div>
    );
  }
  if (!pronto) return null;

  return (
    <div className="app">
      <nav className="menu" aria-label="Menu principal">
        <div className="marca">
          <div className="logo" aria-hidden="true">E</div>
          Extuder
        </div>
        {TELAS.map((t) => (
          <button key={t.id} className={`item-menu ${tela === t.id ? 'ativo' : ''}`} onClick={() => setTela(t.id)}>
            {t.nome}
          </button>
        ))}
        <div className="espaco" />
        {periodos.length > 0 && (
          <>
            <label className="rotulo" htmlFor="periodo">Período</label>
            <select
              id="periodo"
              value={ativo?.id ?? ''}
              onChange={async (e) => {
                await ativarPeriodo(e.target.value);
                await recarregar();
              }}
            >
              {periodos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                  {p.ativo === 1 ? ' (ativo)' : ''}
                </option>
              ))}
            </select>
          </>
        )}
        <button className="link-botao" onClick={() => setNovoPeriodoAberto(true)}>
          + Novo período
        </button>
        {info && (
          <div className={`backup ${info.erro_backup ? 'erro' : ''}`} title={info.pasta}>
            {info.erro_backup
              ? `Backup falhou: ${info.erro_backup}`
              : info.ultimo_backup
                ? `Backup automático\n${textoBackup(info.ultimo_backup)} · ${info.total_backups} ${info.total_backups === 1 ? 'cópia' : 'cópias'}`
                    .split('\n')
                    .map((l, i) => <div key={i}>{l}</div>)
                : 'Primeiro uso: o backup começa na próxima abertura.'}
          </div>
        )}
      </nav>

      <main className="conteudo">
        {tela === 'hoje' && <TelaHoje ativo={ativo} materias={materias} horarios={horarios} abrirNovoPeriodo={() => setNovoPeriodoAberto(true)} abrirAssistente={() => setAssistenteAberto(true)} />}
        {tela === 'horarios' && <TelaHorarios ativo={ativo} materias={materias} horarios={horarios} />}
        {tela === 'notas' && <TelaVazia titulo="Notas" ativo={ativo} texto="As notas por matéria aparecem aqui depois que você cadastrar matérias e avaliações." />}
        {tela === 'faltas' && <TelaVazia titulo="Faltas" ativo={ativo} texto="O controle de faltas por matéria aparece aqui depois que você cadastrar matérias." />}
      </main>

      {assistenteAberto && ativo && (
        <AssistenteMateria
          periodo={ativo}
          fechar={() => setAssistenteAberto(false)}
          salvo={async () => {
            setAssistenteAberto(false);
            await recarregar();
          }}
        />
      )}

      {novoPeriodoAberto && (
        <JanelaNovoPeriodo
          periodos={periodos}
          fechar={() => setNovoPeriodoAberto(false)}
          salvo={async () => {
            setNovoPeriodoAberto(false);
            await recarregar();
          }}
        />
      )}
    </div>
  );
}

function Cabecalho({ titulo, ativo }: { titulo: string; ativo: Periodo | null }) {
  return (
    <div className="cabecalho">
      <div>
        <h1>{titulo}</h1>
        {ativo && (
          <div className="subtitulo">
            {ativo.nome} · {formatarData(ativo.data_inicio)} a {formatarData(ativo.data_fim)}
          </div>
        )}
      </div>
    </div>
  );
}

function TelaHoje({
  ativo,
  materias,
  horarios,
  abrirNovoPeriodo,
  abrirAssistente,
}: {
  ativo: Periodo | null;
  materias: MateriaResumo[];
  horarios: HorarioComMateria[];
  abrirNovoPeriodo: () => void;
  abrirAssistente: () => void;
}) {
  const porId = new Map(materias.map((m) => [m.id, m]));
  const aulasHoje = agruparAulasDoDia(horarios, diaSemana(hojeISO()));
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="subtitulo">{diaDaSemanaPorExtenso()}</div>
          <h1>{formatarData(hojeISO())}</h1>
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
                  <div>
                    <div className="aula-nome">
                      {m.codigo}·{a.tipo} — {m.nome}
                    </div>
                    <div className="subtitulo">
                      {a.inicio}–{a.fim} · slots {a.slotInicio}
                      {a.slotFim !== a.slotInicio ? `–${a.slotFim}` : ''}
                      {m.predio ? ` · ${m.predio}` : ''}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div className="subtitulo" style={{ marginTop: 12 }}>{materias.length} {materias.length === 1 ? 'matéria' : 'matérias'} em {ativo.nome}.</div>
        </div>
      )}
    </>
  );
}

function TelaHorarios({ ativo, materias, horarios }: { ativo: Periodo | null; materias: MateriaResumo[]; horarios: HorarioComMateria[] }) {
  const porId = new Map(materias.map((m) => [m.id, m]));
  const celula = (dia: number, slot: number) => horarios.find((h) => h.dia_semana === dia && h.slot === slot);
  return (
    <>
      <Cabecalho titulo="Horários" ativo={ativo} />
      <div className="card" style={{ overflowX: 'auto' }}>
        <div className="grade">
          <div />
          {DIAS.map((d) => (
            <div key={d} className="dia">{d}</div>
          ))}
          {SLOTS_UFOP.map((s) => (
            <Fragment key={s.slot}>
              <div className="hora">{s.slot} · {s.inicio}</div>
              {DIAS.map((_, i) => {
                const h = celula(i + 1, s.slot);
                const m = h ? porId.get(h.materia_id) : undefined;
                return (
                  <div key={i} className="celula" style={m ? { background: m.cor } : undefined}>
                    {m && h ? `${m.codigo}·${h.tipo}` : ''}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
    </>
  );
}

function TelaVazia({ titulo, ativo, texto }: { titulo: string; ativo: Periodo | null; texto: string }) {
  return (
    <>
      <Cabecalho titulo={titulo} ativo={ativo} />
      <div className="vazio">
        <span>{texto}</span>
      </div>
    </>
  );
}

function JanelaNovoPeriodo({ periodos, fechar, salvo }: { periodos: Periodo[]; fechar: () => void; salvo: () => void }) {
  const [nome, setNome] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [copiar, setCopiar] = useState(periodos.length > 0);
  const [origem, setOrigem] = useState(periodos.find((p) => p.ativo === 1)?.id ?? periodos[0]?.id ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!nome.trim() || !inicio || !fim) return setErro('Preencha nome, início e fim (datas em dd/mm/aaaa).');
    if (fim < inicio) return setErro('A data de fim precisa ser depois do início.');
    setSalvando(true);
    try {
      await criarPeriodo({ nome: nome.trim(), data_inicio: inicio, data_fim: fim }, copiar && origem ? origem : null);
      salvo();
    } catch (e) {
      setErro(String(e));
      setSalvando(false);
    }
  }

  return (
    <div className="janela-fundo" role="dialog" aria-modal="true" aria-labelledby="titulo-periodo">
      <div className="janela">
        <h2 id="titulo-periodo">Novo período</h2>
        <label className="campo">
          Nome
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="2026/2" autoFocus />
        </label>
        <div className="linha">
          <label className="campo">
            Início das aulas
            <CampoData valor={inicio} aoMudar={setInicio} />
          </label>
          <label className="campo">
            Fim das aulas
            <CampoData valor={fim} aoMudar={setFim} />
          </label>
        </div>
        {periodos.length > 0 && (
          <>
            <label className="marcar">
              <input type="checkbox" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} />
              Copiar matérias e horários de outro período
            </label>
            {copiar && (
              <label className="campo">
                Copiar de
                <select value={origem} onChange={(e) => setOrigem(e.target.value)}>
                  {periodos.map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
                </select>
              </label>
            )}
            <span className="subtitulo">Avaliações, notas e faltas não são copiadas.</span>
          </>
        )}
        {erro && <div className="erro-texto">{erro}</div>}
        <div className="acoes">
          <button className="botao" onClick={fechar}>Cancelar</button>
          <button className="botao primario" onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Criar e ativar'}
          </button>
        </div>
      </div>
    </div>
  );
}
