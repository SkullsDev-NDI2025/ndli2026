/** Même style vectoriel OSM que sur mobile, rendu par MapLibre GL JS. */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';

import { spotMapBounds } from '@/lib/spot-map';
import { colors } from '@/theme';

import mapStyle from '../../assets/maps/laut.json';
import type { SpotMapProps } from './spot-map';
import 'maplibre-gl/dist/maplibre-gl.css';

export const canRenderSpotMap = true;

export function SpotMap({ spots, activeId, onSelect, onError }: SpotMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onSelect, onError });
  useLayoutEffect(() => { callbacks.current = { onSelect, onError }; }, [onSelect, onError]);
  const data = JSON.stringify(spots);

  useEffect(() => {
    let disposed = false;
    let map: MapLibreMap | undefined;
    let resize: ResizeObserver | undefined;
    import('maplibre-gl').then(({ Map, Marker, NavigationControl, setWorkerUrl, getVersion }) => {
      if (disposed || !container.current) return;
      try {
        const items: SpotMapProps['spots'] = JSON.parse(data);
        setWorkerUrl(`/maps/maplibre-gl-worker-${getVersion()}.mjs`);
        map = new Map({
          container: container.current,
          style: mapStyle as StyleSpecification,
          bounds: spotMapBounds(items),
          fitBoundsOptions: { padding: { top: 48, bottom: 40, left: 60, right: 60 }, maxZoom: 15 },
          attributionControl: { compact: true },
          scrollZoom: false,
          maxZoom: 17,
          pitchWithRotate: false,
        });
        map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
        map.on('error', () => callbacks.current.onError());
        for (const spot of items) {
          const active = spot.id === activeId;
          const right = [...items].sort((a, b) => b.lat - a.lat || a.id - b.id).findIndex((s) => s.id === spot.id) % 2 === 1;
          const button = document.createElement('button');
          button.type = 'button';
          button.setAttribute('aria-label', `Voir ${spot.name}`);
          Object.assign(button.style, {
            border: '0', padding: '0', cursor: 'pointer', background: 'transparent',
            display: 'flex', flexDirection: right ? 'row' : 'row-reverse', alignItems: 'center', gap: '4px', minHeight: '28px',
          });
          const label = document.createElement('span');
          label.textContent = spot.name;
          Object.assign(label.style, {
            background: active ? colors.accent : colors.light, color: active ? colors.accentInk : colors.ink2,
            padding: '5px 10px', borderRadius: '999px', font: '500 12px FunnelSans_500Medium, sans-serif',
            boxShadow: '0 2px 6px rgba(14,31,44,0.12)', whiteSpace: 'nowrap', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis',
          });
          const dot = document.createElement('span');
          Object.assign(dot.style, { width: '18px', height: '18px', flexShrink: '0', boxSizing: 'border-box', borderRadius: '50%', border: `3px solid ${colors.light}`, background: active ? colors.accent : colors.ink2 });
          button.append(dot, label);
          button.onclick = (event) => { event.stopPropagation(); callbacks.current.onSelect(spot); };
          new Marker({ element: button, anchor: right ? 'left' : 'right', offset: right ? [-9, 0] : [9, 0] }).setLngLat([spot.lon, spot.lat]).addTo(map);
        }
        resize = new ResizeObserver(() => map?.resize());
        resize.observe(container.current);
      } catch { callbacks.current.onError(); }
    }).catch(() => { if (!disposed) callbacks.current.onError(); });
    return () => { disposed = true; resize?.disconnect(); map?.remove(); };
  }, [data, activeId]);

  return <div ref={container} aria-label="Carte des spots" style={{ width: '100%', height: '100%', background: colors.paper }} />;
}
