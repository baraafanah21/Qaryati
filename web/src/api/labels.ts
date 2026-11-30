import type { Schemas } from './client';

/** Arabic labels for the API's enum values. Keys are typed from schema.d.ts. */

type ClaimType = Schemas['ClaimResponse']['claimType'];
type ClaimStatus = Schemas['ClaimResponse']['status'];

export const SETTLEMENT_STATUS: Record<Schemas['VillageSummary']['settlementStatus'], string> = {
  INHABITED: 'مأهولة',
  DEPOPULATED: 'مهجّرة',
  MERGED: 'مدمجة',
};

export const PUBLICATION_STATUS: Record<Schemas['VillageSummary']['publicationStatus'], string> = {
  DRAFT: 'مسودة',
  PUBLISHED: 'منشورة',
  ARCHIVED: 'مؤرشفة',
};

export const CLAIM_TYPE: Record<ClaimType, string> = {
  VILLAGE_NAME: 'اسم',
  NAME_ORIGIN: 'أصل التسمية',
  AFFILIATION: 'تبعية إدارية',
  LOCATION: 'موقع',
  MEASURE: 'قياس',
  RELATION: 'علاقة بقرية',
  POPULATION: 'سكان',
  HISTORY_OVERVIEW: 'ملخص تاريخي',
  HISTORICAL_EVENT: 'حدث تاريخي',
  LANDMARK: 'معلم',
  CULTURAL_ITEM: 'تراث',
  VILLAGE_PRODUCT: 'منتج',
  FACILITY: 'مرفق',
};

export const CLAIM_STATUS: Record<ClaimStatus, string> = {
  UNVERIFIED: 'غير موثّقة',
  VERIFIED: 'موثّقة',
  DISPUTED: 'متنازع عليها',
  REJECTED: 'مرفوضة',
  WITHDRAWN: 'مسحوبة',
};

/** The chip modifier of a review state (the colour is always paired with its label). */
export const CLAIM_STATUS_TONE: Record<ClaimStatus, 'verified' | 'warn' | 'danger' | 'neutral'> = {
  VERIFIED: 'verified',
  UNVERIFIED: 'warn',
  DISPUTED: 'warn',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
};

export const NAME_TYPE: Record<Schemas['ProfileName']['nameType'], string> = {
  CURRENT: 'اسم حالي',
  HISTORICAL: 'اسم تاريخي',
  ALTERNATIVE_SPELLING: 'تهجئة بديلة',
  TRANSLITERATION: 'نقل حرفي',
};

export const COUNT_TYPE: Record<Schemas['ProfilePopulation']['countType'], string> = {
  CENSUS: 'تعداد',
  ESTIMATE: 'تقدير',
  REGISTERED: 'سجلات',
};

export const MEASURE_KIND: Record<
  Schemas['ProfileMeasure']['kind'],
  { label: string; unit: string }
> = {
  ELEVATION_M: { label: 'الارتفاع', unit: 'م' },
  AREA_DUNUM: { label: 'المساحة', unit: 'دونم' },
};

export const RELATION_TYPE: Record<Schemas['ProfileRelation']['relationType'], string> = {
  ADJACENT: 'مجاورة',
  MERGED_INTO: 'اندمجت في',
  SPLIT_FROM: 'انفصلت عن',
};

export const LOCATION_PRECISION: Record<Schemas['ProfileLocation']['precision'], string> = {
  EXACT: 'دقيقة',
  APPROXIMATE: 'تقريبية',
};

export const UNIT_TYPE: Record<Schemas['AdminUnitResponse']['unitType'], string> = {
  GOVERNORATE: 'محافظة',
  SUB_DISTRICT: 'قضاء',
  LOCAL_AUTHORITY: 'هيئة محلية',
};

export const ERA_OF_UNIT: Record<Schemas['AdminUnitResponse']['era'], string> = {
  CURRENT: 'حالياً',
  BRITISH_MANDATE: 'زمن الانتداب البريطاني',
  OTTOMAN: 'الحقبة العثمانية',
};

