/**
 * Camada de API executada no navegador (modo estático / GitHub Pages).
 *
 * Gerada a partir de server.ts: as rotas /api/* são atendidas diretamente no
 * cliente, consultando ViaCEP, BrasilAPI e IBGE (todas com CORS liberado).
 * A integração Conecta gov.br exige client secret e por isso permanece
 * desativada neste modo — use o servidor Express (npm run dev) para ativá-la.
 */
// Sem variáveis de ambiente no navegador: Conecta gov.br fica "não configurado".
const process = {env: {} as Record<string, string | undefined>};

type Request = {
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
};

class MiniResponse {
  statusCode = 200;
  payload: unknown = null;
  status(code: number) {
    this.statusCode = code;
    return this;
  }
  json(data: unknown) {
    this.payload = data;
    return this;
  }
}
type Response = MiniResponse;
type Handler = (req: Request, res: Response) => unknown;
type Route = {method: string; regex: RegExp; keys: string[]; handler: Handler};

function createMiniRouter() {
  const routes: Route[] = [];
  const add = (method: string) => (pattern: string, handler: Handler) => {
    const keys: string[] = [];
    const regex = new RegExp(
      '^' +
        pattern.replace(/:([A-Za-z_]+)/g, (_m, k: string) => {
          keys.push(k);
          return '([^/]+)';
        }) +
        '$',
    );
    routes.push({method, regex, keys, handler});
  };
  return {
    routes,
    get: add('GET'),
    post: add('POST'),
  };
}

import type {
  BoundingBox,
  ConsultaCepResultado,
  Coordenadas,
  DivisaoTerritorialIBGE,
  EnderecoBuscaItem,
  IbgeEstado,
  IbgeMunicipio,
  IbgeMunicipioBuscaItem,
  IntegracaoStatus,
  LoteCepItem,
  MalhaGeograficaResposta,
  MunicipioCepsResposta,
} from '../types/territorial.ts';

const FETCH_TIMEOUT_MS = 8500;

const VALID_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

const UF_NAMES: Record<string, {nome: string; regiao: string}> = {
  AC: {nome: 'Acre', regiao: 'Norte'},
  AL: {nome: 'Alagoas', regiao: 'Nordeste'},
  AP: {nome: 'Amapá', regiao: 'Norte'},
  AM: {nome: 'Amazonas', regiao: 'Norte'},
  BA: {nome: 'Bahia', regiao: 'Nordeste'},
  CE: {nome: 'Ceará', regiao: 'Nordeste'},
  DF: {nome: 'Distrito Federal', regiao: 'Centro-Oeste'},
  ES: {nome: 'Espírito Santo', regiao: 'Sudeste'},
  GO: {nome: 'Goiás', regiao: 'Centro-Oeste'},
  MA: {nome: 'Maranhão', regiao: 'Nordeste'},
  MT: {nome: 'Mato Grosso', regiao: 'Centro-Oeste'},
  MS: {nome: 'Mato Grosso do Sul', regiao: 'Centro-Oeste'},
  MG: {nome: 'Minas Gerais', regiao: 'Sudeste'},
  PA: {nome: 'Pará', regiao: 'Norte'},
  PB: {nome: 'Paraíba', regiao: 'Nordeste'},
  PR: {nome: 'Paraná', regiao: 'Sul'},
  PE: {nome: 'Pernambuco', regiao: 'Nordeste'},
  PI: {nome: 'Piauí', regiao: 'Nordeste'},
  RJ: {nome: 'Rio de Janeiro', regiao: 'Sudeste'},
  RN: {nome: 'Rio Grande do Norte', regiao: 'Nordeste'},
  RS: {nome: 'Rio Grande do Sul', regiao: 'Sul'},
  RO: {nome: 'Rondônia', regiao: 'Norte'},
  RR: {nome: 'Roraima', regiao: 'Norte'},
  SC: {nome: 'Santa Catarina', regiao: 'Sul'},
  SP: {nome: 'São Paulo', regiao: 'Sudeste'},
  SE: {nome: 'Sergipe', regiao: 'Nordeste'},
  TO: {nome: 'Tocantins', regiao: 'Norte'},
};

// In-memory caches for stable territorial metadata
const ibgeMunicipioCache = new Map<string, DivisaoTerritorialIBGE>();
const ibgeEstadosMunicipiosCache = new Map<string, IbgeMunicipio[]>();
const ibgeMalhaCache = new Map<string, MalhaGeograficaResposta>();
const municipioCepsCache = new Map<
  string,
  {data: MunicipioCepsResposta; expiresAt: number}
>();
let ibgeEstadosCache: IbgeEstado[] | null = null;
let ibgeTodosMunicipiosCache: Array<
  IbgeMunicipioBuscaItem & {normalized: string; normalizedWithUf: string}
> | null = null;
let ibgeTodosMunicipiosPromise: Promise<
  Array<IbgeMunicipioBuscaItem & {normalized: string; normalizedWithUf: string}>
> | null = null;

// Conecta gov.br OAuth2 JWT token cache (kept strictly in server memory)
let conectaTokenCache: {accessToken: string; expiresAt: number} | null = null;

function getConectaGovConfig() {
  const clientId = (process.env.CONECTA_GOV_CLIENT_ID || '').trim();
  const clientSecret = (process.env.CONECTA_GOV_CLIENT_SECRET || '').trim();
  const envRaw = (process.env.CONECTA_GOV_ENV || 'producao').trim().toLowerCase();
  const ambiente: 'producao' | 'homologacao' =
    envRaw === 'homologacao' ? 'homologacao' : 'producao';
  const baseUrl =
    ambiente === 'homologacao'
      ? 'https://h-apigateway.conectagov.np.estaleiro.serpro.gov.br'
      : 'https://apigateway.conectagov.estaleiro.serpro.gov.br';

  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    ambiente,
    baseUrl,
  };
}

