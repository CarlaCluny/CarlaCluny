const IIlI1llI = require('express'), li11liiI = IIlI1llI['Router'](), {db: IIiIIII1} = require('../db/index'), II1IiI11 = require('bcryptjs'), l1liI111 = require('jsonwebtoken'), {createCaptcha: l1iIl1II} = require('../utils/captcha'), iIliilI1 = require('../utils/secrets')['USER_JWT_SECRET'], llIiIiI1 = process['env']['USER_JWT_EXPIRES_IN'] || '7d';
li11liiI['get']('/captcha', (Illil1I, I1ililIi) => {
  const i1IiII = {
      'NTSBV': function (iI111i1l) {
        return iI111i1l();
      }
    }, {
      captchaId: IiI1I1i,
      data: llliIi
    } = i1IiII['NTSBV'](l1iIl1II);
  I1ililIi['json']({
    'captchaId': IiI1I1i,
    'captchaSvg': llliIi
  });
});
function Ii1Iil(Iiiii11l, iiiliil1) {
  const iII1lIll = {
      'tDyOZ': function (i1l11i1I, Il1lil) {
        return i1l11i1I === Il1lil;
      },
      'DHGjj': '用户不存在',
      'bQssT': function (l11l1iil, i1IliI1i) {
        return l11l1iil !== i1IliI1i;
      },
      'ifvyQ': '账号已在其他设备登录\uFF0C请重新登录',
      'LASdB': 'SESSION_EXPIRED',
      'jYxQK': function (l1IiIl1i) {
        return l1IiIl1i();
      },
      'FCaHA': function (lii11iiI, Illl1Iil) {
        return lii11iiI < Illl1Iil;
      },
      'JXAYF': function (IIli1lIl, lIIlll1i) {
        return IIli1lIl > lIIlll1i;
      },
      'mFJje': '用户名长度必须在3-20个字符之间',
      'wurBQ': '用户名只能包含字母\u3001数字和下划线',
      'ohgxG': function (li1i1l, iii11III) {
        return li1i1l === iii11III;
      },
      'TzVNj': 'register',
      'eKkPb': 'login',
      'bPFnZ': '用户名不能为空',
      'JvGpt': function (i1llllii, iI1lIlII) {
        return i1llllii < iI1lIlII;
      },
      'KEyGx': function (illllII1, liIi1Ii) {
        return illllII1 > liIi1Ii;
      },
      'WcPXr': 'DOuTt',
      'AgsgU': function (iI1l1l1, IlIlIll) {
        return iI1l1l1 < IlIlIll;
      },
      'TiYwx': function (iIIIilI1, liiiI1l) {
        return iIIIilI1 !== liiiI1l;
      },
      'ZWbzd': 'TXigk',
      'tZoPX': 'ZCXbV',
      'vUvut': function (Ii1ii1I, l1l11Ill) {
        return Ii1ii1I < l1l11Ill;
      },
      'ceKDD': '密码长度不能少于6位',
      'kLbJn': function (IiI11lI1, lI11111) {
        return IiI11lI1 > lI11111;
      },
      'DekQh': function (Iililii, ilI11iiI) {
        return Iililii === ilI11iiI;
      },
      'jqVwM': 'cHFCm',
      'JOOQQ': 'IPjPr',
      'qcOnn': '昵称长度不能超过20个字符'
    }, lil11i1l = [];
  if (iII1lIll['ohgxG'](iiiliil1, iII1lIll['TzVNj']) || iII1lIll['ohgxG'](iiiliil1, iII1lIll['eKkPb'])) {
    if (iII1lIll['tDyOZ'](iiiliil1, iII1lIll['eKkPb'])) {
      if (!Iiiii11l['username'])
        lil11i1l['push'](iII1lIll['bPFnZ']);
      else {
        if (iII1lIll['JvGpt'](Iiiii11l['username']['length'], 3) || iII1lIll['KEyGx'](Iiiii11l['username']['length'], 20)) {
          if (iII1lIll['bQssT'](iII1lIll['WcPXr'], iII1lIll['WcPXr'])) {
            if (IIlI1Iii || iII1lIll['tDyOZ'](lIi1Illi['length'], 0))
              return II1I11I['status'](401)['json']({
                'success': ![],
                'message': iII1lIll['DHGjj']
              });
            const iiII1ilI = iiI1IliI[0][i11llii1];
            if (iII1lIll['bQssT'](iiII1ilI, l1l1IIl))
              return IlIIl1il['status'](401)['json']({
                'success': ![],
                'message': iII1lIll['ifvyQ'],
                'code': iII1lIll['LASdB']
              });
            IIllll1['user'] = IIilIl1, iII1lIll['jYxQK'](lii1l1l1);
          } else
            lil11i1l['push'](iII1lIll['mFJje']);
        }
        !/^[a-zA-Z0-9_]+$/['test'](Iiiii11l['username']) && lil11i1l['push'](iII1lIll['wurBQ']);
      }
    } else {
      (!Iiiii11l['username'] || iII1lIll['AgsgU'](Iiiii11l['username']['length'], 3) || iII1lIll['JXAYF'](Iiiii11l['username']['length'], 20)) && (iII1lIll['TiYwx'](iII1lIll['ZWbzd'], iII1lIll['ZWbzd']) ? ((!iI11I11l['username'] || iII1lIll['FCaHA'](Il1iIi['username']['length'], 3) || iII1lIll['JXAYF'](l1i11l1l['username']['length'], 20)) && lillilll['push'](iII1lIll['mFJje']), !/^[a-zA-Z0-9_]+$/['test'](Iilll1i['username']) && IiIliIii['push'](iII1lIll['wurBQ'])) : lil11i1l['push'](iII1lIll['mFJje']));
      if (!/^[a-zA-Z0-9_]+$/['test'](Iiiii11l['username'])) {
        if (iII1lIll['tDyOZ'](iII1lIll['tZoPX'], iII1lIll['tZoPX']))
          lil11i1l['push'](iII1lIll['wurBQ']);
        else
          return lIiiiI11['status'](401)['json']({
            'success': ![],
            'message': iII1lIll['ifvyQ'],
            'code': iII1lIll['LASdB']
          });
      }
    }
    (!Iiiii11l['password'] || iII1lIll['vUvut'](Iiiii11l['password']['length'], 6)) && lil11i1l['push'](iII1lIll['ceKDD']);
  }
  return iII1lIll['tDyOZ'](iiiliil1, iII1lIll['TzVNj']) && (Iiiii11l['nickname'] && iII1lIll['kLbJn'](Iiiii11l['nickname']['length'], 20) && (iII1lIll['DekQh'](iII1lIll['jqVwM'], iII1lIll['JOOQQ']) ? l1iiIii['push'](IIlIiIl1) : lil11i1l['push'](iII1lIll['qcOnn']))), lil11i1l;
}
;
li11liiI['post']('/register', async (ilIll1l1, ll1iIlIi) => {
  const IIlIIl11 = {
    'oCFDJ': '该兑换码已被使用',
    'oPCwq': '开通会员失败:',
    'Umlgd': '开通会员失败',
    'wCwAK': '账号或密码错误',
    'hkuvb': function (I111i1il, iIIIlII1) {
      return I111i1il === iIIIlII1;
    },
    'eKsvS': 'hmbFp',
    'mSkBA': 'zDgLE',
    'EYTun': '用户注册失败:',
    'Kizpv': '注册失败\uFF0C请稍后重试',
    'Qfyhr': '注册成功',
    'NTQjK': '数据库查询错误:',
    'NweAm': '服务器内部错误',
    'aiPPz': function (Iil1lll, I1lIi1li) {
      return Iil1lll > I1lIi1li;
    },
    'EBWUI': function (l1IIll1I, Ii1lili) {
      return l1IIll1I !== Ii1lili;
    },
    'tyHDq': 'SnEcr',
    'BewvV': 'XFiuj',
    'hydsl': '用户名已存在',
    'fiufE': 'INSERT INTO users (username, password, nickname, created_at) VALUES (?, ?, ?, NOW())',
    'DFVji': function (iIIiIIli, Ill1lil1) {
      return iIIiIIli || Ill1lil1;
    },
    'VdiHr': '密码加密失败:',
    'RyDDx': '用户名不能为空',
    'cibsH': function (iIlii1lI, Il111iiI) {
      return iIlii1lI === Il111iiI;
    },
    'HvXCM': 'HEYdc',
    'luGxB': 'xfGuW',
    'styuh': function (IlIiiIil, I1iIlIII, llil1ll) {
      return IlIiiIil(I1iIlIII, llil1ll);
    },
    'erxul': 'register',
    'Leduh': 'SELECT id FROM users WHERE username = ?',
    'DyGxm': function (lIi1ll1, iii1i11I) {
      return lIi1ll1 !== iii1i11I;
    },
    'kQpGf': 'pUSWU',
    'UvTmM': 'ZMCqg',
    'GSGzp': '注册接口错误:'
  };
  try {
    if (IIlIIl11['cibsH'](IIlIIl11['HvXCM'], IIlIIl11['luGxB']))
      return I1IlllIi['json']({
        'success': ![],
        'message': IIlIIl11['oCFDJ']
      });
    else {
      // 安全修复：注册字段必须是字符串
      const regBody = ilIll1l1['body'] || {};
      if (typeof regBody.username !== 'string' || typeof regBody.password !== 'string' || (regBody.nickname != null && typeof regBody.nickname !== 'string'))
        return ll1iIlIi['json']({ 'success': false, 'message': '参数格式不正确' });
      const {
          username: Il1iII,
          password: il1I1lII,
          nickname: iIil111i
        } = ilIll1l1['body'], iI1liI11 = IIlIIl11['styuh'](Ii1Iil, {
          'username': Il1iII,
          'password': il1I1lII,
          'nickname': iIil111i
        }, IIlIIl11['erxul']);
      if (IIlIIl11['aiPPz'](iI1liI11['length'], 0))
        return ll1iIlIi['json']({
          'success': ![],
          'message': iI1liI11[0]
        });
      const lilIiII1 = IIlIIl11['Leduh'];
      IIiIIII1['query'](lilIiII1, [Il1iII], async (Ill1II11, i1li11II) => {
        const III1i1l1 = {
          'JUdKt': IIlIIl11['wCwAK'],
          'tKfXr': function (iiilIll1, iiIillIi) {
            ;
            return IIlIIl11['hkuvb'](iiilIll1, iiIillIi);
          },
          'sfamv': IIlIIl11['eKsvS'],
          'mTAPU': IIlIIl11['mSkBA'],
          'AwRoM': IIlIIl11['EYTun'],
          'Qwiia': IIlIIl11['Kizpv'],
          'IBsDT': IIlIIl11['Qfyhr']
        };
        if (Ill1II11)
          return console['error'](IIlIIl11['NTQjK'], Ill1II11), ll1iIlIi['status'](500)['json']({
            'success': ![],
            'message': IIlIIl11['NweAm']
          });
        if (IIlIIl11['aiPPz'](i1li11II['length'], 0)) {
          if (IIlIIl11['EBWUI'](IIlIIl11['tyHDq'], IIlIIl11['BewvV']))
            return ll1iIlIi['json']({
              'success': ![],
              'message': IIlIIl11['hydsl']
            });
          else
            iIliIiIi['error'](IIlIIl11['oPCwq'], iiIiilIi), lIlII1il['status'](500)['json']({
              'success': ![],
              'message': IIlIIl11['Umlgd']
            });
        }
        try {
          const Ilil111l = 12, IIIl1III = await II1IiI11['hash'](il1I1lII, Ilil111l), liIIii1l = IIlIIl11['fiufE'];
          IIiIIII1['query'](liIIii1l, [
            Il1iII,
            IIIl1III,
            IIlIIl11['DFVji'](iIil111i, Il1iII)
          ], (Il1iIi1l, I1IIIil) => {
            const ilii11i1 = { 'TRxgb': III1i1l1['JUdKt'] };
            if (Il1iIi1l)
              return III1i1l1['tKfXr'](III1i1l1['sfamv'], III1i1l1['mTAPU']) ? I1li1liI['json']({
                'success': ![],
                'message': ilii11i1['TRxgb']
              }) : (console['error'](III1i1l1['AwRoM'], Il1iIi1l), ll1iIlIi['status'](500)['json']({
                'success': ![],
                'message': III1i1l1['Qwiia']
              }));
            ll1iIlIi['json']({
              'success': !![],
              'message': III1i1l1['IBsDT']
            });
          });
        } catch (Il11ilI1) {
          return console['error'](IIlIIl11['VdiHr'], Il11ilI1), ll1iIlIi['status'](500)['json']({
            'success': ![],
            'message': IIlIIl11['NweAm']
          });
        }
      });
    }
  } catch (i11ill11) {
    IIlIIl11['DyGxm'](IIlIIl11['kQpGf'], IIlIIl11['UvTmM']) ? (console['error'](IIlIIl11['GSGzp'], i11ill11), ll1iIlIi['status'](500)['json']({
      'success': ![],
      'message': IIlIIl11['NweAm']
    })) : iIIi1l1l['push'](IIlIIl11['RyDDx']);
  }
}), li11liiI['post']('/login', (iIIiIIlI, i1IilIi) => {
  const Iii1Iiil = {
    'ivRhP': '缺少必要的视频ID',
    'GPDPG': '登录接口错误:',
    'urKMP': '服务器内部错误',
    'WFnKS': '更新登录信息失败:',
    'oYqvM': '数据库查询错误:',
    'cRlCp': function (lII11l1i, l1illlIl) {
      return lII11l1i === l1illlIl;
    },
    'Yecqr': function (lilIIiiI, ilIi1i1i) {
      return lilIIiiI !== ilIi1i1i;
    },
    'xtTqG': 'gRBWP',
    'NSGwV': 'jvSRI',
    'iBHDW': '账号或密码错误',
    'JonLp': '账户已被封禁',
    'DatDv': function (II1lIlll, liiiiIi1) {
      return II1lIlll === liiiiIi1;
    },
    'ymqXr': 'COAve',
    'nQtoS': 'vUaRD',
    'SqPOT': 'user',
    'YuenR': 'unknown',
    'GqFIa': function (ii1liilI, lIill11) {
      return ii1liilI === lIill11;
    },
    'VnVWb': 'pc_token',
    'lvOAa': 'mobile_token',
    'iaXtA': '登录成功',
    'VpHdJ': '密码验证失败:',
    'izDBi': 'mobile',
    'IaoNp': function (l11il1II, l1IIi111, IlIIIiii) {
      return l11il1II(l1IIi111, IlIIIiii);
    },
    'ycoSB': 'login',
    'ySExa': function (i11ll1I, I1li1ill) {
      return i11ll1I > I1li1ill;
    },
    'gsRvb': function (i1i1IIl, li11iiIi) {
      return i1i1IIl !== li11iiIi;
    },
    'dHHTF': 'meSUJ',
    'YLsxL': 'SELECT id, username, email, password, nickname, avatar, status FROM users WHERE username = ? OR email = ?'
  };
  try {
    // 安全修复：用户名/密码必须是字符串，拒绝对象等非字符串参数
    if (typeof (iIIiIIlI['body'] || {})['username'] !== 'string' || typeof (iIIiIIlI['body'] || {})['password'] !== 'string')
      return i1IilIi['json']({ 'success': false, 'message': '账号或密码错误' });
    const {
        username: II1Illii,
        password: l1lIliI1,
        device_type: ilill1I1
      } = iIIiIIlI['body'], IiliIl11 = Iii1Iiil['cRlCp'](ilill1I1, 'pc') ? 'pc' : Iii1Iiil['izDBi'], Ii11Illi = Iii1Iiil['IaoNp'](Ii1Iil, {
        'username': II1Illii,
        'password': l1lIliI1
      }, Iii1Iiil['ycoSB']);
    if (Iii1Iiil['ySExa'](Ii11Illi['length'], 0))
      return Iii1Iiil['gsRvb'](Iii1Iiil['dHHTF'], Iii1Iiil['dHHTF']) ? I1I1i11['status'](400)['json']({
        'success': ![],
        'message': Iii1Iiil['ivRhP']
      }) : i1IilIi['json']({
        'success': ![],
        'message': Ii11Illi[0]
      });
    const iiiI1lI1 = Iii1Iiil['YLsxL'];
    IIiIIII1['query'](iiiI1lI1, [
      II1Illii,
      II1Illii
    ], async (iIIli1li, IIiI1lI) => {
      const IillIili = { 'SKvzI': Iii1Iiil['WFnKS'] };
      if (iIIli1li)
        return console['error'](Iii1Iiil['oYqvM'], iIIli1li), i1IilIi['status'](500)['json']({
          'success': ![],
          'message': Iii1Iiil['urKMP']
        });
      if (Iii1Iiil['cRlCp'](IIiI1lI['length'], 0)) {
        if (Iii1Iiil['Yecqr'](Iii1Iiil['xtTqG'], Iii1Iiil['NSGwV']))
          return i1IilIi['json']({
            'success': ![],
            'message': Iii1Iiil['iBHDW']
          });
        else
          IIlil111 = li11I1l1['parse'](i1ii1I[0]['history_data']);
      }
      const iIl1I11I = IIiI1lI[0];
      if (Iii1Iiil['Yecqr'](iIl1I11I['status'], 1))
        return i1IilIi['json']({
          'success': ![],
          'message': Iii1Iiil['JonLp']
        });
      try {
        const lIilil1 = await II1IiI11['compare'](l1lIliI1, iIl1I11I['password']);
        if (!lIilil1) {
          if (Iii1Iiil['DatDv'](Iii1Iiil['ymqXr'], Iii1Iiil['nQtoS']))
            IIIl1iil['error'](Iii1Iiil['GPDPG'], lIililIl), IllIiIIl['status'](500)['json']({
              'success': ![],
              'message': Iii1Iiil['urKMP']
            });
          else
            return i1IilIi['json']({
              'success': ![],
              'message': Iii1Iiil['iBHDW']
            });
        }
        const li1iiiIl = l1liI111['sign']({
            'id': iIl1I11I['id'],
            'username': iIl1I11I['username'],
            'email': iIl1I11I['email'],
            'type': Iii1Iiil['SqPOT'],
            'device': IiliIl11
          }, iIliilI1, { 'expiresIn': llIiIiI1 }), iIiiI1iI = iIIiIIlI['ip'] || iIIiIIlI['connection']['remoteAddress'] || iIIiIIlI['socket']['remoteAddress'] || Iii1Iiil['YuenR'], lIl1l1l = Iii1Iiil['GqFIa'](IiliIl11, 'pc') ? Iii1Iiil['VnVWb'] : Iii1Iiil['lvOAa'], Illii1l1 = 'UPDATE users SET last_login_time = NOW(), last_login_ip = ?, ' + lIl1l1l + ' = ? WHERE id = ?';
        IIiIIII1['query'](Illii1l1, [
          iIiiI1iI,
          li1iiiIl,
          iIl1I11I['id']
        ], IiiIlI1l => {
          ;
          IiiIlI1l && console['error'](IillIili['SKvzI'], IiiIlI1l);
        }), i1IilIi['json']({
          'success': !![],
          'message': Iii1Iiil['iaXtA'],
          'token': li1iiiIl,
          'user': {
            'id': iIl1I11I['id'],
            'username': iIl1I11I['username'],
            'email': iIl1I11I['email'],
            'nickname': iIl1I11I['nickname'],
            'avatar': iIl1I11I['avatar']
          }
        });
      } catch (IIlIli1I) {
        return console['error'](Iii1Iiil['VpHdJ'], IIlIli1I), i1IilIi['status'](500)['json']({
          'success': ![],
          'message': Iii1Iiil['urKMP']
        });
      }
    });
  } catch (llii1i11) {
    console['error'](Iii1Iiil['GPDPG'], llii1i11), i1IilIi['status'](500)['json']({
      'success': ![],
      'message': Iii1Iiil['urKMP']
    });
  }
});
function iiiIll1(llliiiiI, llIli111, Iiil1II1) {
  const IiII1ill = {
      'gWjuN': '用户注册失败:',
      'ejNHk': '注册失败\uFF0C请稍后重试',
      'tEHMX': '注册成功',
      'Watnn': '更新登录信息失败:',
      'TrgKi': function (iililllI, il1l1ilI) {
        return iililllI !== il1l1ilI;
      },
      'DYvOF': 'fqNUW',
      'uYQAC': function (iilli11, l1l111I) {
        return iilli11 === l1l111I;
      },
      'cXtxM': '用户不存在',
      'IBYZl': function (IIlii1l, ilIil1Ii) {
        return IIlii1l === ilIil1Ii;
      },
      'EDodt': 'vbDYc',
      'KwVgC': 'kMEKt',
      'YdnVw': '账号已在其他设备登录\uFF0C请重新登录',
      'qZgpJ': 'SESSION_EXPIRED',
      'qVcka': function (iiIl1Ill) {
        return iiIl1Ill();
      },
      'tScbw': '账户已被封禁',
      'Qtfaa': '访问令牌无效',
      'nXwrM': function (i1111i, l1iIIlI1) {
        return i1111i === l1iIIlI1;
      },
      'uNhaG': 'mobile',
      'dLEAn': function (lIlllIll, i1iiIII1) {
        return lIlllIll === i1iiIII1;
      },
      'IrhOx': 'pc_token',
      'tcOvx': 'mobile_token',
      'vnCDx': 'authorization',
      'oIDHK': function (l1I1Il1, iiIll1Ii) {
        return l1I1Il1 !== iiIll1Ii;
      },
      'bYLlu': 'naGLl',
      'pnxXZ': 'YEOsQ',
      'bltkg': '访问令牌缺失'
    }, Il1ilIlI = llliiiiI['headers'][IiII1ill['vnCDx']], IIiliI1 = Il1ilIlI && Il1ilIlI['split'](' ')[1];
  if (!IIiliI1) {
    if (IiII1ill['oIDHK'](IiII1ill['bYLlu'], IiII1ill['pnxXZ']))
      return llIli111['status'](401)['json']({
        'success': ![],
        'message': IiII1ill['bltkg']
      });
    else {
      if (IlI1ili)
        return lIilIII['error'](IiII1ill['gWjuN'], iiilliii), lI1I1li1['status'](500)['json']({
          'success': ![],
          'message': IiII1ill['ejNHk']
        });
      ili1iiIi['json']({
        'success': !![],
        'message': IiII1ill['tEHMX']
      });
    }
  }
  l1liI111['verify'](IIiliI1, iIliilI1, (l11l1i11, il1I1lIi) => {
    const i1i11I11 = { 'Cjdlw': IiII1ill['tScbw'] };
    if (l11l1i11)
      return llIli111['status'](403)['json']({
        'success': ![],
        'message': IiII1ill['Qtfaa']
      });
    if (!il1I1lIi['device'])
      return llliiiiI['user'] = il1I1lIi, IiII1ill['qVcka'](Iiil1II1);
    const iI1iI1li = IiII1ill['nXwrM'](il1I1lIi['device'], 'pc') ? 'pc' : IiII1ill['uNhaG'], IIIlliiI = IiII1ill['dLEAn'](iI1iI1li, 'pc') ? IiII1ill['IrhOx'] : IiII1ill['tcOvx'];
    IIiIIII1['query']('SELECT status, ' + IIIlliiI + ' FROM users WHERE id = ?', [il1I1lIi['id']], (iIilill, iIlillIl) => {
      const Iiili1ii = { 'JPivC': IiII1ill['Watnn'] };
      if (IiII1ill['TrgKi'](IiII1ill['DYvOF'], IiII1ill['DYvOF']))
        iI1il1iI && lIIllli['error'](Iiili1ii['JPivC'], Iii1lll1);
      else {
        if (iIilill || IiII1ill['uYQAC'](iIlillIl['length'], 0))
          return llIli111['status'](401)['json']({
            'success': ![],
            'message': IiII1ill['cXtxM']
          });
        // 安全修复：每次鉴权都校验封禁状态，封禁用户的 token 立即失效
        if (Number(iIlillIl[0]['status']) !== 1)
          return llIli111['status'](403)['json']({
            'success': false,
            'message': '账户已被封禁'
          });
        const lII111ll = iIlillIl[0][IIIlliiI];
        if (IiII1ill['TrgKi'](lII111ll, IIiliI1))
          return IiII1ill['IBYZl'](IiII1ill['EDodt'], IiII1ill['KwVgC']) ? lIliil1['json']({
            'success': ![],
            'message': i1i11I11['Cjdlw']
          }) : llIli111['status'](401)['json']({
            'success': ![],
            'message': IiII1ill['YdnVw'],
            'code': IiII1ill['qZgpJ']
          });
        llliiiiI['user'] = il1I1lIi, IiII1ill['qVcka'](Iiil1II1);
      }
    });
  });
}
li11liiI['get']('/check-session', iiiIll1, (Iili1i1I, IIIIl1ii) => {
  ;
  IIIIl1ii['json']({
    'success': !![],
    'valid': !![]
  });
}), li11liiI['get']('/profile', iiiIll1, (I1ilIIl, IIl1l11) => {
  const iIillI1i = {
      'YYGvC': '更新历史记录失败:',
      'ijaDL': '更新历史记录失败',
      'pbGSN': function (lilil1li, l1Illll1) {
        return lilil1li === l1Illll1;
      },
      'yBqWI': 'UmGwm',
      'BTRso': '查询用户信息失败:',
      'zqBXZ': '服务器内部错误',
      'QXHKO': '用户不存在',
      'twNBV': 'SELECT id, username, email, nickname, avatar, phone, created_at, last_login_time FROM users WHERE id = ?'
    }, ili1i1li = I1ilIIl['user']['id'], lll1li1i = iIillI1i['twNBV'];
  IIiIIII1['query'](lll1li1i, [ili1i1li], (lli1lIi, iiIl1l1) => {
    const lill1i = {
      'rCJmm': iIillI1i['YYGvC'],
      'WiRfc': iIillI1i['ijaDL']
    };
    if (iIillI1i['pbGSN'](iIillI1i['yBqWI'], iIillI1i['yBqWI'])) {
      if (lli1lIi)
        return console['error'](iIillI1i['BTRso'], lli1lIi), IIl1l11['status'](500)['json']({
          'success': ![],
          'message': iIillI1i['zqBXZ']
        });
      if (iIillI1i['pbGSN'](iiIl1l1['length'], 0))
        return IIl1l11['status'](404)['json']({
          'success': ![],
          'message': iIillI1i['QXHKO']
        });
      IIl1l11['json']({
        'success': !![],
        'user': iiIl1l1[0]
      });
    } else
      IiIl1i11['error'](lill1i['rCJmm'], lil1Il1I), i11lIilI['status'](500)['json']({
        'success': ![],
        'message': lill1i['WiRfc']
      });
  });
}), li11liiI['post']('/verify-token', iiiIll1, (II1I1li, i1Iii1il) => {
  const ll1lllii = { 'XXWyQ': 'Token有效' };
  i1Iii1il['json']({
    'success': !![],
    'message': ll1lllii['XXWyQ'],
    'user': II1I1li['user']
  });
}), li11liiI['get']('/history', iiiIll1, async (Ili1lII1, lll1Iiii) => {
  const lI1ill1 = {
    'qJrhK': '历史记录格式错误',
    'svCMA': 'SELECT history_data FROM user_history WHERE user_id = ?',
    'ctFwB': function (i1l1l11, lii1iiI) {
      return i1l1l11 > lii1iiI;
    },
    'WpZLW': function (I1illIiI, Ili1lI11) {
      return I1illIiI === Ili1lI11;
    },
    'dIvuX': 'gTxsS',
    'LbuxE': 'kLgBB',
    'qJKAj': '获取观看历史失败:',
    'SbLQP': '获取观看历史失败'
  };
  try {
    const [III1iIi] = await IIiIIII1['promise']()['execute'](lI1ill1['svCMA'], [Ili1lII1['user']['id']]);
    let Iii1iIl1 = [];
    lI1ill1['ctFwB'](III1iIi['length'], 0) && III1iIi[0]['history_data'] && (Iii1iIl1 = JSON['parse'](III1iIi[0]['history_data'])), lll1Iiii['json']({
      'success': !![],
      'data': Iii1iIl1
    });
  } catch (IIlllI1I) {
    if (lI1ill1['WpZLW'](lI1ill1['dIvuX'], lI1ill1['LbuxE']))
      return IIIIil1l['status'](400)['json']({
        'success': ![],
        'message': lI1ill1['qJrhK']
      });
    else
      console['error'](lI1ill1['qJKAj'], IIlllI1I), lll1Iiii['status'](500)['json']({
        'success': ![],
        'message': lI1ill1['SbLQP']
      });
  }
}), li11liiI['post']('/history', iiiIll1, async (Iiiiilii, iiIiIl11) => {
  const IliiIIl = {
    'Nyage': function (iliiIliI, liIiIl11) {
      return iliiIliI > liIiIl11;
    },
    'abcqW': '昵称长度不能超过20个字符',
    'rYoMg': '访问令牌无效',
    'wBYhM': function (iill11Il, l11illlI) {
      return iill11Il === l11illlI;
    },
    'uWZSb': 'EAeLK',
    'PZlRx': 'xTyaf',
    'JBNSG': '缺少必要的视频ID',
    'OCqZm': 'SELECT history_data FROM user_history WHERE user_id = ?',
    'yIjnf': function (l111illI, Iil1ii1i) {
      return l111illI !== Iil1ii1i;
    },
    'qKFku': 'mDCNb',
    'nOlaT': 'maikE',
    'WLkxb': function (IllIi1l, I1iI1i1l) {
      return IllIi1l !== I1iI1i1l;
    },
    'EtKnY': function (iIll1Iii, il1ll1i1) {
      return iIll1Iii > il1ll1i1;
    },
    'DWOnD': 'UPDATE user_history SET history_data = ?, updated_at = NOW() WHERE user_id = ?',
    'YrqxG': 'INSERT INTO user_history (user_id, history_data, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
    'jbPXz': '观看记录已保存',
    'skvDk': function (lli, iliiil) {
      return lli !== iliiil;
    },
    'iiGMi': 'dIfkR',
    'DEizC': 'AvyBU',
    'hzJIE': '保存观看记录失败:',
    'sBUti': '保存观看记录失败'
  };
  try {
    const ll1i111i = Iiiiilii['body'];
    if (!ll1i111i['vod_id']) {
      if (IliiIIl['wBYhM'](IliiIIl['uWZSb'], IliiIIl['PZlRx']))
        liIill11['nickname'] && IliiIIl['Nyage'](llll1lIi['nickname']['length'], 20) && IiIIIll1['push'](IliiIIl['abcqW']);
      else
        return iiIiIl11['status'](400)['json']({
          'success': ![],
          'message': IliiIIl['JBNSG']
        });
    }
    const [iI1iI1I1] = await IIiIIII1['promise']()['execute'](IliiIIl['OCqZm'], [Iiiiilii['user']['id']]);
    let IlIlI1i = [];
    if (IliiIIl['Nyage'](iI1iI1I1['length'], 0) && iI1iI1I1[0]['history_data']) {
      if (IliiIIl['yIjnf'](IliiIIl['qKFku'], IliiIIl['nOlaT']))
        IlIlI1i = JSON['parse'](iI1iI1I1[0]['history_data']);
      else
        return I11iIiI1['json']({
          'success': ![],
          'message': IlIl1Ii[0]
        });
    }
    const l1ill1 = IlIlI1i['findIndex'](li1ll11 => li1ll11['vod_id'] === ll1i111i['vod_id']);
    IliiIIl['WLkxb'](l1ill1, -1) && IlIlI1i['splice'](l1ill1, 1), IlIlI1i['unshift'](ll1i111i), IliiIIl['Nyage'](IlIlI1i['length'], 12) && (IlIlI1i = IlIlI1i['slice'](0, 12)), IliiIIl['EtKnY'](iI1iI1I1['length'], 0) ? await IIiIIII1['promise']()['execute'](IliiIIl['DWOnD'], [
      JSON['stringify'](IlIlI1i),
      Iiiiilii['user']['id']
    ]) : await IIiIIII1['promise']()['execute'](IliiIIl['YrqxG'], [
      Iiiiilii['user']['id'],
      JSON['stringify'](IlIlI1i)
    ]), iiIiIl11['json']({
      'success': !![],
      'message': IliiIIl['jbPXz']
    });
  } catch (iIllIIiI) {
    if (IliiIIl['skvDk'](IliiIIl['iiGMi'], IliiIIl['DEizC']))
      console['error'](IliiIIl['hzJIE'], iIllIIiI), iiIiIl11['status'](500)['json']({
        'success': ![],
        'message': IliiIIl['sBUti']
      });
    else
      return iIl1IIl1['status'](403)['json']({
        'success': ![],
        'message': IliiIIl['rYoMg']
      });
  }
}), li11liiI['post']('/history/sync', iiiIll1, async (lil11Iil, iiiI1l1I) => {
  const lillIlii = {
    'TLzsm': '查询用户信息失败:',
    'MofBs': '服务器内部错误',
    'wBezQ': function (i11lii1l, IllliliI) {
      return i11lii1l !== IllliliI;
    },
    'HkiuX': 'kExnX',
    'Zvths': 'nxRKF',
    'UHFCy': function (illi1iI, IIiiiI1i) {
      return illi1iI !== IIiiiI1i;
    },
    'hqhgB': 'aDWKA',
    'AkGKy': 'gjUhH',
    'Venyg': function (iilllIll, IiiIili1) {
      return iilllIll > IiiIili1;
    },
    'Vxptj': function (l1li1ii1, l1IIl1ii) {
      return l1li1ii1 !== l1IIl1ii;
    },
    'cWndF': 'DwKTF',
    'XqqcG': function (l11iiIIi) {
      return l11iiIIi();
    },
    'PaUzw': '历史记录格式错误',
    'fpGzt': 'SELECT history_data FROM user_history WHERE user_id = ?',
    'bFjin': function (IliI1, Ii1Ill11) {
      return IliI1 > Ii1Ill11;
    },
    'LZDAl': function (I1iI1I11, IlIIliI1) {
      return I1iI1I11 > IlIIliI1;
    },
    'heOnE': 'UPDATE user_history SET history_data = ?, updated_at = NOW() WHERE user_id = ?',
    'VhECF': 'INSERT INTO user_history (user_id, history_data, created_at, updated_at) VALUES (?, ?, NOW(), NOW())',
    'OIDQB': '历史记录同步成功',
    'TyHnv': function (i1I1li1I, Illllii1) {
      return i1I1li1I === Illllii1;
    },
    'QuHIJ': 'YjioH',
    'WJawO': '同步历史记录失败:',
    'YEiID': '同步历史记录失败'
  };
  try {
    const {history: iillllII} = lil11Iil['body'];
    if (!Array['isArray'](iillllII))
      return iiiI1l1I['status'](400)['json']({
        'success': ![],
        'message': lillIlii['PaUzw']
      });
    const [ll1l1iII] = await IIiIIII1['promise']()['execute'](lillIlii['fpGzt'], [lil11Iil['user']['id']]);
    let I1liliII = [];
    lillIlii['bFjin'](ll1l1iII['length'], 0) && ll1l1iII[0]['history_data'] && (I1liliII = JSON['parse'](ll1l1iII[0]['history_data']));
    const iili1lIi = [...iillllII];
    I1liliII['forEach'](Ilil1I => {
      const iil11ii = {
        'bnzxV': lillIlii['TLzsm'],
        'vAjcC': lillIlii['MofBs']
      };
      if (lillIlii['wBezQ'](lillIlii['HkiuX'], lillIlii['Zvths'])) {
        const I1iliII = iillllII['find'](lliIllll => lliIllll['vod_id'] === Ilil1I['vod_id']);
        if (!I1iliII) {
          if (lillIlii['UHFCy'](lillIlii['hqhgB'], lillIlii['AkGKy']))
            iili1lIi['push'](Ilil1I);
          else
            return lliiiIl['error'](iil11ii['bnzxV'], lIII1ii1), II1lI1i['status'](500)['json']({
              'success': ![],
              'message': iil11ii['vAjcC']
            });
        } else {
          const llIl11iI = iili1lIi['findIndex'](II1I1Iii => II1I1Iii['vod_id'] === Ilil1I['vod_id']);
          lillIlii['wBezQ'](llIl11iI, -1) && lillIlii['Venyg'](Ilil1I['time'], iili1lIi[llIl11iI]['time']) && (lillIlii['Vxptj'](lillIlii['cWndF'], lillIlii['cWndF']) ? ll11lliI = iIllII1I['parse'](iillIli[0]['history_data']) : iili1lIi[llIl11iI] = Ilil1I);
        }
      } else
        i1111I1I = iiI1Iil['slice'](0, 12);
    }), iili1lIi['sort']((iIIl11I1, i1l11II1) => (i1l11II1['time'] || 0) - (iIIl11I1['time'] || 0));
    const I1i111ii = iili1lIi['slice'](0, 100);
    lillIlii['LZDAl'](ll1l1iII['length'], 0) ? await IIiIIII1['promise']()['execute'](lillIlii['heOnE'], [
      JSON['stringify'](I1i111ii),
      lil11Iil['user']['id']
    ]) : await IIiIIII1['promise']()['execute'](lillIlii['VhECF'], [
      lil11Iil['user']['id'],
      JSON['stringify'](I1i111ii)
    ]), iiiI1l1I['json']({
      'success': !![],
      'message': lillIlii['OIDQB'],
      'data': I1i111ii
    });
  } catch (llIilll1) {
    if (lillIlii['TyHnv'](lillIlii['QuHIJ'], lillIlii['QuHIJ']))
      console['error'](lillIlii['WJawO'], llIilll1), iiiI1l1I['status'](500)['json']({
        'success': ![],
        'message': lillIlii['YEiID']
      });
    else
      return IiiiIi1l['user'] = lIIi11Ii, lillIlii['XqqcG'](IIlIiiIl);
  }
}), li11liiI['put']('/history', iiiIll1, async (Ili1llIi, IliI111I) => {
  const Ii1Il1Ii = {
    'wDUPk': function (IIllI1I, i11liIII) {
      return IIllI1I !== i11liIII;
    },
    'NMWXQ': 'MSmoM',
    'DRBLq': '历史记录格式错误',
    'tBtgU': 'UPDATE user_history SET history_data = ?, updated_at = NOW() WHERE user_id = ?',
    'jGgEg': '历史记录已更新',
    'xnORT': '更新历史记录失败:',
    'KFZWp': '更新历史记录失败'
  };
  try {
    if (Ii1Il1Ii['wDUPk'](Ii1Il1Ii['NMWXQ'], Ii1Il1Ii['NMWXQ']))
      IIlillII[il11lIII] = Iii1Iil;
    else {
      const {history: Ill11Ili} = Ili1llIi['body'];
      if (!Array['isArray'](Ill11Ili))
        return IliI111I['status'](400)['json']({
          'success': ![],
          'message': Ii1Il1Ii['DRBLq']
        });
      await IIiIIII1['promise']()['execute'](Ii1Il1Ii['tBtgU'], [
        JSON['stringify'](Ill11Ili),
        Ili1llIi['user']['id']
      ]), IliI111I['json']({
        'success': !![],
        'message': Ii1Il1Ii['jGgEg'],
        'data': Ill11Ili
      });
    }
  } catch (iIi11ii) {
    console['error'](Ii1Il1Ii['xnORT'], iIi11ii), IliI111I['status'](500)['json']({
      'success': ![],
      'message': Ii1Il1Ii['KFZWp']
    });
  }
}), li11liiI['get']('/user-status', iiiIll1, async (l11iIIli, IIlIiIi) => {
  const IilIII = {
    'eSFzd': '密码加密失败:',
    'DKyZi': '服务器内部错误',
    'XHqwl': '用户名只能包含字母\u3001数字和下划线',
    'AYRLZ': function (l11IiI1i, lIil1lIi) {
      return l11IiI1i !== lIil1lIi;
    },
    'nhpjk': function (i111lil, lI1il1i1) {
      return i111lil > lI1il1i1;
    },
    'ZmTbp': 'SELECT is_vip, vip_expire_time FROM users WHERE id = ?',
    'GaCda': function (iiiilII1, liIi1iI1) {
      return iiiilII1 === liIi1iI1;
    },
    'KTeCq': 'wZGum',
    'PUtCp': 'CgJvz',
    'IlqDQ': '用户不存在',
    'qSnwr': function (i1III, illlIli1) {
      return i1III && illlIli1;
    },
    'IGkpo': function (lilliIl1, Iliil1l) {
      return lilliIl1 < Iliil1l;
    },
    'jzCDS': function (ll1Ilil1, iIi1l1Il) {
      return ll1Ilil1 !== iIi1l1Il;
    },
    'MvhSE': 'iXvsF',
    'XFpXS': 'EGrIq',
    'uSgDP': 'UPDATE users SET is_vip = 0 WHERE id = ?',
    'vktSs': 'BJGfv',
    'fGnYD': '获取用户会员状态失败:',
    'sFIkX': '获取用户会员状态失败'
  };
  try {
    const [ll1Ii1Ii] = await IIiIIII1['promise']()['query'](IilIII['ZmTbp'], [l11iIIli['user']['id']]);
    if (IilIII['GaCda'](ll1Ii1Ii['length'], 0))
      return IilIII['GaCda'](IilIII['KTeCq'], IilIII['PUtCp']) ? (i1IIl1l['error'](IilIII['eSFzd'], IIlIlIi), iiIlllIi['status'](500)['json']({
        'success': ![],
        'message': IilIII['DKyZi']
      })) : IIlIiIi['json']({
        'success': ![],
        'message': IilIII['IlqDQ']
      });
    const il1IiI = ll1Ii1Ii[0], l11lIi11 = new Date();
    let iIII1iII = IilIII['GaCda'](il1IiI['is_vip'], 1), i11liIlI = il1IiI['vip_expire_time'];
    IilIII['qSnwr'](iIII1iII, i11liIlI) && IilIII['IGkpo'](new Date(i11liIlI), l11lIi11) && (IilIII['jzCDS'](IilIII['MvhSE'], IilIII['XFpXS']) ? (await IIiIIII1['promise']()['query'](IilIII['uSgDP'], [l11iIIli['user']['id']]), iIII1iII = ![]) : ill1iIl1['push'](IilIII['XHqwl'])), IIlIiIi['json']({
      'success': !![],
      'is_vip': iIII1iII,
      'vip_expire_time': i11liIlI
    });
  } catch (l1Iiii1i) {
    if (IilIII['AYRLZ'](IilIII['vktSs'], IilIII['vktSs'])) {
      const I1il1llI = II1iI11i['findIndex'](IIl1iIlI => IIl1iIlI['vod_id'] === I1iillI1['vod_id']);
      IilIII['AYRLZ'](I1il1llI, -1) && IilIII['nhpjk'](li11IiIi['time'], iIIIl11I[I1il1llI]['time']) && (IIII1l1I[I1il1llI] = iilI1i1);
    } else
      console['error'](IilIII['fGnYD'], l1Iiii1i), IIlIiIi['status'](500)['json']({
        'success': ![],
        'message': IilIII['sFIkX']
      });
  }
}), li11liiI['post']('/redeem', iiiIll1, async (i11Ii1l1, I1liilil) => {
  const lilI1Ii1 = {
    'RrNgv': '用户名长度必须在3-20个字符之间',
    'WZSxf': '用户名只能包含字母\u3001数字和下划线',
    'WnzJA': '请输入兑换码',
    'Zsrxz': 'SELECT * FROM card_keys WHERE card_key = ?',
    'JGzHi': function (iI1I1IiI, il1iIII1) {
      return iI1I1IiI === il1iIII1;
    },
    'prlsv': '兑换码无效',
    'QqRez': '该兑换码已被使用',
    'AhmIH': 'SELECT is_vip, vip_expire_time FROM users WHERE id = ?',
    'svMFP': function (iiilIlil, lII1li) {
      return iiilIlil === lII1li;
    },
    'vlEFQ': 'JhjeQ',
    'CCmtD': '用户不存在',
    'zAHnL': function (llIIIl11, Ii1IlII1) {
      return llIIIl11 === Ii1IlII1;
    },
    'OkmoD': function (illIlI1l, lIili1) {
      return illIlI1l > lIili1;
    },
    'ilUfS': function (lI1IlllI, iI1llIII) {
      return lI1IlllI + iI1llIII;
    },
    'GMBjD': function (Iil1IIl1, ll1lIIi1) {
      return Iil1IIl1 !== ll1lIIi1;
    },
    'hnPal': 'cuJmx',
    'gFXfP': function (IlIii, Ill11lli) {
      return IlIii + Ill11lli;
    },
    'aBcBe': '4|3|2|1|0',
    'KBtSZ': 'UPDATE card_keys SET status = 1, used_by = ?, used_at = NOW() WHERE id = ? AND status = 0',
    'VqcDO': 'UPDATE users SET is_vip = 1, vip_expire_time = ? WHERE id = ?',
    'pKlvP': function (l1lIiiil, li1lll11) {
      return l1lIiiil === li1lll11;
    },
    'qbSHb': 'kJogI',
    'JOjbx': 'MgOom',
    'AvaHV': '开通会员失败:',
    'gVJXk': '开通会员失败'
  };
  try {
    const {card_key: IIiii1ll} = i11Ii1l1['body'];
    // 安全修复：卡密必须是字符串，拒绝对象/数组等非字符串参数，
    // 否则 mysql2 会把对象渲染成列表达式造成恒真匹配（无卡白嫖会员）。
    if (typeof IIiii1ll !== 'string' || !IIiii1ll.trim())
      return I1liilil['json']({
        'success': ![],
        'message': lilI1Ii1['WnzJA']
      });
    const [lll1l1l1] = await IIiIIII1['promise']()['query'](lilI1Ii1['Zsrxz'], [IIiii1ll]);
    if (lilI1Ii1['JGzHi'](lll1l1l1['length'], 0))
      return I1liilil['json']({
        'success': ![],
        'message': lilI1Ii1['prlsv']
      });
    const illlli1l = lll1l1l1[0];
    if (lilI1Ii1['JGzHi'](illlli1l['status'], 1))
      return I1liilil['json']({
        'success': ![],
        'message': lilI1Ii1['QqRez']
      });
    const [Il1lIiiI] = await IIiIIII1['promise']()['query'](lilI1Ii1['AhmIH'], [i11Ii1l1['user']['id']]);
    if (lilI1Ii1['JGzHi'](Il1lIiiI['length'], 0)) {
      if (lilI1Ii1['svMFP'](lilI1Ii1['vlEFQ'], lilI1Ii1['vlEFQ']))
        return I1liilil['json']({
          'success': ![],
          'message': lilI1Ii1['CCmtD']
        });
      else
        lliiIIll['json']({
          'success': !![],
          'valid': !![]
        });
    }
    const iIiIli11 = Il1lIiiI[0], i1ilIlII = new Date();
    let IIlIIl1i;
    lilI1Ii1['zAHnL'](iIiIli11['is_vip'], 1) && iIiIli11['vip_expire_time'] && lilI1Ii1['OkmoD'](new Date(iIiIli11['vip_expire_time']), i1ilIlII) ? (IIlIIl1i = new Date(iIiIli11['vip_expire_time']), IIlIIl1i['setDate'](lilI1Ii1['ilUfS'](IIlIIl1i['getDate'](), illlli1l['days']))) : lilI1Ii1['GMBjD'](lilI1Ii1['hnPal'], lilI1Ii1['hnPal']) ? i1lil1lI['push'](lilI1Ii1['RrNgv']) : (IIlIIl1i = new Date(), IIlIIl1i['setDate'](lilI1Ii1['gFXfP'](IIlIIl1i['getDate'](), illlli1l['days'])));
    const liI1iIl = await IIiIIII1['promise']()['getConnection']();
    await liI1iIl['beginTransaction']();
    try {
      const lI11iiil = lilI1Ii1['aBcBe']['split']('|');
      let I1iIlil1 = 0;
      while (!![]) {
        switch (lI11iiil[I1iIlil1++]) {
        case '0':
          I1liilil['json']({
            'success': !![],
            'message': '恭喜\uFF01成功开通 ' + illlli1l['days'] + ' 天会员',
            'vip_expire_time': IIlIIl1i
          });
          continue;
        case '1':
          liI1iIl['release']();
          continue;
        case '2':
          await liI1iIl['commit']();
          continue;
        case '3': {
          var lI1iiIl1 = await liI1iIl['query'](lilI1Ii1['KBtSZ'], [
            i11Ii1l1['user']['id'],
            illlli1l['id']
          ]);
          const lIIIl1l1 = lI1iiIl1 && lI1iiIl1[0];
          if (!lIIIl1l1 || lIIIl1l1['affectedRows'] === 0)
            throw Object.assign(new Error('兑换码已被占用'), {
              code: 'CARD_ALREADY_USED'
            });
          continue;
        }
        case '4':
          await liI1iIl['query'](lilI1Ii1['VqcDO'], [
            IIlIIl1i,
            i11Ii1l1['user']['id']
          ]);
          continue;
        }
        break;
      }
    } catch (liili1I1) {
      if (lilI1Ii1['pKlvP'](lilI1Ii1['qbSHb'], lilI1Ii1['JOjbx']))
        IIiIiil['push'](lilI1Ii1['WZSxf']);
      else {
        await liI1iIl['rollback'](), liI1iIl['release']();
        if (liili1I1 && liili1I1['code'] === 'CARD_ALREADY_USED')
          return I1liilil['json']({
            'success': ![],
            'message': '该兑换码已被使用'
          });
        throw liili1I1;
      }
    }
  } catch (lliii111) {
    console['error'](lilI1Ii1['AvaHV'], lliii111), I1liilil['status'](500)['json']({
      'success': ![],
      'message': lilI1Ii1['gVJXk']
    });
  }
}), module['exports'] = li11liiI;
