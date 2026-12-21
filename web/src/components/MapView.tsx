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
  /** Optional short cue (for example a segment number) drawn on the dot and echoed in the legend. */
  cue?: string | null;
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
  cluster?: boolean;
  renderer?: 'canvas' | 'svg';
  onPointClick?: (point: MapMarker) => void;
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
 * pixels. Set `cluster={false}` to show every point individually, and pass
 * `onPointClick` to open a point directly instead of a popup.
 */
export function MapView({
  points,
  onBoundsChange,
  hiddenGroups,
  focus = null,
  radius = 4,
  fitToPoints = false,
  mapLabel,
  cluster = true,
  renderer = 'canvas',
  onPointClick,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterRef = useRef<L.LayerGroup | null>(null);
  const clusterGroupRef = useRef<L.MarkerClusterGroup | null>(null);
  const boundsCallback = useRef(onBoundsChange);
  boundsCallback.current = onBoundsChange;
  const pointClick = useRef(onPointClick);
  pointClick.current = onPointClick;
  const initialFocus = useRef(focus);
  if (focus) initialFocus.current = focus;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const vectorRenderer = renderer === 'svg' ? L.svg({ padding: 0.5 }) : L.canvas({ padding: 0.5 });
    const map = L.map(container, {
      center: [52.8, -1.6],
      zoom: 6,
      minZoom: 5,
      maxZoom: 18,
      zoomControl: true,
      scrollWheelZoom: true,
      preferCanvas: renderer === 'canvas',
      renderer: vectorRenderer,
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

    const clusterGroup = cluster
      ? L.markerClusterGroup({
          showCoverageOnHover: false,
          spiderfyOnMaxZoom: true,
          disableClusteringAtZoom: 15,
          maxClusterRadius: 48,
          chunkedLoading: true,
          iconCreateFunction: (item) =>
            L.divIcon({
              html: `<span aria-hidden="true">${item.getChildCount()}</span><span class="sr-only">provider cluster</span>`,
              className: 'atlas-cluster',
              iconSize: [38, 38],
            }),
        })
      : null;
    const layersGroup = clusterGroup ?? L.layerGroup();
    layersGroup.addTo(map);
    clusterGroupRef.current = clusterGroup;

    map.on('moveend', report);
    mapRef.current = map;
    clusterRef.current = layersGroup;
    report();

    return () => {
      map.remove();
      mapRef.current = null;
      clusterRef.current = null;
      clusterGroupRef.current = null;
    };
  }, [cluster, renderer]);

  useEffect(() => {
    const layersGroup = clusterRef.current;
    if (!layersGroup) return;
    layersGroup.clearLayers();
    const layers: L.CircleMarker[] = [];
    const layerProviders: { layer: L.CircleMarker; provider: MapMarker }[] = [];
    for (const provider of points) {
      if (provider.lat == null || provider.lon == null) continue;
      const group = groupFor(provider.type);
      if (hiddenGroups?.has(group.id)) continue;
      const cue = !cluster && provider.cue ? String(provider.cue) : null;
      const cueStyle =
        cue === '1'
          ? { weight: 2, dashArray: undefined }
          : cue === '2'
            ? { weight: 2, dashArray: '4 2' }
            : cue === '3'
              ? { weight: 2, dashArray: '1 2' }
              : cue === '4'
                ? { weight: 2, dashArray: '5 1 1 1 1 1' }
                : null;
      const marker = L.circleMarker([provider.lat, provider.lon], {
        radius,
        weight: cueStyle ? cueStyle.weight : cluster ? 0 : 1,
        color: cueStyle ? '#14130f' : cluster ? undefined : '#fbf9f4',
        opacity: cluster ? undefined : 1,
        fillColor: provider.fillColor ?? group.colour,
        fillOpacity: cluster ? 0.85 : 0.95,
        dashArray: cueStyle?.dashArray,
        className: cluster ? undefined : cue ? `atlas-point atlas-point--cue-${cue}` : 'atlas-point',
      });
      if (cue) {
        marker.bindTooltip(cue, {
          permanent: true,
          direction: 'center',
          className: `map-seg-cue map-seg-cue-${cue}`,
          opacity: 1,
        });
      }
      if (pointClick.current) {
        marker.on('click', () => pointClick.current?.(provider));
      } else {
        // Build popup markup only when a marker is opened, so large maps do not
        // create thousands of popup DOM strings before the user taps one.
        marker.on('click', () => {
          marker.unbindPopup();
          marker.bindPopup(popupHtml(provider), { closeButton: true, minWidth: 220 }).openPopup();
        });
      }
      layers.push(marker);
      layerProviders.push({ layer: marker, provider });
    }
    const clusterGroup = clusterGroupRef.current;
    if (clusterGroup && layers.length > 1000) {
      clusterGroup.addLayers(layers);
    } else {
      for (const { layer } of layerProviders) layer.addTo(layersGroup);
    }
    if (!cluster) {
      for (const { layer, provider } of layerProviders) {
        const element = layer.getElement();
        if (element) element.setAttribute('data-provider', String(provider.id));
      }
    }
  }, [points, hiddenGroups, radius, cluster]);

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
      data-renderer={renderer}
      data-clustering={cluster ? 'on' : 'off'}
    />
  );
}
