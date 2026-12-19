import { LatLng, PlaceCategory, PlacePrediction, haversineDistanceMeters } from '@logistics/shared-types';
import { isUnitTestEnv } from './runtime';

export interface CuratedNigeriaPlace extends PlacePrediction {
  lat: number;
  lng: number;
  category?: PlaceCategory;
}

export interface PoiCategoryChipOption {
  id: PlaceCategory;
  label: string;
  query: string;
}

export const CUSTOMER_POI_CATEGORIES: PoiCategoryChipOption[] = [
  { id: 'office', label: 'Offices', query: 'office' },
  { id: 'store', label: 'Stores', query: 'store' },
  { id: 'hospital', label: 'Hospitals', query: 'hospital' },
  { id: 'hotel', label: 'Hotels', query: 'hotel' },
  { id: 'restaurant', label: 'Restaurants', query: 'restaurant' },
  { id: 'pharmacy', label: 'Pharmacies', query: 'pharmacy' },
  { id: 'bank', label: 'Banks', query: 'bank' },
  { id: 'mall', label: 'Malls', query: 'mall' },
];

const QUERY_CATEGORY_MAP: Record<string, PlaceCategory> = {
  office: 'office',
  offices: 'office',
  workspace: 'office',
  coworking: 'office',
  hq: 'office',
  headquarters: 'office',
  store: 'store',
  stores: 'store',
  shop: 'store',
  shops: 'store',
  supermarket: 'store',
  supermarkets: 'store',
  mart: 'store',
  market: 'store',
  grocery: 'store',
  hospital: 'hospital',
  hospitals: 'hospital',
  clinic: 'hospital',
  clinics: 'hospital',
  medical: 'hospital',
  hotel: 'hotel',
  hotels: 'hotel',
  suite: 'hotel',
  suites: 'hotel',
  resort: 'hotel',
  lodging: 'hotel',
  restaurant: 'restaurant',
  restaurants: 'restaurant',
  eatery: 'restaurant',
  cafe: 'restaurant',
  food: 'restaurant',
  bank: 'bank',
  banks: 'bank',
  atm: 'bank',
  pharmacy: 'pharmacy',
  pharmacies: 'pharmacy',
  chemist: 'pharmacy',
  mall: 'mall',
  malls: 'mall',
  fuel: 'fuel',
  petrol: 'fuel',
  school: 'school',
  schools: 'school',
  university: 'school',
  airport: 'airport',
  airports: 'airport',
};

export function inferCustomerPlaceCategory(text: string, rawTypes?: string[]): PlaceCategory {
  const joined = `${(rawTypes || []).join(' ')} ${text}`.toLowerCase();
  if (
    /\b(hospital|clinic|medical|health\s*center|luth|lasuth|reddington|lagoon\s+hospital|evercare|st\.?\s*nicholas|doctor|dentist)\b/.test(
      joined
    )
  ) {
    return 'hospital';
  }
  if (/\b(pharmacy|chemist|medplus|healthplus|drug\s*store|drugstore)\b/.test(joined)) {
    return 'pharmacy';
  }
  if (
    /\b(hotel|suites|resort|marriott|radisson|sheraton|hilton|lodging|guest\s*house|wheatbaker|eko\s+hotel|inn)\b/.test(
      joined
    )
  ) {
    return 'hotel';
  }
  if (/\b(mall|shoprite|palms\s+shopping|novare|shopping_mall|jara\s+shopping)\b/.test(joined)) {
    return 'mall';
  }
  if (
    /\b(bank|gtbank|guaranty\s+trust|zenith|access\s+bank|uba|first\s+bank|stanbic|fidelity|atm)\b/.test(
      joined
    )
  ) {
    return 'bank';
  }
  if (
    /\b(fuel|petrol|filling\s+station|gas_station|totalenergies|mobil|nnpc|ardova|oando|conoil)\b/.test(
      joined
    )
  ) {
    return 'fuel';
  }
  if (
    /\b(restaurant|cafe|eatery|kitchen|chicken|pizza|bistro|bakery|bar|food|fast_food|dining)\b/.test(
      joined
    )
  ) {
    return 'restaurant';
  }
  if (
    /\b(store|supermarket|mart|spar|ebeano|market|shop|slot|boutique|grocery|convenience|retail|department_store)\b/.test(
      joined
    )
  ) {
    return 'store';
  }
  if (/\b(university|college|school|polytechnic|unilag|yabatech|academy)\b/.test(joined)) {
    return 'school';
  }
  if (/\b(airport|terminal|mma2?|aerodrome|flight)\b/.test(joined)) {
    return 'airport';
  }
  if (
    /\b(office|tower|towers|plaza|secretariat|headquarters|hq|corporate|cchub|hub|coworking|civic|heritage\s+place|wings\s+office|company)\b/.test(
      joined
    )
  ) {
    return 'office';
  }
  if (/\b(street|road|avenue|crescent|drive|way|close|lane)\b/.test(joined)) {
    return 'street';
  }
  return 'landmark';
}

function detectCustomerQueryCategory(query: string): PlaceCategory | undefined {
  const words = normalizeSearchText(query).split(' ').filter(Boolean);
  for (const w of words) {
    if (QUERY_CATEGORY_MAP[w]) return QUERY_CATEGORY_MAP[w];
  }
  return undefined;
}

