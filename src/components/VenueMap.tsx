import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, LocateFixed, MapPin, RefreshCw, ShieldAlert } from 'lucide-react';
import { Button, Input } from './ui/primitives';

interface VenueMapProps {
  lat: number | null;
  lng: number | null;
  radiusMeters?: number;
  interactive?: boolean;
  onChange?: (lat: number, lng: number) => void;
  heightClass?: string;
  venueLabel?: string;
  autoLocateOnMount?: boolean;
}

type GpsStatus = 'idle' | 'locating' | 'ready' | 'error';

function roundCoord(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

function createVenueIcon(draggable: boolean): L.DivIcon {
  return L.divIcon({
    className: 'ssp-map-pin-wrapper',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#312E81;border:3px solid #FFFFFF;box-shadow:0 4px 12px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;cursor:${
      draggable ? 'grab' : 'default'
    };"><div style="width:8px;height:8px;border-radius:9999px;background:#D4A017;"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function createUserLocationIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ssp-map-pin-wrapper',
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:#4F46E5;border:3px solid #FFFFFF;box-shadow:0 0 0 4px rgba(79,70,229,0.22);"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export function VenueMap({
  lat,
  lng,
  radiusMeters = 100,
  interactive = false,
  onChange,
  heightClass = 'h-64',
  venueLabel = 'Selected Venue',
  autoLocateOnMount = true,
}: VenueMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const venueMarkerRef = useRef<L.Marker | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const latRef = useRef(lat);
  const lngRef = useRef(lng);
  latRef.current = lat;
  lngRef.current = lng;

  const [userPos, setUserPos] = useState<{ lat: number; lng: number; accuracy: number } | null>(
    null,
  );
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualLat, setManualLat] = useState(lat !== null ? String(lat) : '');
  const [manualLng, setManualLng] = useState(lng !== null ? String(lng) : '');
  const [manualError, setManualError] = useState<string | null>(null);

  useEffect(() => {
    if (lat !== null && lng !== null) {
      setManualLat(String(lat));
      setManualLng(String(lng));
    }
  }, [lat, lng]);

  const requestCurrentLocation = useCallback(
    (applyToVenue: boolean) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatus('error');
        setGpsError(
          'Browser geolocation is unavailable. Use Manual Coordinates to set the location.',
        );
        if (interactive) setManualOpen(true);
        return;
      }

      setGpsStatus('locating');
      setGpsError(null);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const detectedLat = roundCoord(pos.coords.latitude);
          const detectedLng = roundCoord(pos.coords.longitude);
          setUserPos({
            lat: detectedLat,
            lng: detectedLng,
            accuracy: Math.round(pos.coords.accuracy),
          });
          setGpsStatus('ready');

          if (applyToVenue && interactive && onChangeRef.current) {
            onChangeRef.current(detectedLat, detectedLng);
          } else if (mapRef.current) {
            mapRef.current.panTo([detectedLat, detectedLng], { animate: false });
          }
        },
        (err) => {
          setGpsStatus('error');
          if (err.code === 1) {
            setGpsError(
              'Location permission was denied. Allow browser location access and click Retry, or enter coordinates manually.',
            );
          } else if (err.code === 2) {
            setGpsError(
              'Your current location is unavailable from the device GPS/network. Click Retry or select coordinates manually.',
            );
          } else if (err.code === 3) {
            setGpsError(
              'High-accuracy GPS lookup timed out. Click Retry outdoors or near a window, or enter coordinates manually.',
            );
          } else {
            setGpsError(err.message || 'Unable to acquire your current location.');
          }
          if (interactive && latRef.current === null && lngRef.current === null) {
            setManualOpen(true);
          }
        },
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
      );
    },
    [interactive],
  );

  useEffect(() => {
    if (autoLocateOnMount) {
      const shouldInitializePin = interactive && latRef.current === null && lngRef.current === null;
      requestCurrentLocation(shouldInitializePin);
    }
    // Run only on mount for initial current-location open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const displayLat = lat ?? userPos?.lat ?? null;
  const displayLng = lng ?? userPos?.lng ?? null;
  const hasCenter = displayLat !== null && displayLng !== null;

  useEffect(() => {
    if (!containerRef.current || !hasCenter || displayLat === null || displayLng === null) return;
    if (mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [displayLat, displayLng],
      zoom: 16,
      scrollWheelZoom: interactive,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    if (interactive) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        if (onChangeRef.current) {
          onChangeRef.current(roundCoord(e.latlng.lat), roundCoord(e.latlng.lng));
        }
      });
    }

    mapRef.current = map;
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      venueMarkerRef.current = null;
      userMarkerRef.current = null;
      circleRef.current = null;
    };
  }, [hasCenter, interactive]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (lat !== null && lng !== null) {
      if (!circleRef.current) {
        circleRef.current = L.circle([lat, lng], {
          radius: radiusMeters,
          color: '#4F46E5',
          fillColor: '#4F46E5',
          fillOpacity: 0.14,
          weight: 2,
        }).addTo(map);
      } else {
        circleRef.current.setLatLng([lat, lng]);
        circleRef.current.setRadius(radiusMeters);
      }

      if (!venueMarkerRef.current) {
        const marker = L.marker([lat, lng], {
          draggable: Boolean(interactive),
          icon: createVenueIcon(Boolean(interactive)),
        }).addTo(map);
        marker.bindTooltip(venueLabel, { direction: 'top', offset: [0, -10] });
        if (interactive) {
          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            if (onChangeRef.current) {
              onChangeRef.current(roundCoord(pos.lat), roundCoord(pos.lng));
            }
          });
        }
        venueMarkerRef.current = marker;
      } else {
        venueMarkerRef.current.setLatLng([lat, lng]);
      }

      map.panTo([lat, lng], { animate: false });
    } else if (userPos) {
      map.panTo([userPos.lat, userPos.lng], { animate: false });
    }

    if (userPos) {
      if (!userMarkerRef.current) {
        const uMarker = L.marker([userPos.lat, userPos.lng], {
          interactive: true,
          icon: createUserLocationIcon(),
        }).addTo(map);
        uMarker.bindTooltip(`Your current location (±${userPos.accuracy}m)`, {
          direction: 'top',
          offset: [0, -8],
        });
        userMarkerRef.current = uMarker;
      } else {
        userMarkerRef.current.setLatLng([userPos.lat, userPos.lng]);
      }
    }
  }, [lat, lng, radiusMeters, userPos, interactive, venueLabel]);

  const applyManualCoords = () => {
    setManualError(null);
    const parsedLat = Number(manualLat.trim());
    const parsedLng = Number(manualLng.trim());
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setManualError('Enter a valid Latitude (-90 to 90) and Longitude (-180 to 180).');
      return;
    }
    const rLat = roundCoord(parsedLat);
    const rLng = roundCoord(parsedLng);
    if (onChangeRef.current) {
      onChangeRef.current(rLat, rLng);
    } else {
      setUserPos({ lat: rLat, lng: rLng, accuracy: 0 });
    }
    setManualOpen(false);
  };

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-xs">
      {/* Map Action Toolbar */}
      <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#64748B] min-w-0">
          <MapPin className="w-4 h-4 text-[#4F46E5] shrink-0" />
          {interactive ? (
            <span>Click anywhere or drag the pin to set the geofence center</span>
          ) : (
            <span className="truncate">{venueLabel}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={gpsStatus === 'locating'}
            onClick={() => requestCurrentLocation(Boolean(interactive))}
          >
            <LocateFixed className="w-4 h-4 text-[#4F46E5] shrink-0" />
            {gpsStatus === 'locating' ? 'Locating...' : 'Use my current location'}
          </Button>
          {(interactive || !hasCenter) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setManualOpen((v) => !v)}
            >
              <Crosshair className="w-4 h-4 shrink-0" />
              {manualOpen ? 'Hide Manual' : 'Manual Coordinates'}
            </Button>
          )}
        </div>
      </div>

      {/* Geolocation Error Banner */}
      {gpsError && (
        <div className="px-3.5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span className="break-words">{gpsError}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => requestCurrentLocation(Boolean(interactive))}
              className="bg-white"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              Retry
            </Button>
            {(interactive || !hasCenter) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setManualOpen(true)}
                className="bg-white"
              >
                Enter Manually
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Manual Coordinates Selection Panel */}
      {manualOpen && (
        <div className="px-3.5 py-3 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-4">
              <label className="block text-xs font-medium text-[#64748B] mb-1">
                Latitude (-90 to 90)
              </label>
              <Input
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                placeholder="e.g. 28.613900"
                className="font-mono"
              />
            </div>
            <div className="lg:col-span-4">
              <label className="block text-xs font-medium text-[#64748B] mb-1">
                Longitude (-180 to 180)
              </label>
              <Input
                value={manualLng}
                onChange={(e) => setManualLng(e.target.value)}
                placeholder="e.g. 77.209000"
                className="font-mono"
              />
            </div>
            <div className="lg:col-span-4 flex gap-2">
              <Button size="sm" onClick={applyManualCoords} className="w-full">
                Apply Pin
              </Button>
            </div>
          </div>
          {manualError && <p className="text-xs text-red-600">{manualError}</p>}
        </div>
      )}

      {/* Map Canvas OR Pending GPS State */}
      {hasCenter ? (
        <div ref={containerRef} className={`w-full ${heightClass} z-0`} />
      ) : (
        <div
          className={`w-full ${heightClass} bg-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 text-center gap-3`}
        >
          <LocateFixed className="w-6 h-6 text-[#4F46E5]" />
          {gpsStatus === 'locating' ? (
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#0F172A]">
                Detecting your current location...
              </p>
              <p className="text-xs text-[#64748B]">
                Using high-accuracy GPS. Grant permission in your browser prompt if asked.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-w-sm">
              <p className="text-sm font-semibold text-[#0F172A]">
                Location not selected yet
              </p>
              <p className="text-xs text-[#64748B]">
                Click &ldquo;Use my current location&rdquo; to center on your GPS position, or
                choose &ldquo;Manual Coordinates&rdquo;.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <Button
                  size="sm"
                  onClick={() => requestCurrentLocation(Boolean(interactive))}
                >
                  <LocateFixed className="w-4 h-4 shrink-0" />
                  Use my current location
                </Button>
                <Button size="sm" variant="outline" onClick={() => setManualOpen(true)}>
                  Enter Manually
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Coordinates & Geofence Footer */}
      <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] font-mono tabular-nums">
        <span className="break-all sm:break-normal">
          {lat !== null && lng !== null
            ? `Pin: ${lat.toFixed(5)}, ${lng.toFixed(5)}`
            : userPos
              ? `You: ${userPos.lat.toFixed(5)}, ${userPos.lng.toFixed(5)} (±${userPos.accuracy}m)`
              : 'Awaiting coordinates'}
        </span>
        <span>Geofence radius: {radiusMeters}m</span>
      </div>
    </div>
  );
}
