import {useEffect, useMemo, useState} from 'react';
import {Compass, MapPin} from 'lucide-react';
import type {
  BoundingBox,
  Coordenadas,
  MalhaGeograficaResposta,
} from '../types/territorial';

interface IbgeMapPanelProps {
  codigoIbge: string;
  municipio: string;
  uf: string;
  coordenadas: Coordenadas | null;
}

type MapZoomMode = 'estado' | 'municipio';

const SVG_WIDTH = 520;
const SVG_HEIGHT = 400;
const PADDING = 32;

function createProjector(bbox: BoundingBox) {
  const midLat = (bbox.minLat + bbox.maxLat) / 2;
  const cosLat = Math.max(0.25, Math.cos((midLat * Math.PI) / 180));

  const spanLon = Math.max(0.005, (bbox.maxLon - bbox.minLon) * cosLat);
  const spanLat = Math.max(0.005, bbox.maxLat - bbox.minLat);

  const availW = SVG_WIDTH - PADDING * 2;
  const availH = SVG_HEIGHT - PADDING * 2;
  const scale = Math.min(availW / spanLon, availH / spanLat);

  const renderedW = spanLon * scale;
  const renderedH = spanLat * scale;
  const offsetX = PADDING + (availW - renderedW) / 2;
  const offsetY = PADDING + (availH - renderedH) / 2;

  return (lon: number, lat: number): [number, number] => {
    const x = offsetX + (lon - bbox.minLon) * cosLat * scale;
    const y = offsetY + (bbox.maxLat - lat) * scale;
    return [x, y];
  };
}

function polygonsToPath(
  polygons: number[][][],
  project: (lon: number, lat: number) => [number, number],
): string {
  const parts: string[] = [];
  for (const ring of polygons) {
    if (ring.length < 3) continue;
    const commands: string[] = [];
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = project(ring[i][0], ring[i][1]);
      commands.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    commands.push('Z');
    parts.push(commands.join(' '));
  }
  return parts.join(' ');
}