function sanitizeCep(raw: string): string {
  return String(raw || '').replace(/\D/g, '');
}

function formatCep(cep8: string): string {
  return `${cep8.slice(0, 5)}-${cep8.slice(5)}`;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
): Promise<{ok: boolean; status: number; data: T | null}> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!response.ok) {
    return {ok: false, status: response.status, data: null};
  }

  const data = (await response.json()) as T;
  return {ok: true, status: response.status, data};
}

async function getConectaGovAccessToken(): Promise<string | null> {
  const cfg = getConectaGovConfig();
  if (!cfg.configured) {
    return null;
  }

  if (conectaTokenCache && Date.now() < conectaTokenCache.expiresAt) {
    return conectaTokenCache.accessToken;
  }

  const basicAuth = btoa(`${cfg.clientId}:${cfg.clientSecret}`);
  const tokenUrl = `${cfg.baseUrl}/oauth2/jwt-token`;

  const response = await fetch(tokenUrl, {
    method: 'POST',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
  });

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!payload.access_token) {
    return null;
  }

  const expiresInMs = Math.max(60, (payload.expires_in || 3600) - 60) * 1000;
  conectaTokenCache = {
    accessToken: payload.access_token,
    expiresAt: Date.now() + expiresInMs,
  };

  return conectaTokenCache.accessToken;
}

interface ConectaCepRaw {
  cep?: string;
  tipoCep?: string;
  subTipoCep?: string;
  uf?: string;
  cidade?: string;
  bairro?: string;
  endereco?: string;
  complemento?: string;
  codigoIBGE?: string;
}

async function queryConectaGovCep(cep8: string): Promise<ConectaCepRaw | null> {
  const cfg = getConectaGovConfig();
  if (!cfg.configured) {
    return null;
  }

  try {
    const token = await getConectaGovAccessToken();
    if (!token) {
      return null;
    }

    const endpoint = `${cfg.baseUrl}/api-cep/v1/consulta/cep/${cep8}`;
    const res = await fetchJsonWithTimeout<ConectaCepRaw>(endpoint, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!res.ok || !res.data || (!res.data.cep && !res.data.cidade)) {
      return null;
    }

    return res.data;
  } catch {
    return null;
  }
}

interface ViaCepRaw {
  cep?: string;
  logradouro?: string;
  complemento?: string;
  unidade?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  estado?: string;
  regiao?: string;
  ibge?: string;
  gia?: string;
  ddd?: string;
  siafi?: string;
  erro?: boolean | string;
}

async function queryViaCep(cep8: string): Promise<ViaCepRaw | null> {
  try {
    const res = await fetchJsonWithTimeout<ViaCepRaw>(
      `https://viacep.com.br/ws/${cep8}/json/`,
    );
    if (!res.ok || !res.data || res.data.erro === true || res.data.erro === 'true') {
      return null;
    }
    return res.data;
  } catch {
    return null;
  }
}

interface BrasilApiCepRaw {
  cep?: string;
  state?: string;
  city?: string;
  neighborhood?: string;
  street?: string;
  service?: string;
  location?: {
    type?: string;
    coordinates?: {
      longitude?: string | number;
      latitude?: string | number;
    };
  };
}

async function queryBrasilApiCep(cep8: string): Promise<BrasilApiCepRaw | null> {
  try {
    const res = await fetchJsonWithTimeout<BrasilApiCepRaw>(
      `https://brasilapi.com.br/api/cep/v2/${cep8}`,
    );
    if (!res.ok || !res.data || !res.data.city) {
      return null;
    }
    return res.data;
  } catch {
    return null;
  }
}

interface IbgeMunicipioRaw {
  id: number;
  nome: string;
  microrregiao?: {
    nome?: string;
    mesorregiao?: {
      nome?: string;
      UF?: {
        id: number;
        sigla: string;
        nome: string;
        regiao?: {
          sigla: string;
          nome: string;
        };
      };
    };
  };
  'regiao-imediata'?: {
    nome?: string;
    'regiao-intermediaria'?: {
      nome?: string;
      UF?: {
        id: number;
        sigla: string;
        nome: string;
        regiao?: {
          sigla: string;
          nome: string;
        };
      };
    };
  };
}

async function fetchIbgeMunicipioByCode(
  ibgeCode: string,
): Promise<DivisaoTerritorialIBGE | null> {
  if (!/^\d{7}$/.test(ibgeCode)) {
    return null;
  }

  const cached = ibgeMunicipioCache.get(ibgeCode);
  if (cached) {
    return cached;
  }

  try {
    const res = await fetchJsonWithTimeout<IbgeMunicipioRaw>(
      `https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${ibgeCode}`,
    );
    if (!res.ok || !res.data || !res.data.id) {
      return null;
    }

    const raw = res.data;
    const ufObj =
      raw.microrregiao?.mesorregiao?.UF ||
      raw['regiao-imediata']?.['regiao-intermediaria']?.UF;

    const info: DivisaoTerritorialIBGE = {
      codigoIbge: String(raw.id),
      municipio: raw.nome || '',
      microrregiao: raw.microrregiao?.nome || 'Não informada',
      mesorregiao: raw.microrregiao?.mesorregiao?.nome || 'Não informada',
      regiaoImediata: raw['regiao-imediata']?.nome || 'Não informada',
      regiaoIntermediaria:
        raw['regiao-imediata']?.['regiao-intermediaria']?.nome || 'Não informada',
      ufId: ufObj?.id || Number(ibgeCode.slice(0, 2)),
      ufSigla: ufObj?.sigla || '',
      ufNome: ufObj?.nome || '',
      regiaoSigla: ufObj?.regiao?.sigla || '',
      regiaoNome: ufObj?.regiao?.nome || '',
    };

    ibgeMunicipioCache.set(ibgeCode, info);
    return info;
  } catch {
    return null;
  }
}

