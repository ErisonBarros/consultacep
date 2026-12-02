import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Search,
} from 'lucide-react';
import type {
  IbgeEstado,
  IbgeMunicipio,
  MunicipioCepsResposta,
} from '../types/territorial';
import {
  downloadTextFile,
  exportMunicipalityCepsToCsv,
  formatDateTimePtBr,
} from '../utils/formatters';
import IbgeMapPanel from './IbgeMapPanel';

interface MunicipalityCepsViewProps {
  initialUf?: string;
  initialMunicipio?: string;
  initialIbge?: string;
  onAbrirCep: (cep: string) => void;
}

const CATEGORIAS_VIA = [
  {id: 'todos', label: 'Todos'},
  {id: 'rua', label: 'Rua'},
  {id: 'avenida', label: 'Avenida'},
  {id: 'praca', label: 'Praça'},
  {id: 'travessa', label: 'Travessa'},
  {id: 'quadra', label: 'Quadra'},
  {id: 'alameda', label: 'Alameda'},
  {id: 'estrada', label: 'Estrada'},
  {id: 'rodovia', label: 'Rodovia'},
];

const EXEMPLOS_MUNICIPIOS = [
  {uf: 'SP', municipio: 'Campinas', ibge: '3509502', nota: 'Codificado por via'},
  {uf: 'MG', municipio: 'Tiradentes', ibge: '3168804', nota: 'CEP único'},
  {uf: 'DF', municipio: 'Brasília', ibge: '5300108', nota: 'Quadras e vias'},
  {uf: 'SC', municipio: 'Florianópolis', ibge: '4205407', nota: 'Capital'},
  {uf: 'PE', municipio: 'Recife', ibge: '2611606', nota: 'Capital'},
];

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export default function MunicipalityCepsView({
  initialUf = 'SP',
  initialMunicipio = 'Campinas',
  initialIbge = '3509502',
  onAbrirCep,
}: MunicipalityCepsViewProps) {
  const [estados, setEstados] = useState<IbgeEstado[]>([]);
  const [municipios, setMunicipios] = useState<IbgeMunicipio[]>([]);
  const [uf, setUf] = useState(initialUf);
  const [municipio, setMunicipio] = useState(initialMunicipio);
  const [municipioFilter, setMunicipioFilter] = useState('');
  const [selectedIbge, setSelectedIbge] = useState(initialIbge);

  const [tipoVia, setTipoVia] = useState('todos');
  const [termoLogradouro, setTermoLogradouro] = useState('');

  const [loadingMunicipios, setLoadingMunicipios] = useState(false);
  const [loadingCeps, setLoadingCeps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dados, setDados] = useState<MunicipioCepsResposta | null>(null);

  // Client-side filtering on returned CEPs
  const [filtroTabela, setFiltroTabela] = useState('');
  const [filtroBairro, setFiltroBairro] = useState('');
  const [copiedCep, setCopiedCep] = useState<string | null>(null);

  const consultarMunicipio = useCallback(
    async (paramsObj: {
      uf: string;
      municipio: string;
      ibge?: string;
      tipo?: string;
      termo?: string;
    }) => {
      const targetUf = paramsObj.uf.trim().toUpperCase();
      const targetMunicipio = paramsObj.municipio.trim();
      const targetTipo = paramsObj.tipo ?? 'todos';
      const targetTermo = (paramsObj.termo ?? '').trim();

      if (!targetUf || !targetMunicipio) return;

      if (targetTermo.length > 0 && targetTermo.length < 3) {
        setError('O filtro por nome de logradouro exige pelo menos 3 caracteres.');
        return;
      }

      setLoadingCeps(true);
      setError(null);
      setFiltroTabela('');
      setFiltroBairro('');

      try {
        const search = new URLSearchParams({
          uf: targetUf,
          municipio: targetMunicipio,
          tipo: targetTipo,
        });
        if (paramsObj.ibge && /^\d{7}$/.test(paramsObj.ibge)) {
          search.set('ibge', paramsObj.ibge);
        }
        if (targetTermo.length >= 3) {
          search.set('termo', targetTermo);
        }

        const res = await fetch(`/api/municipio/ceps?${search.toString()}`);
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(
            payload.erro || 'Não foi possível consultar os CEPs deste município.',
          );
        }
        setDados(payload as MunicipioCepsResposta);
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Falha ao consultar os CEPs disponíveis no município.',
        );
        setDados(null);
      } finally {
        setLoadingCeps(false);
      }
    },
    [],
  );

  // Sync if user jumped from Consulta CEP with a specific municipality
  useEffect(() => {
    setUf(initialUf);
    setMunicipio(initialMunicipio);
    setSelectedIbge(initialIbge);
    setTipoVia('todos');
    setTermoLogradouro('');
    consultarMunicipio({
      uf: initialUf,
      municipio: initialMunicipio,
      ibge: initialIbge,
      tipo: 'todos',
      termo: '',
    });
  }, [initialUf, initialMunicipio, initialIbge, consultarMunicipio]);

  // Load IBGE States once
  useEffect(() => {
    let cancelled = false;
    fetch('/api/ibge/estados')
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((list: IbgeEstado[]) => {
        if (!cancelled && Array.isArray(list)) {
          setEstados(list);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load IBGE Municipalities whenever UF changes
  useEffect(() => {
    if (!uf) return;
    let cancelled = false;
    setLoadingMunicipios(true);

    fetch(`/api/ibge/estados/${uf}/municipios`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((list: IbgeMunicipio[]) => {
        if (!cancelled && Array.isArray(list)) {
          setMunicipios(list);
          setMunicipio((current) => {
            const match = list.find(
              (m) => normalizeSearch(m.nome) === normalizeSearch(current),
            );
            if (match) {
              setSelectedIbge(String(match.id));
              return match.nome;
            }
            if (list.length > 0) {
              setSelectedIbge(String(list[0].id));
              return list[0].nome;
            }
            return '';
          });
        }
      })
      .catch(() => {
        if (!cancelled) setMunicipios([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingMunicipios(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uf]);

  const filteredMunicipios = useMemo(() => {
    const query = normalizeSearch(municipioFilter);
    if (!query) return municipios;
    return municipios.filter((m) => normalizeSearch(m.nome).includes(query));
  }, [municipios, municipioFilter]);

  const cepsFiltrados = useMemo(() => {
    if (!dados) return [];
    const term = normalizeSearch(filtroTabela);
    return dados.ceps.filter((item) => {
      if (filtroBairro && item.bairro !== filtroBairro) {
        return false;
      }
      if (!term) return true;
      return (
        item.cep.includes(term) ||
        normalizeSearch(item.logradouro).includes(term) ||
        normalizeSearch(item.bairro).includes(term) ||
        normalizeSearch(item.complemento).includes(term) ||
        normalizeSearch(item.unidade || '').includes(term)
      );
    });
  }, [dados, filtroTabela, filtroBairro]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const match = municipios.find(
      (m) => normalizeSearch(m.nome) === normalizeSearch(municipio),
    );
    const ibgeId = match ? String(match.id) : selectedIbge;
    setSelectedIbge(ibgeId);
    consultarMunicipio({
      uf,
      municipio,
      ibge: ibgeId,
      tipo: tipoVia,
      termo: termoLogradouro,
    });
  };

  const handleSelectCategoria = (nextTipo: string) => {
    setTipoVia(nextTipo);
    setTermoLogradouro('');
    consultarMunicipio({
      uf: dados?.uf || uf,
      municipio: dados?.municipio || municipio,
      ibge: dados?.codigoIbge || selectedIbge,
      tipo: nextTipo,
      termo: '',
    });
  };

  const handleCopyCep = async (cep: string) => {
    try {
      await navigator.clipboard.writeText(cep);
      setCopiedCep(cep);
      setTimeout(() => setCopiedCep(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleExportJson = () => {
    if (!dados) return;
    downloadTextFile(
      `ceps-${dados.codigoIbge || dados.uf.toLowerCase()}.json`,
      JSON.stringify(
        {
          ...dados,
          ceps: cepsFiltrados,
          totalFiltrado: cepsFiltrados.length,
        },
        null,
        2,
      ),
      'application/json;charset=utf-8',
    );
  };

  return (
    <div className="space-y-8">
      {/* Municipality selector form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="max-w-3xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
            CEPs Disponíveis por Município
          </h1>
          <p className="text-sm sm:text-[15px] text-slate-600 mt-1.5 leading-relaxed">
            Selecione qualquer um dos 5.570 municípios brasileiros listados pela API de Localidades do IBGE para consultar os CEPs disponíveis, identificar se o município possui CEP único ou codificação por logradouro e exportar a listagem.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-2">
            <label
              htmlFor="mun-uf"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              UF (IBGE)
            </label>
            <select
              id="mun-uf"
              value={uf}
              onChange={(e) => {
                setUf(e.target.value);
                setMunicipioFilter('');
              }}
              className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1351B4]/25 focus:border-[#1351B4]"
            >
              {estados.length > 0 ? (
                estados.map((item) => (
                  <option key={item.sigla} value={item.sigla}>
                    {item.sigla} — {item.nome}
                  </option>
                ))
              ) : (
                <option value={uf}>{uf}</option>
              )}
            </select>
          </div>

          <div className="md:col-span-4">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="mun-select"
                className="block text-xs font-medium text-slate-700"
              >
                Município {loadingMunicipios ? '(carregando...)' : ''}
              </label>
              {municipios.length > 25 && (
                <input
                  type="text"
                  value={municipioFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setMunicipioFilter(next);
                    const q = normalizeSearch(next);
                    if (q) {
                      const first = municipios.find((m) =>
                        normalizeSearch(m.nome).includes(q),
                      );
                      if (first) {
                        setMunicipio(first.nome);
                        setSelectedIbge(String(first.id));
                      }
                    }
                  }}
                  placeholder="Filtrar lista..."
                  aria-label="Filtrar lista de municípios"
                  className="w-32 px-2 py-0.5 text-xs bg-slate-50 border border-slate-200 rounded text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#1351B4]"
                />
              )}
            </div>
            <select
              id="mun-select"
              value={municipio}
              onChange={(e) => {
                const name = e.target.value;
                setMunicipio(name);
                const found = municipios.find((m) => m.nome === name);
                setSelectedIbge(found ? String(found.id) : '');
              }}
              disabled={loadingMunicipios || filteredMunicipios.length === 0}
              className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#1351B4]/25 focus:border-[#1351B4]"
            >
              {filteredMunicipios.length > 0 ? (
                filteredMunicipios.map((m) => (
                  <option key={m.id} value={m.nome}>
                    {m.nome}
                  </option>
                ))
              ) : (
                <option value={municipio}>
                  {municipioFilter
                    ? 'Nenhum município encontrado'
                    : municipio || 'Carregando municípios...'}
                </option>
              )}
            </select>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="mun-termo"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Refinar por logradouro (opcional, mín. 3 letras)
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="mun-termo"
                type="text"
                value={termoLogradouro}
                onChange={(e) => setTermoLogradouro(e.target.value)}
                placeholder="Deixe vazio para listar CEPs gerais ou digite uma via"
                className="w-full h-11 pl-10 pr-3.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1351B4]/25 focus:border-[#1351B4]"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={loadingCeps || !municipio}
              className="w-full h-11 px-5 bg-[#1351B4] hover:bg-[#0C326F] disabled:bg-slate-300 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {loadingCeps ? 'Consultando...' : 'Listar CEPs'}
            </button>
          </div>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
          <span className="font-medium text-slate-600">Exemplos rápidos:</span>
          {EXEMPLOS_MUNICIPIOS.map((ex) => (
            <button
              key={ex.ibge}
              type="button"
              onClick={() => {
                setUf(ex.uf);
                setMunicipio(ex.municipio);
                setSelectedIbge(ex.ibge);
                setMunicipioFilter('');
                setTipoVia('todos');
                setTermoLogradouro('');
                consultarMunicipio({
                  uf: ex.uf,
                  municipio: ex.municipio,
                  ibge: ex.ibge,
                  tipo: 'todos',
                  termo: '',
                });
              }}
              className="text-slate-600 hover:text-[#1351B4] underline decoration-slate-300 underline-offset-4 hover:decoration-[#1351B4] transition-colors whitespace-nowrap cursor-pointer"
            >
              {ex.municipio} · {ex.uf}{' '}
              <span className="text-slate-400">({ex.nota})</span>
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Loading skeleton */}
      {loadingCeps && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="h-6 w-56 bg-slate-200 rounded animate-pulse" />
            <div className="h-4 w-80 bg-slate-100 rounded animate-pulse" />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
              {Array.from({length: 6}).map((_, i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 w-20 bg-slate-100 rounded animate-pulse" />
                  <div className="h-5 w-28 bg-slate-200/70 rounded animate-pulse" />
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 min-h-[320px] flex items-center justify-center">
            <div className="w-40 h-40 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        </div>
      )}

      {/* Municipality Territorial Summary + IBGE Map */}
      {!loadingCeps && dados && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <article className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col justify-between">
              <div className="p-6 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{dados.territorioIbge?.ufNome || dados.uf}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Região {dados.territorioIbge?.regiaoNome || '—'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    IBGE {dados.codigoIbge || '—'}
                  </span>
                </div>
                <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900">
                  {dados.municipio} / {dados.uf}
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {dados.notaCobertura}
                </p>
              </div>

              {/* Clean key metrics strip */}
              <div className="p-6 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-5 flex-1">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Codificação Postal
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {dados.codificacao === 'cep_unico'
                      ? 'CEP único geral'
                      : dados.codificacao === 'por_logradouro'
                        ? 'Por logradouro'
                        : 'Sem registros'}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">
                    CEPs Listados
                  </p>
                  <p className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900">
                    {dados.total}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {dados.cepGeral ? 'CEP Geral' : 'Faixa Observada'}
                  </p>
                  <p className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900">
                    {dados.cepGeral
                      ? dados.cepGeral
                      : dados.faixaObservada
                        ? `${dados.faixaObservada.cepInicial} a ${dados.faixaObservada.cepFinal}`
                        : '—'}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Região Imediata (IBGE)
                  </p>
                  <p className="mt-1 text-sm text-slate-800">
                    {dados.territorioIbge?.regiaoImediata || '—'}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Região Intermediária
                  </p>
                  <p className="mt-1 text-sm text-slate-800">
                    {dados.territorioIbge?.regiaoIntermediaria || '—'}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Microrregião
                  </p>
                  <p className="mt-1 text-sm text-slate-800">
                    {dados.territorioIbge?.microrregiao || '—'}
                  </p>
                </div>
              </div>

              <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>Fonte: {dados.fonte}</span>
                <span className="font-mono tabular-nums">
                  {formatDateTimePtBr(dados.consultadoEm)}
                </span>
              </div>
            </article>

            <div className="lg:col-span-5">
              <IbgeMapPanel
                codigoIbge={dados.codigoIbge}
                municipio={dados.municipio}
                uf={dados.uf}
                coordenadas={null}
              />
            </div>
          </div>

          {/* Interactive Logradouro Category Bar + Tabular CEP Directory */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-sm">
                  <h3 className="font-semibold text-slate-900">
                    Relação de CEPs — {dados.municipio}/{dados.uf}
                  </h3>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-600">
                    {cepsFiltrados.length} de {dados.total} exibidos
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={cepsFiltrados.length === 0}
                    onClick={() =>
                      exportMunicipalityCepsToCsv(
                        dados.municipio,
                        dados.uf,
                        cepsFiltrados,
                      )
                    }
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Exportar CSV
                  </button>
                  <button
                    type="button"
                    disabled={cepsFiltrados.length === 0}
                    onClick={handleExportJson}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar JSON
                  </button>
                </div>
              </div>

              {/* Category segmented filter & client-side table filters */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div
                  className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
                  role="group"
                  aria-label="Categoria de logradouro"
                >
                  {CATEGORIAS_VIA.map((cat) => {
                    const active =
                      !dados.termoFiltro &&
                      tipoVia.toLowerCase() === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleSelectCategoria(cat.id)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  {dados.bairrosDisponiveis.length > 1 && (
                    <select
                      aria-label="Filtrar por bairro"
                      value={filtroBairro}
                      onChange={(e) => setFiltroBairro(e.target.value)}
                      className="h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-[#1351B4]"
                    >
                      <option value="">
                        Todos os bairros ({dados.bairrosDisponiveis.length})
                      </option>
                      {dados.bairrosDisponiveis.map((bairro) => (
                        <option key={bairro} value={bairro}>
                          {bairro}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="relative flex-1 sm:w-56">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={filtroTabela}
                      onChange={(e) => setFiltroTabela(e.target.value)}
                      placeholder="Filtrar tabela por CEP ou via..."
                      aria-label="Filtrar tabela de CEPs"
                      className="w-full h-9 pl-8 pr-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1351B4]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {cepsFiltrados.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-800">
                  Nenhum CEP correspondente aos filtros atuais
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Selecione outra categoria de via acima, limpe o filtro de bairro ou informe um termo de logradouro diferente para pesquisar neste município.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-6">CEP</th>
                      <th className="py-2.5 px-4">Logradouro</th>
                      <th className="py-2.5 px-4">Complemento / Unidade</th>
                      <th className="py-2.5 px-4">Bairro</th>
                      <th className="py-2.5 px-4 text-right">DDD</th>
                      <th className="py-2.5 px-6 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {cepsFiltrados.map((item, idx) => (
                      <tr
                        key={`${item.cep}-${item.logradouro}-${idx}`}
                        className="hover:bg-slate-50 transition-colors"
                      >
                        <td className="py-2.5 px-6 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {item.cep}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800">
                          {item.logradouro || 'CEP geral da localidade'}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500 max-w-[220px] truncate">
                          {[item.unidade, item.complemento]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-[180px] truncate">
                          {item.bairro || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {item.ddd || '—'}
                        </td>
                        <td className="py-2.5 px-6 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleCopyCep(item.cep)}
                              className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedCep === item.cep ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[#15803D]" />
                                  Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  Copiar
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onAbrirCep(item.cep)}
                              className="text-xs font-medium text-[#1351B4] hover:text-[#0C326F] inline-flex items-center gap-1 cursor-pointer"
                            >
                              Detalhes
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
