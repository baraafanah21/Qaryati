import { latLngBounds } from 'leaflet';
import { useEffect, type ReactNode } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';

/** One point on the map. `variant` changes the shape, never only the colour. */
export interface Pin {
  id: string;
  latitude: number;
  longitude: number;
  label: string;
  variant: 'filled' | 'hollow' | 'secondary';
}

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
/** Palestine, for an empty map. */
const DEFAULT_CENTER: [number, number] = [31.9, 35.2];

function FitToPins({ pins, maxZoom }: { pins: Pin[]; maxZoom: number }) {
  const map = useMap();
  const key = pins.map((p) => p.id).join(',');
  useEffect(() => {
    if (pins.length === 0) return;
    const bounds = latLngBounds(pins.map((p) => [p.latitude, p.longitude]));
    map.fitBounds(bounds, { padding: [40, 40], maxZoom, animate: false });
    // Refit only when the set of pins changes, not when one is selected.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map, maxZoom]);
  return null;
}

/**
 * OpenStreetMap tiles through Leaflet, with circle pins. Tiles load only for
 * the visible area (no prefetch), as the OSM tile usage policy asks. Pins are
 * not keyboard targets: every page lists the same villages as links, and
 * the list is how keyboard and screen reader users reach them.
 */
export function PinMap({
  pins,
  selectedId,
  onSelect,
  renderPopup,
  maxZoom = 13,
  label,
}: {
  pins: Pin[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  renderPopup?: (pin: Pin) => ReactNode;
  maxZoom?: number;
  label: string;
}) {
  const selected = pins.find((p) => p.id === selectedId);

  return (
    <div className="pin-map" dir="ltr" role="region" aria-label={label}>
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={8}
        scrollWheelZoom={false}
        className="pin-map__map"
        attributionControl
      >
        <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} maxZoom={19} />
        <FitToPins pins={pins} maxZoom={maxZoom} />
        {pins.map((pin) => {
          const isSelected = pin.id === selectedId;
          return (
            <CircleMarker
              key={pin.id}
              center={[pin.latitude, pin.longitude]}
              radius={isSelected ? 12 : pin.variant === 'secondary' ? 6 : 8}
              pathOptions={{
                className: `pin pin--${pin.variant}${isSelected ? ' pin--selected' : ''}`,
              }}
              bubblingMouseEvents={false}
              eventHandlers={{ click: () => onSelect?.(pin.id) }}
            />
          );
        })}
        {selected && renderPopup && (
          <Popup
            key={selected.id}
            position={[selected.latitude, selected.longitude]}
            offset={[0, -8]}
            eventHandlers={{ remove: () => onSelect?.(null) }}
          >
            <div dir="rtl">{renderPopup(selected)}</div>
          </Popup>
        )}
      </MapContainer>
    </div>
  );
}