async function fetchIbgeMunicipiosByUf(uf: string): Promise<IbgeMunicipio[]> {
  const upperUf = uf.toUpperCase();
  if (!VALID_UFS.has(upperUf)) {
    return [];
  }

  const cached = ibgeEstadosMunicipiosCache.get(upperUf);
  if (cached) {
    return cached;
  }

  const res = await fetchJsonWithTimeout<Array<{id: number; nome: string}>>(
    `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${upperUf}/municipios?orderBy=nome`,
  );

  if (!res.ok || !Array.isArray(res.data)) {
    return [];
  }

  const list: IbgeMunicipio[] = res.data.map((m) => ({
    id: m.id,
    nome: m.nome,
  }));

  ibgeEstadosMunicipiosCache.set(upperUf, list);
  return list;
}

async function fetchAllIbgeMunicipios() {
  if (ibgeTodosMunicipiosCache) {
    return ibgeTodosMunicipiosCache;
  }
  if (ibgeTodosMunicipiosPromise) {
    return ibgeTodosMunicipiosPromise;
  }

  ibgeTodosMunicipiosPromise = (async () => {
    try {
      const res = await fetchJsonWithTimeout<IbgeMunicipioRaw[]>(
        'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?orderBy=nome',
      );
      if (!res.ok || !Array.isArray(res.data)) {
        return [];
      }

      const list: Array<
        IbgeMunicipioBuscaItem & {normalized: string; normalizedWithUf: string}
      > = [];

      for (const raw of res.data) {
        if (!raw || !raw.id || !raw.nome) continue;
        const ufObj =
          raw.microrregiao?.mesorregiao?.UF ||
          raw['regiao-imediata']?.['regiao-intermediaria']?.UF;
        const uf = ufObj?.sigla || '';
        const ufNome = ufObj?.nome || '';
        const normalized = normalizeText(raw.nome);
        list.push({
          id: String(raw.id),
          nome: raw.nome,
          uf,
          ufNome,
          normalized,
          normalizedWithUf: `${normalized} ${uf.toLowerCase()}`,
        });
      }

      if (list.length > 0) {
        ibgeTodosMunicipiosCache = list;
      }
      return list;
    } catch {
      return [];
    } finally {
      ibgeTodosMunicipiosPromise = null;
    }
  })();

  return ibgeTodosMunicipiosPromise;
}

async function resolveIbgeCodeByCityUf(
  uf: string,
  cidade: string,
): Promise<string | null> {
  if (!VALID_UFS.has(uf.toUpperCase()) || !cidade) {
    return null;
  }
  try {
    const municipios = await fetchIbgeMunicipiosByUf(uf);
    const target = normalizeText(cidade);
    const match = municipios.find((m) => normalizeText(m.nome) === target);
    return match ? String(match.id) : null;
  } catch {
    return null;
  }
}

function parseCoordinates(raw: BrasilApiCepRaw | null): Coordenadas | null {
  const latRaw = raw?.location?.coordinates?.latitude;
  const lngRaw = raw?.location?.coordinates?.longitude;
  if (latRaw === undefined || lngRaw === undefined) {
    return null;
  }
  const latitude = Number(latRaw);
  const longitude = Number(lngRaw);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  if (latitude < -35 || latitude > 6 || longitude < -75 || longitude > -32) {
    return null;
  }
  return {latitude, longitude};
}

