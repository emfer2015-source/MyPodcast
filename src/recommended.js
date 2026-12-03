// Preset channels shown on the Search page. RaiPlay Sound URLs are loaded through the
// RaiPlay Sound adapter in feeds.js; RSI URLs are regular RSS feeds.

const RAI_IMG = 'https://www.raiplaysound.it/dl/img';
const RSI_IMG = 'https://cleaver.cue.rsi.ch/public';
const RSI_FEED = (slug) => `https://www.rsi.ch/rete-due/programmi/cultura/${slug}/?f=podcast-xml`;

export const RECOMMENDED_GROUPS = [
  {
    title: 'RaiPlay Sound',
    channels: [
      {
        title: 'Ad alta voce – Audiolibri',
        author: 'Rai Radio 3',
        url: 'https://www.raiplaysound.it/programmi/adaltavoce/audiolibri',
        imageUrl: `${RAI_IMG}/2025/06/12/1749720160456_Ad%20alta%20voce-2048x2048.jpg`,
      },
      {
        title: 'Ad alta voce – Ultime puntate',
        author: 'Rai Radio 3',
        url: 'https://www.raiplaysound.it/programmi/adaltavoce',
        imageUrl: `${RAI_IMG}/2025/06/12/1749720160456_Ad%20alta%20voce-2048x2048.jpg`,
      },
      {
        title: 'Alle otto della sera',
        author: 'Rai Radio 2',
        url: 'https://www.raiplaysound.it/programmi/alleottodellasera',
        imageUrl: `${RAI_IMG}/2024/12/17/1734456453155_Alle_Otto_Della_Sera-2048x2048.jpg`,
      },
      {
        title: 'Wikiradio',
        author: 'Rai Radio 3',
        url: 'https://www.raiplaysound.it/programmi/wikiradio',
        imageUrl: `${RAI_IMG}/2024/11/20/1732121416244_wikiradio-2048x2048.jpg`,
      },
      {
        title: 'Passato e Presente',
        author: 'Rai Cultura',
        url: 'https://www.raiplaysound.it/programmi/passatoepresente',
        imageUrl: `${RAI_IMG}/2026/03/09/1773050909383_Passato%20e%20Presente-2048x2048.jpg`,
      },
      {
        title: 'Lezioni di musica',
        author: 'Rai Radio 3',
        url: 'https://www.raiplaysound.it/programmi/lezionidimusica',
        imageUrl: `${RAI_IMG}/2025/08/18/1755513241498_Lezioni%20di%20musica-2048x2048.jpg`,
      },
    ],
  },
  {
    title: 'RSI Rete Due',
    channels: [
      {
        title: 'Alphaville',
        author: 'RSI Rete Due',
        url: RSI_FEED('alphaville'),
        imageUrl: `${RSI_IMG}/rete-due/programmi/cultura/alphaville/623967-r5gyht-Alphaville/alternates/r1x1_3000/623967-r5gyht-Alphaville.jpg`,
      },
      {
        title: 'Laser',
        author: 'RSI Rete Due',
        url: RSI_FEED('laser'),
        imageUrl: `${RSI_IMG}/rete-due/programmi/cultura/laser/2028826-zfutaz-spotify_1x1_laser/alternates/r1x1_3000/2028826-zfutaz-spotify_1x1_laser.jpg`,
      },
      {
        title: 'Moby Dick',
        author: 'RSI Rete Due',
        url: RSI_FEED('moby-dick'),
        imageUrl: `${RSI_IMG}/rete-due/programmi/cultura/moby-dick/2028833-ekjshr-spotify_1x1_moby_dick/alternates/r1x1_3000/2028833-ekjshr-spotify_1x1_moby_dick.jpg`,
      },
      {
        title: 'Il giardino di Albert',
        author: 'RSI Rete Due',
        url: RSI_FEED('il-giardino-di-albert'),
        imageUrl: `${RSI_IMG}/rete-due/programmi/cultura/il-giardino-di-albert/3484609-wcgeug-spotify_1x1-giardino_di_albert/alternates/r1x1_3000/3484609-wcgeug-spotify_1x1-giardino_di_albert.jpg`,
      },
      {
        title: 'Geronimo',
        author: 'RSI Rete Due',
        url: RSI_FEED('geronimo'),
        imageUrl: `${RSI_IMG}/rete-due/programmi/cultura/geronimo/2028821-cv1veg-spotify_1x1_geronimo/alternates/r1x1_3000/2028821-cv1veg-spotify_1x1_geronimo.jpg`,
      },
      {
        title: 'Diderot – Le voci dell’attualità',
        author: 'RSI Rete Due',
        url: RSI_FEED('diderot'),
        imageUrl: `${RSI_IMG}/incoming/702729-l5k6xf-diderot-1_1.png/alternates/r1x1_3000/702729-l5k6xf-diderot-1_1.png`,
      },
      {
        title: 'Charlot',
        author: 'RSI Rete Due',
        url: RSI_FEED('charlot'),
        imageUrl: `${RSI_IMG}/rete-due/programmi/cultura/charlot/2028819-qll99j-spotify_1x1-charlot/alternates/r1x1_3000/2028819-qll99j-spotify_1x1-charlot.jpg`,
      },
      {
        title: 'Voi che sapete...',
        author: 'RSI Rete Due',
        url: RSI_FEED('voi-che-sapete'),
        imageUrl: `${RSI_IMG}/incoming/703517-ukxkgs-voi_che_sapete-1_1.png/alternates/r1x1_3000/703517-ukxkgs-voi_che_sapete-1_1.png`,
      },
    ],
  },
];
