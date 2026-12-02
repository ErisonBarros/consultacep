import {useCallback, useEffect, useRef, useState} from 'react';
import AddressLookupView from './components/AddressLookupView';
import BatchLookupView from './components/BatchLookupView';
import CepLookupView from './components/CepLookupView';
import IndBasesView from './components/IndBasesView';
import MunicipalityCepsView from './components/MunicipalityCepsView';
import type {
  ConsultaCepResultado,
  IntegracaoStatus,
} from './types/territorial';
import {cleanCepDigits, formatCepInput} from './utils/formatters';

type ActiveTab = 'cep' | 'municipio' | 'endereco' | 'lote' | 'bases';

const HISTORY_STORAGE_KEY = 'ind_consulta_cep_historico_v1';
const DEFAULT_INITIAL_CEP = '70150-900';

function loadInitialHistory(): ConsultaCepResultado[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('cep');
  const [cepInput, setCepInput] = useState<string>(DEFAULT_INITIAL_CEP);
  const [resultado, setResultado] = useState<ConsultaCepResultado | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [historico, setHistorico] = useState<ConsultaCepResultado[]>(loadInitialHistory);
  const [integracaoStatus, setIntegracaoStatus] =
    useState<IntegracaoStatus | null>(null);
  const [municipioTarget, setMunicipioTarget] = useState({
    uf: 'SP',
    municipio: 'Campinas',
    ibge: '3509502',
  });

  const cepInputRef = useRef<HTMLInputElement | null>(null);

  const persistHistory = useCallback((next: ConsultaCepResultado[]) => {
    setHistorico(next);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const consultarCep = useCallback(
    async (explicitCep?: string) => {
      const target = explicitCep ?? cepInput;
      const digits = cleanCepDigits(target);

      if (digits.length !== 8) {
        setError('Informe um CEP completo com 8 dígitos numéricos.');
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const res = await fetch(`/api/cep/${digits}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.erro || 'Não foi possível consultar este CEP.');
        }

        const parsed = data as ConsultaCepResultado;
        setResultado(parsed);
        setCepInput(parsed.cep);

        setHistorico((prev) => {
          const filtered = prev.filter(
            (item) => item.cepNumerico !== parsed.cepNumerico,
          );
          const next = [parsed, ...filtered].slice(0, 12);
          try {
            localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Falha ao consultar CEP no servidor.',
        );
      } finally {
        setLoading(false);
      }
    },
    [cepInput],
  );

  // Load integration status and initial Brasília Gov.br CEP on mount
  useEffect(() => {
    fetch('/api/integracao/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: IntegracaoStatus | null) => {
        if (data) setIntegracaoStatus(data);
      })
      .catch(() => {
        // Non-blocking
      });

    consultarCep(DEFAULT_INITIAL_CEP);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAbrirCep = useCallback(
    (cep: string) => {
      const formatted = formatCepInput(cep);
      setActiveTab('cep');
      setCepInput(formatted);
      consultarCep(formatted);
      window.scrollTo({top: 0, behavior: 'smooth'});
    },
    [consultarCep],
  );

  const handleNovaConsulta = () => {
    setActiveTab('cep');
    setCepInput('');
    setError(null);
    window.scrollTo({top: 0, behavior: 'smooth'});
    setTimeout(() => {
      cepInputRef.current?.focus();
    }, 60);
  };

  const handleVerMunicipio = useCallback(
    (uf: string, municipio: string, ibge: string) => {
      setMunicipioTarget({uf, municipio, ibge});
      setActiveTab('municipio');
      window.scrollTo({top: 0, behavior: 'smooth'});
    },
    [],
  );

  const navItems: {id: ActiveTab; label: string}[] = [
    {id: 'cep', label: 'Consulta CEP'},
    {id: 'municipio', label: 'Por Município'},
    {id: 'endereco', label: 'Por Endereço'},
    {id: 'lote', label: 'Em Lote'},
    {id: 'bases', label: 'Bases IND'},
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element wordmark */}
          <a
            href="#consulta"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('cep');
            }}
            className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Consulta CEP Territorial
          </a>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-[#1351B4] border-[#1351B4]'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleNovaConsulta}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1351B4] hover:bg-[#0C326F] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Nova consulta
            </button>
          </div>
        </div>

        {/* Mobile single-row nav strip */}
        <nav
          aria-label="Navegação móvel"
          className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-[#1351B4] font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Workspace Canvas */}
      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8">
        {activeTab === 'cep' && (
          <CepLookupView
            cepInput={cepInput}
            onCepInputChange={setCepInput}
            resultado={resultado}
            loading={loading}
            error={error}
            historico={historico}
            onConsultar={consultarCep}
            onSelecionarHistorico={(item) => {
              setResultado(item);
              setCepInput(item.cep);
              setError(null);
              window.scrollTo({top: 0, behavior: 'smooth'});
            }}
            onLimparHistorico={() => persistHistory([])}
            onVerMunicipio={handleVerMunicipio}
            inputRef={cepInputRef}
          />
        )}

        {activeTab === 'municipio' && (
          <MunicipalityCepsView
            initialUf={municipioTarget.uf}
            initialMunicipio={municipioTarget.municipio}
            initialIbge={municipioTarget.ibge}
            onAbrirCep={handleAbrirCep}
          />
        )}

        {activeTab === 'endereco' && (
          <AddressLookupView onAbrirCep={handleAbrirCep} />
        )}

        {activeTab === 'lote' && (
          <BatchLookupView onAbrirCep={handleAbrirCep} />
        )}

        {activeTab === 'bases' && (
          <IndBasesView
            status={integracaoStatus}
            ultimoResultado={resultado}
          />
        )}
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span>Ecossistema de Dados Territoriais · IND</span>
            <span aria-hidden="true">·</span>
            <span>IBGE Localidades &amp; Malhas</span>
            <span aria-hidden="true">·</span>
            <span>Conecta gov.br (API CEP)</span>
          </div>
          <a
            href="https://www.gov.br/governodigital/pt-br/infraestrutura-nacional-de-dados/territoriais/bases-e-sistemas"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-600 hover:text-[#1351B4] underline decoration-slate-300 underline-offset-4 whitespace-nowrap"
          >
            gov.br/governodigital — Bases e Sistemas Territoriais
          </a>
        </div>
      </footer>
    </div>
  );
}
