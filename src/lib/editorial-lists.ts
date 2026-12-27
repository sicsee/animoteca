import type { AnimeListStatusValue } from "@/lib/anime-status";

/**
 * Catálogo editorial de listas de animes (Fase 4, frente B).
 *
 * As listas vivem em código, sem tabela própria: cada item é definido
 * só por título de busca (+ ano/formato opcionais) e resolvido no
 * AniList em runtime por `src/lib/editorial-lists-server.ts`.
 * NUNCA grave `anilistId` aqui — IDs inventados apontariam para o
 * anime errado; a resolução por título/ano/formato é a fonte da verdade
 * e degrada honestamente quando não encontra correspondência segura.
 *
 * Módulo puro (sem imports de servidor): pode ser importado por
 * componentes client para tipos e metadados das listas.
 */

export type EditorialListItemDefinition = {
  /** Título mais reconhecível (romaji ou inglês) para buscar no AniList. */
  searchTitle: string;
  /** Ano de estreia esperado; a resolução aceita ±1 ano. */
  year?: number;
  /** Formato AniList esperado (TV, MOVIE, OVA, ONA...), quando importa. */
  format?: "TV" | "TV_SHORT" | "MOVIE" | "SPECIAL" | "OVA" | "ONA" | "MUSIC";
};

export type EditorialListDefinition = {
  slug: string;
  title: string;
  description: string;
  items: EditorialListItemDefinition[];
};

