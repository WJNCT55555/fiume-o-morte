import type { Advisor } from '../content/types';

export const keller: Advisor = { id: 'keller',    zh: '圭多·凯勒', it: 'Guido Keller', faction: 'arditi',
      bio: {
        zh: '赤身裸体驾机飞越亚得里亚海的狂人，意大利王牌飞行员兼邓南遮的“行动秘书”，也是军团里最不受约束的麻烦制造者。他崇尚无政府主义式的自由与奇袭，策划劫持商船、偷运物资，甚至驾机向罗马议会投掷夜壶以示挑衅。他能极大鼓舞士兵的狂热，但也彻底破坏了营地的军纪与秩序。',
        it: 'Il folle che sorvola nudo l’Adriatico è un asso dell’aviazione italiana, il «segretario d’azione» di D’Annunzio e il più indisciplinato dei legionari. Ama la libertà anarchica e i colpi di sorpresa. Organizza dirottamenti di mercantili e traffici clandestini di viveri. Per sfida arriva a lanciare un pitale dal suo aereo sul Parlamento di Roma. Infiamma i soldati e manda all’aria la disciplina e l’ordine del campo.'
      },
      portrait: 'img/Portrait/Portrait_guido_keller.png',
      actions: [
        { id: 'leaflets', text: { zh: '空中撒传单', it: 'Volantinaggio aereo' },
          subtitle: { zh: '用大胆的空中宣传扩大阜姆的声望。', it: 'Far conoscere Fiume con una spettacolare iniziativa aerea.' },
          effect: { order: { fervour: 9, squadre: -3 }, diplo: { uk: 3, france: 3, league: 3 }, support: [['artigiani', 'LEG', 2]], economy: { recognition: 4 } } },
        { id: 'reconnaissance', text: { zh: '侦察封锁线', it: 'Ricognizione del blocco' },
          subtitle: { zh: '观察沿岸部署，为守军寻找防御与运输的空隙。', it: 'Osservare le posizioni costiere e cercare varchi per difesa e rifornimenti.' },
          effect: { order: { milizia: 140, coup: -4 }, economy: { traffic: 4 }, diplo: { italy: -3 } } },
        { id: 'yoga', text: { zh: '召集瑜伽社同人', it: 'Riunire il gruppo Yoga' },
          subtitle: { zh: '让激进青年围绕文化活动重新集结，代价是温和派的不满。', it: 'Mobilitare i giovani radicali con iniziative culturali, irritando i moderati.' },
          effect: { order: { fervour: 6 }, factions: { arditi: { inf: 3, dis: -10 }, irredentisti: { dis: 5 } }, support: [['impiegati', 'LEG', 2]] } }
      ] };
