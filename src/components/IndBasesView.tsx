import {useState} from 'react';
import {Check, Copy, ExternalLink} from 'lucide-react';
import type {
  ConsultaCepResultado,
  IntegracaoStatus,
} from '../types/territorial';

interface IndBasesViewProps {
  status: IntegracaoStatus | null;
  ultimoResultado: ConsultaCepResultado | null;
}

export default function IndBasesView({
  status,
  ultimoResultado,
}: IndBasesViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sampleCep = ultimoResultado?.cepNumerico || '70150900';
  const baseHost =
    status?.conectaGovAmbiente === 'homologacao'
      ? 'https://h-apigateway.conectagov.np.estaleiro.serpro.gov.br'
      : 'https://apigateway.conectagov.estaleiro.serpro.gov.br';

  const curlConecta = `# 1. Obter token JWT no Conecta gov.br (OAuth2 Client Credentials)
curl -X POST "${baseHost}/oauth2/jwt-token" \\
  -H "Authorization: Basic <BASE64_CLIENT_ID_SECRET>" \\
  -H "Content-Type: application/x-www-form-urlencoded" \\
  -d "grant_type=client_credentials"

# 2. Consultar CEP na API oficial do Cadastro Base de Endereço
curl -X GET "${baseHost}/api-cep/v1/consulta/cep/${sampleCep}" \\
  -H "Authorization: Bearer <ACCESS_TOKEN_JWT>" \\
  -H "Accept: application/json"`;

  const curlLocal = `# Consulta unificada via proxy servidor (Conecta gov.br + IBGE Localidades)
curl -X GET "${window.location.origin}/api/cep/${sampleCep}" \\
  -H "Accept: application/json"`;

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-8">
      {/* Header & Official Portal Reference */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
              Bases e APIs Territoriais — Infraestrutura Nacional de Dados
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Integração técnica baseada no Ecossistema de Dados Territoriais da Secretaria de Governo Digital (MGI), conectando a API CEP do Conecta gov.br às bases oficiais abertas do IBGE.
            </p>
          </div>
          <a
            href={
              status?.portalIndUrl ||
              'https://www.gov.br/governodigital/pt-br/infraestrutura-nacional-de-dados/territoriais/bases-e-sistemas'
            }
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 text-xs font-medium text-[#1351B4] border border-[#1351B4]/30 hover:bg-[#1351B4]/5 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            Portal Gov.br IND
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Live server integration summary (unboxed metadata grid) */}
        <div className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div>
            <p className="text-xs font-medium text-slate-500">
              API CEP Conecta gov.br (SERPRO)
            </p>
            <p className="mt-1 font-medium text-slate-900">
              {status?.conectaGovConfigurado
                ? `Ativa (${status.conectaGovAmbiente === 'homologacao' ? 'Homologação' : 'Produção'})`
                : 'Modo aberto ativo (sem credencial SERPRO configurada)'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {status?.conectaGovConfigurado
                ? 'Autenticação OAuth 2.0 JWT gerenciada no servidor.'
                : 'Defina CONECTA_GOV_CLIENT_ID e CONECTA_GOV_CLIENT_SECRET nas variáveis de ambiente do servidor para priorizar o gateway SERPRO.'}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500">
              Enriquecimento Territorial Federal
            </p>
            <p className="mt-1 font-medium text-slate-900">
              IBGE Localidades v1 e Malhas v3
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Acesso público direto em tempo real a códigos municipais, regiões imediatas/intermediárias e geometrias GeoJSON.
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500">
              Resiliência Postal Pública
            </p>
            <p className="mt-1 font-medium text-slate-900">
              ViaCEP e BrasilAPI CEP v2
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Fornecem resolução postal imediata sem chave, código IBGE, DDD, SIAFI e coordenadas geográficas.
            </p>
          </div>
        </div>
      </section>

      {/* Catalog table of IND Territorial Bases */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Catálogo de Bases e Serviços Conectados
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Base / API</th>
                <th className="py-2.5 px-4">Órgão Gestor</th>
                <th className="py-2.5 px-4">Modelo de Acesso</th>
                <th className="py-2.5 px-6">Estado neste App</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {(status?.bases || []).map((base) => (
                <tr key={base.id} className="align-top">
                  <td className="py-4 px-6 max-w-md">
                    <p className="font-medium text-slate-900">{base.nome}</p>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {base.descricao}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 mt-1.5 break-all">
                      {base.endpoint}
                    </p>
                  </td>
                  <td className="py-4 px-4 text-xs text-slate-700 whitespace-nowrap">
                    <p className="font-medium text-slate-800">{base.orgao}</p>
                    <p className="text-slate-500 mt-0.5">{base.categoria}</p>
                  </td>
                  <td className="py-4 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {base.acesso}
                  </td>
                  <td className="py-4 px-6 text-xs whitespace-nowrap">
                    {base.statusOperacao === 'ativo' && (
                      <span className="font-medium text-[#15803D]">
                        Integrada e ativa
                      </span>
                    )}
                    {base.statusOperacao === 'credencial_opcional' && (
                      <span className="font-medium text-amber-700">
                        Aguardando credencial servidor
                      </span>
                    )}
                    {base.statusOperacao === 'referencia' && (
                      <span className="font-medium text-slate-600">
                        Base de referência IND
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* cURL & Live JSON Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-slate-200 rounded-xl flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Requisições cURL (Conecta gov.br e Proxy)
            </h3>
            <button
              type="button"
              onClick={() => handleCopy(`${curlConecta}\n\n${curlLocal}`, 'curl')}
              className="text-xs font-medium text-[#1351B4] hover:text-[#0C326F] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {copiedId === 'curl' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar cURL
                </>
              )}
            </button>
          </div>
          <pre className="p-5 text-xs font-mono text-slate-800 bg-slate-50/70 overflow-x-auto flex-1 leading-relaxed">
            <code>{`${curlConecta}\n\n${curlLocal}`}</code>
          </pre>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Último Retorno JSON ({ultimoResultado?.cep || 'aguardando consulta'})
            </h3>
            {ultimoResultado && (
              <button
                type="button"
                onClick={() =>
                  handleCopy(JSON.stringify(ultimoResultado, null, 2), 'json')
                }
                className="text-xs font-medium text-[#1351B4] hover:text-[#0C326F] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {copiedId === 'json' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar JSON
                  </>
                )}
              </button>
            )}
          </div>
          <pre className="p-5 text-xs font-mono text-slate-800 bg-slate-50/70 overflow-x-auto max-h-[340px] flex-1 leading-relaxed">
            <code>
              {ultimoResultado
                ? JSON.stringify(ultimoResultado, null, 2)
                : 'Realize uma consulta na aba Consulta CEP para inspecionar o payload JSON completo retornado pela API.'}
            </code>
          </pre>
        </div>
      </section>
    </div>
  );
}