export const CURATED_NIGERIA_PLACES: CuratedNigeriaPlace[] = [
  {
    placeId: 'ng_ta_lagbaja_cantonment',
    mainText: 'TA Lagbaja Military Cantonment (Ikeja Cantonment)',
    secondaryText: 'Mobolaji Bank Anthony Way, Maryland / Ikeja, Lagos',
    description:
      'TA Lagbaja Military Cantonment (Ikeja Military Cantonment), Mobolaji Bank Anthony Way, Maryland, Ikeja, Lagos',
    lat: 6.5785,
    lng: 3.3568,
    category: 'landmark',
  },
  {
    placeId: 'ng_ikeja_gra',
    mainText: 'Ikeja GRA (Isaac John Street)',
    secondaryText: 'Government Reserved Area, Ikeja, Lagos',
    description: 'Ikeja GRA, Isaac John Street, Ikeja, Lagos',
    lat: 6.5831,
    lng: 3.3526,
    category: 'district',
  },
  {
    placeId: 'ng_alausa_secretariat',
    mainText: 'Alausa Secretariat, Ikeja',
    secondaryText: 'Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    description: 'Lagos State Secretariat, Alausa, Ikeja, Lagos',
    lat: 6.6143,
    lng: 3.3581,
    category: 'landmark',
  },
  {
    placeId: 'ng_opebi_ikeja',
    mainText: 'Opebi Road, Ikeja',
    secondaryText: 'Opebi / Allen Roundabout, Ikeja, Lagos',
    description: 'Opebi Road, Ikeja, Lagos',
    lat: 6.5967,
    lng: 3.3578,
    category: 'district',
  },
  {
    placeId: 'ng_mma_t2',
    mainText: 'Terminal 2 Lagos Murtala Muhammed Airport',
    secondaryText: 'Airport Road, Ikeja, Lagos',
    description: 'Terminal 2 Lagos Murtala Muhammed Airport, Airport Road, Ikeja, Lagos',
    lat: 6.5774,
    lng: 3.3212,
    category: 'airport',
  },
  {
    placeId: 'ng_mma_intl',
    mainText: 'International Terminal Lagos Murtala Muhammed Airport',
    secondaryText: '1 Airport Road, Ikeja, Lagos',
    description: 'International Terminal Lagos Murtala Muhammed Airport, 1 Airport Road, Ikeja, Lagos',
    lat: 6.5786,
    lng: 3.3189,
    category: 'airport',
  },
  {
    placeId: 'ng_ikeja_city_mall',
    mainText: 'Shoprite Ikeja City Mall (ICM)',
    secondaryText: 'Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    description: 'Shoprite Ikeja City Mall (ICM), Obafemi Awolowo Way, Alausa, Ikeja, Lagos',
    lat: 6.6198,
    lng: 3.3587,
    category: 'mall',
  },
  {
    placeId: 'ng_ikeja_computer_village',
    mainText: 'Computer Village, Ikeja',
    secondaryText: 'Otigba Street, opposite Slot, Ikeja, Lagos',
    description: 'Computer Village, Otigba Street, Ikeja, Lagos',
    lat: 6.5933,
    lng: 3.3421,
    category: 'landmark',
  },
  {
    placeId: 'ng_ikeja_allen_avenue',
    mainText: 'Allen Avenue, Ikeja',
    secondaryText: 'Opposite Oshopey Plaza, Ikeja, Lagos',
    description: 'Allen Avenue, Ikeja, Lagos',
    lat: 6.6018,
    lng: 3.3515,
    category: 'district',
  },
  {
    placeId: 'ng_maryland_mall',
    mainText: 'Maryland Mall',
    secondaryText: 'Ikorodu Road, Maryland, Lagos',
    description: 'Maryland Mall, Ikorodu Road, Maryland, Lagos',
    lat: 6.5721,
    lng: 3.3683,
    category: 'mall',
  },
  {
    placeId: 'ng_ojota',
    mainText: 'Ojota Bus Interchange',
    secondaryText: 'Ikorodu Road, Ojota, Lagos',
    description: 'Ojota Bus Interchange, Ikorodu Road, Ojota, Lagos',
    lat: 6.5828,
    lng: 3.3857,
    category: 'landmark',
  },
  {
    placeId: 'ng_gbagada',
    mainText: 'Gbagada Phase 2 / Express',
    secondaryText: 'Apapa-Oworonshoki Expressway, Gbagada, Lagos',
    description: 'Gbagada Phase 2, Apapa-Oworonshoki Expressway, Gbagada, Lagos',
    lat: 6.5542,
    lng: 3.3879,
    category: 'district',
  },
  {
    placeId: 'ng_yaba_tech',
    mainText: 'Yaba College of Technology (Yabatech)',
    secondaryText: 'Herbert Macaulay Way, Yaba, Lagos',
    description: 'Yaba College of Technology (Yabatech), Herbert Macaulay Way, Yaba, Lagos',
    lat: 6.5186,
    lng: 3.3712,
    category: 'landmark',
  },
  {
    placeId: 'ng_yaba_sabo',
    mainText: 'Sabo Commercial Avenue, Yaba',
    secondaryText: 'Opposite Ozone Cinemas, Sabo, Yaba, Lagos',
    description: '12 Commercial Avenue, Sabo, Yaba, Lagos',
    lat: 6.5112,
    lng: 3.3765,
    category: 'district',
  },
  {
    placeId: 'ng_unilag',
    mainText: 'University of Lagos (UNILAG)',
    secondaryText: 'Akoka, Yaba, Lagos',
    description: 'University of Lagos (UNILAG), Akoka, Yaba, Lagos',
    lat: 6.5173,
    lng: 3.3987,
    category: 'landmark',
  },
  {
    placeId: 'ng_surulere_stadium',
    mainText: 'National Stadium, Surulere',
    secondaryText: 'Western Avenue, beside Teslim Balogun, Surulere, Lagos',
    description: 'National Stadium, Western Avenue, Surulere, Lagos',
    lat: 6.4969,
    lng: 3.3615,
    category: 'landmark',
  },
  {
    placeId: 'ng_surulere_ojuelegba',
    mainText: 'Ojuelegba Underbridge',
    secondaryText: 'Funsho Williams Avenue, Surulere, Lagos',
    description: 'Ojuelegba Underbridge, Surulere, Lagos',
    lat: 6.5142,
    lng: 3.3638,
    category: 'landmark',
  },
  {
    placeId: 'ng_vi_adetokunbo',
    mainText: 'Adetokunbo Ademola Street, VI',
    secondaryText: 'Opposite Eko Hotel Roundabout, Victoria Island, Lagos',
    description: 'Adetokunbo Ademola Street, Victoria Island, Lagos',
    lat: 6.4281,
    lng: 3.4219,
    category: 'district',
  },
  {
    placeId: 'ng_vi_adeola_odeku',
    mainText: 'Adeola Odeku Street, Victoria Island',
    secondaryText: 'Beside Zenith Bank Head Office, Victoria Island, Lagos',
    description: 'Plot 4 Adeola Odeku Street, Victoria Island, Lagos',
    lat: 6.4294,
    lng: 3.4167,
    category: 'district',
  },
  {
    placeId: 'ng_ikoyi_falomo',
    mainText: 'Falomo Bridge / Bourdillon, Ikoyi',
    secondaryText: 'Alfred Rewane Road, Ikoyi, Lagos',
    description: 'Falomo Bridge / Bourdillon Road, Ikoyi, Lagos',
    lat: 6.4472,
    lng: 3.4296,
    category: 'district',
  },
  {
    placeId: 'ng_lekki_admiralty',
    mainText: 'Admiralty Way, Lekki Phase 1',
    secondaryText: 'Near Domino Pizza & Filmhouse, Lekki Phase 1, Lagos',
    description: 'Admiralty Way, Lekki Phase 1, Eti-Osa, Lagos',
    lat: 6.4474,
    lng: 3.4723,
    category: 'district',
  },
  {
    placeId: 'ng_lekki_toll_gate',
    mainText: 'Lekki Toll Gate (Admiralty Circle)',
    secondaryText: 'Lekki-Epe Expressway, Lekki, Lagos',
    description: 'Lekki Toll Gate, Lekki-Epe Expressway, Lekki, Lagos',
    lat: 6.4385,
    lng: 3.4411,
    category: 'landmark',
  },
  {
    placeId: 'ng_chevron_drive',
    mainText: 'Chevron Drive, Lekki',
    secondaryText: 'Lekki-Epe Expressway, Lekki Peninsula, Lagos',
    description: 'Chevron Drive, Lekki-Epe Expressway, Lekki, Lagos',
    lat: 6.4412,
    lng: 3.5326,
    category: 'district',
  },
  {
    placeId: 'ng_ajah_roundabout',
    mainText: 'Ajah Underbridge / Abraham Adesanya',
    secondaryText: 'Lekki-Epe Expressway, Ajah, Lagos',
    description: 'Ajah Underbridge, Lekki-Epe Expressway, Ajah, Lagos',
    lat: 6.4698,
    lng: 3.5852,
    category: 'district',
  },
  {
    placeId: 'ng_marina_cms',
    mainText: 'Marina CMS Terminal',
    secondaryText: 'Opposite CMS Ferry Terminal, Lagos Island, Lagos',
    description: 'Marina CMS, Lagos Island, Lagos',
    lat: 6.4531,
    lng: 3.3958,
    category: 'landmark',
  },
  {
    placeId: 'ng_apapa_wharf',
    mainText: 'Apapa Wharf / Tin Can Port',
    secondaryText: 'Creek Road, Apapa, Lagos',
    description: 'Apapa Wharf, Creek Road, Apapa, Lagos',
    lat: 6.4477,
    lng: 3.3642,
    category: 'landmark',
  },
  {
    placeId: 'ng_festac_town',
    mainText: 'Festac Town / 23 Road',
    secondaryText: 'Amuwo-Odofin, Lagos',
    description: 'Festac Town, Amuwo-Odofin, Lagos',
    lat: 6.4664,
    lng: 3.2835,
    category: 'district',
  },
  {
    placeId: 'ng_ojodu_berger',
    mainText: 'Ojodu Berger Bus Stop',
    secondaryText: 'Lagos-Ibadan Expressway, Ikeja North, Lagos',
    description: 'Ojodu Berger Bus Stop, Lagos-Ibadan Expressway, Lagos',
    lat: 6.6458,
    lng: 3.3746,
    category: 'landmark',
  },
  {
    placeId: 'ng_abuja_wuse2',
    mainText: 'Adetokunbo Ademola Crescent, Wuse II',
    secondaryText: 'Wuse II, Abuja FCT',
    description: 'Adetokunbo Ademola Crescent, Wuse II, Abuja, Nigeria',
    lat: 9.0765,
    lng: 7.4792,
    category: 'district',
  },
  // Hospitals
  {
    placeId: 'ng_hospital_luth',
    mainText: 'LUTH (Lagos University Teaching Hospital)',
    secondaryText: 'Idi-Araba, Surulere, Lagos',
    description: 'Lagos University Teaching Hospital (LUTH), Idi-Araba, Surulere, Lagos',
    lat: 6.5177,
    lng: 3.3539,
    category: 'hospital',
  },
  {
    placeId: 'ng_hospital_lasuth',
    mainText: 'LASUTH (Ikeja Teaching Hospital)',
    secondaryText: 'Oba Akinjobi Way, Ikeja GRA, Lagos',
    description: 'Lagos State University Teaching Hospital (LASUTH), Ikeja, Lagos',
    lat: 6.5897,
    lng: 3.3446,
    category: 'hospital',
  },
  {
    placeId: 'ng_hospital_reddington_vi',
    mainText: 'Reddington Hospital, VI',
    secondaryText: '12 Idowu Martins Street, Victoria Island, Lagos',
    description: 'Reddington Hospital, 12 Idowu Martins Street, Victoria Island, Lagos',
    lat: 6.4292,
    lng: 3.4163,
    category: 'hospital',
  },
  {
    placeId: 'ng_hospital_lagoon_ikoyi',
    mainText: 'Lagoon Hospital, Ikoyi',
    secondaryText: '17B Bourdillon Road, Ikoyi, Lagos',
    description: 'Lagoon Hospital, 17B Bourdillon Road, Ikoyi, Lagos',
    lat: 6.4479,
    lng: 3.4384,
    category: 'hospital',
  },
  {
    placeId: 'ng_hospital_evercare_lekki',
    mainText: 'Evercare Hospital, Lekki',
    secondaryText: 'Admiralty Way, Lekki Phase 1, Lagos',
    description: 'Evercare Hospital Lekki, Admiralty Way, Lekki Phase 1, Lagos',
    lat: 6.4449,
    lng: 3.4799,
    category: 'hospital',
  },
  {
    placeId: 'ng_hospital_st_nicholas',
    mainText: 'St. Nicholas Hospital',
    secondaryText: '57 Campbell Street, Lagos Island, Lagos',
    description: 'St. Nicholas Hospital, 57 Campbell Street, Lagos Island, Lagos',
    lat: 6.4534,
    lng: 3.3941,
    category: 'hospital',
  },
  // Hotels
  {
    placeId: 'ng_hotel_eko_vi',
    mainText: 'Eko Hotel & Suites',
    secondaryText: 'Plot 1415 Adetokunbo Ademola Street, VI, Lagos',
    description: 'Eko Hotel & Suites, Victoria Island, Lagos',
    lat: 6.4269,
    lng: 3.4312,
    category: 'hotel',
  },
  {
    placeId: 'ng_hotel_marriott_ikeja',
    mainText: 'Lagos Marriott Hotel Ikeja',
    secondaryText: '122 Joel Ogunnaike Street, Ikeja GRA, Lagos',
    description: 'Lagos Marriott Hotel Ikeja, Ikeja GRA, Lagos',
    lat: 6.5825,
    lng: 3.3474,
    category: 'hotel',
  },
  {
    placeId: 'ng_hotel_radisson_ikeja',
    mainText: 'Radisson Blu Hotel, Ikeja GRA',
    secondaryText: '38-40 Isaac John Street, Ikeja GRA, Lagos',
    description: 'Radisson Blu Hotel, Isaac John Street, Ikeja GRA, Lagos',
    lat: 6.5858,
    lng: 3.3561,
    category: 'hotel',
  },
  {
    placeId: 'ng_hotel_sheraton_ikeja',
    mainText: 'Sheraton Lagos Hotel',
    secondaryText: '30 Mobolaji Bank Anthony Way, Ikeja, Lagos',
    description: 'Sheraton Lagos Hotel, Mobolaji Bank Anthony Way, Ikeja, Lagos',
    lat: 6.5781,
    lng: 3.3596,
    category: 'hotel',
  },
  {
    placeId: 'ng_hotel_wheatbaker_ikoyi',
    mainText: 'The Wheatbaker Hotel',
    secondaryText: '4 Onitolo Road, Ikoyi, Lagos',
    description: 'The Wheatbaker Hotel, Onitolo Road, Ikoyi, Lagos',
    lat: 6.4533,
    lng: 3.4371,
    category: 'hotel',
  },
  // Offices & Corporate Towers
  {
    placeId: 'ng_office_civic_towers',
    mainText: 'Civic Towers Office Complex',
    secondaryText: 'Ozumba Mbadiwe Avenue, Victoria Island, Lagos',
    description: 'Civic Towers, Ozumba Mbadiwe Avenue, Victoria Island, Lagos',
    lat: 6.4345,
    lng: 3.4191,
    category: 'office',
  },
  {
    placeId: 'ng_office_heritage_place',
    mainText: 'Heritage Place Office Tower',
    secondaryText: '21 Lugard Avenue, Ikoyi, Lagos',
    description: 'Heritage Place, Lugard Avenue, Ikoyi, Lagos',
    lat: 6.4494,
    lng: 3.4352,
    category: 'office',
  },
  {
    placeId: 'ng_office_wings_vi',
    mainText: 'Wings Office Complex',
    secondaryText: '17A Ozumba Mbadiwe Avenue, Victoria Island, Lagos',
    description: 'Wings Office Complex, Victoria Island, Lagos',
    lat: 6.4337,
    lng: 3.4168,
    category: 'office',
  },
  {
    placeId: 'ng_office_mtn_ikoyi',
    mainText: 'MTN Nigeria Plaza, Ikoyi',
    secondaryText: 'Golden Plaza, Falomo, Ikoyi, Lagos',
    description: 'MTN Nigeria Plaza, Falomo, Ikoyi, Lagos',
    lat: 6.4472,
    lng: 3.4292,
    category: 'office',
  },
  {
    placeId: 'ng_office_cchub_yaba',
    mainText: 'Co-Creation Hub (CcHUB)',
    secondaryText: '294 Herbert Macaulay Way, Yaba, Lagos',
    description: 'Co-Creation Hub (CcHUB), Herbert Macaulay Way, Yaba, Lagos',
    lat: 6.5095,
    lng: 3.3792,
    category: 'office',
  },
  // Stores & Supermarkets
  {
    placeId: 'ng_store_spar_vi',
    mainText: 'SPAR Supermarket, VI',
    secondaryText: 'Adeola Odeku Street, Victoria Island, Lagos',
    description: 'SPAR Supermarket, Adeola Odeku Street, Victoria Island, Lagos',
    lat: 6.4288,
    lng: 3.4126,
    category: 'store',
  },
  {
    placeId: 'ng_store_ebeano_lekki',
    mainText: 'Prince Ebeano Supermarket',
    secondaryText: 'Admiralty Way, Lekki Phase 1, Lagos',
    description: 'Prince Ebeano Supermarket, Admiralty Way, Lekki Phase 1, Lagos',
    lat: 6.4479,
    lng: 3.4706,
    category: 'store',
  },
  {
    placeId: 'ng_store_slot_ikeja',
    mainText: 'SLOT Systems Store, Ikeja',
    secondaryText: '2B Medical Road, Computer Village, Ikeja, Lagos',
    description: 'SLOT Systems Store, Medical Road, Computer Village, Ikeja, Lagos',
    lat: 6.5944,
    lng: 3.3408,
    category: 'store',
  },
  {
    placeId: 'ng_mall_the_palms_lekki',
    mainText: 'The Palms Shopping Mall',
    secondaryText: '1 Bisway Street, Maroko, Lekki, Lagos',
    description: 'The Palms Shopping Mall, Lekki, Lagos',
    lat: 6.4357,
    lng: 3.4508,
    category: 'mall',
  },
  {
    placeId: 'ng_mall_jara_ikeja',
    mainText: 'Jara Shopping Mall',
    secondaryText: 'Simbiat Abiola Way, Ikeja, Lagos',
    description: 'Jara Shopping Mall, Simbiat Abiola Way, Ikeja, Lagos',
    lat: 6.5889,
    lng: 3.3471,
    category: 'mall',
  },
  // Banks, Pharmacies & Restaurants
  {
    placeId: 'ng_bank_zenith_hq',
    mainText: 'Zenith Bank Head Office',
    secondaryText: '84 Ajose Adeogun Street, Victoria Island, Lagos',
    description: 'Zenith Bank Head Office, Victoria Island, Lagos',
    lat: 6.4272,
    lng: 3.4281,
    category: 'bank',
  },
  {
    placeId: 'ng_bank_gtbank_hq',
    mainText: 'GTBank Head Office',
    secondaryText: '635 Akin Adesola Street, Victoria Island, Lagos',
    description: 'GTBank Head Office, Victoria Island, Lagos',
    lat: 6.4264,
    lng: 3.4176,
    category: 'bank',
  },
  {
    placeId: 'ng_pharm_healthplus_ikeja',
    mainText: 'HealthPlus Pharmacy, Ikeja GRA',
    secondaryText: 'Isaac John Street, Ikeja GRA, Lagos',
    description: 'HealthPlus Pharmacy, Isaac John Street, Ikeja GRA, Lagos',
    lat: 6.5844,
    lng: 3.3548,
    category: 'pharmacy',
  },
  {
    placeId: 'ng_pharm_medplus_vi',
    mainText: 'Medplus Pharmacy, VI',
    secondaryText: 'Adeola Odeku Street, Victoria Island, Lagos',
    description: 'Medplus Pharmacy, Adeola Odeku Street, Victoria Island, Lagos',
    lat: 6.4289,
    lng: 3.4184,
    category: 'pharmacy',
  },
  {
    placeId: 'ng_rest_mega_chicken_ikeja',
    mainText: 'Mega Chicken Restaurant',
    secondaryText: 'First Gate, Agidingbi, Ikeja, Lagos',
    description: 'Mega Chicken Restaurant, Agidingbi, Ikeja, Lagos',
    lat: 6.6209,
    lng: 3.3502,
    category: 'restaurant',
  },
  {
    placeId: 'ng_rest_chicken_republic_allen',
    mainText: 'Chicken Republic, Allen Avenue',
    secondaryText: 'Allen Avenue, Ikeja, Lagos',
    description: 'Chicken Republic, Allen Avenue, Ikeja, Lagos',
    lat: 6.6012,
    lng: 3.3519,
    category: 'restaurant',
  },
];

