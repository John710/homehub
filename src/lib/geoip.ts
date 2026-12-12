/**
 * HomeHub — offline IP → country/ASN lookup for the CrowdSec widget.
 *
 * The GeoLite2 databases are baked into the image by the Dockerfile (pinned mirror
 * commit; GEOLITE_COUNTRY_PATH / GEOLITE_ASN_PATH override the locations). The lookup
 * is best-effort: a missing database or an unparsable address yields empty fields, so
 * the widget simply omits those rows — local alerts alone covered only a handful of
 * the tens of thousands of (mostly CAPI) bans.
 */

import { type CountryResponse, type IspResponse, open, type Reader } from "maxmind";

export interface GeoInfo {
  /** ISO country code ("US"), or "" when unknown. */
  country: string;
  /** Autonomous system number as a string ("396982"), or "". */
  asn: string;
  asName: string;
}

const EMPTY: GeoInfo = { country: "", asn: "", asName: "" };

const COUNTRY_PATH = process.env.GEOLITE_COUNTRY_PATH ?? "/app/geoip/GeoLite2-Country.mmdb";
const ASN_PATH = process.env.GEOLITE_ASN_PATH ?? "/app/geoip/GeoLite2-ASN.mmdb";

let countryReaderPromise: Promise<Reader<CountryResponse> | null> | undefined;
let asnReaderPromise: Promise<Reader<IspResponse> | null> | undefined;

function loadCountry(): Promise<Reader<CountryResponse> | null> {
  countryReaderPromise ??= open<CountryResponse>(COUNTRY_PATH).catch(() => null);
  return countryReaderPromise;
}

function loadAsn(): Promise<Reader<IspResponse> | null> {
  asnReaderPromise ??= open<IspResponse>(ASN_PATH).catch(() => null);
  return asnReaderPromise;
}

/** Country + ASN for one IP address (the network address for a CIDR range). */
export async function lookupGeo(ip: string): Promise<GeoInfo> {
  const address = ip.split("/")[0]?.trim() ?? "";
  if (!address) return EMPTY;
  const [countryReader, asnReader] = await Promise.all([loadCountry(), loadAsn()]);
  let country = "";
  let asn = "";
  let asName = "";
  try {
    const row = countryReader?.get(address);
    country = row?.country?.iso_code ?? row?.registered_country?.iso_code ?? "";
  } catch {
    country = "";
  }
  try {
    const row = asnReader?.get(address);
    asn = row?.autonomous_system_number ? String(row.autonomous_system_number) : "";
    asName = row?.autonomous_system_organization ?? "";
  } catch {
    asn = "";
    asName = "";
  }
  return { country, asn, asName };
}
