import axios, { AxiosResponse } from 'axios';

// Twitch credentials
const CLIENT_ID = 'frofs860dn70bfpxrwr62xm8cf6vtf';
const ACCESS_TOKEN = '6k31f6px9bon4tj1swppat7xv8je8m';

export interface Platform {
  id?: number;
  name: string;
  abbreviation?: string;
}

export interface Genre {
  id?: number;
  name: string;
}

export interface Game {
  id: number;
  name: string;
  summary?: string;            // Descrição do jogo na IGDB (opcional)
  first_release_date?: number; // Unix timestamp (opcional)
  rating?: number;             // Pode não existir
  cover?: { url: string };
  category?: number;
  platforms?: Platform[];
  genres?: Genre[];            // Gêneros do jogo na IGDB (opcional)
}

export interface IgdbTimeToBeat {
  id: number;
  game_id: number;
  hastily?: number;    // História principal (segundos)
  normally?: number;   // História + extras (segundos)
  completely?: number; // Completista (segundos)
}

export interface TempoParaZerar {
  historiaHoras: number | null;
  historiaExtrasHoras: number | null;
  completistaHoras: number | null;
  resumo: string | null; // Ex: "~25h"
}

function segundosParaHoras(segundos?: number): number | null {
  if (typeof segundos !== 'number' || segundos <= 0) return null;
  return Math.round(segundos / 3600);
}

function montarTempoParaZerar(registro?: IgdbTimeToBeat): TempoParaZerar {
  const historiaHoras = segundosParaHoras(registro?.hastily);
  const historiaExtrasHoras = segundosParaHoras(registro?.normally);
  const completistaHoras = segundosParaHoras(registro?.completely);

  const baseHoras = historiaHoras ?? historiaExtrasHoras;

  return {
    historiaHoras,
    historiaExtrasHoras,
    completistaHoras,
    resumo: baseHoras ? `~${baseHoras}h` : null,
  };
}