let backendAutocompleteFailedAt = 0;
const BACKEND_AUTOCOMPLETE_COOLDOWN_MS = 30_000;

interface NominatimAddress {
  road?: string;
  suburb?: string;
  neighbourhood?: string;
  city?: string;
  town?: string;
  state?: string;
  country?: string;
}

interface NominatimItem {
  place_id: number | string;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  category?: string;
  class?: string;
  type?: string;
  address?: NominatimAddress;
}

function normalizeSearchText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function extractHousePrefix(rawQuery: string): string | null {
  const match = rawQuery
    .trim()
    .match(/^((?:no\.?|number|plot|blk|block|house|flat|suite)\s*[a-z0-9/-]+)(?:[,\s]+|$)/i);
  return match ? match[1]!.replace(/\s+/g, ' ').trim() : null;
}

export function buildCustomerQueryVariants(rawQuery: string): string[] {
  const trimmed = rawQuery.replace(/\s+/g, ' ').trim();
  if (!trimmed) return [];
  const variants: string[] = [];
  const pushUnique = (v: string) => {
    const clean = v.replace(/\s+/g, ' ').replace(/^,+|,+$/g, '').trim();
    if (clean.length >= 2 && !variants.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      variants.push(clean);
    }
  };
  pushUnique(trimmed);
  const stripped = trimmed
    .replace(/^(?:no\.?|number|plot|blk|block|house|flat|suite)\s*[a-z0-9/-]+[,\s]+/i, '')
    .trim();
  if (stripped && stripped.toLowerCase() !== trimmed.toLowerCase()) {
    pushUnique(stripped);
  }
  const numStripped = trimmed.replace(/^\d+[a-z]?(?:[,\s]+)+/i, '').trim();
  if (numStripped && numStripped.toLowerCase() !== trimmed.toLowerCase()) {
    pushUnique(numStripped);
  }
  return variants;
}