export const EDITORIAL_LISTS: EditorialListDefinition[] = [
  {
    slug: "essenciais-para-comecar",
    title: "Essenciais para começar",
    description:
      "Os títulos que quase todo fã recomenda para quem está entrando no mundo dos animes.",
    items: [
      { searchTitle: "Fullmetal Alchemist: Brotherhood", year: 2009, format: "TV" },
      { searchTitle: "Death Note", year: 2006, format: "TV" },
      { searchTitle: "Shingeki no Kyojin", year: 2013, format: "TV" },
      { searchTitle: "Cowboy Bebop", year: 1998, format: "TV" },
      { searchTitle: "Spirited Away", year: 2001, format: "MOVIE" },
      { searchTitle: "Your Name", year: 2016, format: "MOVIE" },
      { searchTitle: "Steins;Gate", year: 2011, format: "TV" },
      { searchTitle: "Hunter x Hunter (2011)", year: 2011, format: "TV" },
      { searchTitle: "Kimetsu no Yaiba", year: 2019, format: "TV" },
      { searchTitle: "Jujutsu Kaisen", year: 2020, format: "TV" },
      { searchTitle: "Sousou no Frieren", year: 2023, format: "TV" },
      { searchTitle: "Mob Psycho 100", year: 2016, format: "TV" },
    ],
  },
  {
    slug: "classicos-anos-90",
    title: "Clássicos dos anos 90",
    description:
      "A década que definiu o anime moderno: mecha existencial, faroeste espacial e shounen lendário.",
    items: [
      { searchTitle: "Cowboy Bebop", year: 1998, format: "TV" },
      { searchTitle: "Neon Genesis Evangelion", year: 1995, format: "TV" },
      { searchTitle: "Trigun", year: 1998, format: "TV" },
      { searchTitle: "Kenpuu Denki Berserk", year: 1997, format: "TV" },
      { searchTitle: "Yu Yu Hakusho", year: 1992, format: "TV" },
      { searchTitle: "Rurouni Kenshin", year: 1996, format: "TV" },
      { searchTitle: "Serial Experiments Lain", year: 1998, format: "TV" },
      { searchTitle: "Shoujo Kakumei Utena", year: 1997, format: "TV" },
      { searchTitle: "Great Teacher Onizuka", year: 1999, format: "TV" },
      { searchTitle: "Initial D First Stage", year: 1998, format: "TV" },
      { searchTitle: "Bishoujo Senshi Sailor Moon", year: 1992, format: "TV" },
      { searchTitle: "Princess Mononoke", year: 1997, format: "MOVIE" },
    ],
  },
  {
    slug: "filmes-imperdiveis",
    title: "Filmes imperdíveis",
    description:
      "Longas que provam que animação é cinema: Ghibli, Satoshi Kon e clássicos atemporais.",
    items: [
      { searchTitle: "Spirited Away", year: 2001, format: "MOVIE" },
      { searchTitle: "Princess Mononoke", year: 1997, format: "MOVIE" },
      { searchTitle: "Your Name", year: 2016, format: "MOVIE" },
      { searchTitle: "Koe no Katachi", year: 2016, format: "MOVIE" },
      { searchTitle: "Hotaru no Haka", year: 1988, format: "MOVIE" },
      { searchTitle: "Akira", year: 1988, format: "MOVIE" },
      { searchTitle: "Ghost in the Shell", year: 1995, format: "MOVIE" },
      { searchTitle: "Perfect Blue", year: 1997, format: "MOVIE" },
      { searchTitle: "Paprika", year: 2006, format: "MOVIE" },
      { searchTitle: "Howl's Moving Castle", year: 2004, format: "MOVIE" },
      { searchTitle: "Tenki no Ko", year: 2019, format: "MOVIE" },
      { searchTitle: "Suzume no Tojimari", year: 2022, format: "MOVIE" },
    ],
  },
  {
    slug: "shounen-de-batalha",
    title: "Shounen de batalha",
    description:
      "Poder da amizade, arcos de torneio e lutas que marcaram gerações.",
    items: [
      { searchTitle: "Naruto", year: 2002, format: "TV" },
      { searchTitle: "One Piece", year: 1999, format: "TV" },
      { searchTitle: "Bleach", year: 2004, format: "TV" },
      { searchTitle: "Dragon Ball Z", year: 1989, format: "TV" },
      { searchTitle: "Hunter x Hunter (2011)", year: 2011, format: "TV" },
      { searchTitle: "Boku no Hero Academia", year: 2016, format: "TV" },
      { searchTitle: "Kimetsu no Yaiba", year: 2019, format: "TV" },
      { searchTitle: "Jujutsu Kaisen", year: 2020, format: "TV" },
      { searchTitle: "Black Clover", year: 2017, format: "TV" },
      { searchTitle: "Chainsaw Man", year: 2022, format: "TV" },
      { searchTitle: "Yu Yu Hakusho", year: 1992, format: "TV" },
      { searchTitle: "Mob Psycho 100", year: 2016, format: "TV" },
    ],
  },
  {
    slug: "slice-of-life",
    title: "Slice of life",
    description:
      "Histórias calmas sobre o cotidiano, para desacelerar e aquecer o coração.",
    items: [
      { searchTitle: "Barakamon", year: 2014, format: "TV" },
      { searchTitle: "Sora yori mo Tooi Basho", year: 2018, format: "TV" },
      { searchTitle: "Yuru Camp", year: 2018, format: "TV" },
      { searchTitle: "Non Non Biyori", year: 2013, format: "TV" },
      { searchTitle: "Aria the Animation", year: 2005, format: "TV" },
      { searchTitle: "Mushishi", year: 2005, format: "TV" },
      { searchTitle: "Natsume Yuujinchou", year: 2008, format: "TV" },
      { searchTitle: "3-gatsu no Lion", year: 2016, format: "TV" },
      { searchTitle: "Violet Evergarden", year: 2018, format: "TV" },
      { searchTitle: "Clannad: After Story", year: 2008, format: "TV" },
      { searchTitle: "Usagi Drop", year: 2011, format: "TV" },
      { searchTitle: "Sousou no Frieren", year: 2023, format: "TV" },
    ],
  },
  {
    slug: "sci-fi-cyberpunk",
    title: "Sci-fi e cyberpunk",
    description:
      "Futuros distópicos, viagens no tempo e perguntas sobre o que nos torna humanos.",
    items: [
      { searchTitle: "Cowboy Bebop", year: 1998, format: "TV" },
      { searchTitle: "Steins;Gate", year: 2011, format: "TV" },
      { searchTitle: "Ghost in the Shell: Stand Alone Complex", year: 2002, format: "TV" },
      { searchTitle: "Psycho-Pass", year: 2012, format: "TV" },
      { searchTitle: "Serial Experiments Lain", year: 1998, format: "TV" },
      { searchTitle: "Akira", year: 1988, format: "MOVIE" },
      { searchTitle: "Ergo Proxy", year: 2006, format: "TV" },
      { searchTitle: "Texhnolyze", year: 2003, format: "TV" },
      { searchTitle: "Planetes", year: 2003, format: "TV" },
      { searchTitle: "Ginga Eiyuu Densetsu", year: 1988, format: "OVA" },
      { searchTitle: "Trigun", year: 1998, format: "TV" },
      { searchTitle: "Cyberpunk: Edgerunners", year: 2022, format: "ONA" },
    ],
  },
  {
    slug: "terror-psicologico",
    title: "Terror psicológico",
    description:
      "Para quem gosta de sair do episódio pensando — e um pouco desconfortável.",
    items: [
      { searchTitle: "Perfect Blue", year: 1997, format: "MOVIE" },
      { searchTitle: "Monster", year: 2004, format: "TV" },
      { searchTitle: "Mousou Dairinin", year: 2004, format: "TV" },
      { searchTitle: "Shinsekai yori", year: 2012, format: "TV" },
      { searchTitle: "Higurashi no Naku Koro ni", year: 2006, format: "TV" },
      { searchTitle: "Shiki", year: 2010, format: "TV" },
      { searchTitle: "Another", year: 2012, format: "TV" },
      { searchTitle: "Made in Abyss", year: 2017, format: "TV" },
      { searchTitle: "Yakusoku no Neverland", year: 2019, format: "TV" },
      { searchTitle: "Death Note", year: 2006, format: "TV" },
      { searchTitle: "Serial Experiments Lain", year: 1998, format: "TV" },
      { searchTitle: "Boogiepop Phantom", year: 2000, format: "TV" },
    ],
  },
  {
    slug: "esportes",
    title: "Esportes",
    description:
      "Superação, rivalidade e partidas que prendem mais que muita final de campeonato.",
    items: [
      { searchTitle: "Haikyuu!!", year: 2014, format: "TV" },
      { searchTitle: "Slam Dunk", year: 1993, format: "TV" },
      { searchTitle: "Hajime no Ippo", year: 2000, format: "TV" },
      { searchTitle: "Ping Pong the Animation", year: 2014, format: "TV" },
      { searchTitle: "Kaze ga Tsuyoku Fuiteiru", year: 2018, format: "TV" },
      { searchTitle: "Yuri!!! on Ice", year: 2016, format: "TV" },
      { searchTitle: "Free!", year: 2013, format: "TV" },
      { searchTitle: "Kuroko no Basket", year: 2012, format: "TV" },
      { searchTitle: "Blue Lock", year: 2022, format: "TV" },
      { searchTitle: "Initial D First Stage", year: 1998, format: "TV" },
      { searchTitle: "Chihayafuru", year: 2011, format: "TV" },
      { searchTitle: "Ashita no Joe", year: 1970, format: "TV" },
    ],
  },
  {
    slug: "mecha",
    title: "Mecha",
    description:
      "Robôs gigantes, guerras espaciais e pilotos que carregam o mundo nas costas.",
    items: [
      { searchTitle: "Neon Genesis Evangelion", year: 1995, format: "TV" },
      { searchTitle: "Mobile Suit Gundam", year: 1979, format: "TV" },
      { searchTitle: "Mobile Suit Gundam: The Witch from Mercury", year: 2022, format: "TV" },
      { searchTitle: "Code Geass: Lelouch of the Rebellion", year: 2006, format: "TV" },
      { searchTitle: "Tengen Toppa Gurren Lagann", year: 2007, format: "TV" },
      { searchTitle: "Koukyou Shihen Eureka Seven", year: 2005, format: "TV" },
      { searchTitle: "Top wo Nerae! Gunbuster", year: 1988, format: "OVA" },
      { searchTitle: "Choujikuu Yousai Macross", year: 1982, format: "TV" },
      { searchTitle: "Kidou Keisatsu Patlabor", year: 1989, format: "TV" },
      { searchTitle: "Full Metal Panic!", year: 2002, format: "TV" },
      { searchTitle: "Aldnoah.Zero", year: 2014, format: "TV" },
      { searchTitle: "86: Eighty Six", year: 2021, format: "TV" },
    ],
  },
  {
    slug: "isekai",
    title: "Isekai",
    description:
      "Preso em outro mundo: reencarnação, jogos mortais e fantasia sem fim.",
    items: [
      { searchTitle: "Re:Zero kara Hajimeru Isekai Seikatsu", year: 2016, format: "TV" },
      { searchTitle: "Kono Subarashii Sekai ni Shukufuku wo!", year: 2016, format: "TV" },
      { searchTitle: "Sword Art Online", year: 2012, format: "TV" },
      { searchTitle: "Overlord", year: 2015, format: "TV" },
      { searchTitle: "Tensei shitara Slime Datta Ken", year: 2018, format: "TV" },
      { searchTitle: "Mushoku Tensei: Isekai Ittara Honki Dasu", year: 2021, format: "TV" },
      { searchTitle: "Tate no Yuusha no Nariagari", year: 2019, format: "TV" },
      { searchTitle: "Log Horizon", year: 2013, format: "TV" },
      { searchTitle: "No Game No Life", year: 2014, format: "TV" },
      { searchTitle: "Spirited Away", year: 2001, format: "MOVIE" },
      { searchTitle: "Inuyasha", year: 2000, format: "TV" },
      { searchTitle: "Tenkuu no Escaflowne", year: 1996, format: "TV" },
    ],
  },
];

