import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { Provider } from '../api/types';
import { groupFor, typeLabel } from '../lib/format';

type Props = {
  points: Provider[];
  onBoundsChange?: (bbox: string) => void;
  hiddenGroups?: Set<string>;
  focus?: { lat: number; lon: number } | null;
  radius?: number;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function popupHtml(provider: Provider): string {
  const place = provider.town ?? provider.region ?? '';
  const rating = provider.rating
    ? escapeHtml(provider.rating)
    : '<span class="popup-muted">Not rated by CQC</span>';
  return `
    <div class="popup">
      <div class="popup-type">${escapeHtml(typeLabel(provider.type))}</div>
      <div class="popup-name">${escapeHtml(provider.name)}</div>
      <div class="popup-meta">${escapeHtml(place)}${
        provider.postcode ? ` · ${escapeHtml(provider.postcode)}` : ''
      }</div>
      <div class="popup-rating">${rating}</div>
      <a class="popup-link" href="#/providers/${provider.id}">Open provider →</a>
    </div>`;
}

export function MapView({
  points,
  onBoundsChange,
  hiddenGroups,
  focus = null,
  radius = 4,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const boundsCallback = useRef(onBoundsChange);
  boundsCallback.current = onBoundsChange;
  const initialFocus = useRef(focus);
  if (focus) initialFocus.current = focus;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [52.8, -1.6],
      zoom: 6,
      minZoom: 5,
      maxZoom: 18,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    if (initialFocus.current) {
      // A single provider: start on the marker.
      map.setView([initialFocus.current.lat, initialFocus.current.lon], 15);
    } else {
      // Hold England in the frame: from the Isles of Scilly to the border.
      map.fitBounds(
        [
          [50.0, -5.8],
          [55.9, 1.9],
        ],
        { padding: [8, 8] },
      );
    }

    const report = () => {
      const bounds = map.getBounds();
      boundsCallback.current?.(
        [
          bounds.getWest().toFixed(4),
          bounds.getSouth().toFixed(4),
          bounds.getEast().toFixed(4),
          bounds.getNorth().toFixed(4),
        ].join(','),
      );
    };

    map.on('moveend', report);
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    report();

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const provider of points) {
      if (provider.lat == null || provider.lon == null) continue;
      const group = groupFor(provider.type);
      if (hiddenGroups?.has(group.id)) continue;
      L.circleMarker([provider.lat, provider.lon], {
        radius,
        weight: 0,
        fillColor: group.colour,
        fillOpacity: 0.85,
      })
        .bindPopup(popupHtml(provider), { closeButton: true, minWidth: 220 })
        .addTo(layer);
    }
  }, [points, hiddenGroups, radius]);

  useEffect(() => {
    if (!focus || !mapRef.current) return;
    mapRef.current.setView([focus.lat, focus.lon], 15);
  }, [focus]);

  return <div ref={containerRef} className="map" role="application" aria-label="Map of providers" />;
}
