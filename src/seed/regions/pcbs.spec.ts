import {
  parseCensus2007Table26,
  parseCensus2017Table29,
  parseCsv,
  parseLocalityGuide,
} from './pcbs';

// Every fixture line below is copied unchanged from the files in data/pcbs/,
// including the Arabic column as pdftotext prints it.

const GUIDE = [
  'الرقم المتسلسل,المحافظة,اسم التجمع,رمز التجمع,Locality Name,ملاحظات ',
  '81,جنين,سيريس,10600,Siris,',
  "82,جنين,جبع,10605,Jaba',",
  '104,طوباس,طمون,50755,Tammun,',
  '146,نابلس,برقة,150680,Burqa, تشمل المَسْعُودِيَّة',
  '149,نابلس,نصف جبيل,150745,Nisf Jubeil,',
  "168,نابلس,مخيم عسكر) القديم(,150930,'Askar Camp (al Qadeem),",
  '611,رفح,مخيم رفح,753495, Rafah Camp   , تشمل القرية السويدية ',
].join('\n');

const TABLE_29 = [
  '                                      Females            Males            Both Sexes                 Locality',
  "  Jaba'",
  '                                                 5,043            5,370             10,413                         10605                                    ‫َجَب ْع‬',
  '  Al Fandaqumiya',
  '                                                 2,098            2,167                  4,265                     10615                         ‫الف ْن َد ُقو ِميَّة‬',
  '                                                                                                                                                                  َ',
  '  Tubas & Northern Valleys                      29,758           31,169             60,927                                     ‫طوباس واألغوار الشمالية‬',
  '                                                                                                                                                    َ ‫ع ْين‬',
  "  'Ein el Beida                                                                                                    50450",
  '                                                  521              617                   1,138',
  '  Tammun                                         6,492            6,625             13,117                         50755                                ‫ط ُّمون‬',
  '  A’skar Camp (al Qadeem)',
  '                                                 3,319            3,218                   6,537                 150930               )‫ُم َخي َّْم َع ْس َكر (القديم‬',
].join('\n');

const TABLE_26 = [
  'Zububa                                   425                 406                    62                   5.4           359           1,934               976           958         10005                            ‫َزﺑُﻮﺑَﻪ‬',
  "Jaba'                               1,764                1,485                   293                   5.7         1,498           8,492              4,181         4,311        10605                            ‫ﻊ‬ ‫ﺒ‬ ‫ﺠ‬",
  'Tammun                            2,235                1,911                   329                   5.5         1,965         10,795               5,393         5,402        50755                          ‫ﻭﻥ‬‫ﻁﻤ‬',
].join('\n');

describe('parseLocalityGuide', () => {
  it('reads code, governorate and both names, trimming stray spaces', () => {
    const rows = parseLocalityGuide(GUIDE);
    expect(rows).toHaveLength(7);
    expect(rows[2]).toEqual({
      code: '50755',
      governorateAr: 'طوباس',
      nameAr: 'طمون',
      nameEn: 'Tammun',
    });
    expect(rows[1]?.nameEn).toBe("Jaba'");
    expect(rows[6]).toMatchObject({ code: '753495', nameEn: 'Rafah Camp' });
  });

  it('refuses a file without the PCBS header', () => {
    expect(() => parseLocalityGuide('a,b,c,d,e\n1,x,y,10005,Zububa')).toThrow(/header/);
  });
});

describe('parseCensus2017Table29', () => {
  const rows = parseCensus2017Table29(TABLE_29);

  it('reads rows whose name and counts are on separate lines', () => {
    expect(rows.get('10605')).toEqual({
      code: '10605',
      nameEn: "Jaba'",
      females: 5043,
      males: 5370,
      total: 10413,
    });
    expect(rows.get('10615')?.total).toBe(4265);
  });

  it('reads a row whose code is on the name line and counts on the next', () => {
    expect(rows.get('50450')).toMatchObject({ nameEn: "'Ein el Beida", total: 1138 });
  });

  it('reads a one-line row and ignores trailing Arabic punctuation', () => {
    expect(rows.get('50755')).toMatchObject({ nameEn: 'Tammun', total: 13117 });
    expect(rows.get('150930')?.total).toBe(6537);
  });

  it('ignores the governorate subtotals, which have no code', () => {
    expect([...rows.keys()]).toEqual(['10605', '10615', '50450', '50755', '150930']);
  });

  it('throws when females + males is not the total (a misread row)', () => {
    const broken = '  Tammun   6,492   6,625   13,118   50755';
    expect(() => parseCensus2017Table29(broken)).toThrow(/50755/);
  });
});

describe('parseCensus2007Table26', () => {
  it('takes the population total and the locality code of each row', () => {
    const rows = parseCensus2007Table26(TABLE_26);
    expect(rows.get('10005')).toMatchObject({ nameEn: 'Zububa', total: 1934 });
    expect(rows.get('10605')).toMatchObject({ nameEn: "Jaba'", total: 8492 });
    expect(rows.get('50755')).toMatchObject({ nameEn: 'Tammun', total: 10795 });
  });
});

describe('parseCsv', () => {
  it('handles quoted commas, doubled quotes and CRLF', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });
});
