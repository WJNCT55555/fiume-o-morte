import type { Advisor } from '../content/types';

/* Giuseppe Giulietti, leader of the Federazione della gente di mare. He took
   the Persia out of the Strait of Messina and brought her to Fiume, and with
   her the sympathy of the seamen's federation — the one organisation that can
   make a blockade leak.

   Unlocked by ev_1919_10_persia; refusing the cargo leaves him out of reach. */
export const giulietti: Advisor = { id: 'giulietti', zh: '朱塞佩·朱列蒂', it: 'Giuseppe Giulietti',
      faction: 'sindacalisti',
      require: function (s) { return !!s.flags.persia; },
      requireText: { zh: '需要接收「波斯号」送来的物资。', it: 'Occorre accettare il carico della Persia.' },
      bio: {
        zh: '盘踞热那亚港口的工运领袖，用对水手的绝对掌控权为阜姆维系着一条灰色的海上生命线。他不断策动满载军火与面包的商船叛逃至此，把这座亚得里亚海小城当作撬动并炸毁意大利旧体制的终极杠杆。',
        it: 'Dal porto di Genova questo capo sindacale, padrone incontrastato dei marittimi, tiene in vita Fiume per vie di mare al limite della legalità. Convince gli equipaggi dei mercantili carichi di armi e pane a disertare e a far rotta sulla città. Vuole fare di questo piccolo porto adriatico la leva che scardinerà il vecchio ordine italiano.'
      },
      portrait: 'img/Portrait/Portrait_giuseppe_giulietti.png',
      actions: [
        { id: 'open_blockade', text: { zh: '让海事工人放行', it: 'Far aprire il blocco dalla gente di mare' },
          subtitle: { zh: '利用海员工会打通封锁，承担与意大利进一步交恶的风险。', it: 'Aprire varchi nel blocco grazie ai marinai, aggravando i rapporti con l’Italia.' },
          effect: { economy: { traffic: 9, strike: -10, capitalConfidence: 4 },
                diplo: { italy: -9, yugoslavia: 3 },
                support: [['portuali', 'LEG', 4], ['operai', 'LEG', 2]],
                relations: [['LEG', 'PSI', 8]],
                order: { violence: -4 },
                factions: { sindacalisti: { dis: -12 }, fascisti: { dis: 8 } },
                flags: { smuggle: true } } },
        { id: 'dock_agreement', text: { zh: '协调码头复工', it: 'Concordare la ripresa nei moli' },
          subtitle: { zh: '协调海员与码头工人复工，恢复港口运输。', it: 'Accordare marinai e portuali per riprendere il lavoro e i traffici.' },
          effect: { economy: { strike: -12, traffic: 5 }, support: [['portuali', 'LEG', 3]], factions: { sindacalisti: { dis: -8 } }, relations: [['LEG', 'PSI', 4]] } }
      ] };