export function matchCuratedPlaces(query: string): CuratedNigeriaPlace[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  const tokens = normalized.split(' ').filter(Boolean);
  const queryCategory = detectCustomerQueryCategory(normalized);

  return CURATED_NIGERIA_PLACES.filter((place) => {
    const placeCat = place.category || inferCustomerPlaceCategory(`${place.mainText} ${place.description}`);
    const haystack = normalizeSearchText(
      `${place.mainText} ${place.secondaryText} ${place.description} ${placeCat}`
    );
    if (tokens.every((token) => haystack.includes(token))) return true;
    if (queryCategory && placeCat === queryCategory && tokens.length <= 2) return true;
    return false;
  });
}

function mapNominatimToPrediction(item: NominatimItem, housePrefix: string | null = null): PlacePrediction | null {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const parts = item.display_name
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const rawMain = (item.name && item.name.trim()) || parts[0] || item.display_name;
  const mainText =
    housePrefix && !rawMain.toLowerCase().includes(housePrefix.toLowerCase())
      ? `${housePrefix}, ${rawMain}`
      : rawMain;
  const secondaryParts = parts.filter((part, idx) => idx > 0 && part.toLowerCase() !== 'nigeria');
  const secondaryText =
    secondaryParts.slice(0, 3).join(', ') ||
    [item.address?.suburb || item.address?.neighbourhood, item.address?.city || item.address?.town || item.address?.state]
      .filter(Boolean)
      .join(', ') ||
    'Nigeria';

  return {
    placeId: `osm_${item.place_id}`,
    mainText,
    secondaryText,
    description:
      housePrefix && !item.display_name.toLowerCase().includes(housePrefix.toLowerCase())
        ? `${housePrefix}, ${item.display_name}`
        : item.display_name,
    lat,
    lng,
    category: inferCustomerPlaceCategory(rawMain, [item.category || '', item.class || '', item.type || '']),
  };
}

