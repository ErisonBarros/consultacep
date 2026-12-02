import {useState, type FormEvent} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  XCircle,
} from 'lucide-react';
import type {LoteCepItem} from '../types/territorial';
import {downloadTextFile, exportBatchToCsv} from '../utils/formatters';

interface BatchLookupViewProps {
  onAbrirCep: (cep: string) => void;
}

const AMOSTRA_LOTE = [
  '70150-900',
  '01310-100',
  '20040-020',
  '30130-110',
  '40020-000',
  '60025-000',
  '69005-040',
  '80020-310',
].join('\n');

export default function BatchLookupView({onAbrirCep}: BatchLookupViewProps) {
  const [textoCeps, setTextoCeps] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [itens, setItens] = useState<LoteCepItem[]>([]);

  const parseList = (raw: string): string[] =>
    raw
      .split(/[\n,;]+/)
      .map((entry) => entry.trim())
      .filter(Boolean);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const list = parseList(textoCeps);
    if (list.length === 0) {
      setError('Informe ao menos um CEP (um por linha ou separados por vírgula).');
      return;
    }

    if (list.length > 20) {
      setError('O processamento em lote aceita até 20 CEPs por requisição.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/cep/lote', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ceps: list}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.erro || 'Falha ao processar lote de CEPs.');
      }
      setItens(Array.isArray(data.itens) ? data.itens : []);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao processar consulta em lote.',
      );
    } finally {
      setLoading(false);
    }
  };

  const encontrados = itens.filter((i) => i.status === 'encontrado').length;

  const handleExportJson = () => {
    if (itens.length === 0) return;
    downloadTextFile(
      'consulta-cep-lote-ind.json',
      JSON.stringify(itens, null, 2),
      'application/json;charset=utf-8',
    );
  };

  return (
    <div className="space-y-8">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
              Consulta de CEPs em Lote
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Valide e enriqueça até 20 CEPs simultaneamente com código IBGE, divisão regional, DDD e código SIAFI, com exportação direta para planilha CSV ou JSON.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTextoCeps(AMOSTRA_LOTE)}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Carregar amostra (8 capitais)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="lote-ceps"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Lista de CEPs (um por linha, ou separados por vírgula / ponto e vírgula)
            </label>
            <textarea
              id="lote-ceps"
              rows={5}
              value={textoCeps}
              onChange={(e) => setTextoCeps(e.target.value)}
              placeholder={'70040-901\n01310-100\n20040-020'}
              className="w-full p-3.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1351B4]/25 focus:border-[#1351B4]"
            />
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
              <span>Limite de 20 CEPs por lote.</span>
              <span className="font-mono tabular-nums">
                {parseList(textoCeps).length} / 20 itens
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={loading || parseList(textoCeps).length === 0}
              className="h-10 px-5 bg-[#1351B4] hover:bg-[#0C326F] disabled:bg-slate-300 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {loading ? 'Processando lote...' : 'Processar lote'}
            </button>
            {textoCeps && (
              <button
                type="button"
                onClick={() => {
                  setTextoCeps('');
                  setItens([]);
                  setError(null);
                }}
                className="h-10 px-4 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
              >
                Limpar
              </button>
            )}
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

      {itens.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm">
              <h2 className="font-semibold text-slate-900">Resultado do lote</h2>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                {encontrados} de {itens.length} localizados
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportBatchToCsv(itens)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar JSON
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">CEP</th>
                  <th className="py-2.5 px-4">Situação</th>
                  <th className="py-2.5 px-4">Logradouro</th>
                  <th className="py-2.5 px-4">Bairro</th>
                  <th className="py-2.5 px-4">Município / UF</th>
                  <th className="py-2.5 px-4 text-right">IBGE</th>
                  <th className="py-2.5 px-4 text-right">DDD</th>
                  <th className="py-2.5 px-6 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {itens.map((item, idx) => (
                  <tr
                    key={`${item.cepInformado}-${idx}`}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-2.5 px-6 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {item.dados?.cep || item.cepInformado}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap text-xs">
                      {item.status === 'encontrado' ? (
                        <span className="inline-flex items-center gap-1.5 text-[#15803D] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Localizado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          {item.mensagem || 'Não encontrado'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 max-w-[240px] truncate">
                      {item.dados?.logradouro || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-[160px] truncate">
                      {item.dados?.bairro || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {item.dados
                        ? `${item.dados.localidade} / ${item.dados.uf}`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.dados?.ibge || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.dados?.ddd || '—'}
                    </td>
                    <td className="py-2.5 px-6 text-right whitespace-nowrap">
                      {item.dados ? (
                        <button
                          type="button"
                          onClick={() => onAbrirCep(item.dados!.cep)}
                          className="text-xs font-medium text-[#1351B4] hover:text-[#0C326F] cursor-pointer"
                        >
                          Detalhes
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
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
