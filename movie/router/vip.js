const li1ll1il = require('express'), Ilili1ii = li1ll1il['Router'](), {db: iI1l1111} = require('../db/index'), ll1i1I1i = require('crypto'), {authenticateAdmin: i1iiiIl} = require('../middleware/adminAuth');
function I1I1IiIl() {
  const l1iIIl1i = { 'EiUbK': 'hex' };
  return ll1i1I1i['randomBytes'](12)['toString'](l1iIIl1i['EiUbK'])['toUpperCase']();
}
;
Ilili1ii['get']('/cards', i1iiiIl, async (i1il1Ii, lilI1ii) => {
  const IIiI1iIi = {
    'OJRWv': 'hex',
    'eyFgj': function (iiI1li, i11Iilii) {
      return iiI1li * i11Iilii;
    },
    'uRLkP': function (Ilill1li, l1i1llli) {
      return Ilill1li - l1i1llli;
    },
    'FPFMZ': 'SELECT c.*, u.username as used_by_username FROM card_keys c LEFT JOIN users u ON c.used_by = u.id',
    'KzGmf': 'SELECT COUNT(*) as total FROM card_keys',
    'smNhB': function (l1I11I, lIi111l) {
      return l1I11I !== lIi111l;
    },
    'YiiTg': ' WHERE c.status = ?',
    'CjSvr': ' WHERE status = ?',
    'VGXcR': function (i11lI1l, liiIIll1) {
      return i11lI1l(liiIIll1);
    },
    'NYIsb': ' ORDER BY c.created_at DESC LIMIT ? OFFSET ?',
    'ZKLSz': function (Ill1II, i1liii11) {
      return Ill1II(i1liii11);
    },
    'HgNFH': 'SELECT COUNT(*) as unused FROM card_keys WHERE status = 0',
    'jJgmE': 'SELECT COUNT(*) as used FROM card_keys WHERE status = 1',
    'HlZMj': function (I1I1ii1l, I11liil1) {
      return I1I1ii1l(I11liil1);
    },
    'smMPK': function (ilIli11l, IIilil) {
      return ilIli11l(IIilil);
    },
    'iGuyz': function (Ili1ili1, iIlI1i1l) {
      return Ili1ili1 === iIlI1i1l;
    },
    'zWdwU': 'aZlvZ',
    'ElgIF': 'TNgYZ',
    'WONJi': '获取卡密列表失败:',
    'oUtUk': '获取卡密列表失败'
  };
  try {
    const {
        page: page = 1,
        pageSize: pageSize = 10,
        status: status = ''
      } = i1il1Ii['query'], ll1i111I = IIiI1iIi['eyFgj'](IIiI1iIi['uRLkP'](page, 1), pageSize);
    let l1lIlil1 = IIiI1iIi['FPFMZ'], Ii11ilii = IIiI1iIi['KzGmf'];
    const liIliiII = [], i1I1lIII = [];
    IIiI1iIi['smNhB'](status, '') && (l1lIlil1 += IIiI1iIi['YiiTg'], Ii11ilii += IIiI1iIi['CjSvr'], liIliiII['push'](IIiI1iIi['VGXcR'](parseInt, status)), i1I1lIII['push'](IIiI1iIi['VGXcR'](parseInt, status)));
    l1lIlil1 += IIiI1iIi['NYIsb'], liIliiII['push'](IIiI1iIi['ZKLSz'](parseInt, pageSize), IIiI1iIi['ZKLSz'](parseInt, ll1i111I));
    const [li11ilIi] = await iI1l1111['promise']()['query'](l1lIlil1, liIliiII), [Iii1i1] = await iI1l1111['promise']()['query'](Ii11ilii, i1I1lIII), [[ilIlIlI]] = await iI1l1111['promise']()['query'](IIiI1iIi['KzGmf']), [[lI11ii1I]] = await iI1l1111['promise']()['query'](IIiI1iIi['HgNFH']), [[il1ili1l]] = await iI1l1111['promise']()['query'](IIiI1iIi['jJgmE']);
    lilI1ii['json']({
      'success': !![],
      'data': li11ilIi,
      'total': Iii1i1[0]['total'],
      'overall_total': ilIlIlI['total'],
      'stats': {
        'used': il1ili1l['used'],
        'unused': lI11ii1I['unused']
      },
      'page': IIiI1iIi['HlZMj'](parseInt, page),
      'pageSize': IIiI1iIi['smMPK'](parseInt, pageSize)
    });
  } catch (lllII111) {
    if (IIiI1iIi['iGuyz'](IIiI1iIi['zWdwU'], IIiI1iIi['ElgIF']))
      return ilIi1111['randomBytes'](12)['toString'](IIiI1iIi['OJRWv'])['toUpperCase']();
    else
      console['error'](IIiI1iIi['WONJi'], lllII111), lilI1ii['status'](500)['json']({
        'success': ![],
        'message': IIiI1iIi['oUtUk']
      });
  }
}), Ilili1ii['post']('/cards/generate', i1iiiIl, async (ll1I1i1, lII11lii) => {
  const lii1lil1 = {
    'yYRyX': ' WHERE c.status = ?',
    'aWsir': ' WHERE status = ?',
    'gNEMh': function (ilIllli1, lllIi1li) {
      return ilIllli1(lllIi1li);
    },
    'WYyHQ': function (I1IiiiII, l1li11l1) {
      return I1IiiiII !== l1li11l1;
    },
    'aLyqu': 'YfcWe',
    'pUQej': function (IIili1l1, I1IIllIi) {
      return IIili1l1 < I1IIllIi;
    },
    'Ntdmq': '请输入有效的天数',
    'EmBlU': function (III1li1, I1II1II) {
      return III1li1 > I1II1II;
    },
    'zICxb': '生成数量必须在1-100之间',
    'btqcD': function (lIili1il) {
      return lIili1il();
    },
    'nXGVt': 'INSERT INTO card_keys (card_key, days, remark) VALUES ?',
    'FgmxA': '生成卡密失败:',
    'ACMDI': '生成卡密失败'
  };
  try {
    if (lii1lil1['WYyHQ'](lii1lil1['aLyqu'], lii1lil1['aLyqu']))
      Il111i1I += lii1lil1['yYRyX'], i1iiIi1l += lii1lil1['aWsir'], lli1IiiI['push'](lii1lil1['gNEMh'](l1I1I1ii, iIll11Il)), iIIlili1['push'](lii1lil1['gNEMh'](iIillIll, iIiilIIl));
    else {
      const {
        count: count = 1,
        days: ll1iilIl,
        remark: remark = ''
      } = ll1I1i1['body'];
      if (!ll1iilIl || lii1lil1['pUQej'](ll1iilIl, 1))
        return lII11lii['json']({
          'success': ![],
          'message': lii1lil1['Ntdmq']
        });
      if (lii1lil1['pUQej'](count, 1) || lii1lil1['EmBlU'](count, 100))
        return lII11lii['json']({
          'success': ![],
          'message': lii1lil1['zICxb']
        });
      const iIIIiill = [], lIi1l1i1 = [];
      for (let iI11llll = 0; lii1lil1['pUQej'](iI11llll, count); iI11llll++) {
        const Iii1ilII = lii1lil1['btqcD'](I1I1IiIl);
        iIIIiill['push'](Iii1ilII), lIi1l1i1['push']([
          Iii1ilII,
          ll1iilIl,
          remark
        ]);
      }
      const ll1IIiil = lii1lil1['nXGVt'];
      await iI1l1111['promise']()['query'](ll1IIiil, [lIi1l1i1]), lII11lii['json']({
        'success': !![],
        'message': '成功生成 ' + count + ' 个卡密',
        'cards': iIIIiill
      });
    }
  } catch (iIIllIII) {
    console['error'](lii1lil1['FgmxA'], iIIllIII), lII11lii['status'](500)['json']({
      'success': ![],
      'message': lii1lil1['ACMDI']
    });
  }
}), Ilili1ii['post']('/cards', i1iiiIl, async (lliiI1l, li1i11II) => {
  const l1iI1lIl = {
    'HTFtj': '天数不能为空',
    'cQIhO': function (lliIllI) {
      return lliIllI();
    },
    'gBdmC': 'SELECT id FROM card_keys WHERE card_key = ?',
    'TTjrx': function (Il1I11I, i1lIIlli) {
      return Il1I11I > i1lIIlli;
    },
    'PsYnN': '卡密已存在',
    'bQnIQ': 'INSERT INTO card_keys (card_key, days, remark) VALUES (?, ?, ?)',
    'AMUPH': '卡密添加成功',
    'Acsdn': '添加卡密失败:',
    'FXCQK': '添加卡密失败'
  };
  try {
    const {
      card_key: Ilil1l1i,
      days: iii1l,
      remark: remark = ''
    } = lliiI1l['body'];
    if (!iii1l)
      return li1i11II['json']({
        'success': ![],
        'message': l1iI1lIl['HTFtj']
      });
    const Ii1i1IlI = Ilil1l1i || l1iI1lIl['cQIhO'](I1I1IiIl), [iiIlillI] = await iI1l1111['promise']()['query'](l1iI1lIl['gBdmC'], [Ii1i1IlI]);
    if (l1iI1lIl['TTjrx'](iiIlillI['length'], 0))
      return li1i11II['json']({
        'success': ![],
        'message': l1iI1lIl['PsYnN']
      });
    const iIli11lI = l1iI1lIl['bQnIQ'];
    await iI1l1111['promise']()['query'](iIli11lI, [
      Ii1i1IlI,
      iii1l,
      remark
    ]), li1i11II['json']({
      'success': !![],
      'message': l1iI1lIl['AMUPH'],
      'card_key': Ii1i1IlI
    });
  } catch (iI1l11II) {
    console['error'](l1iI1lIl['Acsdn'], iI1l11II), li1i11II['status'](500)['json']({
      'success': ![],
      'message': l1iI1lIl['FXCQK']
    });
  }
}), Ilili1ii['put']('/cards/:id', i1iiiIl, async (I1l1i11, II1I1iII) => {
  const l11I11II = {
    'XDuGh': '删除卡密失败:',
    'QvzGc': '删除卡密失败',
    'cCFtt': '卡密不存在',
    'BhqgC': 'SELECT * FROM card_keys WHERE id = ?',
    'wBYyY': function (IIliI11l, ll11lIIi) {
      return IIliI11l === ll11lIIi;
    },
    'KCkfv': function (IiI1I1il, I1IlilI1) {
      return IiI1I1il !== I1IlilI1;
    },
    'CpEJh': function (lilIIiiI, lIi1IlIl) {
      return lilIIiiI !== lIi1IlIl;
    },
    'Ucjno': '已使用的卡密不能修改天数',
    'ZkZwg': 'days = ?',
    'Cnicr': function (IlillI11, i11IilI) {
      return IlillI11 !== i11IilI;
    },
    'gnEbZ': 'remark = ?',
    'StZBO': function (liI1Ii11, i111IiiI) {
      return liI1Ii11 !== i111IiiI;
    },
    'dyQfK': 'status = ?',
    'bggPy': function (i11lIiI, iIlIl1Ii) {
      return i11lIiI === iIlIl1Ii;
    },
    'dNACq': 'nfPqh',
    'IIKXW': 'ecUUm',
    'VTbTO': '没有要更新的内容',
    'xonME': '卡密更新成功',
    'wbaYD': 'Hmhhj',
    'KoHuh': 'iGpUy',
    'kLIlx': '修改卡密失败:',
    'NsSKU': '修改卡密失败'
  };
  try {
    const {id: i11i1iIl} = I1l1i11['params'], {
        days: I1l1iII,
        remark: i111lIIl,
        status: li11i111
      } = I1l1i11['body'], [il1I1l1I] = await iI1l1111['promise']()['query'](l11I11II['BhqgC'], [i11i1iIl]);
    if (l11I11II['wBYyY'](il1I1l1I['length'], 0))
      return II1I1iII['json']({
        'success': ![],
        'message': l11I11II['cCFtt']
      });
    if (l11I11II['wBYyY'](il1I1l1I[0]['status'], 1) && l11I11II['KCkfv'](I1l1iII, undefined) && l11I11II['CpEJh'](I1l1iII, il1I1l1I[0]['days']))
      return II1I1iII['json']({
        'success': ![],
        'message': l11I11II['Ucjno']
      });
    const iil111i = [], I111IiI = [];
    l11I11II['CpEJh'](I1l1iII, undefined) && (iil111i['push'](l11I11II['ZkZwg']), I111IiI['push'](I1l1iII));
    l11I11II['Cnicr'](i111lIIl, undefined) && (iil111i['push'](l11I11II['gnEbZ']), I111IiI['push'](i111lIIl));
    l11I11II['StZBO'](li11i111, undefined) && l11I11II['wBYyY'](il1I1l1I[0]['status'], 0) && (iil111i['push'](l11I11II['dyQfK']), I111IiI['push'](li11i111));
    if (l11I11II['bggPy'](iil111i['length'], 0)) {
      if (l11I11II['bggPy'](l11I11II['dNACq'], l11I11II['IIKXW']))
        liIilIIi['error'](l11I11II['XDuGh'], iI111), liI1l['status'](500)['json']({
          'success': ![],
          'message': l11I11II['QvzGc']
        });
      else
        return II1I1iII['json']({
          'success': ![],
          'message': l11I11II['VTbTO']
        });
    }
    I111IiI['push'](i11i1iIl);
    const II1iiI1l = 'UPDATE card_keys SET ' + iil111i['join'](', ') + ' WHERE id = ?';
    await iI1l1111['promise']()['query'](II1iiI1l, I111IiI), II1I1iII['json']({
      'success': !![],
      'message': l11I11II['xonME']
    });
  } catch (lIil1ii) {
    if (l11I11II['bggPy'](l11I11II['wbaYD'], l11I11II['KoHuh']))
      return lIl1i111['json']({
        'success': ![],
        'message': l11I11II['cCFtt']
      });
    else
      console['error'](l11I11II['kLIlx'], lIil1ii), II1I1iII['status'](500)['json']({
        'success': ![],
        'message': l11I11II['NsSKU']
      });
  }
}), Ilili1ii['delete']('/cards/:id', i1iiiIl, async (lilI1iIi, I11ii1Ii) => {
  const i1IiiiII = {
    'QHQwZ': '卡密不存在',
    'UziXw': '添加卡密失败:',
    'ouWop': '添加卡密失败',
    'znGhs': 'status = ?',
    'QqXgx': function (liI11IiI, l11Il1il) {
      return liI11IiI !== l11Il1il;
    },
    'iewdR': 'TCvnH',
    'coutV': 'DELETE FROM card_keys WHERE id = ?',
    'xwQfv': function (liIl1l1i, liilIiIi) {
      return liIl1l1i === liilIiIi;
    },
    'AHETa': function (ilIi1I1i, iI11IiI) {
      return ilIi1I1i === iI11IiI;
    },
    'izuaU': 'kwzkN',
    'lpfXl': '卡密删除成功',
    'TEMih': 'DCQOe',
    'fTiqo': 'EqltL',
    'jbqgu': '删除卡密失败:',
    'IXLFM': '删除卡密失败'
  };
  try {
    if (i1IiiiII['QqXgx'](i1IiiiII['iewdR'], i1IiiiII['iewdR']))
      return lI1II111['json']({
        'success': ![],
        'message': i1IiiiII['QHQwZ']
      });
    else {
      const {id: i1I1l} = lilI1iIi['params'], [Il1i1Ill] = await iI1l1111['promise']()['query'](i1IiiiII['coutV'], [i1I1l]);
      if (i1IiiiII['xwQfv'](Il1i1Ill['affectedRows'], 0)) {
        if (i1IiiiII['AHETa'](i1IiiiII['izuaU'], i1IiiiII['izuaU']))
          return I11ii1Ii['json']({
            'success': ![],
            'message': i1IiiiII['QHQwZ']
          });
        else
          l1lI1lI1['error'](i1IiiiII['UziXw'], lIl1illl), liIIi1i['status'](500)['json']({
            'success': ![],
            'message': i1IiiiII['ouWop']
          });
      }
      I11ii1Ii['json']({
        'success': !![],
        'message': i1IiiiII['lpfXl']
      });
    }
  } catch (i11lIiII) {
    i1IiiiII['QqXgx'](i1IiiiII['TEMih'], i1IiiiII['fTiqo']) ? (console['error'](i1IiiiII['jbqgu'], i11lIiII), I11ii1Ii['status'](500)['json']({
      'success': ![],
      'message': i1IiiiII['IXLFM']
    })) : (liill1l1['push'](i1IiiiII['znGhs']), IlI1liil['push'](i11Ii1i1));
  }
}), Ilili1ii['post']('/cards/batch-delete', i1iiiIl, async (l1lIII1i, lllliii1) => {
  const IlilIliI = {
    'wWKqD': '设置用户VIP失败:',
    'tIdzm': '设置用户VIP失败',
    'YJRIk': '用户不存在',
    'PXjar': function (lill1il1, IliI1ill) {
      return lill1il1 !== IliI1ill;
    },
    'ZmNWe': 'iAODg',
    'vNIfp': 'qVOml',
    'frwbG': function (ll1111Ii, lIIlll1l) {
      return ll1111Ii === lIIlll1l;
    },
    'uJsKn': function (I1Iiill, Illi1il1) {
      return I1Iiill === Illi1il1;
    },
    'ZWdID': 'ocrWv',
    'sFmKf': '请选择要删除的卡密',
    'uAOMg': function (IlIiilII, I1I1lI1I) {
      return IlIiilII !== I1I1lI1I;
    },
    'SzSjV': 'XbeIQ',
    'bBVer': 'VXlIt',
    'jUNxo': '批量删除卡密失败:',
    'NKMTa': '批量删除卡密失败'
  };
  try {
    if (IlilIliI['PXjar'](IlilIliI['ZmNWe'], IlilIliI['vNIfp'])) {
      const {ids: I11ll1i1} = l1lIII1i['body'];
      if (!I11ll1i1 || !Array['isArray'](I11ll1i1) || IlilIliI['frwbG'](I11ll1i1['length'], 0)) {
        if (IlilIliI['uJsKn'](IlilIliI['ZWdID'], IlilIliI['ZWdID']))
          return lllliii1['json']({
            'success': ![],
            'message': IlilIliI['sFmKf']
          });
        else
          iiill11i = new Il11Iil(l1iIii1I[0]['vip_expire_time']);
      }
      const IiIi11II = I11ll1i1['map'](() => '?')['join'](','), ii1ll1iI = 'DELETE FROM card_keys WHERE id IN (' + IiIi11II + ')', [ilIIIIIl] = await iI1l1111['promise']()['query'](ii1ll1iI, I11ll1i1);
      lllliii1['json']({
        'success': !![],
        'message': '成功删除 ' + ilIIIIIl['affectedRows'] + ' 个卡密'
      });
    } else
      il1II111['error'](IlilIliI['wWKqD'], iillIi1l), IiIiiIIl['status'](500)['json']({
        'success': ![],
        'message': IlilIliI['tIdzm']
      });
  } catch (il1iI11) {
    if (IlilIliI['uAOMg'](IlilIliI['SzSjV'], IlilIliI['bBVer']))
      console['error'](IlilIliI['jUNxo'], il1iI11), lllliii1['status'](500)['json']({
        'success': ![],
        'message': IlilIliI['NKMTa']
      });
    else
      return i11i1i['json']({
        'success': ![],
        'message': IlilIliI['YJRIk']
      });
  }
}), Ilili1ii['put']('/admin/user-vip/:userId', i1iiiIl, async (i1llI1iI, ililiill) => {
  const llIl1lI1 = {
    'KfLtW': '批量删除卡密失败:',
    'Inojj': '批量删除卡密失败',
    'awRHU': '修改卡密失败:',
    'ZvseB': '修改卡密失败',
    'EMjmR': 'SELECT id FROM users WHERE id = ?',
    'xtZVy': function (lIiIiiii, IIIIIil1) {
      return lIiIiiii === IIIIIil1;
    },
    'bpuAJ': '用户不存在',
    'HVFFB': function (I1I1l1l1, lIiilIii) {
      return I1I1l1l1 > lIiilIii;
    },
    'ZBpnr': 'SELECT vip_expire_time FROM users WHERE id = ?',
    'LDJdy': function (iI11Ill1, l1l1l1ll) {
      return iI11Ill1 > l1l1l1ll;
    },
    'QNxbW': function (I11lIi11, liliII1) {
      return I11lIi11 !== liliII1;
    },
    'AOuEn': 'JiMsd',
    'ZhtpB': 'fBdlG',
    'wDnYk': function (lliiilI1, l1ill1l) {
      return lliiilI1 + l1ill1l;
    },
    'cAVMk': function (ii11Il1l, i1IiIli1) {
      return ii11Il1l * i1IiIli1;
    },
    'SLnJl': function (llIiI1ll, llIl1iI1) {
      return llIiI1ll * llIl1iI1;
    },
    'fSqPX': function (I1l11ll1, ii1li1i) {
      return I1l11ll1 * ii1li1i;
    },
    'FjzJd': function (ii1IIl, il11IiI) {
      return ii1IIl * il11IiI;
    },
    'IgIYw': 'UPDATE users SET is_vip = 1, vip_expire_time = ? WHERE id = ?',
    'nCxST': function (lll1ii, i1i1Il1l) {
      return lll1ii !== i1i1Il1l;
    },
    'YmplP': 'WCHnk',
    'kYria': 'qzRGl',
    'pFqYT': 'UPDATE users SET is_vip = 0, vip_expire_time = NULL WHERE id = ?',
    'SmjGp': '已取消用户VIP',
    'TsdwA': '设置用户VIP失败:',
    'UZCkl': '设置用户VIP失败'
  };
  try {
    const {userId: i1lll1Il} = i1llI1iI['params'], {
        is_vip: IllIllii,
        vip_days: II1lilI1,
        reset: l1iii1l1
      } = i1llI1iI['body'], [l1iIilII] = await iI1l1111['promise']()['query'](llIl1lI1['EMjmR'], [i1lll1Il]);
    if (llIl1lI1['xtZVy'](l1iIilII['length'], 0))
      return ililiill['json']({
        'success': ![],
        'message': llIl1lI1['bpuAJ']
      });
    if (IllIllii && llIl1lI1['HVFFB'](II1lilI1, 0)) {
      const lIi11ll1 = new Date();
      let llIl1iIi = lIi11ll1;
      if (!l1iii1l1) {
        const [i1li1lIl] = await iI1l1111['promise']()['query'](llIl1lI1['ZBpnr'], [i1lll1Il]);
        i1li1lIl[0]['vip_expire_time'] && llIl1lI1['LDJdy'](new Date(i1li1lIl[0]['vip_expire_time']), lIi11ll1) && (llIl1lI1['QNxbW'](llIl1lI1['AOuEn'], llIl1lI1['ZhtpB']) ? llIl1iIi = new Date(i1li1lIl[0]['vip_expire_time']) : (lliliIIl['error'](llIl1lI1['KfLtW'], ll1lIIil), lI1l111I['status'](500)['json']({
          'success': ![],
          'message': llIl1lI1['Inojj']
        })));
      }
      const lliil1ll = new Date(llIl1lI1['wDnYk'](llIl1iIi['getTime'](), llIl1lI1['cAVMk'](llIl1lI1['SLnJl'](llIl1lI1['fSqPX'](llIl1lI1['FjzJd'](II1lilI1, 24), 60), 60), 1000)));
      await iI1l1111['promise']()['query'](llIl1lI1['IgIYw'], [
        lliil1ll,
        i1lll1Il
      ]), ililiill['json']({
        'success': !![],
        'message': l1iii1l1 ? '已将用户VIP时长修改为 ' + II1lilI1 + ' 天' : '已为用户开通 ' + II1lilI1 + ' 天会员',
        'vip_expire_time': lliil1ll
      });
    } else
      llIl1lI1['nCxST'](llIl1lI1['YmplP'], llIl1lI1['kYria']) ? (await iI1l1111['promise']()['query'](llIl1lI1['pFqYT'], [i1lll1Il]), ililiill['json']({
        'success': !![],
        'message': llIl1lI1['SmjGp']
      })) : (ll1i1l11['error'](llIl1lI1['awRHU'], II1Ii1l), l1iIlliI['status'](500)['json']({
        'success': ![],
        'message': llIl1lI1['ZvseB']
      }));
  } catch (i11iIIIl) {
    console['error'](llIl1lI1['TsdwA'], i11iIIIl), ililiill['status'](500)['json']({
      'success': ![],
      'message': llIl1lI1['UZCkl']
    });
  }
}), module['exports'] = Ilili1ii;