function mergePredictions(primary: PlacePrediction[], secondary: PlacePrediction[]): PlacePrediction[] {
  const seen = new Set<string>();
  const merged: PlacePrediction[] = [];

  for (const item of [...primary, ...secondary]) {
    const key = normalizeSearchText(`${item.mainText} ${item.secondaryText}`);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= 8) break;
  }

  return merged;
}

async function searchGoogleClientServices(
  query: string,
  housePrefix: string | null,
  biasLocation?: LatLng
): Promise<PlacePrediction[]> {
  if (typeof window === 'undefined') return [];
  const g = (window as any).google;
  if (!g?.maps) return [];

  const collected: PlacePrediction[] = [];
  const centerBias =
    biasLocation && isWithinNigeriaBounds(biasLocation)
      ? biasLocation
      : DEFAULT_LAGOS_COORDS;

  try {
    // 1. PlacesService.textSearch: best for offices, stores, hospitals, hotels, restaurants, banks, pharmacies
    if (g.maps.places?.PlacesService) {
      const dummyEl = typeof document !== 'undefined' ? document.createElement('div') : null;
      if (dummyEl) {
        const placesService = new g.maps.places.PlacesService(dummyEl);
        const textResults: any[] = await new Promise((resolve) => {
          const req: Record<string, any> = {
            query: `${query} Nigeria`,
            region: 'ng',
          };
          if (typeof g.maps.LatLng === 'function') {
            req.location = new g.maps.LatLng(centerBias.lat, centerBias.lng);
            req.radius = 20000;
          }
          placesService.textSearch(req, (res: any[], status: string) => {
            if (status === 'OK' && Array.isArray(res)) resolve(res);
            else resolve([]);
          });
        });

        for (const r of textResults.slice(0, 6)) {
          const loc = r.geometry?.location;
          const lat = loc ? (typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat)) : undefined;
          const lng = loc ? (typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng)) : undefined;
          if (lat !== undefined && lng !== undefined && !isWithinNigeriaBounds({ lat, lng })) {
            continue;
          }
          const mainText = String(r.name || r.formatted_address?.split(',')[0]?.trim() || query);
          const secondaryText = String(r.formatted_address || 'Nigeria');
          collected.push({
            placeId: r.place_id || `gtxt_${collected.length}`,
            mainText,
            secondaryText,
            description: r.formatted_address ? `${mainText}, ${r.formatted_address}` : mainText,
            ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
            category: inferCustomerPlaceCategory(`${mainText} ${secondaryText}`, r.types),
          });
        }
      }
    }

    // 2. AutocompleteService (all POI types + street addresses)
    if (g.maps.places?.AutocompleteService) {
      const service = new g.maps.places.AutocompleteService();
      const autoReq: Record<string, any> = {
        input: query,
        componentRestrictions: { country: 'ng' },
      };
      if (typeof g.maps.LatLng === 'function') {
        autoReq.location = new g.maps.LatLng(centerBias.lat, centerBias.lng);
        autoReq.radius = 25000;
      }
      const predictions: any[] = await new Promise((resolve) => {
        service.getPlacePredictions(autoReq, (res: any[], status: string) => {
          if (status === 'OK' && Array.isArray(res)) resolve(res);
          else resolve([]);
        });
      });
      if (predictions.length > 0) {
        const geocoder = g.maps.Geocoder ? new g.maps.Geocoder() : null;
        const autoMapped = await Promise.all(
          predictions.slice(0, 5).map(async (p, idx) => {
            let lat: number | undefined;
            let lng: number | undefined;
            if (idx < 5 && geocoder && p.place_id) {
              try {
                const geoRes: any = await geocoder.geocode({ placeId: p.place_id });
                const loc = geoRes?.results?.[0]?.geometry?.location;
                if (loc) {
                  lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
                  lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
                }
              } catch {
                // Non-fatal
              }
            }
            const mainText = p.structured_formatting?.main_text || p.description;
            return {
              placeId: p.place_id || `gp_${idx}`,
              mainText,
              secondaryText: p.structured_formatting?.secondary_text || 'Nigeria',
              description: p.description,
              ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
              category: inferCustomerPlaceCategory(`${mainText} ${p.description}`, p.types),
            };
          })
        );
        collected.push(...autoMapped);
      }
    }

    if (collected.length > 0) {
      return collected;
    }

    if (g.maps.Geocoder) {
      const geocoder = new g.maps.Geocoder();
      const geoRes: any = await geocoder.geocode({
        address: query,
        componentRestrictions: { country: 'NG' },
      });
      const results = Array.isArray(geoRes?.results) ? geoRes.results : [];
      return results.slice(0, 4).map((r: any, idx: number) => {
        const formatted = String(r.formatted_address || query);
        const main = formatted.split(',')[0]?.trim() || formatted;
        const loc = r.geometry?.location;
        const lat = loc ? (typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat)) : undefined;
        const lng = loc ? (typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng)) : undefined;
        return {
          placeId: r.place_id || `gg_${idx}`,
          mainText:
            housePrefix && !main.toLowerCase().includes(housePrefix.toLowerCase())
              ? `${housePrefix}, ${main}`
              : main,
          secondaryText: formatted.split(',').slice(1, 3).join(',').trim() || 'Nigeria',
          description: formatted,
          ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
          category: inferCustomerPlaceCategory(formatted, r.types),
        };
      });
    }
  } catch {
    // Non-fatal Google Maps JS SDK fallback
  }
  return collected;
}

