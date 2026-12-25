// Rough city centres for the map. The browser lets a member pick one, and the
// agent uses the machine's time zone to pick a default.

export const LOCATIONS = [
  { id: 'bengaluru', city: 'Bengaluru', country: 'India', lat: 12.9716, lon: 77.5946, tz: ['Asia/Kolkata', 'Asia/Calcutta'] },
  { id: 'mumbai', city: 'Mumbai', country: 'India', lat: 19.076, lon: 72.8777, tz: [] },
  { id: 'delhi', city: 'New Delhi', country: 'India', lat: 28.6139, lon: 77.209, tz: [] },
  { id: 'singapore', city: 'Singapore', country: 'Singapore', lat: 1.3521, lon: 103.8198, tz: ['Asia/Singapore', 'Asia/Kuala_Lumpur', 'Asia/Jakarta', 'Asia/Bangkok', 'Asia/Ho_Chi_Minh', 'Asia/Manila', 'Asia/Phnom_Penh'] },
  { id: 'tokyo', city: 'Tokyo', country: 'Japan', lat: 35.6762, lon: 139.6503, tz: ['Asia/Tokyo'] },
  { id: 'seoul', city: 'Seoul', country: 'South Korea', lat: 37.5665, lon: 126.978, tz: ['Asia/Seoul'] },
  { id: 'hong-kong', city: 'Hong Kong', country: 'Hong Kong', lat: 22.3193, lon: 114.1694, tz: ['Asia/Hong_Kong'] },
  { id: 'shanghai', city: 'Shanghai', country: 'China', lat: 31.2304, lon: 121.4737, tz: ['Asia/Shanghai', 'Asia/Taipei'] },
  { id: 'sydney', city: 'Sydney', country: 'Australia', lat: -33.8688, lon: 151.2093, tz: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Hobart'] },
  { id: 'perth', city: 'Perth', country: 'Australia', lat: -31.9523, lon: 115.8613, tz: ['Australia/Perth'] },
  { id: 'auckland', city: 'Auckland', country: 'New Zealand', lat: -36.8485, lon: 174.7633, tz: ['Pacific/Auckland'] },
  { id: 'dubai', city: 'Dubai', country: 'UAE', lat: 25.2048, lon: 55.2708, tz: ['Asia/Dubai', 'Asia/Muscat', 'Asia/Riyadh', 'Asia/Qatar', 'Asia/Kuwait', 'Asia/Bahrain'] },
  { id: 'tel-aviv', city: 'Tel Aviv', country: 'Israel', lat: 32.0853, lon: 34.7818, tz: ['Asia/Jerusalem'] },
  { id: 'istanbul', city: 'Istanbul', country: 'Türkiye', lat: 41.0082, lon: 28.9784, tz: ['Europe/Istanbul'] },
  { id: 'london', city: 'London', country: 'United Kingdom', lat: 51.5072, lon: -0.1276, tz: ['Europe/London', 'Europe/Dublin', 'Europe/Lisbon', 'UTC'] },
  { id: 'frankfurt', city: 'Frankfurt', country: 'Germany', lat: 50.1109, lon: 8.6821, tz: ['Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/Prague', 'Europe/Bratislava', 'Europe/Ljubljana'] },
  { id: 'amsterdam', city: 'Amsterdam', country: 'Netherlands', lat: 52.3676, lon: 4.9041, tz: ['Europe/Amsterdam', 'Europe/Brussels'] },
  { id: 'paris', city: 'Paris', country: 'France', lat: 48.8566, lon: 2.3522, tz: ['Europe/Paris', 'Europe/Madrid', 'Europe/Rome', 'Europe/Monaco'] },
  { id: 'stockholm', city: 'Stockholm', country: 'Sweden', lat: 59.3293, lon: 18.0686, tz: ['Europe/Stockholm', 'Europe/Oslo', 'Europe/Copenhagen', 'Europe/Helsinki', 'Europe/Tallinn', 'Europe/Riga', 'Europe/Vilnius'] },
  { id: 'warsaw', city: 'Warsaw', country: 'Poland', lat: 52.2297, lon: 21.0122, tz: ['Europe/Warsaw', 'Europe/Budapest', 'Europe/Bucharest', 'Europe/Sofia', 'Europe/Athens', 'Europe/Belgrade'] },
  { id: 'kyiv', city: 'Kyiv', country: 'Ukraine', lat: 50.4501, lon: 30.5234, tz: ['Europe/Kyiv', 'Europe/Kiev'] },
  { id: 'new-york', city: 'New York', country: 'United States', lat: 40.7128, lon: -74.006, tz: ['America/New_York', 'America/Detroit', 'America/Indiana/Indianapolis'] },
  { id: 'toronto', city: 'Toronto', country: 'Canada', lat: 43.6532, lon: -79.3832, tz: ['America/Toronto'] },
  { id: 'austin', city: 'Austin', country: 'United States', lat: 30.2672, lon: -97.7431, tz: ['America/Chicago', 'America/Winnipeg', 'America/Mexico_City', 'America/Monterrey'] },
  { id: 'denver', city: 'Denver', country: 'United States', lat: 39.7392, lon: -104.9903, tz: ['America/Denver', 'America/Edmonton'] },
  { id: 'san-francisco', city: 'San Francisco', country: 'United States', lat: 37.7749, lon: -122.4194, tz: ['America/Los_Angeles', 'America/Phoenix', 'America/Tijuana'] },
  { id: 'vancouver', city: 'Vancouver', country: 'Canada', lat: 49.2827, lon: -123.1207, tz: ['America/Vancouver'] },
  { id: 'mexico-city', city: 'Mexico City', country: 'Mexico', lat: 19.4326, lon: -99.1332, tz: ['America/Bogota', 'America/Lima', 'America/Guayaquil'] },
  { id: 'sao-paulo', city: 'São Paulo', country: 'Brazil', lat: -23.5505, lon: -46.6333, tz: ['America/Sao_Paulo', 'America/Argentina/Buenos_Aires', 'America/Santiago', 'America/Montevideo'] },
  { id: 'lagos', city: 'Lagos', country: 'Nigeria', lat: 6.5244, lon: 3.3792, tz: ['Africa/Lagos', 'Africa/Accra', 'Africa/Abidjan', 'Africa/Dakar'] },
  { id: 'nairobi', city: 'Nairobi', country: 'Kenya', lat: -1.2921, lon: 36.8219, tz: ['Africa/Nairobi', 'Africa/Kampala', 'Africa/Dar_es_Salaam', 'Africa/Addis_Ababa'] },
  { id: 'cape-town', city: 'Cape Town', country: 'South Africa', lat: -33.9249, lon: 18.4241, tz: ['Africa/Johannesburg', 'Africa/Harare', 'Africa/Maputo'] },
  { id: 'cairo', city: 'Cairo', country: 'Egypt', lat: 30.0444, lon: 31.2357, tz: ['Africa/Cairo'] },
  { id: 'casablanca', city: 'Casablanca', country: 'Morocco', lat: 33.5731, lon: -7.5898, tz: ['Africa/Casablanca', 'Africa/Algiers', 'Africa/Tunis'] },
];

export function publicLocation(location) {
  return { id: location.id, city: location.city, country: location.country, lat: location.lat, lon: location.lon };
}

export function findLocation(id) {
  return LOCATIONS.find((l) => l.id === id) || null;
}

export function guessLocationFromTimezone(timeZone) {
  const tz = String(timeZone || '');
  const exact = LOCATIONS.find((l) => l.tz.includes(tz));
  if (exact) return publicLocation(exact);
  const prefix = tz.split('/')[0];
  const fallback = {
    Europe: 'frankfurt', America: 'new-york', Asia: 'singapore', Africa: 'lagos',
    Australia: 'sydney', Pacific: 'sydney', Indian: 'bengaluru', Atlantic: 'london',
  }[prefix];
  return publicLocation(findLocation(fallback || 'london'));
}
