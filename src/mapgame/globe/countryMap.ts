// Loads assets/mapgame/country-id-map.bin from the app bundle and decodes it
// once per session (MAP_GAME_PLAN.md 4.9).
import { Asset } from 'expo-asset';
import { EncodingType, readAsStringAsync } from 'expo-file-system/legacy';
import { CountryMap, decodeCountryMap } from '../utils/countryLookup';
import countries from '../data/countries.json';

let pending: Promise<CountryMap> | null = null;

export function loadCountryMap(): Promise<CountryMap> {
  if (pending) return pending;
  pending = (async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled asset
    const asset = await Asset.fromModule(require('../../../assets/mapgame/country-id-map.bin')).downloadAsync();
    const uri = asset.localUri ?? asset.uri;
    // The legacy API, because the new File API is not allowed to read inside
    // the app bundle, where a release build keeps its assets.
    const base64 = await readAsStringAsync(uri, { encoding: EncodingType.Base64 });
    return decodeCountryMap(base64ToBytes(base64));
  })().catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}

function base64ToBytes(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

type CountryRow = { id: number; iso2: string; name: string; continent: string };
const byId = new Map<number, CountryRow>((countries as CountryRow[]).map((c) => [c.id, c]));

export function countryName(id: number): string {
  if (id === 0) return 'Ocean';
  return byId.get(id)?.name ?? `Unknown (${id})`;
}