export default function IbgeMapPanel({
  codigoIbge,
  municipio,
  uf,
  coordenadas,
}: IbgeMapPanelProps) {
  const [malha, setMalha] = useState<MalhaGeograficaResposta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<MapZoomMode>('estado');

  useEffect(() => {
    if (!/^\d{7}$/.test(codigoIbge)) {
      setMalha(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/ibge/malha/${codigoIbge}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.erro || 'Malha territorial indisponível.');
        }
        return data as MalhaGeograficaResposta;
      })
      .then((data) => {
        if (!cancelled) {
          setMalha(data);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setMalha(null);
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar a malha cartográfica do IBGE.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [codigoIbge]);

  const geometry = useMemo(() => {
    if (!malha) return null;
    const activeBbox =
      mode === 'estado' && malha.estadoPoligonos.length > 0
        ? malha.estadoBbox
        : malha.municipioBbox;
    const project = createProjector(activeBbox);

    const estadoPath =
      mode === 'estado' && malha.estadoPoligonos.length > 0
        ? polygonsToPath(malha.estadoPoligonos, project)
        : '';
    const municipioPath = polygonsToPath(malha.municipioPoligonos, project);

    let marker: [number, number] | null = null;
    if (coordenadas) {
      const [mx, my] = project(coordenadas.longitude, coordenadas.latitude);
      if (
        Number.isFinite(mx) &&
        Number.isFinite(my) &&
        mx >= 4 &&
        mx <= SVG_WIDTH - 4 &&
        my >= 4 &&
        my <= SVG_HEIGHT - 4
      ) {
        marker = [mx, my];
      }
    }

    return {
      estadoPath,
      municipioPath,
      marker,
      bbox: activeBbox,
    };
  }, [malha, mode, coordenadas]);

  return (
    <div className="flex h-full flex-col justify-between bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 truncate">
            Malha Territorial IBGE
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {municipio} · {uf} · Código {codigoIbge || '—'}
          </p>
        </div>

        <div
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
          role="group"
          aria-label="Escala da malha cartográfica"
        >
          <button
            type="button"
            onClick={() => setMode('estado')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'estado'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Estado
          </button>
          <button
            type="button"
            onClick={() => setMode('municipio')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'municipio'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Município
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-[300px] bg-slate-50/70 flex items-center justify-center p-4">
        {loading && (
          <div className="w-full h-[300px] flex flex-col items-center justify-center gap-3 text-slate-500">
            <div className="w-40 h-40 rounded-lg bg-slate-200/70 animate-pulse" />
            <span className="text-xs text-slate-500">
              Carregando malha GeoJSON do IBGE...
            </span>
          </div>
        )}

        {!loading && error && (
          <div className="text-center px-6 py-8 max-w-xs">
            <Compass className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">
              Malha temporariamente indisponível
            </p>
            <p className="text-xs text-slate-500 mt-1">{error}</p>
          </div>
        )}

        {!loading && !error && !geometry && (
          <div className="text-center px-6 py-8 max-w-xs">
            <Compass className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">
              Código IBGE não informado
            </p>
            <p className="text-xs text-slate-500 mt-1">
              O contorno cartográfico é exibido automaticamente quando o município possui código IBGE de 7 dígitos.
            </p>
          </div>
        )}

        {!loading && !error && geometry && (
          <svg
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="w-full h-full max-h-[360px]"
            role="img"
            aria-label={`Contorno geográfico de ${municipio}, ${uf}`}
          >
            {/* Cartographic graticule */}
            <g stroke="#E2E8F0" strokeWidth="1" strokeDasharray="3 4">
              <line x1="0" y1="100" x2={SVG_WIDTH} y2="100" />
              <line x1="0" y1="200" x2={SVG_WIDTH} y2="200" />
              <line x1="0" y1="300" x2={SVG_WIDTH} y2="300" />
              <line x1="130" y1="0" x2="130" y2={SVG_HEIGHT} />
              <line x1="260" y1="0" x2="260" y2={SVG_HEIGHT} />
              <line x1="390" y1="0" x2="390" y2={SVG_HEIGHT} />
            </g>

            {/* State outline */}
            {geometry.estadoPath && (
              <path
                d={geometry.estadoPath}
                fill="#E2E8F0"
                fillOpacity="0.6"
                stroke="#94A3B8"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            )}

            {/* Municipality outline */}
            {geometry.municipioPath && (
              <path
                d={geometry.municipioPath}
                fill="#1351B4"
                fillOpacity={mode === 'estado' ? '0.88' : '0.18'}
                stroke="#1351B4"
                strokeWidth={mode === 'estado' ? '1.8' : '2.2'}
                strokeLinejoin="round"
              />
            )}

            {/* Coordinate pin if available */}
            {geometry.marker && (
              <g>
                <circle
                  cx={geometry.marker[0]}
                  cy={geometry.marker[1]}
                  r="11"
                  fill="#15803D"
                  fillOpacity="0.2"
                />
                <circle
                  cx={geometry.marker[0]}
                  cy={geometry.marker[1]}
                  r="4.5"
                  fill="#15803D"
                  stroke="#FFFFFF"
                  strokeWidth="1.8"
                />
              </g>
            )}

            {/* North indicator */}
            <g transform="translate(486, 26)" fill="#64748B">
              <path d="M0,-10 L4,2 L0,0 L-4,2 Z" fill="#475569" />
              <text
                x="0"
                y="14"
                textAnchor="middle"
                fontSize="10"
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="600"
              >
                N
              </text>
            </g>
          </svg>
        )}
      </div>

      <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        {coordenadas ? (
          <div className="flex items-center gap-1.5 font-mono tabular-nums text-slate-700">
            <MapPin className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
            <span>
              {coordenadas.latitude.toFixed(5)}, {coordenadas.longitude.toFixed(5)}
            </span>
          </div>
        ) : (
          <span className="text-slate-500">Limite oficial SIRGAS 2000 / IBGE</span>
        )}

        {geometry && (
          <span className="font-mono tabular-nums text-[11px] text-slate-500">
            {geometry.bbox.minLat.toFixed(2)}° a {geometry.bbox.maxLat.toFixed(2)}°
          </span>
        )}
      </div>
    </div>
  );
}
