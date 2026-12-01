import type { Text } from '../i18n/en'

// "Do I need a visa?" answers for a short tourist visit, by passport and destination.
// Checked on 1 December 2026 against the official lists linked below. Rules change, so every
// answer links to the official checker; "check" marks cases that depend on the traveler
// (for example an e-Visa only for holders of a valid US, UK or Schengen visa).
export const CHECKED_ON = '1 December 2026'

export type DestinationId = keyof Text['destinations']
export type Need = 'visa' | 'eta' | 'evisa' | 'free' | 'home' | 'check'

export const DESTINATION_ORDER: DestinationId[] = ['schengen', 'uk', 'us', 'canada', 'japan', 'china', 'india', 'turkiye']

export const OFFICIAL_CHECKERS: Record<DestinationId, { label: string; url: string }> = {
  schengen: { label: 'European Commission: who needs a Schengen visa', url: 'https://home-affairs.ec.europa.eu/policies/schengen/schengen-visas/applying-schengen-visa_en' },
  uk: { label: 'GOV.UK: Check if you need a UK visa', url: 'https://www.gov.uk/check-uk-visa' },
  us: { label: 'US CBP: Visa Waiver Program', url: 'https://www.cbp.gov/travel/international-visitors/visa-waiver-program' },
  canada: { label: 'IRCC: Find out if you need a visa', url: 'https://ircc.canada.ca/visit-visiter/en/visas' },
  japan: { label: 'MOFA Japan: countries that don’t need a visa', url: 'https://www.mofa.go.jp/j_info/visit/visa/short/novisa.html' },
  china: { label: 'National Immigration Administration: visa-free countries', url: 'https://en.nia.gov.cn/n147418/n147463/c183390/content.html' },
  india: { label: 'Indian Visa Online: e-Visa eligible countries', url: 'https://indianvisaonline.gov.in/evisa/tvoa.html' },
  turkiye: { label: 'Türkiye MFA: visa information', url: 'https://www.mfa.gov.tr/visa-information-for-foreigners.en.mfa' },
}

// The electronic permit each destination uses instead of a visa, by name.
export const PERMIT_NAMES: Partial<Record<DestinationId, string>> = {
  uk: 'UK ETA (electronic travel authorisation)', us: 'ESTA', canada: 'eTA (electronic travel authorization)',
  india: 'e-Tourist Visa', turkiye: 'e-Visa',
}

export const STAY_LIMITS: Partial<Record<DestinationId, string>> = {
  schengen: 'up to 90 days in any 180-day period', uk: 'up to 6 months', us: 'up to 90 days', canada: 'up to 6 months',
  japan: 'usually up to 90 days', china: 'up to 30 days', turkiye: 'up to 90 days in any 180-day period',
}

type Row = [schengen: Need, uk: Need, us: Need, canada: Need, japan: Need, china: Need, india: Need, turkiye: Need]

const ROWS: Record<string, { name: string; row: Row }> = {
  AUS: { name: 'Australia', row: ['free', 'eta', 'eta', 'eta', 'free', 'free', 'evisa', 'evisa'] },
  BRA: { name: 'Brazil', row: ['free', 'eta', 'visa', 'check', 'free', 'free', 'evisa', 'free'] },
  CAN: { name: 'Canada', row: ['free', 'eta', 'free', 'home', 'free', 'free', 'evisa', 'free'] },
  CHN: { name: 'China', row: ['visa', 'visa', 'visa', 'visa', 'visa', 'home', 'check', 'evisa'] },
  EGY: { name: 'Egypt', row: ['visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'check'] },
  FRA: { name: 'France', row: ['home', 'eta', 'eta', 'eta', 'free', 'free', 'evisa', 'free'] },
  DEU: { name: 'Germany', row: ['home', 'eta', 'eta', 'eta', 'free', 'free', 'evisa', 'free'] },
  IND: { name: 'India', row: ['visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'home', 'check'] },
  ITA: { name: 'Italy', row: ['home', 'eta', 'eta', 'eta', 'free', 'free', 'evisa', 'free'] },
  JPN: { name: 'Japan', row: ['free', 'eta', 'eta', 'eta', 'home', 'free', 'evisa', 'free'] },
  LBN: { name: 'Lebanon', row: ['visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'free'] },
  MEX: { name: 'Mexico', row: ['free', 'eta', 'visa', 'check', 'free', 'visa', 'evisa', 'check'] },
  MAR: { name: 'Morocco', row: ['visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'evisa', 'free'] },
  NGA: { name: 'Nigeria', row: ['visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'evisa', 'check'] },
  PAK: { name: 'Pakistan', row: ['visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'visa', 'check'] },
  PHL: { name: 'Philippines', row: ['visa', 'visa', 'visa', 'check', 'visa', 'visa', 'evisa', 'check'] },
  QAT: { name: 'Qatar', row: ['visa', 'eta', 'visa', 'check', 'check', 'free', 'evisa', 'free'] },
  RUS: { name: 'Russia', row: ['visa', 'visa', 'visa', 'visa', 'visa', 'free', 'evisa', 'free'] },
  SAU: { name: 'Saudi Arabia', row: ['visa', 'eta', 'visa', 'check', 'check', 'free', 'evisa', 'free'] },
  KOR: { name: 'South Korea', row: ['free', 'eta', 'eta', 'eta', 'free', 'free', 'evisa', 'free'] },
  ESP: { name: 'Spain', row: ['home', 'eta', 'eta', 'eta', 'free', 'free', 'evisa', 'free'] },
  TUR: { name: 'Türkiye', row: ['visa', 'visa', 'visa', 'visa', 'free', 'visa', 'evisa', 'home'] },
  ARE: { name: 'United Arab Emirates', row: ['free', 'eta', 'visa', 'check', 'free', 'free', 'evisa', 'free'] },
  GBR: { name: 'United Kingdom', row: ['free', 'home', 'eta', 'eta', 'free', 'free', 'evisa', 'free'] },
  USA: { name: 'United States', row: ['free', 'eta', 'home', 'eta', 'free', 'visa', 'evisa', 'free'] },
}

export const PASSPORTS = Object.entries(ROWS)
  .map(([code, { name }]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name))

export function visaNeed(passport: string, destination: DestinationId): Need | null {
  const entry = ROWS[passport]
  return entry ? entry.row[DESTINATION_ORDER.indexOf(destination)] : null
}