async function queryPhotonPredictions(
  queryVariant: string,
  housePrefix: string | null,
  signal: AbortSignal,
  biasLocation?: LatLng
): Promise<PlacePrediction[]> {
  try {
    const center =
      biasLocation && isWithinNigeriaBounds(biasLocation)
        ? biasLocation
        : { lat: 6.5244, lng: 3.3792 };
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(
        queryVariant
      )}&limit=8&lat=${center.lat}&lon=${center.lng}`,
      { signal, headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: Record<string, any>;
      }>;
    };
    if (!Array.isArray(data?.features)) return [];
    const list: PlacePrediction[] = [];
    for (const feat of data.features) {
      const coords = feat.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      // GeoJSON [lng, lat] -> { lat, lng } (Golden Rule 4)
      const lng = Number(coords[0]);
      const lat = Number(coords[1]);
      const p = feat.properties || {};
      if (p.countrycode && String(p.countrycode).toUpperCase() !== 'NG') continue;
      if (!isWithinNigeriaBounds({ lat, lng })) continue;
      const baseName =
        p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.district || p.city;
      if (!baseName) continue;
      const mainText =
        housePrefix && !String(baseName).toLowerCase().includes(housePrefix.toLowerCase())
          ? `${housePrefix}, ${baseName}`
          : String(baseName);
      const secondaryText = [p.district, p.city, p.state].filter(Boolean).join(', ') || 'Nigeria';
      list.push({
        placeId: `photon_${p.osm_id ?? list.length}`,
        mainText,
        secondaryText,
        description: `${mainText}, ${secondaryText}`,
        lat,
        lng,
        category: inferCustomerPlaceCategory(String(baseName), [p.osm_key || '', p.osm_value || '']),
      });
    }
    return list;
  } catch {
    return [];
  }
}

export interface SearchCustomerLocationsOptions {
  biasLocation?: LatLng;
  category?: PlaceCategory;
}

export async function searchCustomerLocations(
  query: string,
  externalSignal?: AbortSignal,
  options?: SearchCustomerLocationsOptions
): Promise<PlacePrediction[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const localMatches = matchCuratedPlaces(trimmed);

  const hasFetch = typeof globalThis.fetch === 'function';
  const fetchIsMocked =
    hasFetch && typeof (globalThis.fetch as unknown as { mock?: unknown }).mock !== 'undefined';

  // In unit test environments without a mocked fetch, return local curated matches immediately
  // so offline Vitest specs never stall trying to hit Nominatim over the network.
  if (!hasFetch || (isUnitTestEnv() && !fetchIsMocked)) {
    return localMatches.slice(0, 8);
  }

  const remotePredictions: PlacePrediction[] = [];
  const housePrefix = extractHousePrefix(trimmed);
  const queryVariants = buildCustomerQueryVariants(trimmed);
  const primarySearchQuery = queryVariants.length > 1 ? queryVariants[1]! : queryVariants[0] || trimmed;
  const bias =
    options?.biasLocation && isWithinNigeriaBounds(options.biasLocation)
      ? options.biasLocation
      : undefined;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    // 1. Google Places TextSearch+Autocomplete + Backend + Nominatim (viewbox) + Photon in parallel
    const backendCanTry = Date.now() - backendAutocompleteFailedAt > BACKEND_AUTOCOMPLETE_COOLDOWN_MS;
    const viewboxParam = bias
      ? `&viewbox=${(bias.lng - 0.35).toFixed(4)},${(bias.lat + 0.35).toFixed(4)},${(
          bias.lng + 0.35
        ).toFixed(4)},${(bias.lat - 0.35).toFixed(4)}&bounded=0`
      : '';
    const osmUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&addressdetails=1&extratags=1&limit=8&q=${encodeURIComponent(
      primarySearchQuery
    )}${viewboxParam}`;
    const backendParams = new URLSearchParams({ q: trimmed });
    if (bias) {
      backendParams.set('lat', String(bias.lat));
      backendParams.set('lng', String(bias.lng));
    }
    if (options?.category) {
      backendParams.set('category', options.category);
    }

    const [googleJsHits, backendHits, osmHits, photonHits] = await Promise.all([
      searchGoogleClientServices(trimmed, housePrefix, bias),
      backendCanTry
        ? fetch(`/api/v1/maps/autocomplete?${backendParams.toString()}`, {
            signal: controller.signal,
          })
            .then(async (r) => {
              if (!r.ok) {
                backendAutocompleteFailedAt = Date.now();
                return [] as PlacePrediction[];
              }
              const data = await r.json();
              return Array.isArray(data)
                ? (data.filter((item) => item && typeof item.mainText === 'string') as PlacePrediction[])
                : ([] as PlacePrediction[]);
            })
            .catch(() => {
              backendAutocompleteFailedAt = Date.now();
              return [] as PlacePrediction[];
            })
        : Promise.resolve([] as PlacePrediction[]),
      fetch(osmUrl, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
        .then(async (r) => {
          if (!r.ok) return [] as PlacePrediction[];
          const osmData: NominatimItem[] = await r.json();
          return Array.isArray(osmData)
            ? osmData
                .map((item) => mapNominatimToPrediction(item, housePrefix))
                .filter((p): p is PlacePrediction => Boolean(p))
            : [];
        })
        .catch(() => [] as PlacePrediction[]),
      queryPhotonPredictions(primarySearchQuery, housePrefix, controller.signal, bias),
    ]);

    remotePredictions.push(...googleJsHits, ...backendHits, ...osmHits, ...photonHits);

    // Fallback to raw / shorter comma variants if nothing resolved yet
    if (remotePredictions.length === 0 && !controller.signal.aborted && primarySearchQuery !== trimmed) {
      const [rawOsm, rawPhoton] = await Promise.all([
        fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&addressdetails=1&limit=5&q=${encodeURIComponent(
            trimmed
          )}${viewboxParam}`,
          { signal: controller.signal, headers: { Accept: 'application/json' } }
        )
          .then(async (r) => (r.ok ? ((await r.json()) as NominatimItem[]) : []))
          .then((items) =>
            items
              .map((item) => mapNominatimToPrediction(item, housePrefix))
              .filter((p): p is PlacePrediction => Boolean(p))
          )
          .catch(() => [] as PlacePrediction[]),
        queryPhotonPredictions(trimmed, housePrefix, controller.signal, bias),
      ]);
      remotePredictions.push(...rawOsm, ...rawPhoton);
    }
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  return mergePredictions(remotePredictions, localMatches);
}

export interface ResolvedPinAddress {
  address: string;
  landmark: string;
  location: LatLng;
}

export const SAVED_PICKUP_STORAGE_KEY = 'bayniks_customer_pickup_pin';
export const RECENT_SEARCHES_STORAGE_KEY = 'bayniks_customer_recent_searches';
export const MAX_RECENT_SEARCHES = 6;

export interface RecentSearchItem {
  id: string;
  mainText: string;
  secondaryText: string;
  location?: LatLng;
  timestamp: number;
}

export function loadSavedPickupPin(): ResolvedPinAddress | null {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVED_PICKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResolvedPinAddress>;
    if (
      parsed &&
      typeof parsed.address === 'string' &&
      parsed.address.trim() &&
      parsed.location &&
      isWithinNigeriaBounds(parsed.location)
    ) {
      return {
        address: parsed.address,
        landmark: typeof parsed.landmark === 'string' ? parsed.landmark : parsed.address,
        location: {
          lat: Number(parsed.location.lat),
          lng: Number(parsed.location.lng),
        },
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function saveCustomerPickupPin(pin: ResolvedPinAddress): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  if (!isWithinNigeriaBounds(pin.location)) return;
  try {
    window.localStorage.setItem(SAVED_PICKUP_STORAGE_KEY, JSON.stringify(pin));
  } catch {
    // Ignore quota errors
  }
}

export function loadRecentSearches(): RecentSearchItem[] {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentSearchItem =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.mainText === 'string' &&
          item.mainText.trim().length > 0
      )
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function saveRecentSearch(
  entry: Omit<RecentSearchItem, 'id' | 'timestamp'>
): RecentSearchItem[] {
  const mainText = entry.mainText.trim();
  if (!mainText) return loadRecentSearches();
  const secondaryText = (entry.secondaryText || '').trim();
  const dedupeKey = normalizeSearchText(`${mainText} ${secondaryText}`);

  const existing = loadRecentSearches().filter(
    (item) => normalizeSearchText(`${item.mainText} ${item.secondaryText}`) !== dedupeKey
  );

  const nextItem: RecentSearchItem = {
    id: `recent_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    mainText,
    secondaryText,
    location: entry.location,
    timestamp: Date.now(),
  };

  const updated = [nextItem, ...existing].slice(0, MAX_RECENT_SEARCHES);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore quota errors
    }
  }
  return updated;
}

export function removeRecentSearch(id: string): RecentSearchItem[] {
  const updated = loadRecentSearches().filter((item) => item.id !== id);
  if (typeof window !== 'undefined' && typeof window.localStorage === 'undefined') {
    return updated;
  }
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }
  }
  return updated;
}

