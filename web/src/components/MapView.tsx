import L from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import { useEffect, useRef } from 'react';
import { groupFor, typeLabel } from '../lib/format';

export type MapMarker = {
  id: number | string;
  name: string;
  type: string;
  town?: string | null;
  postcode?: string | null;
  region?: string | null;
  rating?: string | null;
  lat: number | null;
  lon: number | null;
  href?: string | null;
  fillColor?: string | null;
  popupLines?: { label: string; value: string }[];
};

type Props = {
  points: MapMarker[];
  onBoundsChange?: (bbox: string) => void;
  hiddenGroups?: Set<string>;
  focus?: { lat: number; lon: number } | null;
  radius?: number;
  fitToPoints?: boolean;
  mapLabel?: string;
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

function popupHtml(provider: MapMarker): string {
  if (provider.popupLines && provider.popupLines.length > 0) {
    const id = provider.href ?? `/providers/${provider.id}`;
    return `
    <div class="popup">
      <div class="popup-name">${escapeHtml(provider.name)}</div>
      ${provider.popupLines
        .map(
          (line) =>
            `<div class="popup-meta"><b>${escapeHtml(line.label)}:</b> ${escapeHtml(line.value)}</div>`,
        )
        .join('')}
      <a class="popup-link" href="#${escapeHtml(id)}">Open provider →</a>
    </div>`;
  }
  const place = provider.town ?? provider.region ?? '';
  const rating = provider.rating
    ? escapeHtml(provider.rating)
    : '<span class="popup-muted">Not rated by CQC</span>';
  const href = provider.href ?? `/providers/${provider.id}`;
  return `
    <div class="popup">
      <div class="popup-type">${escapeHtml(typeLabel(provider.type))}</div>
      <div class="popup-name">${escapeHtml(provider.name)}</div>
      <div class="popup-meta">${escapeHtml(place)}${
        provider.postcode ? ` · ${escapeHtml(provider.postcode)}` : ''
      }</div>
      <div class="popup-rating">${rating}</div>
      ${provider.href === null ? '' : `<a class="popup-link" href="#${href}">Open provider →</a>`}
    </div>`;
}

/**
 * Leaflet map with canvas vector rendering and marker clustering.
 *
 * `preferCanvas` sends every circle marker to one canvas instead of one SVG
 * node per provider. The cluster group reduces the drawn set at low zoom. The
 * `data-marker-count` attribute is the number of providers offered to the map
 * before hidden groups are removed, so a test can report it without reading
 * pixels.
 */
export function MapView({
  points,
  onBoundsChange,
  hiddenGroups,
  focus = null,
  radius = 4,
  fitToPoints = false,
  mapLabel,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null);
  const boundsCallback = useRef(onBoundsChange);
  boundsCallback.current = onBoundsChange;
  const initialFocus = useRef(focus);
  if (focus) initialFocus.current = focus;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const canvasRenderer = L.canvas({ padding: 0.5 });
    const map = L.map(container, {
      center: [52.8, -1.6],
      zoom: 6,
      minZoom: 5,
      maxZoom: 18,
      zoomControl: true,
      scrollWheelZoom: true,
      preferCanvas: true,
      renderer: canvasRenderer,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    if (initialFocus.current) {
      map.setView([initialFocus.current.lat, initialFocus.current.lon], 15);
    } else {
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

    const clusters = L.markerClusterGroup({
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      disableClusteringAtZoom: 15,
      maxClusterRadius: 48,
      chunkedLoading: true,
      iconCreateFunction: (cluster) =>
        L.divIcon({
          html: `<span aria-hidden="true">${cluster.getChildCount()}</span><span class="sr-only">provider cluster</span>`,
          className: 'atlas-cluster',
          iconSize: [38, 38],
        }),
    });
    clusters.addTo(map);

    map.on('moveend', report);
    mapRef.current = map;
    clusterRef.current = clusters;
    report();

    return () => {
      map.remove();
      mapRef.current = null;
      clusterRef.current = null;
    };
  }, []);

  useEffect(() => {
    const clusters = clusterRef.current;
    if (!clusters) return;
    clusters.clearLayers();
    const layers: L.CircleMarker[] = [];
    for (const provider of points) {
      if (provider.lat == null || provider.lon == null) continue;
      const group = groupFor(provider.type);
      if (hiddenGroups?.has(group.id)) continue;
      const marker = L.circleMarker([provider.lat, provider.lon], {
        radius,
        weight: 0,
        fillColor: provider.fillColor ?? group.colour,
        fillOpacity: 0.85,
      });
      marker.bindPopup(popupHtml(provider), { closeButton: true, minWidth: 220 });
      layers.push(marker);
    }
    if (layers.length > 1000) {
      clusters.addLayers(layers);
    } else {
      for (const layer of layers) layer.addTo(clusters);
    }
  }, [points, hiddenGroups, radius]);

  useEffect(() => {
    if (!focus || !mapRef.current) return;
    mapRef.current.setView([focus.lat, focus.lon], 15);
  }, [focus]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitToPoints) return;
    const located = points.filter(
      (point): point is MapMarker & { lat: number; lon: number } =>
        point.lat != null && point.lon != null,
    );
    if (located.length === 0) return;
    if (located.length === 1) {
      map.setView([located[0].lat, located[0].lon], 12);
      return;
    }
    map.fitBounds(
      L.latLngBounds(located.map((point) => [point.lat, point.lon] as [number, number])),
      { padding: [24, 24], maxZoom: 13 },
    );
  }, [points, fitToPoints]);

  return (
    <div
      ref={containerRef}
      className="map"
      role="region"
      tabIndex={0}
      aria-label={
        mapLabel ??
        `Map of ${points.length} providers. Use the arrow keys to move and plus or minus to zoom.`
      }
      data-marker-count={points.length}
      data-renderer="canvas"
      data-clustering="on"
    />
  );
}
