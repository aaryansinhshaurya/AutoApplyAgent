import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';
import { normalizeLabel } from './normalize';
import type { Profile, Resolution } from './schema';

const regions = new Intl.DisplayNames('en', { type: 'region' });
const countries = getCountries();

export function phoneDetails(profile: Profile, mobile = false) {
  const { details } = profile;
  const raw = (mobile ? details.mobilePhone || details.phone : details.phone || details.mobilePhone) ?? '';
  const savedCode = mobile || !details.phone && details.mobilePhone
    ? details.mobileCountryCode || details.phoneCountryCode : details.phoneCountryCode || details.mobileCountryCode;
  const explicitCode = savedCode?.match(/^\s*\+?([1-9]\d{0,2})\s*$|\+([1-9]\d{0,2})\b/)?.slice(1).find(Boolean);
  const countryName = normalizeLabel(details.country ?? '');
  const iso = countries.find((code) => code === details.countryCode?.toUpperCase()) ??
    (countryName ? countries.find((code) => normalizeLabel(regions.of(code) ?? '') === countryName) : undefined);
  const countryCode = iso ? getCountryCallingCode(iso) : undefined;
  const defaultCountry: CountryCode | undefined = explicitCode && explicitCode !== countryCode ? undefined : iso;
  const parsed = parsePhoneNumberFromString(raw.replace(/^00(?=\d)/, '+'), {
    defaultCountry, defaultCallingCode: explicitCode, extract: false,
  });
  const code = parsed?.countryCallingCode || explicitCode || countryCode || '';
  const region = parsed?.country ?? (countryCode === code ? iso : undefined);
  const country: NonNullable<Resolution['phoneCountry']> = {
    code: code ? `+${code}` : '',
    iso: region ?? '',
    name: region ? regions.of(region) ?? '' : code ? '' : details.country ?? '',
  };
  return { raw, parsed: parsed?.isPossible() ? parsed : undefined, country };
}