export const LANDMARK_TYPE: Record<Schemas['ProfileLandmark']['landmarkType'], string> = {
  MOSQUE: 'مسجد',
  CHURCH: 'كنيسة',
  MAQAM: 'مقام',
  CEMETERY: 'مقبرة',
  SPRING: 'عين ماء',
  WELL: 'بئر',
  SCHOOL: 'مدرسة',
  KHAN: 'خان',
  MILL: 'مطحنة',
  OLIVE_PRESS: 'معصرة زيتون',
  FORTRESS: 'قلعة',
  HOUSE: 'بيت',
  ARCHAEOLOGICAL_SITE: 'موقع أثري',
  VIEWPOINT: 'مطل',
  OTHER: 'أخرى',
};

export const ERA: Record<NonNullable<Schemas['ProfileLandmark']['era']>, string> = {
  ROMAN: 'روماني',
  BYZANTINE: 'بيزنطي',
  EARLY_ISLAMIC: 'إسلامي مبكر',
  CRUSADER: 'صليبي',
  AYYUBID: 'أيوبي',
  MAMLUK: 'مملوكي',
  OTTOMAN: 'عثماني',
  BRITISH_MANDATE: 'الانتداب البريطاني',
  MODERN: 'حديث',
};

export const CULTURAL_CATEGORY: Record<Schemas['ProfileCulturalItem']['category'], string> = {
  FOLK_SONG: 'أغنية شعبية',
  DANCE: 'رقصة',
  DISH: 'أكلة',
  CRAFT: 'حرفة',
  COSTUME: 'لباس',
  EMBROIDERY: 'تطريز',
  AGRICULTURAL_PRACTICE: 'ممارسة زراعية',
  PROVERB: 'مثل شعبي',
  STORY: 'حكاية',
  FESTIVAL: 'موسم أو احتفال',
  CUSTOM: 'عادة',
  OTHER: 'أخرى',
};

export const PRODUCT_CATEGORY: Record<Schemas['ProductResponse']['category'], string> = {
  CROP: 'محصول',
  LIVESTOCK: 'ثروة حيوانية',
  CRAFT: 'حرفة',
  INDUSTRY: 'صناعة',
  SERVICE: 'خدمة',
};

export const SIGNIFICANCE: Record<Schemas['ProfileProduct']['significance'], string> = {
  PRIMARY: 'رئيسي',
  SECONDARY: 'ثانوي',
  HISTORICAL: 'تاريخي',
};

export const FACILITY_TYPE: Record<Schemas['ProfileFacility']['facilityType'], string> = {
  SCHOOL: 'مدرسة',
  CLINIC: 'عيادة',
  HOSPITAL: 'مستشفى',
  LIBRARY: 'مكتبة',
  COMMUNITY_CENTER: 'مركز مجتمعي',
  PARK: 'حديقة',
  SPORTS: 'منشأة رياضية',
  MOSQUE: 'مسجد',
  CHURCH: 'كنيسة',
  MUNICIPALITY: 'بلدية',
  OTHER: 'أخرى',
};

export const DATE_PRECISION: Record<Schemas['ProfileHistoricalEvent']['datePrecision'], string> = {
  DAY: 'يوم',
  MONTH: 'شهر',
  YEAR: 'سنة',
  DECADE: 'عقد',
  CENTURY: 'قرن',
};

export const SOURCE_TYPE: Record<Schemas['SourceResponse']['sourceType'], string> = {
  BOOK: 'كتاب',
  ARTICLE: 'مقالة',
  CENSUS: 'تعداد',
  GOV_DATASET: 'بيانات حكومية',
  ARCHIVE: 'أرشيف',
  ORAL_HISTORY: 'تاريخ شفوي',
  WEBSITE: 'موقع إلكتروني',
  EXTERNAL_API: 'خدمة خارجية',
};

export const ROLE: Record<Schemas['CurrentAccountResponse']['role'], string> = {
  CONTRIBUTOR: 'مساهم',
  EDITOR: 'محرر',
  ADMIN: 'مدير',
};

/** Typed `Object.keys` for the label records above (select options, chips). */
export function keysOf<K extends string>(record: Record<K, unknown>): K[] {
  return Object.keys(record) as K[];
}
