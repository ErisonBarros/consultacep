import {useEffect, useState, type FormEvent} from 'react';
import {AlertCircle, ArrowUpRight, Search} from 'lucide-react';
import type {
  EnderecoBuscaItem,
  IbgeEstado,
  IbgeMunicipio,
} from '../types/territorial';

interface AddressLookupViewProps {
  onAbrirCep: (cep: string) => void;
}

export default function AddressLookupView({
  onAbrirCep,
}: AddressLookupViewProps) {
  const [estados, setEstados] = useState<IbgeEstado[]>([]);
  const [municipios, setMunicipios] = useState<IbgeMunicipio[]>([]);
  const [uf, setUf] = useState('SP');
  const [cidade, setCidade] = useState('São Paulo');
  const [logradouro, setLogradouro] = useState('Paulista');
  const [loadingMunicipios, setLoadingMunicipios] = useState(false);
  const [loadingBusca, setLoadingBusca] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultados, setResultados] = useState<EnderecoBuscaItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/ibge/estados')
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: IbgeEstado[]) => {
        if (!cancelled && Array.isArray(data)) {
          setEstados(data);
        }
      })
      .catch(() => {
        // Keep functional even if IBGE list fails temporarily
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!uf) return;
    let cancelled = false;
    setLoadingMunicipios(true);

    fetch(`/api/ibge/estados/${uf}/municipios`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: IbgeMunicipio[]) => {
        if (!cancelled && Array.isArray(data)) {
          setMunicipios(data);
          setCidade((current) => {
            const exists = data.some(
              (m) => m.nome.toLowerCase() === current.toLowerCase(),
            );
            return exists ? current : data[0]?.nome || '';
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

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (logradouro.trim().length < 3) {
      setError('Digite pelo menos 3 caracteres do nome da rua, avenida ou praça.');
      return;
    }

    setLoadingBusca(true);
    try {
      const params = new URLSearchParams({
        uf,
        cidade: cidade.trim(),
        logradouro: logradouro.trim(),
      });
      const res = await fetch(`/api/endereco?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.erro || 'Não foi possível buscar endereços.');
      }
      setResultados(Array.isArray(data.resultados) ? data.resultados : []);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao consultar endereços. Tente novamente.',
      );
      setResultados(null);
    } finally {
      setLoadingBusca(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
            Busca Reversa por Endereço
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Localize CEPs oficiais a partir da Unidade da Federação, do município listado pela API de Localidades do IBGE e de parte do nome do logradouro.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-2">
            <label
              htmlFor="busca-uf"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              UF (IBGE)
            </label>
            <select
              id="busca-uf"
              value={uf}
              onChange={(e) => setUf(e.target.value)}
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
            <label
              htmlFor="busca-cidade"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Município {loadingMunicipios ? '(carregando...)' : ''}
            </label>
            <select
              id="busca-cidade"
              value={cidade}
              onChange={(e) => setCidade(e.target.value)}
              disabled={loadingMunicipios || municipios.length === 0}
              className="w-full h-11 px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#1351B4]/25 focus:border-[#1351B4]"
            >
              {municipios.length > 0 ? (
                municipios.map((m) => (
                  <option key={m.id} value={m.nome}>
                    {m.nome}
                  </option>
                ))
              ) : (
                <option value={cidade}>{cidade || 'Carregando municípios...'}</option>
              )}
            </select>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="busca-logradouro"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Logradouro (mínimo 3 letras)
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="busca-logradouro"
                type="text"
                value={logradouro}
                onChange={(e) => setLogradouro(e.target.value)}
                placeholder="Ex.: Paulista, Rio Branco, Esplanada"
                className="w-full h-11 pl-10 pr-3.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1351B4]/25 focus:border-[#1351B4]"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={loadingBusca}
              className="w-full h-11 px-5 bg-[#1351B4] hover:bg-[#0C326F] disabled:bg-slate-300 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {loadingBusca ? 'Buscando...' : 'Buscar CEPs'}
            </button>
          </div>
        </form>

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

      {resultados !== null && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Endereços encontrados
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {resultados.length}{' '}
              {resultados.length === 1 ? 'registro' : 'registros'}
            </span>
          </div>

          {resultados.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                Nenhum CEP encontrado para este logradouro
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Experimente informar apenas o nome principal da via sem prefixos como &ldquo;Rua&rdquo; ou &ldquo;Avenida&rdquo;.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-6">CEP</th>
                    <th className="py-2.5 px-4">Logradouro</th>
                    <th className="py-2.5 px-4">Complemento</th>
                    <th className="py-2.5 px-4">Bairro</th>
                    <th className="py-2.5 px-4 text-right">Código IBGE</th>
                    <th className="py-2.5 px-6 text-right">Território</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {resultados.map((item) => (
                    <tr
                      key={`${item.cep}-${item.complemento}`}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-2.5 px-6 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {item.cep}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        {item.logradouro || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 text-xs">
                        {item.complemento || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {item.bairro || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {item.ibge || '—'}
                      </td>
                      <td className="py-2.5 px-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onAbrirCep(item.cep)}
                          className="text-xs font-medium text-[#1351B4] hover:text-[#0C326F] inline-flex items-center gap-1 cursor-pointer"
                        >
                          Ver mapa
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
