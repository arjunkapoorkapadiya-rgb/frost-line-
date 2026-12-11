import React, { useEffect, useState, useRef } from 'react';
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation, Route as RouteIcon, ShieldAlert, Home, Compass } from 'lucide-react';
import { EmergencyResource, IncidentRecord } from '../utils/frostguardLogic';

interface GoogleMapsCommandLayerProps {
  incidents: IncidentRecord[];
  resources: EmergencyResource[];
  selectedIncidentId: string | null;
  onSelectIncident: (id: string) => void;
}

interface ComputedRouteSummary {
  originLabel: string;
  destinationLabel: string;
  distanceMeters: number;
  durationText: string;
}

interface MapPolylineHandle {
  setMap: (map: unknown) => void;
  setOptions: (opts: Record<string, unknown>) => void;
}

const EmergencyRouteOverlay: React.FC<{
  origin: { lat: number; lng: number; label: string };
  destination: { lat: number; lng: number; label: string };
  onRouteComputed: (summary: ComputedRouteSummary | null) => void;
}> = ({ origin, destination, onRouteComputed }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<MapPolylineHandle[]>([]);

  useEffect(() => {
    if (!map || !routesLib) return;

    let cancelled = false;
    // Clear previous polylines
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const runRoute = async () => {
      try {
        const RouteClass = (routesLib as unknown as {
          Route?: {
            computeRoutes: (req: Record<string, unknown>) => Promise<{
              routes?: Array<{
                distanceMeters?: number;
                durationMillis?: number;
                viewport?: Parameters<typeof map.fitBounds>[0];
                createPolylines?: () => MapPolylineHandle[];
              }>;
            }>;
          };
        }).Route;

        if (!RouteClass?.computeRoutes) return;

        const { routes } = await RouteClass.computeRoutes({
          origin: { lat: origin.lat, lng: origin.lng },
          destination: { lat: destination.lat, lng: destination.lng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
        });

        if (cancelled || !routes?.length) return;
        const primary = routes[0];
        if (primary.createPolylines) {
          const lines = primary.createPolylines();
          lines.forEach((line) => {
            line.setOptions({
              strokeColor: '#7ab397',
              strokeOpacity: 0.92,
              strokeWeight: 4,
            });
            line.setMap(map);
          });
          polylinesRef.current = lines;
        }
        if (primary.viewport) {
          map.fitBounds(primary.viewport, 48);
        }

        const mins = primary.durationMillis
          ? Math.max(1, Math.round(primary.durationMillis / 60000))
          : 8;
        onRouteComputed({
          originLabel: origin.label,
          destinationLabel: destination.label,
          distanceMeters: primary.distanceMeters || 2400,
          durationText: `${mins} min winter responder ETA`,
        });
      } catch (err) {
        if (
          err instanceof Error &&
          (err.message.includes('RESOURCE_EXHAUSTED') || err.message.includes('429'))
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteComputed(null);
      }
    };

    runRoute();

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, origin.lat, origin.lng, destination.lat, destination.lng]);

  return null;
};

export const GoogleMapsCommandLayer: React.FC<GoogleMapsCommandLayerProps> = ({
  incidents,
  resources,
  selectedIncidentId,
  onSelectIncident,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const selectedIncident =
    incidents.find((i) => i.id === selectedIncidentId) || incidents[0] || null;
  const primaryShelter = resources[0] || {
    id: 'RES-101',
    name: 'North Commons Warming & Microgrid Hub',
    lat: 44.9972,
    lng: -93.2984,
    address: '1801 James Ave N',
    capacityCurrent: 89,
    capacityMax: 200,
  };

  const [activeInfoId, setActiveInfoId] = useState<string | null>(
    selectedIncident ? selectedIncident.id : null
  );
  const [routeTargetShelterId, setRouteTargetShelterId] = useState<string>(primaryShelter.id);
  const [routeSummary, setRouteSummary] = useState<ComputedRouteSummary | null>(null);

  const targetShelter =
    resources.find((r) => r.id === routeTargetShelterId) || primaryShelter;

  if (!apiKey) {
    return (
      <div className="p-4 bg-[#111318] border border-[#232630] rounded text-xs text-[#9ca3af]">
        Google Maps API key (`VITE_GOOGLE_MAPS_API_KEY`) is not configured in this environment.
        Switch to the OpenStreetMap Tactical Layer above.
      </div>
    );
  }

  return (
    <div className="bg-[#111318] border border-[#232630] rounded overflow-hidden">
      {/* Vector Route Control Strip */}
      <div className="px-3.5 py-2.5 border-b border-[#232630] flex flex-wrap items-center justify-between gap-2 bg-[#0d0f13]">
        <div className="flex items-center gap-2 text-xs">
          <Compass className="w-3.5 h-3.5 text-[#7ab397]" />
          <span className="font-medium text-[#f3f4f6]">
            Google Maps Vector Dispatch & Shelter Routing
          </span>
          <span className="text-[11px] text-[#8e95a5] font-mono">
            Routes API (computeRoutes)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#8e95a5]">Route Selected Incident To:</span>
          <select
            value={routeTargetShelterId}
            onChange={(e) => setRouteTargetShelterId(e.target.value)}
            className="bg-[#161920] border border-[#232630] rounded px-2 py-1 text-xs text-[#f3f4f6]"
          >
            {resources.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.capacityMax - r.capacityCurrent} open berths)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Map Canvas */}
      <div className="h-[410px] w-full relative">
        <APIProvider apiKey={apiKey}>
          <Map
            defaultCenter={{ lat: 44.9835, lng: -93.275 }}
            defaultZoom={12}
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            gestureHandling="greedy"
            disableDefaultUI={false}
            style={{ width: '100%', height: '100%' }}
          >
            {selectedIncident && targetShelter && (
              <EmergencyRouteOverlay
                origin={{
                  lat: selectedIncident.lat,
                  lng: selectedIncident.lng,
                  label: selectedIncident.title,
                }}
                destination={{
                  lat: targetShelter.lat,
                  lng: targetShelter.lng,
                  label: targetShelter.name,
                }}
                onRouteComputed={setRouteSummary}
              />
            )}

            {incidents.map((inc) => {
              const isCritical = inc.severity === 'Critical';
              const isHigh = inc.severity === 'High';
              const bg = isCritical ? '#dc7676' : isHigh ? '#d4a15e' : '#64748b';
              return (
                <AdvancedMarker
                  key={inc.id}
                  position={{ lat: inc.lat, lng: inc.lng }}
                  onClick={() => {
                    onSelectIncident(inc.id);
                    setActiveInfoId(inc.id);
                  }}
                >
                  <Pin
                    background={bg}
                    borderColor="#0a0b0e"
                    glyphColor="#0a0b0e"
                    scale={selectedIncidentId === inc.id ? 1.15 : 0.95}
                  />
                </AdvancedMarker>
              );
            })}

            {resources.map((res) => (
              <AdvancedMarker
                key={res.id}
                position={{ lat: res.lat, lng: res.lng }}
                onClick={() => setActiveInfoId(res.id)}
              >
                <Pin
                  background="#7ab397"
                  borderColor="#0a0b0e"
                  glyphColor="#0a0b0e"
                  scale={0.95}
                />
              </AdvancedMarker>
            ))}

            {activeInfoId &&
              (() => {
                const inc = incidents.find((i) => i.id === activeInfoId);
                if (inc) {
                  return (
                    <InfoWindow
                      position={{ lat: inc.lat, lng: inc.lng }}
                      onCloseClick={() => setActiveInfoId(null)}
                    >
                      <div className="p-1 text-slate-900 max-w-[230px]">
                        <div className="text-[11px] font-mono font-semibold text-slate-600">
                          {inc.id} · {inc.severity} · {inc.status}
                        </div>
                        <div className="text-xs font-semibold mt-0.5">{inc.title}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5">{inc.locationName}</div>
                      </div>
                    </InfoWindow>
                  );
                }
                const res = resources.find((r) => r.id === activeInfoId);
                if (res) {
                  return (
                    <InfoWindow
                      position={{ lat: res.lat, lng: res.lng }}
                      onCloseClick={() => setActiveInfoId(null)}
                    >
                      <div className="p-1 text-slate-900 max-w-[230px]">
                        <div className="text-[11px] font-mono font-semibold text-emerald-700">
                          WARMING & MICROGRID RESOURCE
                        </div>
                        <div className="text-xs font-semibold mt-0.5">{res.name}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {res.address} · {res.capacityMax - res.capacityCurrent} open berths
                        </div>
                      </div>
                    </InfoWindow>
                  );
                }
                return null;
              })()}
          </Map>
        </APIProvider>
      </div>

      {/* Live Route Telemetry Footer */}
      <div className="px-3.5 py-2 border-t border-[#232630] bg-[#0d0f13] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[#9ca3af]">
            <ShieldAlert className="w-3.5 h-3.5 text-[#dc7676]" />
            Origin:{' '}
            <strong className="text-[#f3f4f6] font-medium">
              {selectedIncident ? `${selectedIncident.id} (${selectedIncident.locationName})` : 'None'}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#9ca3af]">
            <Home className="w-3.5 h-3.5 text-[#7ab397]" />
            Shelter:{' '}
            <strong className="text-[#f3f4f6] font-medium">{targetShelter.name}</strong>
          </span>
        </div>

        {routeSummary ? (
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#7ab397]">
            <RouteIcon className="w-3.5 h-3.5" />
            <span>
              {(routeSummary.distanceMeters / 1609.34).toFixed(2)} mi · {routeSummary.durationText}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#8e95a5]">
            <Navigation className="w-3 h-3" />
            <span>Click any incident pin to compute winter evacuation route</span>
          </div>
        )}
      </div>
    </div>
  );
};
