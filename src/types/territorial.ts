export interface Coordenadas {
  latitude: number;
  longitude: number;
}

export interface DivisaoTerritorialIBGE {
  codigoIbge: string;
  municipio: string;
  microrregiao: string;
  mesorregiao: string;
  regiaoImediata: string;
  regiaoIntermediaria: string;
  ufId: number;
  ufSigla: string;
  ufNome: string;
  regiaoSigla: string;
  regiaoNome: string;
}

export interface ConsultaCepResultado {
  cep: string;
  cepNumerico: string;
  logradouro: string;
  complemento: string;
  unidade: string;
  bairro: string;
  localidade: string;
  uf: string;
  estado: string;
  regiao: string;
  ibge: string;
  gia: string;
  ddd: string;
  siafi: string;
  tipoCep?: string;
  subtipoCep?: string;
  coordenadas: Coordenadas | null;
  territorioIbge: DivisaoTerritorialIBGE | null;
  fontes: {
    postal: string;
    geolocalizacao: string | null;
    territorial: string | null;
    conectaGovAtivo: boolean;
  };
  consultadoEm: string;
}

export interface EnderecoBuscaItem {
  cep: string;
  logradouro: string;
  complemento: string;
  unidade?: string;
  bairro: string;
  localidade: string;
  uf: string;
  ibge: string;
  ddd: string;
  siafi: string;
}

export interface MunicipioCepsResposta {
  uf: string;
  municipio: string;
  codigoIbge: string;
  territorioIbge: DivisaoTerritorialIBGE | null;
  codificacao: 'cep_unico' | 'por_logradouro' | 'indeterminado';
  cepGeral: string | null;
  faixaObservada: {
    cepInicial: string;
    cepFinal: string;
  } | null;
  tipoFiltro: string;
  termoFiltro: string;
  bairrosDisponiveis: string[];
  total: number;
  ceps: EnderecoBuscaItem[];
  fonte: string;
  notaCobertura: string;
  consultadoEm: string;
}

export interface LoteCepItem {
  cepInformado: string;
  status: 'encontrado' | 'invalido' | 'nao_encontrado' | 'erro';
  mensagem?: string;
  dados?: ConsultaCepResultado;
}

export interface IbgeEstado {
  id: number;
  sigla: string;
  nome: string;
  regiao: {
    id: number;
    sigla: string;
    nome: string;
  };
}

export interface IbgeMunicipio {
  id: number;
  nome: string;
}

export interface IbgeMunicipioBuscaItem {
  id: string;
  nome: string;
  uf: string;
  ufNome: string;
}

export interface BoundingBox {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

export interface MalhaGeograficaResposta {
  codigoIbge: string;
  ufId: string;
  municipioPoligonos: number[][][];
  estadoPoligonos: number[][][];
  municipioBbox: BoundingBox;
  estadoBbox: BoundingBox;
  fonte: string;
}

export interface IntegracaoStatus {
  conectaGovConfigurado: boolean;
  conectaGovAmbiente: 'producao' | 'homologacao';
  conectaGovEndpoint: string;
  portalIndUrl: string;
  bases: {
    id: string;
    nome: string;
    orgao: string;
    categoria: string;
    acesso: string;
    endpoint: string;
    descricao: string;
    statusOperacao: 'ativo' | 'credencial_opcional' | 'referencia';
  }[];
}