export function clearRecentSearches(): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export const DEFAULT_LAGOS_COORDS: LatLng = { lat: 6.5933, lng: 3.3421 };

/**
 * Checks whether coordinates lie within Nigeria service corridor bounds
 * (~4.0°N to 14.2°N, 2.5°E to 14.8°E). Prevents desktop IP/VPN geolocation
 * (e.g. ISP exit nodes resolving in Cape Town or Europe) from moving pickup pins out of Nigeria.
 */
export function isWithinNigeriaBounds(coords: LatLng): boolean {
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= 4.0 &&
    coords.lat <= 14.2 &&
    coords.lng >= 2.5 &&
    coords.lng <= 14.8
  );
}

export function sanitizeNigeriaCoordinates(
  coords: LatLng,
  fallback: LatLng = DEFAULT_LAGOS_COORDS
): { coords: LatLng; wasOutsideNigeria: boolean } {
  if (isWithinNigeriaBounds(coords)) {
    return { coords, wasOutsideNigeria: false };
  }
  return { coords: fallback, wasOutsideNigeria: true };
}

export function findNearestCuratedPlace(
  coords: LatLng,
  maxDistanceMeters = 450
): CuratedNigeriaPlace | null {
  let closest: CuratedNigeriaPlace | null = null;
  let closestDistance = Infinity;
  for (const place of CURATED_NIGERIA_PLACES) {
    const dist = haversineDistanceMeters(coords, { lat: place.lat, lng: place.lng });
    if (dist <= maxDistanceMeters && dist < closestDistance) {
      closest = place;
      closestDistance = dist;
    }
  }
  return closest;
}

