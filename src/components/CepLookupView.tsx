import {useEffect, useRef, useState, type FormEvent, type KeyboardEvent} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Download,
  MapPin,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ConsultaCepResultado,
  IbgeMunicipioBuscaItem,
} from '../types/territorial';
import {
  cleanCepDigits,
  downloadTextFile,
  formatCepInput,
  formatDateTimePtBr,
  formatFullAddress,
} from '../utils/formatters';
import IbgeMapPanel from './IbgeMapPanel';

interface CepLookupViewProps {
  cepInput: string;
  onCepInputChange: (val: string) => void;
  resultado: ConsultaCepResultado | null;
  loading: boolean;
  error: string | null;
  historico: ConsultaCepResultado[];
  onConsultar: (cepValue?: string) => void;
  onSelecionarHistorico: (item: ConsultaCepResultado) => void;
  onLimparHistorico: () => void;
  onVerMunicipio: (uf: string, municipio: string, ibge: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}

const EXEMPLOS_CEP = [
  {cep: '70150-900', rotulo: 'Praça dos Três Poderes · DF'},
  {cep: '01310-100', rotulo: 'Av. Paulista · SP'},
  {cep: '20040-020', rotulo: 'Centro · RJ'},
  {cep: '30130-110', rotulo: 'Belo Horizonte · MG'},
  {cep: '40020-000', rotulo: 'Salvador · BA'},
];

interface DataRowProps {
  label: string;
  value: string;
  mono?: boolean;
}

function DataRow({label, value, mono = false}: DataRowProps) {
  return (
    <div className="py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
      <dt className="text-xs font-medium text-slate-500 shrink-0">{label}</dt>
      <dd
        className={`text-sm text-slate-900 sm:text-right break-words ${
          mono ? 'font-mono tabular-nums' : 'font-normal'
        }`}
      >
        {value || '—'}
      </dd>
    </div>
  );
}

function isNumericOnlyInput(value: string): boolean {
  return /^[\d\s-]+$/.test(value);
}

export default function CepLookupView({
  cepInput,
  onCepInputChange,
  resultado,
  loading,
  error,
  historico,
  onConsultar,
  onSelecionarHistorico,
  onLimparHistorico,
  onVerMunicipio,
  inputRef,
}: CepLookupViewProps) {
  const [copiedField, setCopiedField] = useState<'endereco' | 'cep' | null>(null);
  const [sugestoes, setSugestoes] = useState<IbgeMunicipioBuscaItem[]>([]);
  const [buscandoSugestoes, setBuscandoSugestoes] = useState(false);
  const [dropdownAberto, setDropdownAberto] = useState(false);
  const [indiceAtivo, setIndiceAtivo] = useState(-1);
  const [avisoTexto, setAvisoTexto] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const trimmedInput = cepInput.trim();
  const isTextMode = trimmedInput.length > 0 && !isNumericOnlyInput(trimmedInput);
  const digitsOnly = cleanCepDigits(trimmedInput);
  const canSubmit = isTextMode ? trimmedInput.length >= 2 : digitsOnly.length === 8;

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setDropdownAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch live IBGE municipality suggestions when typing text
  useEffect(() => {
    if (!isTextMode || trimmedInput.length < 2) {
      setSugestoes([]);
      setBuscandoSugestoes(false);
      setIndiceAtivo(-1);
      return;
    }

    let cancelled = false;
    setBuscandoSugestoes(true);
    setAvisoTexto(null);

    const timer = setTimeout(() => {
      fetch(`/api/ibge/municipios/buscar?q=${encodeURIComponent(trimmedInput)}`)
        .then((res) => (res.ok ? res.json() : []))
        .then((list: IbgeMunicipioBuscaItem[]) => {
          if (!cancelled && Array.isArray(list)) {
            setSugestoes(list);
            setDropdownAberto(true);
            setIndiceAtivo(list.length > 0 ? 0 : -1);
          }
        })
        .catch(() => {
          if (!cancelled) setSugestoes([]);
        })
        .finally(() => {
          if (!cancelled) setBuscandoSugestoes(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isTextMode, trimmedInput]);

  const handleInputChange = (raw: string) => {
    setAvisoTexto(null);
    if (raw === '') {
      onCepInputChange('');
      return;
    }
    // Only apply CEP 00000-000 mask when user is typing digits/hyphens
    if (isNumericOnlyInput(raw)) {
      onCepInputChange(formatCepInput(raw));
    } else {
      onCepInputChange(raw.slice(0, 80));
    }
  };

  const handleSelectMunicipio = (item: IbgeMunicipioBuscaItem) => {
    setDropdownAberto(false);
    setSugestoes([]);
    setAvisoTexto(null);
    onVerMunicipio(item.uf, item.nome, item.id);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setAvisoTexto(null);

    if (!isTextMode) {
      setDropdownAberto(false);
      onConsultar();
      return;
    }

    if (sugestoes.length > 0) {
      const selected =
        indiceAtivo >= 0 && indiceAtivo < sugestoes.length
          ? sugestoes[indiceAtivo]
          : sugestoes[0];
      handleSelectMunicipio(selected);
      return;
    }

    // Immediate lookup if user pressed Enter before debounce completed
    if (trimmedInput.length >= 2) {
      setBuscandoSugestoes(true);
      try {
        const res = await fetch(
          `/api/ibge/municipios/buscar?q=${encodeURIComponent(trimmedInput)}`,
        );
        const list = (await res.json()) as IbgeMunicipioBuscaItem[];
        if (Array.isArray(list) && list.length > 0) {
          handleSelectMunicipio(list[0]);
        } else {
          setAvisoTexto(
            `Nenhum município encontrado para "${trimmedInput}". Para pesquisar por nome de rua, utilize a aba Por Endereço.`,
          );
        }
      } catch {
        setAvisoTexto('Não foi possível pesquisar municípios no momento.');
      } finally {
        setBuscandoSugestoes(false);
      }
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownAberto || sugestoes.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setIndiceAtivo((prev) => (prev + 1) % sugestoes.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setIndiceAtivo((prev) => (prev <= 0 ? sugestoes.length - 1 : prev - 1));
    } else if (event.key === 'Escape') {
      setDropdownAberto(false);
    }
  };

  const handleCopy = async (text: string, field: 'endereco' | 'cep') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const handleDownloadJson = () => {
    if (!resultado) return;
    downloadTextFile(
      `cep-${resultado.cepNumerico}-ind.json`,
      JSON.stringify(resultado, null, 2),
      'application/json;charset=utf-8',
    );
  };

  const activeError = avisoTexto || error;

  return (
    <div className="space-y-8">
      {/* Unified CEP & Municipality Search Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="max-w-3xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
            Consulta de CEP e Dados Territoriais
          </h1>
          <p className="text-sm sm:text-[15px] text-slate-600 mt-2 leading-relaxed">
            Digite um CEP de 8 dígitos ou o nome de qualquer município brasileiro para consultar endereços, divisão político-administrativa e malha geográfica oficial do IBGE.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-2xl"
        >
          <div ref={containerRef} className="relative flex-1">
            <label htmlFor="cep-input" className="sr-only">
              CEP ou nome do município
            </label>
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              id="cep-input"
              type="text"
              autoComplete="off"
              value={cepInput}
              onFocus={() => {
                if (isTextMode && sugestoes.length > 0) {
                  setDropdownAberto(true);
                }
              }}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Digite um CEP (70150-900) ou município (ex.: Campinas)"
              className={`w-full h-11 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-base text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1351B4]/25 focus:border-[#1351B4] transition-colors ${
                isTextMode ? 'font-sans' : 'font-mono tabular-nums'
              }`}
            />

            {/* Live IBGE Municipality Suggestions Dropdown */}
            {dropdownAberto && isTextMode && (sugestoes.length > 0 || buscandoSugestoes) && (
              <div
                role="listbox"
                aria-label="Municípios encontrados no IBGE"
                className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden"
              >
                {buscandoSugestoes && sugestoes.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-500">
                    Buscando municípios na base do IBGE...
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {sugestoes.map((item, idx) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={idx === indiceAtivo}
                          onMouseEnter={() => setIndiceAtivo(idx)}
                          onClick={() => handleSelectMunicipio(item)}
                          className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 text-sm transition-colors cursor-pointer ${
                            idx === indiceAtivo
                              ? 'bg-[#1351B4]/8 text-[#1351B4]'
                              : 'text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-medium truncate">
                              {item.nome}
                            </span>
                            <span className="text-xs text-slate-500 shrink-0">
                              {item.uf} · {item.ufNome}
                            </span>
                          </span>
                          <span className="text-xs text-[#1351B4] inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                            Ver CEPs
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={loading || buscandoSugestoes || !canSubmit}
            className="h-11 px-6 bg-[#1351B4] hover:bg-[#0C326F] disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading
              ? 'Consultando...'
              : isTextMode
                ? 'Listar município'
                : 'Consultar CEP'}
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
          <span className="font-medium text-slate-600">Exemplos rápidos:</span>
          {EXEMPLOS_CEP.map((ex) => (
            <button
              key={ex.cep}
              type="button"
              onClick={() => {
                setDropdownAberto(false);
                setAvisoTexto(null);
                onCepInputChange(ex.cep);
                onConsultar(ex.cep);
              }}
              className="text-slate-600 hover:text-[#1351B4] underline decoration-slate-300 underline-offset-4 hover:decoration-[#1351B4] transition-colors whitespace-nowrap cursor-pointer"
            >
              <span className="font-mono tabular-nums">{ex.cep}</span>{' '}
              <span className="text-slate-400">({ex.rotulo})</span>
            </button>
          ))}
        </div>

        {activeError && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <span>{activeError}</span>
          </div>
        )}
      </section>

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="h-7 w-40 bg-slate-200 rounded animate-pulse" />
            <div className="h-5 w-3/4 bg-slate-100 rounded animate-pulse" />
            <div className="space-y-3 pt-4 border-t border-slate-100">
              {Array.from({length: 6}).map((_, i) => (
                <div key={i} className="flex justify-between py-2">
                  <div className="h-4 w-28 bg-slate-100 rounded animate-pulse" />
                  <div className="h-4 w-44 bg-slate-200/70 rounded animate-pulse" />
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 min-h-[380px] flex items-center justify-center">
            <div className="w-44 h-44 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        </div>
      )}

      {/* Populated Result Workspace */}
      {!loading && resultado && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 7 cols: Structured Postal + IBGE Territorial Record */}
          <article className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col justify-between">
            <div className="p-6 border-b border-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{resultado.estado}</span>
                    <span aria-hidden="true">·</span>
                    <span>Região {resultado.regiao || '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      IBGE {resultado.ibge || '—'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-3 flex-wrap">
                    <h2 className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-slate-900 tracking-tight">
                      {resultado.cep}
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleCopy(resultado.cep, 'cep')}
                      className="text-xs font-medium text-[#1351B4] hover:text-[#0C326F] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {copiedField === 'cep' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar CEP
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-1.5 text-base font-medium text-slate-800">
                    {resultado.logradouro
                      ? `${resultado.logradouro}${resultado.bairro ? `, ${resultado.bairro}` : ''}`
                      : `CEP único de localidade — ${resultado.localidade}`}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                    <span>
                      {resultado.localidade} / {resultado.uf}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onVerMunicipio(
                          resultado.uf,
                          resultado.localidade,
                          resultado.ibge,
                        )
                      }
                      className="text-xs font-medium text-[#1351B4] hover:text-[#0C326F] underline decoration-[#1351B4]/30 underline-offset-4 cursor-pointer whitespace-nowrap"
                    >
                      Ver CEPs do município
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(formatFullAddress(resultado), 'endereco')
                    }
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedField === 'endereco' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#15803D]" />
                        Endereço copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar endereço
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    JSON
                  </button>
                </div>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8 flex-1">
              {/* Section 1: Postal */}
              <div>
                <h3 className="text-xs font-semibold text-slate-900 pb-2 border-b border-slate-200">
                  Dados Postais
                </h3>
                <dl className="divide-y divide-slate-100 mt-1">
                  <DataRow label="Logradouro" value={resultado.logradouro || 'CEP geral do município'} />
                  {resultado.unidade && <DataRow label="Unidade" value={resultado.unidade} />}
                  <DataRow label="Complemento" value={resultado.complemento} />
                  <DataRow label="Bairro" value={resultado.bairro} />
                  <DataRow label="Município" value={resultado.localidade} />
                  <DataRow label="UF" value={`${resultado.uf} — ${resultado.estado}`} />
                  <DataRow label="DDD" value={resultado.ddd} mono />
                  <DataRow label="Código SIAFI" value={resultado.siafi} mono />
                  {resultado.gia && <DataRow label="Código GIA" value={resultado.gia} mono />}
                  {resultado.tipoCep && (
                    <DataRow
                      label="Tipo de CEP"
                      value={
                        resultado.subtipoCep
                          ? `${resultado.tipoCep} (${resultado.subtipoCep})`
                          : resultado.tipoCep
                      }
                    />
                  )}
                </dl>
              </div>

              {/* Section 2: IBGE Territorial Hierarchy */}
              <div>
                <h3 className="text-xs font-semibold text-slate-900 pb-2 border-b border-slate-200">
                  Divisão Territorial (IBGE · IND)
                </h3>
                <dl className="divide-y divide-slate-100 mt-1">
                  <DataRow label="Código IBGE" value={resultado.ibge} mono />
                  <DataRow
                    label="Região Imediata"
                    value={resultado.territorioIbge?.regiaoImediata || '—'}
                  />
                  <DataRow
                    label="Região Intermediária"
                    value={resultado.territorioIbge?.regiaoIntermediaria || '—'}
                  />
                  <DataRow
                    label="Microrregião"
                    value={resultado.territorioIbge?.microrregiao || '—'}
                  />
                  <DataRow
                    label="Mesorregião"
                    value={resultado.territorioIbge?.mesorregiao || '—'}
                  />
                  <DataRow
                    label="Grande Região"
                    value={
                      resultado.territorioIbge
                        ? `${resultado.territorioIbge.regiaoNome} (${resultado.territorioIbge.regiaoSigla})`
                        : resultado.regiao
                    }
                  />
                  <DataRow
                    label="Coordenadas"
                    value={
                      resultado.coordenadas
                        ? `${resultado.coordenadas.latitude.toFixed(5)}, ${resultado.coordenadas.longitude.toFixed(5)}`
                        : 'Não geocodificado'
                    }
                    mono
                  />
                </dl>
              </div>
            </div>

            {/* Clean unboxed provenance footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                <span>Fonte: {resultado.fontes.postal}</span>
                {resultado.fontes.territorial && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{resultado.fontes.territorial}</span>
                  </>
                )}
              </div>
              <span className="font-mono tabular-nums">
                {formatDateTimePtBr(resultado.consultadoEm)}
              </span>
            </div>
          </article>

          {/* Right 5 cols: Official IBGE Geographic Mesh */}
          <div className="lg:col-span-5">
            <IbgeMapPanel
              codigoIbge={resultado.ibge}
              municipio={resultado.localidade}
              uf={resultado.uf}
              coordenadas={resultado.coordenadas}
            />
          </div>
        </div>
      )}

      {/* Empty initial state if no lookup yet */}
      {!loading && !resultado && !activeError && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            Nenhum CEP consultado nesta sessão
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Informe um código postal de 8 dígitos ou digite o nome de um município acima para visualizar o endereço completo, os CEPs disponíveis e o limite municipal no IBGE.
          </p>
        </div>
      )}

      {/* Recent Lookup History */}
      {historico.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-900">
                Consultas recentes
              </h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                ({historico.length})
              </span>
            </div>
            <button
              type="button"
              onClick={onLimparHistorico}
              className="text-xs font-medium text-slate-500 hover:text-red-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar histórico
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">CEP</th>
                  <th className="py-2.5 px-4">Logradouro</th>
                  <th className="py-2.5 px-4">Bairro</th>
                  <th className="py-2.5 px-4">Município / UF</th>
                  <th className="py-2.5 px-4 text-right">Código IBGE</th>
                  <th className="py-2.5 px-6 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {historico.map((item) => (
                  <tr
                    key={`${item.cepNumerico}-${item.consultadoEm}`}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-2.5 px-6 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {item.cep}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 max-w-[260px] truncate">
                      {item.logradouro || 'CEP geral do município'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-[180px] truncate">
                      {item.bairro || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {item.localidade} / {item.uf}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.ibge || '—'}
                    </td>
                    <td className="py-2.5 px-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelecionarHistorico(item)}
                        className="text-xs font-medium text-[#1351B4] hover:text-[#0C326F] cursor-pointer"
                      >
                        Abrir registro
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
