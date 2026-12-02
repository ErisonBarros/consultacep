import type {
  ConsultaCepResultado,
  EnderecoBuscaItem,
  LoteCepItem,
} from '../types/territorial';

export function formatCepInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) {
    return digits;
  }
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function cleanCepDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function formatDateTimePtBr(isoString: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'medium',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export function formatFullAddress(item: ConsultaCepResultado): string {
  const parts: string[] = [];
  if (item.logradouro) {
    parts.push(item.complemento ? `${item.logradouro}, ${item.complemento}` : item.logradouro);
  }
  if (item.bairro) {
    parts.push(item.bairro);
  }
  parts.push(`${item.localidade} - ${item.uf}`);
  parts.push(`CEP ${item.cep}`);
  return parts.join(', ');
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], {type: mimeType});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  if (/[",;\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportMunicipalityCepsToCsv(
  municipio: string,
  uf: string,
  ceps: EnderecoBuscaItem[],
) {
  const headers = [
    'CEP',
    'Logradouro',
    'Complemento',
    'Unidade',
    'Bairro',
    'Municipio',
    'UF',
    'Codigo_IBGE',
    'DDD',
    'SIAFI',
  ];

  const rows = ceps.map((item) =>
    [
      item.cep,
      item.logradouro || 'CEP geral da localidade',
      item.complemento,
      item.unidade || '',
      item.bairro,
      item.localidade,
      item.uf,
      item.ibge,
      item.ddd,
      item.siafi,
    ]
      .map(escapeCsvCell)
      .join(';'),
  );

  const safeSlug = municipio
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const csvContent = `\uFEFF${headers.join(';')}\n${rows.join('\n')}`;
  downloadTextFile(
    `ceps-${safeSlug || 'municipio'}-${uf.toLowerCase()}.csv`,
    csvContent,
    'text/csv;charset=utf-8',
  );
}

export function exportBatchToCsv(itens: LoteCepItem[]) {
  const headers = [
    'CEP',
    'Status',
    'Logradouro',
    'Complemento',
    'Bairro',
    'Municipio',
    'UF',
    'Regiao',
    'Codigo_IBGE',
    'DDD',
    'SIAFI',
    'Latitude',
    'Longitude',
    'Fonte',
  ];

  const rows = itens.map((item) => {
    const d = item.dados;
    return [
      d?.cep || item.cepInformado,
      item.status === 'encontrado' ? 'Encontrado' : item.mensagem || item.status,
      d?.logradouro || '',
      d?.complemento || '',
      d?.bairro || '',
      d?.localidade || '',
      d?.uf || '',
      d?.regiao || '',
      d?.ibge || '',
      d?.ddd || '',
      d?.siafi || '',
      d?.coordenadas ? d.coordenadas.latitude.toFixed(6) : '',
      d?.coordenadas ? d.coordenadas.longitude.toFixed(6) : '',
      d?.fontes.postal || '',
    ]
      .map(escapeCsvCell)
      .join(';');
  });

  const csvContent = `\uFEFF${headers.join(';')}\n${rows.join('\n')}`;
  downloadTextFile('consulta-cep-lote-ind.csv', csvContent, 'text/csv;charset=utf-8');
}
