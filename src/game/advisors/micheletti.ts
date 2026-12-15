import type { Advisor } from '../content/types';

export const micheletti: Advisor = { id: 'micheletti', zh: '彼得罗·米凯莱蒂', it: 'Pietro Micheletti', faction: 'arditi',
      bio: {
        zh: '从死人堆里爬出来的阿迪蒂突击队军官，对宪章条文与政治空谈嗤之以鼻。他信奉的只有战壕里的“我不在乎”信条、匕首的寒光，以及对“指挥官”近乎盲目的效忠——他是这座孤城最锋利、也最危险的獠牙。',
        it: 'Ufficiale degli Arditi riemerso da un mucchio di cadaveri, ride degli articoli della Carta e delle chiacchiere dei politici. Crede solo nel «Me ne frego» delle trincee, nel freddo lampo del pugnale e nella fedeltà quasi cieca al Comandante. È la zanna più affilata e più pericolosa di questa città isolata.'
      },
      portrait: 'img/Portrait/Portrait_pietro_micheletti.png',
      actions: [
        { id: 'discipline', text: { zh: '整训军团', it: 'Inquadrare la Legione' },
          subtitle: { zh: '使用 6 点军备加强军团训练与治安制度，牺牲少量革命热情。', it: 'Impiegare 6 armi per rafforzare addestramento e ordine, riducendo il fervore.' },
          require: s => s.arms >= 6, requireText: { zh: '需要至少 6 点军备。', it: 'Servono almeno 6 armi.' },
          effect: { order: { milizia: 320, authority: 4, fervour: -2 }, arms: -6, laws: { ordine: 1 }, factions: { arditi: { inf: 2, dis: -10 } } } },
        { id: 'officers', text: { zh: '召集军官协调防务', it: 'Coordinare gli ufficiali' },
          subtitle: { zh: '理顺指挥关系，缓和军官之间的猜忌。', it: 'Chiarire la catena di comando e attenuare le rivalità tra ufficiali.' },
          effect: { order: { authority: 5, coup: -7 }, factions: { arditi: { dis: -8 }, irredentisti: { dis: -4 } } } }
      ] };
