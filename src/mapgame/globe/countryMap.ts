// Loads assets/mapgame/country-id-map.bin from the app bundle and decodes it
// once per session (MAP_GAME_PLAN.md 4.9).
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { CountryMap, decodeCountryMap } from '../utils/countryLookup';
import countries from '../data/countries.json';

let pending: Promise<CountryMap> | null = null;

export function loadCountryMap(): Promise<CountryMap> {
  if (pending) return pending;
  pending = (async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled asset
    const asset = await Asset.fromModule(require('../../../assets/mapgame/country-id-map.bin')).downloadAsync();
    const uri = asset.localUri ?? asset.uri;
    const bytes = await new File(uri).bytes();
    return decodeCountryMap(bytes);
  })().catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}

type CountryRow = { id: number; iso2: string; name: string; continent: string };
const byId = new Map<number, CountryRow>((countries as CountryRow[]).map((c) => [c.id, c]));

export function countryName(id: number): string {
  if (id === 0) return 'Ocean';
  return byId.get(id)?.name ?? `Unknown (${id})`;
}
