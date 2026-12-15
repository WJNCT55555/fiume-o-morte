import type { Advisor } from '../content/types';

export const hostventuri: Advisor = {
  id: 'hostventuri',
  zh: '乔瓦尼·奥斯蒂·文图里',
  it: 'Giovanni Host-Venturi',
  faction: 'fascisti',
  portrait: 'img/Portrait/Portrait_giovanni_host_venturi.png',
  bio: {
    zh: '出生在阜姆的职业军人，“阜姆军团”的创建者。比起各种迷醉激进的社会实验，他更关心城防工事、武器补给与祖国目标。他是维系阜姆军事防御与本地市民信任的核心支柱，直至最后一刻。',
    it: 'Militare di carriera nato a Fiume, ha fondato la Legione fiumana. Alle ebbrezze degli esperimenti sociali più radicali preferisce le fortificazioni, i rifornimenti d’armi e la causa della patria. Fino all’ultimo tiene insieme la difesa di Fiume e la fiducia dei suoi concittadini.'
  },
  actions: [
    {
      id: 'defence_budget',
      text: { zh: '拨付城防经费', it: 'Finanziare la difesa cittadina' },
      subtitle: {
        zh: '从金库拨出 100 千镑补发守军欠饷，召回离队的军团兵，恢复指挥部威信。',
        it: 'Stanziare 100 mila sterline per saldare le paghe arretrate, richiamare i legionari assenti e ridare autorità al Comando.'
      },
      require: s => s.funds >= 100,
      requireText: { zh: '金库须有至少 100 千镑。', it: 'Occorrono almeno 100 mila sterline in cassa.' },
      effect: { funds: -100, order: { milizia: 240, authority: 5 }, factions: { fascisti: { dis: -5 } } }
    },
    {
      id: 'district_meeting',
      text: { zh: '召集街区代表', it: 'Riunire i delegati dei quartieri' },
      subtitle: {
        zh: '让本地商户和职员当面陈述申诉，平息街头冲突。小队头目会对这次让步心生不满。',
        it: 'Ascoltare le rimostranze di bottegai e impiegati per placare gli scontri in strada. La concessione irrita i capisquadra.'
      },
      effect: {
        support: [['artigiani', 'LEG', 4], ['impiegati', 'LEG', 3]],
        order: { violence: -6 }, factions: { fascisti: { dis: 6 } }
      }
    }
  ]
};
