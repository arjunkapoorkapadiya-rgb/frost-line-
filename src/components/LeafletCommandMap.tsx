import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  AssistanceRequest,
  EmergencyResource,
  IncidentRecord,
  PlowCorridor,
  SubstationFeederPolygon,
} from '../utils/frostguardLogic';

export type MapLayerFilter =
  | 'all'
  | 'incidents'
  | 'plows'
  | 'substations'
  | 'resources'
  | 'assistance';

interface LeafletCommandMapProps {
  incidents: IncidentRecord[];
  resources: EmergencyResource[];
  assistanceRequests: AssistanceRequest[];
  plowCorridors?: PlowCorridor[];
  substationPolygons?: SubstationFeederPolygon[];
  activeRoutePolyline?: Array<[number, number]> | null;
  layerFilter: MapLayerFilter;
  selectedIncidentId?: string | null;
  onSelectIncident?: (incidentId: string) => void;
  onPickCoordinates?: (lat: number, lng: number) => void;
  heightClass?: string;
}

export const LeafletCommandMap: React.FC<LeafletCommandMapProps> = ({
  incidents,
  resources,
  assistanceRequests,
  plowCorridors = [],
  substationPolygons = [],
  activeRoutePolyline = null,
  layerFilter,
  selectedIncidentId,
  onSelectIncident,
  onPickCoordinates,
  heightClass = 'h-[420px]',
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectIncidentRef = useRef(onSelectIncident);
  const onPickCoordinatesRef = useRef(onPickCoordinates);

  useEffect(() => {
    onSelectIncidentRef.current = onSelectIncident;
    onPickCoordinatesRef.current = onPickCoordinates;
  }, [onSelectIncident, onPickCoordinates]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [44.9778, -93.265],
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'frostguard-map-tiles',
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersGroupRef.current = layerGroup;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onPickCoordinatesRef.current) {
        onPickCoordinatesRef.current(
          Math.round(e.latlng.lat * 10000) / 10000,
          Math.round(e.latlng.lng * 10000) / 10000
        );
      }
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = markersGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // 0a. Render Utility Substation Feeder Outage Polygons
    if (layerFilter === 'all' || layerFilter === 'substations') {
      substationPolygons.forEach((sub) => {
        const polyColor =
          sub.status === 'OUTAGE ACTIVE'
            ? '#C95B5B'
            : sub.status === 'VOLTAGE SAG'
            ? '#C8934B'
            : '#65A386';

        const polygon = L.polygon(sub.polygon, {
          color: polyColor,
          weight: 1.5,
          fillColor: polyColor,
          fillOpacity: sub.status === 'OUTAGE ACTIVE' ? 0.16 : 0.09,
          dashArray: sub.status === 'ENERGIZED MICROGRID' ? undefined : '4, 4',
        });

        polygon.bindPopup(`
          <div style="min-width: 230px; font-family: 'Public Sans', sans-serif;">
            <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #9ca3af;">
              ${sub.id} · ${sub.status}
            </div>
            <div style="font-weight: 600; font-size: 13px; color: #f3f4f6; margin-top: 4px;">
              ${sub.feederName}
            </div>
            <div style="font-size: 12px; color: #d1d5db; margin-top: 3px;">
              Affected Households: <strong>${sub.affectedHouseholds}</strong> · ETR: <strong>${sub.etrHours}h</strong>
            </div>
            <div style="font-size: 11px; color: #9ca3af; margin-top: 4px;">
              Tracked Medical Lifelines in Polygon: ${sub.medicalLifelinesTracked}
            </div>
          </div>
        `);

        polygon.addTo(group);
      });
    }

    // 0b. Render 511 Snowplow & Arterial Passability Corridors
    if (layerFilter === 'all' || layerFilter === 'plows') {
      plowCorridors.forEach((cor) => {
        const strokeColor =
          cor.operatorStatus === 'Cleared & Salted'
            ? '#65A386'
            : cor.operatorStatus === 'Plowing + Pre-Wet Brine'
            ? '#8A96B8'
            : cor.operatorStatus === 'Rotary Drift Clearing'
            ? '#C8934B'
            : '#C95B5B';

        const polyline = L.polyline(cor.polyline, {
          color: strokeColor,
          weight: 4,
          opacity: 0.85,
          dashArray: cor.operatorStatus === 'Queued for Plow' ? '7, 6' : undefined,
        });

        polyline.bindPopup(`
          <div style="min-width: 225px; font-family: 'Public Sans', sans-serif;">
            <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #9ca3af;">
              ${cor.id} · ${cor.operatorStatus}
            </div>
            <div style="font-weight: 600; font-size: 13px; color: #f3f4f6; margin-top: 4px;">
              ${cor.routeName}
            </div>
            <div style="font-size: 12px; color: #d1d5db; margin-top: 3px;">
              Unit: ${cor.assignedTruckCallsign} · Passability: <strong>${cor.passabilityIndex}/100</strong>
            </div>
            <div style="font-size: 11px; color: #9ca3af; margin-top: 4px;">
              Snow: ${cor.snowDepthInches}" · Pavement: ${cor.pavementTempF}°F · Brine: ${
          cor.treatedWithBrine ? 'Yes' : 'No'
        }
            </div>
          </div>
        `);

        polyline.addTo(group);
      });
    }

    // 0c. Render Active Plow-Aware Route Planner Trajectory if present
    if (activeRoutePolyline && activeRoutePolyline.length >= 2) {
      const routeLine = L.polyline(activeRoutePolyline, {
        color: '#f3f4f6',
        weight: 3.5,
        opacity: 0.95,
        dashArray: '8, 6',
      });
      routeLine.bindPopup(`
        <div style="min-width: 200px; font-family: 'Public Sans', sans-serif;">
          <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #9ca3af;">
            PLOW-AWARE EMERGENCY ROUTE
          </div>
          <div style="font-size: 12px; color: #f3f4f6; margin-top: 3px;">
            Active Winter Routing Trajectory via 511 Corridor
          </div>
        </div>
      `);
      routeLine.addTo(group);
    }

    // 1. Render Incidents
    if (layerFilter === 'all' || layerFilter === 'incidents') {
      incidents.forEach((inc) => {
        const isSelected = inc.id === selectedIncidentId;
        const fillColor =
          inc.status === 'Resolved'
            ? '#525866'
            : inc.severity === 'Critical'
            ? '#C95B5B'
            : inc.severity === 'High'
            ? '#C8934B'
            : '#8A96B8';

        const borderStyle = inc.verified ? '2px solid #0a0b0e' : '2px dashed #e5e7eb';
        const size = isSelected ? 26 : 21;

        const icon = L.divIcon({
          className: 'frostguard-custom-marker',
          html: `<div style="
            width: ${size}px;
            height: ${size}px;
            background: ${fillColor};
            border: ${borderStyle};
            outline: ${isSelected ? '2px solid #f3f4f6' : 'none'};
            border-radius: 9999px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #0a0b0e;
            font-family: 'JetBrains Mono', monospace;
            font-size: 10px;
            font-weight: 700;
            box-shadow: 0 2px 6px rgba(0,0,0,0.6);
          ">${inc.verified ? 'V' : '?'}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const marker = L.marker([inc.lat, inc.lng], { icon });
        marker.bindPopup(`
          <div style="min-width: 220px; font-family: 'Public Sans', sans-serif;">
            <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #9ca3af;">
              ${inc.id} · ${inc.severity} · ${
          inc.verified ? 'Responder-Verified' : 'Unverified Citizen Report'
        }
            </div>
            <div style="font-weight: 600; font-size: 13px; color: #f3f4f6; margin-top: 4px;">
              ${inc.title}
            </div>
            <div style="font-size: 12px; color: #d1d5db; margin-top: 3px;">
              ${inc.locationName} (${inc.status})
            </div>
            <div style="font-size: 11px; color: #6b7280; margin-top: 4px;">
              Origin: ${inc.dataOrigin} · Corroborations: ${inc.corroboratedByCount || 1}
            </div>
          </div>
        `);

        marker.on('click', () => {
          if (onSelectIncidentRef.current) {
            onSelectIncidentRef.current(inc.id);
          }
        });

        marker.addTo(group);
      });
    }

    // 2. Render Emergency Resources & Warming Shelters
    if (layerFilter === 'all' || layerFilter === 'resources') {
      resources.forEach((res) => {
        const icon = L.divIcon({
          className: 'frostguard-resource-marker',
          html: `<div style="
            width: 20px;
            height: 20px;
            background: #65A386;
            border: 2px solid #0a0b0e;
            border-radius: 4px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #0a0b0e;
            font-family: 'JetBrains Mono', monospace;
            font-size: 11px;
            font-weight: 800;
            box-shadow: 0 2px 6px rgba(0,0,0,0.6);
          ">+</div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });

        const marker = L.marker([res.lat, res.lng], { icon });
        marker.bindPopup(`
          <div style="min-width: 220px;">
            <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #86bfa4;">
              ${res.category} · ${res.verificationStatus}
            </div>
            <div style="font-weight: 600; font-size: 13px; color: #f3f4f6; margin-top: 4px;">
              ${res.name}
            </div>
            <div style="font-size: 12px; color: #d1d5db; margin-top: 3px;">
              ${res.address}
            </div>
            <div style="font-size: 11px; color: #9ca3af; margin-top: 4px;">
              Occupancy: ${res.capacityCurrent} / ${res.capacityMax} · ${res.operatingHours}
            </div>
          </div>
        `);
        marker.addTo(group);
      });
    }

    // 3. Render Community Assistance Requests (Approximate Privacy Zones)
    if (layerFilter === 'all' || layerFilter === 'assistance') {
      assistanceRequests.forEach((aid) => {
        const circle = L.circle([aid.lat, aid.lng], {
          radius: 320,
          color: '#8A96B8',
          weight: 1.5,
          fillColor: '#8A96B8',
          fillOpacity: 0.12,
        });

        circle.bindPopup(`
          <div style="min-width: 210px;">
            <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #9ca3af;">
              ${aid.id} · Community Assistance (${aid.urgency})
            </div>
            <div style="font-weight: 600; font-size: 13px; color: #f3f4f6; margin-top: 4px;">
              ${aid.title}
            </div>
            <div style="font-size: 12px; color: #d1d5db; margin-top: 3px;">
              ${aid.approximateLocation}
            </div>
            <div style="font-size: 11px; color: #9ca3af; margin-top: 4px;">
              Privacy Protected: Exact street number masked
            </div>
          </div>
        `);
        circle.addTo(group);
      });
    }
  }, [
    incidents,
    resources,
    assistanceRequests,
    plowCorridors,
    substationPolygons,
    activeRoutePolyline,
    layerFilter,
    selectedIncidentId,
  ]);

  return (
    <div className="relative w-full overflow-hidden rounded-md border border-[#232630] bg-[#0a0b0e]">
      <div
        ref={mapContainerRef}
        data-testid="frostguard-leaflet-map"
        className={`w-full ${heightClass} z-10`}
      />
      <div className="px-4 py-2.5 bg-[#111318] border-t border-[#232630] flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            <strong className="text-zinc-200 font-mono">V</strong> Verified Incident
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-zinc-200 font-mono">?</strong> Unverified Report
          </span>
          <span aria-hidden="true">·</span>
          <span className="text-[#86bfa4]">
            <strong className="font-mono">+</strong> Warming / Medical Facility
          </span>
          <span aria-hidden="true">·</span>
          <span className="text-[#9aa7c7]">Lines: 511 Plow Corridors</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#d4a15e]">Polygons: Substation Feeders</span>
        </div>
        <span className="font-mono text-[11px] text-zinc-500">
          OpenStreetMap · Leaflet Engine
        </span>
      </div>
    </div>
  );
};
