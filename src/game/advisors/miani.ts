import type { Advisor } from '../content/types';

export const miani: Advisor = { id: 'miani',     zh: '埃尔科莱·米亚尼', it: 'Ercole Miani', faction: 'arditi',
      bio: {
        zh: '背叛了哈布斯堡双头鹰的的里雅斯特青年，在军官肩章下藏着一颗同情工团革命的心。他是穿梭于老牌爱国者与激进改革派之间的孤独桥梁，在理想与纪律的撕裂中，始终将枪口死死对准罗马的围困者。',
        it: 'Giovane triestino che ha tradito l’aquila bicipite degli Asburgo, sotto le spalline da ufficiale nasconde un cuore che batte per la rivoluzione sindacalista. Fa da solo la spola fra i vecchi patrioti e i riformatori radicali. Diviso fra ideali e disciplina, tiene il fucile puntato contro gli assedianti di Roma.'
      },
      portrait: 'img/Portrait/Portrait_ercole_miani.png',
      actions: [
        { id: 'inventory', text: { zh: '清点军械与粮秣', it: 'Rassegna di armi e viveri' },
          subtitle: { zh: '整理库存与账簿，把散落的物资重新交给军团。', it: 'Riordinare scorte e registri e recuperare il materiale disperso.' },
          effect: { arms: 14, funds: 60, order: { milizia: 180, authority: 3 }, economy: { strike: -4 } } },
        { id: 'watch', text: { zh: '编组街区守望队', it: 'Organizzare le guardie di quartiere' },
          subtitle: { zh: '协调守夜、巡逻与警戒，减少街头暴力和政变风险。', it: 'Coordinare ronde e vigilanza per ridurre violenza e rischio di golpe.' },
          effect: { order: { violence: -7, coup: -5, authority: 3 }, factions: { arditi: { dis: -5 } } } },
        { id: 'training', text: { zh: '组织预备队合练', it: 'Addestrare le riserve' },
          subtitle: { zh: '调拨 6 点军备训练预备队，增加有组织的守军。', it: 'Impiegare 6 armi per addestrare le riserve e rafforzare la difesa.' },
          require: s => s.arms >= 6, requireText: { zh: '需要至少 6 点军备。', it: 'Servono almeno 6 armi.' },
          effect: { arms: -6, order: { milizia: 280, authority: 2 }, factions: { arditi: { dis: -6 } } } }
      ] };
