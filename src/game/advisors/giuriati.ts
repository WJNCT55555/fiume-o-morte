import type { Advisor } from '../content/types';

export const giuriati: Advisor = { id: 'giuriati',  zh: '乔瓦尼·朱里亚蒂', it: 'Giovanni Giuriati', faction: 'irredentisti',
      bio: {
        zh: '来自威尼斯的体面律师，代表的正统、体面的意大利爱国建制派，他视占领阜姆为迫使罗马政府履行领土吞并义务的非常政治施压，试图用王室法统与传统军纪为这场狂欢套上理性的缰绳。',
        it: 'Avvocato veneziano di tutto rispetto, incarna il patriottismo italiano più ortodosso e istituzionale. Vede nell’occupazione di Fiume un mezzo di pressione straordinario per costringere Roma a onorare l’impegno dell’annessione. Con la legittimità della Corona e la vecchia disciplina militare cerca di mettere le briglie a questo carnevale.'
      },
      /* Based on the verified Giovanni Giuriati photograph; provenance and
         painting prompts are recorded in PORTRAIT_ART_DIRECTION.md. */
      portrait: 'img/Portrait/Portrait_giovanni_giuriati.png',
      require: function (s) { return s.order.coup < 60 && s.factions.fascisti.inf >= 10; },
      requireText: { zh: '围攻压力须低于 60，法西斯派影响力须至少为 10。', it: 'Pressione dell’assedio inferiore a 60 e influenza dei fascisti almeno pari a 10.' },
      actions: [
        { id: 'national_bloc', text: { zh: '与民族阵营谈判', it: 'Trattare col blocco nazionale' },
          subtitle: { zh: '约束民族阵营的街头队伍，换取工团派的不满。', it: 'Contenere le squadre nazionaliste, al prezzo del malcontento sindacalista.' },
          effect: { order: { squadre: -8, coup: -6 }, factions: { sindacalisti: { dis: 8 } } } },
        { id: 'rome_contacts', text: { zh: '疏通罗马联络', it: 'Riaprire i contatti con Roma' },
          subtitle: { zh: '借助旧有关系改善对意交涉，激进派会认为这是退让。', it: 'Usare i vecchi contatti per migliorare i rapporti con l’Italia, irritando i radicali.' },
          effect: { diplo: { italy: 7 }, order: { coup: -3, fervour: -3 }, factions: { irredentisti: { dis: -7 }, arditi: { dis: 5 } } } }
      ] };
