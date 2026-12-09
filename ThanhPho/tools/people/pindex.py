"""Gộp roster.json + số liệu dựng (từng <id>.json) thành data/people.json cho trò chơi, kèm mô tả tiếng Việt.
Chạy: python pindex.py roster.json builddir ../../data/people.json"""
import json, os, sys

TOP = dict(tee='áo phông', polo='áo polo', shirt='áo sơ mi', tank='áo ba lỗ', baba='áo bà ba', blouse='áo cánh',
           jacket='áo khoác', sunjacket='áo chống nắng', hoodie='áo hoodie', aodai='áo dài')
BOT = dict(trousers='quần âu', jeans='quần bò', shorts='quần soóc', wide='quần ống rộng')
SKIRT = dict(pencil='chân váy bút chì', school='chân váy đồng phục', flare='chân váy xoè', sun='váy chống nắng', aodai='tà áo dài')
SHOE = dict(flipflop='dép tông', sandal='dép quai hậu', slipper='dép lê', shoes01='giày thể thao', shoes02='giày vải',
            shoes03='giày da', shoes04='giày nữ', shoes05='giày tây', shoes06='giày lười')
ACC = dict(helmet='mũ bảo hiểm', cap='mũ lưỡi trai', non_coi='nón cối', non_la='nón lá', mask='khẩu trang', glasses='kính cận',
           sunglasses='kính râm', backpack='ba lô', crossbag='túi đeo chéo', handbag='túi xách', watch='đồng hồ', towel='khăn vắt vai')
PAT = dict(stripe='kẻ sọc', plaid='kẻ ô', check='caro', floral='hoa', dot='chấm bi', denim='', knit='', linen='vải đũi', plain='')
ROLE = dict(driver_green='Tài xế công nghệ áo xanh lá', driver_yellow='Tài xế công nghệ áo vàng-đen', xe_om='Xe ôm truyền thống')
SLEEVE = lambda s: '' if s is None else 'không tay' if s < 0.05 else 'cộc tay' if s < 1.3 else 'dài tay'


def describe(p):
    parts = []
    for o in p['outfit']:
        if o['k'] == 'top':
            t = TOP[o['kind']]
            if o['kind'] not in ('tank', 'aodai', 'jacket', 'sunjacket', 'baba'): t += ' ' + SLEEVE(o['sleeve'])
            if PAT.get(o['pat']): t += ' ' + PAT[o['pat']]
            parts.append(t)
        elif o['k'] == 'bottom':
            t = BOT[o['kind']] if o['leg'] > 1.3 or o['kind'] != 'wide' else 'quần lửng'
            if o['kind'] == 'trousers' and o['leg'] < 1.3: t = 'quần lửng'
            parts.append(t)
        else:
            parts.append(SKIRT[o['kind']])
    parts.append(SHOE[p['shoes']['k']])
    parts += [ACC[a['k']] for a in p['acc'] if a['k'] in ACC]
    return ', '.join(parts)


def main():
    roster, bdir, out = sys.argv[1:4]
    people = json.load(open(roster))
    res = []
    for p in people:
        mp = os.path.join(bdir, p['id'] + '.json')
        meta = json.load(open(mp)) if os.path.exists(mp) else {}
        res.append(dict(id=p['id'], name=p['name'], gender=p['gender'], years=p['years'], cat=p['cat'], cat_label=p['cat_label'],
                        role=p['role'], role_label=ROLE.get(p['role']), height=meta.get('height', p.get('stature')),
                        tris0=meta.get('tris0'), tris1=meta.get('tris1'), kb=meta.get('kb_packed', meta.get('kb')),
                        hair=p['hair'], desc=describe(p), acc=[a['k'] for a in p['acc']],
                        sit=('stool' if p['cat'] in ('cao_tuoi', 'lao_dong', 'tai_xe') else 'any')))
    json.dump(dict(version=1, count=len(res), people=res), open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('people.json', len(res))


if __name__ == '__main__':
    main()
