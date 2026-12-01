import type { CensusRow, GuideRow } from './pcbs';
import { selectRegionalLocalities, slugFromPcbsName } from './regional-localities';

const row = (code: string, governorateAr: string, nameAr: string, nameEn: string): GuideRow => ({
  code,
  governorateAr,
  nameAr,
  nameEn,
});
const census = (entries: [string, number][]) =>
  new Map<string, CensusRow>(
    entries.map(([code, total]) => [code, { code, nameEn: code, total, males: total, females: 0 }]),
  );

// Rows as the PCBS guide has them (data/pcbs/localities-2017-class.csv).
const GUIDE: GuideRow[] = [
  row('10600', 'جنين', 'سيريس', 'Siris'),
  row('10605', 'جنين', 'جبع', "Jaba'"),
  row('50755', 'طوباس', 'طمون', 'Tammun'),
  row('150765', 'نابلس', 'سبسطية', 'Sabastiya'),
  row('150920', 'نابلس', 'نابلس', 'Nablus'),
  row('150960', 'نابلس', 'مخيم بلاطة', 'Balata Camp'),
  row('151220', 'نابلس', 'الرجمان والدوا', 'Ar Rajman and Ad Dawa'),
  row('151230', 'نابلس', 'زيتا جماعين', "Zeita Jamma'in"),
  row('201040', 'قلقيلية', 'قلقيلية', 'Qalqiliya'),
  row('201280', 'قلقيلية', 'عزون عتمة', "'Azzun 'Atma"),
  row('401935', 'القدس', 'جبع', "Jaba'"),
];

describe('selectRegionalLocalities', () => {
  const { localities, skipped } = selectRegionalLocalities(
    GUIDE,
    census([
      ['10605', 10413],
      ['50755', 13117],
      ['150765', 3205],
      ['151230', 2740],
      ['201280', 2068],
    ]),
    census([
      ['10605', 8492],
      ['50755', 10795],
      ['151220', 15],
      ['151230', 2000],
    ]),
  );

  it('takes every village of Qalqilya and Nablus, plus Tammun and the Jaba of Jenin', () => {
    expect(localities.map((l) => l.code)).toEqual([
      '150765',
      '151220',
      '151230',
      '201280',
      '50755',
      '10605',
    ]);
    expect(localities.find((l) => l.code === '10605')).toMatchObject({
      governorate: 'jenin',
      governorateAr: 'جنين',
      population2017: 10413,
      population2007: 8492,
    });
  });

  it('never takes the Jaba of the Jerusalem governorate or other Jenin localities', () => {
    expect(localities.some((l) => l.code === '401935' || l.code === '10600')).toBe(false);
  });

  it('skips the governorate cities and the camps, with a reason', () => {
    expect(skipped.map((s) => s.code).sort()).toEqual(['150920', '150960', '201040']);
    expect(skipped.find((s) => s.code === '150960')?.reason).toMatch(/camp/);
  });

  it('leaves a population out when the table has no row, or the 2007 locality was smaller', () => {
    const rajman = localities.find((l) => l.code === '151220');
    expect(rajman).not.toHaveProperty('population2017');
    expect(rajman).not.toHaveProperty('population2007');
    expect(localities.find((l) => l.code === '201280')).not.toHaveProperty('population2007');
  });

  it('refuses a guide whose extra locality has another name', () => {
    const changed = GUIDE.map((r) => (r.code === '50755' ? { ...r, nameEn: 'Tamun' } : r));
    expect(() => selectRegionalLocalities(changed, new Map(), new Map())).toThrow(/Tammun/);
  });
});

describe('slugFromPcbsName', () => {
  it.each([
    ["Zeita Jamma'in", 'zeita-jammain'],
    ["'Azzun 'Atma", 'azzun-atma'],
    ['Kafr Qaddum', 'kafr-qaddum'],
    ['Alttawel and Tall al Khashaba', 'alttawel-and-tall-al-khashaba'],
    ['A’zzun A’tma', 'azzun-atma'],
  ])('%s → %s', (name, slug) => {
    expect(slugFromPcbsName(name)).toBe(slug);
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });
});