async function lookupSingleCep(cep8: string): Promise<ConsultaCepResultado | null> {
  const conectaCfg = getConectaGovConfig();

  const [conectaSettled, viaCepSettled, brasilApiSettled] = await Promise.allSettled([
    conectaCfg.configured ? queryConectaGovCep(cep8) : Promise.resolve(null),
    queryViaCep(cep8),
    queryBrasilApiCep(cep8),
  ]);

  const conectaData =
    conectaSettled.status === 'fulfilled' ? conectaSettled.value : null;
  const viaCepData =
    viaCepSettled.status === 'fulfilled' ? viaCepSettled.value : null;
  const brasilApiData =
    brasilApiSettled.status === 'fulfilled' ? brasilApiSettled.value : null;

  if (!conectaData && !viaCepData && !brasilApiData) {
    return null;
  }

  const uf = (
    conectaData?.uf ||
    viaCepData?.uf ||
    brasilApiData?.state ||
    ''
  ).toUpperCase();
  const localidade =
    conectaData?.cidade || viaCepData?.localidade || brasilApiData?.city || '';
  const bairro =
    conectaData?.bairro || viaCepData?.bairro || brasilApiData?.neighborhood || '';
  const logradouro =
    conectaData?.endereco || viaCepData?.logradouro || brasilApiData?.street || '';
  const complemento = conectaData?.complemento || viaCepData?.complemento || '';

  let ibgeCode = (conectaData?.codigoIBGE || viaCepData?.ibge || '').replace(/\D/g, '');
  if (!/^\d{7}$/.test(ibgeCode) && uf && localidade) {
    ibgeCode = (await resolveIbgeCodeByCityUf(uf, localidade)) || '';
  }

  const territorioIbge = ibgeCode ? await fetchIbgeMunicipioByCode(ibgeCode) : null;
  const coordenadas = parseCoordinates(brasilApiData);
  const ufMeta = UF_NAMES[uf];

  const fontePostal = conectaData
    ? `Conecta gov.br — API CEP (${conectaCfg.ambiente === 'homologacao' ? 'Homologação' : 'Produção'})`
    : viaCepData
      ? 'ViaCEP (Base DNE/Correios) + IBGE'
      : 'BrasilAPI CEP v2 + IBGE';

  return {
    cep: formatCep(cep8),
    cepNumerico: cep8,
    logradouro,
    complemento,
    unidade: viaCepData?.unidade || '',
    bairro,
    localidade: territorioIbge?.municipio || localidade,
    uf,
    estado: territorioIbge?.ufNome || viaCepData?.estado || ufMeta?.nome || uf,
    regiao: territorioIbge?.regiaoNome || viaCepData?.regiao || ufMeta?.regiao || '',
    ibge: ibgeCode,
    gia: viaCepData?.gia || '',
    ddd: viaCepData?.ddd || '',
    siafi: viaCepData?.siafi || '',
    tipoCep: conectaData?.tipoCep,
    subtipoCep: conectaData?.subTipoCep,
    coordenadas,
    territorioIbge,
    fontes: {
      postal: fontePostal,
      geolocalizacao: coordenadas ? 'BrasilAPI CEP v2' : null,
      territorial: territorioIbge ? 'IBGE — API de Localidades (IND)' : null,
      conectaGovAtivo: Boolean(conectaData),
    },
    consultadoEm: new Date().toISOString(),
  };
}

// GeoJSON geometry extraction helpers (validates finite coordinates, zero HTML/SVG injection)
interface GeoJsonFeatureCollection {
  type?: string;
  features?: Array<{
    geometry?: {
      type?: string;
      coordinates?: unknown;
    };
  }>;
  geometry?: {
    type?: string;
    coordinates?: unknown;
  };
}

function extractPolygonsFromGeoJson(geojson: GeoJsonFeatureCollection): {
  polygons: number[][][];
  bbox: BoundingBox;
} {
  const polygons: number[][][] = [];
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const pushRing = (ring: unknown) => {
    if (!Array.isArray(ring)) return;
    const validRing: number[][] = [];
    // Downsample very dense rings slightly to keep SVG smooth and light
    const step = ring.length > 400 ? Math.ceil(ring.length / 350) : 1;
    for (let i = 0; i < ring.length; i += step) {
      const pt = ring[i];
      if (
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
      ) {
        const lon = pt[0];
        const lat = pt[1];
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        validRing.push([lon, lat]);
      }
    }
    if (validRing.length >= 3) {
      polygons.push(validRing);
    }
  };

  const processGeometry = (geom?: {type?: string; coordinates?: unknown}) => {
    if (!geom || !geom.coordinates) return;
    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
      pushRing(geom.coordinates[0]);
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates) {
        if (Array.isArray(poly) && poly.length > 0) {
          pushRing(poly[0]);
        }
      }
    }
  };

  if (Array.isArray(geojson.features)) {
    for (const feature of geojson.features) {
      processGeometry(feature.geometry);
    }
  } else if (geojson.geometry) {
    processGeometry(geojson.geometry);
  }

  return {
    polygons,
    bbox: {
      minLon: Number.isFinite(minLon) ? minLon : -74,
      maxLon: Number.isFinite(maxLon) ? maxLon : -34,
      minLat: Number.isFinite(minLat) ? minLat : -34,
      maxLat: Number.isFinite(maxLat) ? maxLat : 5,
    },
  };
}

