import React, { useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import { MapPin, Navigation } from 'lucide-react';

export interface NexifyMapPin {
  id: string;
  title: string;
  subtitle?: string;
  lat: number;
  lng: number;
  badgeText?: string;
  accentColor?: string;
}

interface NexifyGoogleMapProps {
  pins: NexifyMapPin[];
  center?: { lat: number; lng: number };
  zoom?: number;
  heightClassName?: string;
  onSelectPin?: (pinId: string) => void;
}

export const NexifyGoogleMap: React.FC<NexifyGoogleMapProps> = ({
  pins,
  center,
  zoom = 3,
  heightClassName = 'h-72 sm:h-80',
  onSelectPin,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const validPins = pins.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)
  );
  const effectiveCenter =
    center ||
    (validPins[0]
      ? { lat: validPins[0].lat, lng: validPins[0].lng }
      : { lat: -17.8252, lng: 31.0335 });

  const selectedPin = validPins.find((p) => p.id === selectedId) || null;

  if (!apiKey) {
    return (
      <div
        className={`w-full ${heightClassName} rounded-2xl bg-[#110a18] border border-white/15 flex flex-col items-center justify-center p-5 text-center space-y-2`}
      >
        <Navigation className="w-6 h-6 text-pink-400" />
        <div className="text-xs font-bold text-white">Google Maps Preview</div>
        <p className="text-[11px] text-white/65 max-w-sm">
          Add <code className="text-pink-300">VITE_GOOGLE_MAPS_API_KEY</code> in Settings &gt; Secrets to render the interactive Google Map.
        </p>
      </div>
    );
  }

  return (
    <div className={`w-full ${heightClassName} rounded-2xl overflow-hidden border border-white/15 bg-black/40 relative`}>
      <APIProvider
        apiKey={apiKey}
        onLoad={() => {}}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={effectiveCenter}
          defaultZoom={zoom}
          gestureHandling="cooperative"
          disableDefaultUI={false}
          className="w-full h-full"
        >
          {validPins.map((pin) => (
            <AdvancedMarker
              key={pin.id}
              position={{ lat: pin.lat, lng: pin.lng }}
              onClick={() => {
                setSelectedId(pin.id);
                onSelectPin?.(pin.id);
              }}
            >
              <Pin
                background={pin.accentColor || '#ec1868'}
                borderColor="#ffffff"
                glyphColor="#ffffff"
              />
            </AdvancedMarker>
          ))}

          {selectedPin && (
            <InfoWindow
              position={{ lat: selectedPin.lat, lng: selectedPin.lng }}
              onCloseClick={() => setSelectedId(null)}
            >
              <div className="p-1 text-zinc-900 max-w-[210px] space-y-1">
                <div className="flex items-center gap-1 font-bold text-xs leading-snug">
                  <MapPin className="w-3.5 h-3.5 text-pink-600 shrink-0" />
                  <span>{selectedPin.title}</span>
                </div>
                {selectedPin.subtitle && (
                  <div className="text-[11px] text-zinc-600">{selectedPin.subtitle}</div>
                )}
                {selectedPin.badgeText && (
                  <div className="text-[11px] font-bold text-emerald-700">{selectedPin.badgeText}</div>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </APIProvider>
    </div>
  );
};