export function buildFallbackPinAddress(coords: LatLng): ResolvedPinAddress {
  const nearest = findNearestCuratedPlace(coords, 450);
  if (nearest) {
    return {
      address: nearest.mainText,
      landmark: nearest.secondaryText,
      location: coords,
    };
  }
  const latLabel = `${Math.abs(coords.lat).toFixed(5)}° ${coords.lat >= 0 ? 'N' : 'S'}`;
  const lngLabel = `${Math.abs(coords.lng).toFixed(5)}° ${coords.lng >= 0 ? 'E' : 'W'}`;
  return {
    address: `Pinned Location (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`,
    landmark: `Exact GPS Pin (${latLabel}, ${lngLabel})`,
    location: coords,
  };
}

export async function reverseGeocodeCoordinates(
  coords: LatLng,
  externalSignal?: AbortSignal
): Promise<ResolvedPinAddress> {
  const hasFetch = typeof globalThis.fetch === 'function';
  const fetchIsMocked =
    hasFetch && typeof (globalThis.fetch as unknown as { mock?: unknown }).mock !== 'undefined';

  if (!hasFetch || (isUnitTestEnv() && !fetchIsMocked)) {
    return buildFallbackPinAddress(coords);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${coords.lat}&lon=${coords.lng}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.display_name === 'string' && data.display_name.trim()) {
        const parts = data.display_name
          .split(',')
          .map((p: string) => p.trim())
          .filter(Boolean);
        const road =
          [data.address?.house_number, data.address?.road].filter(Boolean).join(' ').trim() ||
          data.name ||
          parts[0] ||
          data.display_name;
        const areaParts = parts
          .slice(1)
          .filter((p: string) => p.toLowerCase() !== 'nigeria')
          .slice(0, 3);
        const landmark =
          areaParts.join(', ') ||
          [
            data.address?.suburb || data.address?.neighbourhood,
            data.address?.city || data.address?.town || data.address?.state,
          ]
            .filter(Boolean)
            .join(', ') ||
          `GPS Pin (${coords.lat.toFixed(4)}° N, ${coords.lng.toFixed(4)}° E)`;

        return {
          address: road,
          landmark,
          location: coords,
        };
      }
    }
  } catch {
    // Offline or aborted — fall through cleanly
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  return buildFallbackPinAddress(coords);
}

