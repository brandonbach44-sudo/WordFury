import { readFileSync } from 'fs';
import { join } from 'path';
import { countryAt, decodeCountryMap, isNearCountry } from '../countryLookup';

const bytes = new Uint8Array(readFileSync(join(__dirname, '../../../../assets/mapgame/country-id-map.bin')));
const map = decodeCountryMap(bytes);

describe('country map decoder', () => {
  it('reads the header', () => {
    expect(map.width).toBe(4096);
    expect(map.height).toBe(2048);
    expect(map.rowStarts).toHaveLength(2048);
  });

  it('finds the six test cities in their countries', () => {
    expect(isNearCountry(map, 51.507, -0.128, 69)).toBe(true); // London, UK
    expect(isNearCountry(map, 40.71427, -74.00597, 4)).toBe(true); // New York, US
    expect(isNearCountry(map, 35.6895, 139.69171, 64)).toBe(true); // Tokyo, Japan
    expect(isNearCountry(map, -33.86785, 151.20732, 7)).toBe(true); // Sydney, Australia
    expect(isNearCountry(map, -33.92584, 18.42322, 21)).toBe(true); // Cape Town, South Africa
    expect(isNearCountry(map, -22.90642, -43.18223, 6)).toBe(true); // Rio, Brazil
  });

  it('reads inland points exactly', () => {
    expect(countryAt(map, 39.0, -98.0)).toBe(4); // Kansas
    expect(countryAt(map, -15.0, -55.0)).toBe(6); // Mato Grosso
    expect(countryAt(map, -25.0, 134.0)).toBe(7); // central Australia
  });

  it('returns 0 for open ocean', () => {
    expect(countryAt(map, 0, -140)).toBe(0); // Pacific
    expect(countryAt(map, -30, -20)).toBe(0); // South Atlantic
  });

  it('handles the date line and poles', () => {
    expect(() => countryAt(map, 90, 180)).not.toThrow();
    expect(() => countryAt(map, -90, -180)).not.toThrow();
    expect(countryAt(map, -89, 0)).toBe(1); // Antarctica
  });
});
