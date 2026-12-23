const l111ilI = require('svg-captcha'), lI1l1i11 = new Map();
function iIiili1l() {
  const ililI11 = {
      'TbuBq': function (lIIII1ii, lIIIIII) {
        return lIIII1ii > lIIIIII;
      },
      'TDyca': '0o1iIl',
      'OWMno': '#f0f0f0',
      'cakPN': function (i1li1li, i1IiIIiI) {
        return i1li1li + i1IiIIiI;
      },
      'HyGQA': function (ilIiiIi, ilii1iI) {
        return ilIiiIi * ilii1iI;
      },
      'FUctR': function (llIll, i11I11lI) {
        return llIll === i11I11lI;
      },
      'yAROd': 'suvyx',
      'nvbtk': 'dhuBx'
    }, ilIIli1i = l111ilI['create']({
      'size': 4,
      'ignoreChars': ililI11['TDyca'],
      'noise': 2,
      'color': !![],
      'background': ililI11['OWMno']
    }), ll11II1i = ililI11['cakPN'](Date['now'](), Math['random']()['toString'](36)['substr'](2, 9));
  lI1l1i11['set'](ll11II1i, {
    'text': ilIIli1i['text']['toLowerCase'](),
    'expires': ililI11['cakPN'](Date['now'](), ililI11['HyGQA'](ililI11['HyGQA'](5, 60), 1000))
  });
  if (ililI11['TbuBq'](lI1l1i11['size'], 1000)) {
    if (ililI11['FUctR'](ililI11['yAROd'], ililI11['nvbtk'])) {
      const IIlI1III = l1ili1I1['now']();
      for (const [l111IiIl, iIliI11l] of IlIiil1l['entries']()) {
        ililI11['TbuBq'](IIlI1III, iIliI11l['expires']) && Iliii111['delete'](l111IiIl);
      }
    } else {
      const iIl1lI1i = Date['now']();
      for (const [IiIi1Ii1, i1l11i1l] of lI1l1i11['entries']()) {
        ililI11['TbuBq'](iIl1lI1i, i1l11i1l['expires']) && lI1l1i11['delete'](IiIi1Ii1);
      }
    }
  }
  return {
    'captchaId': ll11II1i,
    'data': ilIIli1i['data']
  };
}
;
function i1i1lI1l(illIl1Il, iliIilI1) {
  const iIIIiilI = {
    'eprzH': '验证码不能为空',
    'KzwFc': function (iiI111li, ilii1IiI) {
      return iiI111li || ilii1IiI;
    },
    'FkQkZ': function (IiIIiiIl, llilIIi1) {
      return IiIIiiIl !== llilIIi1;
    },
    'aNiqU': 'OxEiA',
    'HDuLH': 'SsWBZ',
    'UAjCA': '验证码已过期或无效',
    'ZchFG': function (ililiiI1, lII11iIl) {
      return ililiiI1 > lII11iIl;
    },
    'VqsTP': '验证码已过期',
    'dVeNi': function (IIi1il, liIIIiii) {
      return IIi1il !== liIIIiii;
    },
    'iZGGE': '验证码错误'
  };
  if (iIIIiilI['KzwFc'](!illIl1Il, !iliIilI1))
    return {
      'valid': ![],
      'message': iIIIiilI['eprzH']
    };
  const Il1IliiI = lI1l1i11['get'](illIl1Il);
  if (!Il1IliiI)
    return iIIIiilI['FkQkZ'](iIIIiilI['aNiqU'], iIIIiilI['HDuLH']) ? {
      'valid': ![],
      'message': iIIIiilI['UAjCA']
    } : {
      'valid': ![],
      'message': iIIIiilI['eprzH']
    };
  if (iIIIiilI['ZchFG'](Date['now'](), Il1IliiI['expires']))
    return lI1l1i11['delete'](illIl1Il), {
      'valid': ![],
      'message': iIIIiilI['VqsTP']
    };
  if (iIIIiilI['dVeNi'](iliIilI1['toLowerCase'](), Il1IliiI['text']))
    return lI1l1i11['delete'](illIl1Il), {
      'valid': ![],
      'message': iIIIiilI['iZGGE']
    };
  return lI1l1i11['delete'](illIl1Il), { 'valid': !![] };
}
module['exports'] = {
  'createCaptcha': iIiili1l,
  'verifyCaptcha': i1i1lI1l
};