function createApp() {
  const app = createMiniRouter();

  // Integration status & IND territorial catalog
  app.get('/api/integracao/status', (_req: Request, res: Response) => {
    const cfg = getConectaGovConfig();
    const status: IntegracaoStatus = {
      conectaGovConfigurado: cfg.configured,
      conectaGovAmbiente: cfg.ambiente,
      conectaGovEndpoint: `${cfg.baseUrl}/api-cep/v1/consulta/cep/{cep}`,
      portalIndUrl:
        'https://www.gov.br/governodigital/pt-br/infraestrutura-nacional-de-dados/territoriais/bases-e-sistemas',
      bases: [
        {
          id: 'conecta-cep',
          nome: 'API CEP — Cadastro Base de Endereço (Conecta gov.br)',
          orgao: 'MGI / Secretaria de Governo Digital / SERPRO',
          categoria: 'Endereçamento Postal Oficial',
          acesso: 'OAuth 2.0 (JWT Client Credentials)',
          endpoint: `${cfg.baseUrl}/api-cep/v1/consulta/cep/{cep}`,
          descricao:
            'Serviço oficial de interoperabilidade do Catálogo de APIs do Governo Federal para consulta padronizada de CEP, tipo/subtipo e logradouro.',
          statusOperacao: cfg.configured ? 'ativo' : 'credencial_opcional',
        },
        {
          id: 'ibge-localidades',
          nome: 'API de Localidades — Divisão Territorial Brasileira',
          orgao: 'IBGE (Instituto Brasileiro de Geografia e Estatística)',
          categoria: 'Divisão Político-Administrativa',
          acesso: 'API Pública Aberta (REST JSON)',
          endpoint:
            'https://servicodados.ibge.gov.br/api/v1/localidades/municipios/{codigoIbge}',
          descricao:
            'Base oficial da hierarquia territorial: Município (código IBGE 7 dígitos), Microrregião, Mesorregião, Região Imediata, Região Intermediária, UF e Grande Região.',
          statusOperacao: 'ativo',
        },
        {
          id: 'ibge-malhas',
          nome: 'API de Malhas Geográficas (GeoJSON)',
          orgao: 'IBGE — Diretoria de Geociências',
          categoria: 'Cartografia e Limites Territoriais',
          acesso: 'API Pública Aberta (GeoJSON / TopoJSON)',
          endpoint:
            'https://servicodados.ibge.gov.br/api/v3/malhas/municipios/{codigoIbge}?formato=application/vnd.geo+json',
          descricao:
            'Geometrias oficiais dos limites municipais e estaduais utilizadas na visualização cartográfica em tempo real deste aplicativo.',
          statusOperacao: 'ativo',
        },
        {
          id: 'cnefe-ibge',
          nome: 'CNEFE — Cadastro Nacional de Endereços para Fins Estatísticos',
          orgao: 'IBGE — Ecossistema de Dados Territoriais (IND)',
          categoria: 'Cadastro Georreferenciado de Endereços',
          acesso: 'Dados Abertos / Geoserviços IBGE',
          endpoint: 'https://www.ibge.gov.br/estatisticas/sociais/populacao/38734-cadastro-nacional-de-enderecos-para-fins-estatisticos.html',
          descricao:
            'Base georreferenciada nacional do ecossistema IND que relaciona códigos postais, logradouros e coordenadas dos domicílios e estabelecimentos brasileiros.',
          statusOperacao: 'referencia',
        },
        {
          id: 'viacep-brasilapi',
          nome: 'Resolvedores Públicos de CEP (ViaCEP e BrasilAPI v2)',
          orgao: 'Comunidade Aberta / Espelho DNE-Correios',
          categoria: 'Consulta Pública e Geolocalização',
          acesso: 'API Pública Aberta (REST JSON)',
          endpoint: 'https://viacep.com.br/ws/{cep}/json/',
          descricao:
            'Utilizados automaticamente pelo servidor quando as credenciais do Conecta gov.br não estão configuradas, além de fornecer código IBGE, DDD, SIAFI e coordenadas.',
          statusOperacao: 'ativo',
        },
      ],
    };

    res.json(status);
  });

  // Single CEP lookup
  app.get('/api/cep/:cep', async (req: Request, res: Response) => {
    const cep8 = sanitizeCep(String(req.params.cep || ''));
    if (!/^\d{8}$/.test(cep8)) {
      res.status(400).json({
        erro: 'CEP inválido. Informe exatamente 8 dígitos numéricos (ex.: 70040-901).',
      });
      return;
    }

    try {
      const resultado = await lookupSingleCep(cep8);
      if (!resultado) {
        res.status(404).json({
          erro: `CEP ${formatCep(cep8)} não encontrado nas bases postais consultadas.`,
        });
        return;
      }

      res.json(resultado);
    } catch {
      res.status(502).json({
        erro: 'Não foi possível concluir a consulta nos serviços externos no momento. Tente novamente.',
      });
    }
  });

  // Batch CEP lookup (up to 20 CEPs)
  app.post('/api/cep/lote', async (req: Request, res: Response) => {
    const body = req.body as {ceps?: unknown};
    if (!body || !Array.isArray(body.ceps)) {
      res.status(400).json({
        erro: 'Envie uma lista de CEPs válida no formato JSON.',
      });
      return;
    }

    const rawList = body.ceps
      .map((item) => String(item || '').trim())
      .filter((item) => item.length > 0)
      .slice(0, 20);

    if (rawList.length === 0) {
      res.status(400).json({
        erro: 'Informe ao menos um CEP para a consulta em lote.',
      });
      return;
    }

    const results: LoteCepItem[] = new Array(rawList.length);
    const concurrency = 4;
    let cursor = 0;

    async function worker() {
      while (cursor < rawList.length) {
        const index = cursor++;
        const raw = rawList[index];
        const cep8 = sanitizeCep(raw);

        if (!/^\d{8}$/.test(cep8)) {
          results[index] = {
            cepInformado: raw,
            status: 'invalido',
            mensagem: 'Formato inválido (esperado 8 dígitos)',
          };
          continue;
        }

        try {
          const data = await lookupSingleCep(cep8);
          if (!data) {
            results[index] = {
              cepInformado: formatCep(cep8),
              status: 'nao_encontrado',
              mensagem: 'CEP não localizado na base',
            };
          } else {
            results[index] = {
              cepInformado: formatCep(cep8),
              status: 'encontrado',
              dados: data,
            };
          }
        } catch {
          results[index] = {
            cepInformado: formatCep(cep8),
            status: 'erro',
            mensagem: 'Falha temporária na consulta',
          };
        }
      }
    }

    await Promise.all(Array.from({length: Math.min(concurrency, rawList.length)}, worker));
    res.json({total: results.length, itens: results});
  });

  // Reverse lookup by UF + Cidade + Logradouro
  app.get('/api/endereco', async (req: Request, res: Response) => {
    const uf = String(req.query.uf || '').trim().toUpperCase();
    const cidade = String(req.query.cidade || '').trim();
    const logradouro = String(req.query.logradouro || '').trim();

    if (!VALID_UFS.has(uf)) {
      res.status(400).json({erro: 'Selecione uma Unidade da Federação (UF) válida.'});
      return;
    }

    if (cidade.length < 2 || cidade.length > 100) {
      res.status(400).json({erro: 'Informe um município válido (mínimo 2 caracteres).'});
      return;
    }

    if (logradouro.length < 3 || logradouro.length > 120) {
      res.status(400).json({
        erro: 'Informe pelo menos 3 caracteres do nome do logradouro para pesquisar.',
      });
      return;
    }

    try {
      const encodedCidade = encodeURIComponent(cidade);
      const encodedLogradouro = encodeURIComponent(logradouro);
      const response = await fetchJsonWithTimeout<ViaCepRaw[]>(
        `https://viacep.com.br/ws/${uf}/${encodedCidade}/${encodedLogradouro}/json/`,
      );

      if (!response.ok || !Array.isArray(response.data)) {
        res.json({total: 0, resultados: []});
        return;
      }

      const resultados: EnderecoBuscaItem[] = response.data
        .filter((item) => item && item.cep)
        .slice(0, 50)
        .map((item) => ({
          cep: item.cep || '',
          logradouro: item.logradouro || '',
          complemento: item.complemento || '',
          unidade: item.unidade || '',
          bairro: item.bairro || '',
          localidade: item.localidade || cidade,
          uf: item.uf || uf,
          ibge: item.ibge || '',
          ddd: item.ddd || '',
          siafi: item.siafi || '',
        }));

      res.json({total: resultados.length, resultados});
    } catch {
      res.status(502).json({
        erro: 'Não foi possível consultar endereços no momento. Tente novamente.',
      });
    }
  });

  // Available CEPs by Municipality (UF + Município + optional logradouro category or term)
  const ALLOWED_LOGRADOURO_TYPES: Record<string, string> = {
    todos: 'todos',
    rua: 'Rua',
    avenida: 'Avenida',
    praca: 'Praça',
    travessa: 'Travessa',
    alameda: 'Alameda',
    estrada: 'Estrada',
    quadra: 'Quadra',
    rodovia: 'Rodovia',
  };

  app.get('/api/municipio/ceps', async (req: Request, res: Response) => {
    const uf = String(req.query.uf || '').trim().toUpperCase();
    const municipio = String(req.query.municipio || '').trim();
    const ibgeParam = String(req.query.ibge || '').replace(/\D/g, '');
    const tipoKey = String(req.query.tipo || 'todos').trim().toLowerCase();
    const termo = String(req.query.termo || '').trim();

    if (!VALID_UFS.has(uf)) {
      res.status(400).json({erro: 'Selecione uma Unidade da Federação (UF) válida.'});
      return;
    }

    if (municipio.length < 2 || municipio.length > 100) {
      res.status(400).json({erro: 'Selecione um município válido.'});
      return;
    }

    if (termo.length > 0 && (termo.length < 3 || termo.length > 80)) {
      res.status(400).json({
        erro: 'O filtro de logradouro deve ter entre 3 e 80 caracteres.',
      });
      return;
    }

    const tipoFiltro = ALLOWED_LOGRADOURO_TYPES[tipoKey] || 'todos';
    const cacheKey = `${uf}|${normalizeText(municipio)}|${tipoFiltro}|${normalizeText(termo)}`;
    const cached = municipioCepsCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json(cached.data);
      return;
    }

    try {
      // Determine official IBGE municipality metadata
      let codigoIbge = /^\d{7}$/.test(ibgeParam) ? ibgeParam : '';
      if (!codigoIbge) {
        codigoIbge = (await resolveIbgeCodeByCityUf(uf, municipio)) || '';
      }
      const territorioIbge = codigoIbge
        ? await fetchIbgeMunicipioByCode(codigoIbge)
        : null;
      const officialCityName = territorioIbge?.municipio || municipio;

      // Build polite ViaCEP search terms based on user filter
      const searchTerms: string[] = [];
      if (termo.length >= 3) {
        searchTerms.push(termo);
      } else if (tipoFiltro !== 'todos') {
        searchTerms.push(tipoFiltro);
      } else {
        if (officialCityName.length >= 3) {
          searchTerms.push(officialCityName);
        }
        searchTerms.push('Rua', 'Avenida', 'Praça', 'Travessa', 'Quadra');
      }

      const dedupedTerms = Array.from(
        new Map(searchTerms.map((t) => [normalizeText(t), t])).values(),
      );

      // Query ViaCEP with bounded concurrency (max 3)
      const collected: ViaCepRaw[] = [];
      let cursor = 0;
      const concurrency = 3;

      async function queryWorker() {
        while (cursor < dedupedTerms.length) {
          const term = dedupedTerms[cursor++];
          try {
            const url = `https://viacep.com.br/ws/${uf}/${encodeURIComponent(officialCityName)}/${encodeURIComponent(term)}/json/`;
            const response = await fetchJsonWithTimeout<ViaCepRaw[]>(url);
            if (response.ok && Array.isArray(response.data)) {
              collected.push(...response.data);
            }
          } catch {
            // Skip individual term failure so remaining queries still succeed
          }
        }
      }

      await Promise.all(
        Array.from({length: Math.min(concurrency, dedupedTerms.length)}, queryWorker),
      );

      // Deduplicate and keep strictly records matching the requested municipality
      const normalizedTargetCity = normalizeText(officialCityName);
      const uniqueMap = new Map<string, EnderecoBuscaItem>();

      for (const item of collected) {
        if (!item || !item.cep) continue;
        const itemCity = item.localidade || officialCityName;
        if (
          item.localidade &&
          normalizeText(item.localidade) !== normalizedTargetCity &&
          item.ibge &&
          codigoIbge &&
          item.ibge !== codigoIbge
        ) {
          continue;
        }

        const key = `${item.cep}|${normalizeText(item.logradouro || '')}|${normalizeText(item.complemento || '')}|${normalizeText(item.unidade || '')}`;
        if (!uniqueMap.has(key)) {
          uniqueMap.set(key, {
            cep: item.cep,
            logradouro: item.logradouro || '',
            complemento: item.complemento || '',
            unidade: item.unidade || '',
            bairro: item.bairro || '',
            localidade: itemCity,
            uf: item.uf || uf,
            ibge: item.ibge || codigoIbge,
            ddd: item.ddd || '',
            siafi: item.siafi || '',
          });
        }
      }

      const ceps = Array.from(uniqueMap.values()).sort((a, b) =>
        a.cep.localeCompare(b.cep),
      );

      // Resolve IBGE code from returned items if still empty
      if (!codigoIbge && ceps.length > 0 && /^\d{7}$/.test(ceps[0].ibge)) {
        codigoIbge = ceps[0].ibge;
      }

      // Detect general single-CEP municipality (-000 with empty logradouro) vs street-coded
      const cepGeralItem = ceps.find(
        (c) => c.cep.endsWith('-000') && !c.logradouro,
      );
      const hasStreetCoded = ceps.some((c) => Boolean(c.logradouro) && !c.cep.endsWith('-970') && !c.cep.endsWith('-959'));

      const codificacao: MunicipioCepsResposta['codificacao'] = cepGeralItem
        ? 'cep_unico'
        : hasStreetCoded
          ? 'por_logradouro'
          : ceps.length > 0
            ? 'cep_unico'
            : 'indeterminado';

      const faixaObservada =
        ceps.length > 0
          ? {
              cepInicial: ceps[0].cep,
              cepFinal: ceps[ceps.length - 1].cep,
            }
          : null;

      const bairrosDisponiveis = Array.from(
        new Set(ceps.map((c) => c.bairro).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

      const notaCobertura =
        codificacao === 'cep_unico'
          ? 'Município com CEP geral único de localidade (final -000) na base postal, podendo incluir CEPs especiais de agências ou unidades dos Correios.'
          : termo.length >= 3
            ? `Exibindo até 50 CEPs localizados para o filtro "${termo}" em ${officialCityName}/${uf}.`
            : 'Município codificado por logradouro. A consulta pública agrega até 50 registros por categoria de via; use o filtro de logradouro ou categoria para localizar vias específicas.';

      const payload: MunicipioCepsResposta = {
        uf,
        municipio: officialCityName,
        codigoIbge,
        territorioIbge,
        codificacao,
        cepGeral: cepGeralItem?.cep || null,
        faixaObservada,
        tipoFiltro,
        termoFiltro: termo,
        bairrosDisponiveis,
        total: ceps.length,
        ceps,
        fonte: 'ViaCEP (Base DNE/Correios) + IBGE Localidades (IND)',
        notaCobertura,
        consultadoEm: new Date().toISOString(),
      };

      if (municipioCepsCache.size > 120) {
        const firstKey = municipioCepsCache.keys().next().value;
        if (firstKey) municipioCepsCache.delete(firstKey);
      }
      municipioCepsCache.set(cacheKey, {
        data: payload,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });

      res.json(payload);
    } catch {
      res.status(502).json({
        erro: 'Não foi possível consultar os CEPs do município no momento. Tente novamente.',
      });
    }
  });

  // IBGE States list
  app.get('/api/ibge/estados', async (_req: Request, res: Response) => {
    try {
      if (ibgeEstadosCache) {
        res.json(ibgeEstadosCache);
        return;
      }

      const response = await fetchJsonWithTimeout<IbgeEstado[]>(
        'https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome',
      );
      if (!response.ok || !Array.isArray(response.data)) {
        res.status(502).json({erro: 'Falha ao carregar lista de UFs do IBGE.'});
        return;
      }

      ibgeEstadosCache = response.data;
      res.json(ibgeEstadosCache);
    } catch {
      res.status(502).json({erro: 'Falha ao comunicar com a API de Localidades do IBGE.'});
    }
  });

  // Search all 5,570 official IBGE municipalities by name (and optional UF)
  app.get('/api/ibge/municipios/buscar', async (req: Request, res: Response) => {
    const rawQuery = String(req.query.q || '').trim();
    if (rawQuery.length < 2 || rawQuery.length > 80) {
      res.json([]);
      return;
    }

    try {
      const all = await fetchAllIbgeMunicipios();
      const cleaned = normalizeText(rawQuery).replace(/[-/,]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (cleaned.length < 2) {
        res.json([]);
        return;
      }

      // Check if user ended query with a 2-letter UF (e.g. "campinas sp")
      const tokens = cleaned.split(' ');
      let ufFilter = '';
      let nameQuery = cleaned;
      if (tokens.length >= 2) {
        const lastToken = tokens[tokens.length - 1].toUpperCase();
        if (VALID_UFS.has(lastToken)) {
          ufFilter = lastToken;
          nameQuery = tokens.slice(0, -1).join(' ');
        }
      }

      const exactMatches: IbgeMunicipioBuscaItem[] = [];
      const prefixMatches: IbgeMunicipioBuscaItem[] = [];
      const partialMatches: IbgeMunicipioBuscaItem[] = [];

      for (const m of all) {
        if (ufFilter && m.uf !== ufFilter) continue;
        if (m.normalized === nameQuery) {
          exactMatches.push({id: m.id, nome: m.nome, uf: m.uf, ufNome: m.ufNome});
        } else if (m.normalized.startsWith(nameQuery)) {
          prefixMatches.push({id: m.id, nome: m.nome, uf: m.uf, ufNome: m.ufNome});
        } else if (
          m.normalized.includes(nameQuery) ||
          m.normalizedWithUf.includes(cleaned)
        ) {
          partialMatches.push({id: m.id, nome: m.nome, uf: m.uf, ufNome: m.ufNome});
        }
      }

      const combined = [...exactMatches, ...prefixMatches, ...partialMatches].slice(0, 8);
      res.json(combined);
    } catch {
      res.json([]);
    }
  });

  // IBGE Municipalities list by UF
  app.get('/api/ibge/estados/:uf/municipios', async (req: Request, res: Response) => {
    const uf = String(req.params.uf || '').trim().toUpperCase();
    if (!VALID_UFS.has(uf)) {
      res.status(400).json({erro: 'Sigla de UF inválida.'});
      return;
    }

    try {
      const municipios = await fetchIbgeMunicipiosByUf(uf);
      res.json(municipios);
    } catch {
      res.status(502).json({erro: 'Falha ao carregar municípios da API do IBGE.'});
    }
  });

  // IBGE Geographic Mesh (GeoJSON parsed into safe coordinate rings)
  app.get('/api/ibge/malha/:ibgeCode', async (req: Request, res: Response) => {
    const ibgeCode = String(req.params.ibgeCode || '').replace(/\D/g, '');
    if (!/^\d{7}$/.test(ibgeCode)) {
      res.status(400).json({erro: 'Código IBGE de município inválido (7 dígitos).'});
      return;
    }

    const cached = ibgeMalhaCache.get(ibgeCode);
    if (cached) {
      res.json(cached);
      return;
    }

    const ufId = ibgeCode.slice(0, 2);

    try {
      const [muniRes, ufRes] = await Promise.all([
        fetchJsonWithTimeout<GeoJsonFeatureCollection>(
          `https://servicodados.ibge.gov.br/api/v3/malhas/municipios/${ibgeCode}?formato=application/vnd.geo+json&qualidade=intermediaria`,
        ),
        fetchJsonWithTimeout<GeoJsonFeatureCollection>(
          `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${ufId}?formato=application/vnd.geo+json&qualidade=minima`,
        ),
      ]);

      if (!muniRes.ok || !muniRes.data) {
        res.status(404).json({erro: 'Malha geográfica não disponível para este município.'});
        return;
      }

      const muniParsed = extractPolygonsFromGeoJson(muniRes.data);
      const ufParsed =
        ufRes.ok && ufRes.data
          ? extractPolygonsFromGeoJson(ufRes.data)
          : {polygons: [], bbox: muniParsed.bbox};

      const payload: MalhaGeograficaResposta = {
        codigoIbge: ibgeCode,
        ufId,
        municipioPoligonos: muniParsed.polygons,
        estadoPoligonos: ufParsed.polygons,
        municipioBbox: muniParsed.bbox,
        estadoBbox: ufParsed.polygons.length > 0 ? ufParsed.bbox : muniParsed.bbox,
        fonte: 'IBGE — API de Malhas Geográficas v3 (IND)',
      };

      // Keep cache bounded
      if (ibgeMalhaCache.size > 150) {
        const firstKey = ibgeMalhaCache.keys().next().value;
        if (firstKey) ibgeMalhaCache.delete(firstKey);
      }
      ibgeMalhaCache.set(ibgeCode, payload);

      res.json(payload);
    } catch {
      res.status(502).json({
        erro: 'Não foi possível carregar a malha cartográfica do IBGE no momento.',
      });
    }
  });

  return app;
}

const router = createApp();

export async function handleApiRequest(
  method: string,
  url: URL,
  body: unknown,
): Promise<globalThis.Response> {
  for (const route of router.routes) {
    if (route.method !== method) continue;
    const match = url.pathname.match(route.regex);
    if (!match) continue;
    const params: Record<string, string> = {};
    route.keys.forEach((k, i) => (params[k] = decodeURIComponent(match[i + 1])));
    const query: Record<string, string> = {};
    url.searchParams.forEach((v, k) => (query[k] = v));
    const res = new MiniResponse();
    await route.handler({params, query, body}, res);
    return new globalThis.Response(JSON.stringify(res.payload), {
      status: res.statusCode,
      headers: {'Content-Type': 'application/json; charset=utf-8'},
    });
  }
  return new globalThis.Response(JSON.stringify({erro: 'Rota não encontrada.'}), {
    status: 404,
    headers: {'Content-Type': 'application/json; charset=utf-8'},
  });
}

/** Intercepta fetch('/api/...') e resolve no próprio navegador. */
export function installBrowserApi() {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (rawUrl.startsWith('/api/')) {
      const url = new URL(rawUrl, window.location.origin);
      const method = (init?.method || 'GET').toUpperCase();
      let body: unknown = null;
      if (init?.body && typeof init.body === 'string') {
        try {
          body = JSON.parse(init.body);
        } catch {
          body = null;
        }
      }
      return handleApiRequest(method, url, body);
    }
    return nativeFetch(input as RequestInfo, init);
  };
}