// Função para escapar aspas e caracteres especiais
function escapeQueryString(str: string): string {
  return str.replace(/"/g, '\\"').trim();
}

// Helper para deixar uma breve descrição limpa e cortada no tamanho desejado
export function formatGameDescription(
  summary?: string,
  maxLength: number = 140
): string {
  if (!summary || !summary.trim()) {
    return 'Descrição não disponível.';
  }

  const textoLimpo = summary.replace(/\s+/g, ' ').trim();

  if (textoLimpo.length <= maxLength) {
    return textoLimpo;
  }

  return `${textoLimpo.slice(0, maxLength).trimEnd()}...`;
}

// Helper opcional para já deixar as plataformas prontas para exibir na UI
export function formatGamePlatforms(
  platforms?: Platform[],
  options: { useAbbreviation?: boolean; maxItems?: number } = {}
): string {
  if (!platforms || platforms.length === 0) {
    return 'Plataforma não informada';
  }

  const { useAbbreviation = false, maxItems } = options;
  const labels = platforms.map((p) =>
    useAbbreviation ? p.abbreviation || p.name : p.name
  );

  if (maxItems && labels.length > maxItems) {
    const remaining = labels.length - maxItems;
    return `${labels.slice(0, maxItems).join(', ')} +${remaining}`;
  }

  return labels.join(', ');
}

// Helper para formatar os gêneros do jogo para a UI
export function formatGameGenres(
  genres?: Genre[],
  options: { maxItems?: number } = {}
): string {
  if (!genres || genres.length === 0) {
    return 'Gênero não informado';
  }

  const { maxItems } = options;
  const labels = genres.map((g) => g.name);

  if (maxItems && labels.length > maxItems) {
    const remaining = labels.length - maxItems;
    return `${labels.slice(0, maxItems).join(', ')} +${remaining}`;
  }

  return labels.join(', ');
}

export async function buscarTempoParaZerar(gameId: number): Promise<TempoParaZerar> {
  const vazio: TempoParaZerar = {
    historiaHoras: null,
    historiaExtrasHoras: null,
    completistaHoras: null,
    resumo: null,
  };

  try {
    const response: AxiosResponse<IgdbTimeToBeat[]> = await axios({
      url: 'https://api.igdb.com/v4/game_time_to_beats',
      method: 'POST',
      headers: {
        'Client-ID': CLIENT_ID,
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        Accept: 'application/json',
        'Content-Type': 'text/plain',
      },
      data: `
        fields game_id, hastily, normally, completely;
        where game_id = ${gameId};
        limit 1;
      `,
    });

    if (!response.data || !Array.isArray(response.data) || response.data.length === 0) {
      return vazio;
    }

    return montarTempoParaZerar(response.data[0]);
  } catch (error: any) {
    if (error.response) {
      console.error('IGDB TimeToBeat Error:', error.response.status, error.response.data);
    } else {
      console.error('TimeToBeat Request Error:', error.message);
    }
    return vazio;
  }
}

export async function buscarTemposParaZerarEmLote(
  gameIds: number[]
): Promise<Record<number, TempoParaZerar>> {
  const resultado: Record<number, TempoParaZerar> = {};
  if (gameIds.length === 0) return resultado;

  const idsUnicos = Array.from(new Set(gameIds));

  try {
    const response: AxiosResponse<IgdbTimeToBeat[]> = await axios({
      url: 'https://api.igdb.com/v4/game_time_to_beats',
      method: 'POST',
      headers: {
        'Client-ID': CLIENT_ID,
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        Accept: 'application/json',
        'Content-Type': 'text/plain',
      },
      data: `
        fields game_id, hastily, normally, completely;
        where game_id = (${idsUnicos.join(',')});
        limit ${idsUnicos.length};
      `,
    });

    if (!response.data || !Array.isArray(response.data)) {
      return resultado;
    }

    for (const registro of response.data) {
      resultado[registro.game_id] = montarTempoParaZerar(registro);
    }

    return resultado;
  } catch (error: any) {
    if (error.response) {
      console.error('IGDB Batch TimeToBeat Error:', error.response.status, error.response.data);
    } else {
      console.error('Batch TimeToBeat Request Error:', error.message);
    }
    return resultado;
  }
}

export async function searchGamesByName(
  name: string,
  limit: number = 30
): Promise<Game[]> {
  const safeName = escapeQueryString(name);

  try {
    const response: AxiosResponse<Game[]> = await axios({
      url: 'https://api.igdb.com/v4/games',
      method: 'POST',
      headers: {
        'Client-ID': CLIENT_ID,
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        Accept: 'application/json',
        'Content-Type': 'text/plain',
      },
      data: `
        search "${safeName}";
        fields name, summary, cover.url, rating, first_release_date, category, platforms.name, platforms.abbreviation, genres.name;
        limit ${limit};
      `,
    });

    if (!response.data || !Array.isArray(response.data)) {
      return [];
    }

    // Filtro para remover DLCs, expansões, trilhas sonoras e extras sem barrar palavras como "lost"
    const apenasJogosReais = response.data.filter((game) => {
      if (game.category !== undefined && game.category !== 0) {
        return false;
      }

      const nomeLower = game.name.toLowerCase();

      const termosProibidos = [
        'dlc',
        'expansion',
        'add-on',
        'addon',
        'soundtrack',
        'season pass',
      ];

      const contemTermoProibido = termosProibidos.some((termo) =>
        nomeLower.includes(termo)
      );

      // Filtra "ost" apenas como palavra isolada (ex: "Game OST"), nunca dentro de "lost"
      const temOstIsolado = /\bost\b/i.test(game.name);

      return !contemTermoProibido && !temOstIsolado;
    });

    // Ajustar URL da capa para HTTPS e tamanho maior (t_cover_big)
    return apenasJogosReais.map((game) => {
      let coverUrl = game.cover?.url;
      if (coverUrl) {
        if (coverUrl.startsWith('//')) {
          coverUrl = `https:${coverUrl}`;
        }
        coverUrl = coverUrl.replace('t_thumb', 't_cover_big');
      }

      return {
        ...game,
        cover: coverUrl ? { url: coverUrl } : undefined,
      };
    });
  } catch (error: any) {
    if (error.response) {
      console.error('IGDB API Error:', error.response.status, error.response.data);
    } else {
      console.error('Request Error:', error.message);
    }
    throw error;
  }
}