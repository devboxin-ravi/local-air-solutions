/**
 * One "latitude, longitude" field with a map button, and that map button on its own for tables.
 * The button opens the exact point in Google Maps. While there is no point it searches for
 * `fallbackQuery`, so the place can be found there, copied ("21.2514, 81.6296") and pasted. UI only.
 */

import { MapPin } from 'lucide-react';
import { Input } from '@/components/ui/primitives';
import { COORDINATES, PLACEHOLDERS } from '@/constants/ui';
import { cn, coordinatesError, mapsPointUrl, mapsSearchUrl, parseCoordinates } from '@/lib/utils';

interface MapIconLinkProps {
  /** "latitude, longitude" text; may be empty. */
  value: string;
  /** Place to search for when there are no coordinates. */
  fallbackQuery?: string;
  className?: string;
}

const iconClass = 'inline-flex h-8 w-8 items-center justify-center rounded-md align-middle';

export const MapIconLink = ({ value, fallbackQuery = '', className }: MapIconLinkProps) => {
  const point = parseCoordinates(value);
  const empty = !value.trim();
  const query = fallbackQuery.trim();
  const href = point ? mapsPointUrl(point.latitude, point.longitude) : empty ? (query ? mapsSearchUrl(query) : COORDINATES.MAPS_HOME) : null;
  const label = point ? COORDINATES.OPEN_POINT : empty ? COORDINATES.FIND_ON_MAP : coordinatesError(value) ?? COORDINATES.INVALID;

  if (!href) {
    return (
      <span role="img" aria-label={label} title={label} className={cn(iconClass, 'cursor-not-allowed text-slate-300', className)}>
        <MapPin className="h-5 w-5" />
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        iconClass,
        'transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        point ? 'text-brand-blue-600' : 'text-slate-400',
        className,
      )}
    >
      <MapPin className="h-5 w-5" />
    </a>
  );
};

interface CoordinatesInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  fallbackQuery?: string;
}

export const CoordinatesInput = ({ id, value, onChange, fallbackQuery }: CoordinatesInputProps) => (
  <div className="relative w-full">
    <Input id={id} value={value} maxLength={COORDINATES.MAX_LENGTH} placeholder={PLACEHOLDERS.COORDINATES} className="pr-12" onChange={(e) => onChange(e.target.value)} />
    <MapIconLink value={value} fallbackQuery={fallbackQuery} className="absolute right-2 top-1/2 -translate-y-1/2" />
  </div>
);