export function getEditorialListDefinition(
  slug: string,
): EditorialListDefinition | null {
  return EDITORIAL_LISTS.find((list) => list.slug === slug) ?? null;
}

/** Progresso do perfil ativo numa lista (contagens sobre o total definido). */
export type EditorialListProgress = {
  total: number;
  completed: number;
  watching: number;
  /** Itens com qualquer entrada na biblioteca do perfil. */
  inLibrary: number;
  /** Itens que não puderam ser resolvidos no AniList agora. */
  unresolved: number;
};

/** Card da grade de /lists (serializável, montado no servidor). */
export type EditorialListCardData = {
  slug: string;
  title: string;
  description: string;
  /** Capas resolvidas (até 4) para a colagem do card. */
  coverUrls: string[];
  progress: EditorialListProgress;
};

/** Item do detalhe /lists/[slug] (serializável, montado no servidor). */
export type EditorialListItemData = {
  /** Título de busca da definição (fallback quando degradado). */
  searchTitle: string;
  /** Título resolvido no AniList; igual a searchTitle quando degradado. */
  displayTitle: string;
  year: number | null;
  format: string | null;
  coverImageUrl: string | null;
  averageScore: number | null;
  episodeCount: number | null;
  /** Ficha local /anime/[id] se já está no catálogo; senão prévia AniList; senão null. */
  href: string | null;
  /** Status do perfil ativo; null = não está na biblioteca (ou degradado). */
  status: AnimeListStatusValue | null;
  /** true quando a resolução no AniList falhou/não achou correspondência segura. */
  degraded: boolean;
};
