import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// ⚠️ Mude para false quando terminar os testes de 1 em 1 minuto
const MODO_TESTE_A_CADA_1_MINUTO = false;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export interface NotifiableGame {
  id: string;
  api_id: number;
  name: string;
  status: 'terminado' | 'jogando' | 'quer_jogar';
  release_date: number | null;
}

const HORARIOS_JOGANDO = [
  { hour: 16, minute: 0, rotulo: 'Jogatina de folga' },
  { hour: 18, minute: 0, rotulo: 'fim da tarde' },
  { hour: 20, minute: 0, rotulo: 'noite' },
  { hour: 22, minute: 0, rotulo: 'fim da noite' },


];

const CHAVE_AVISOS_LANCAMENTO = '@backlog_avisos_lancamento_v1';

export async function registrarPermissoesNotificacao(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('backlog-alerts', {
      name: 'Alertas do Backlog',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  return finalStatus === 'granted';
}

function sortearJogo(jogando: NotifiableGame[], ultimoId: string | null): NotifiableGame {
  const candidatos =
    jogando.length > 1 ? jogando.filter((g) => g.id !== ultimoId) : jogando;
  const indice = Math.floor(Math.random() * candidatos.length);
  return candidatos[indice];
}

export async function sincronizarNotificacoesBacklog(
  games: NotifiableGame[]
): Promise<void> {
  const temPermissao = await registrarPermissoesNotificacao();
  if (!temPermissao) return;

  await Notifications.cancelAllScheduledNotificationsAsync();

  const agoraMs = Date.now();
  const tresDiasMs = 3 * 24 * 60 * 60 * 1000;

  const rawAvisos = await AsyncStorage.getItem(CHAVE_AVISOS_LANCAMENTO);
  const avisosRegistrados: Record<string, number> = rawAvisos
    ? JSON.parse(rawAvisos)
    : {};

  // 1. Jogos em "quer_jogar" próximos do lançamento
  const querJogar = games.filter(
    (g) => g.status === 'quer_jogar' && typeof g.release_date === 'number'
  );

  for (const game of querJogar) {
    const releaseMs = (game.release_date as number) * 1000;
    if (releaseMs <= agoraMs) continue;

    const avisoMs = releaseMs - tresDiasMs;
    const chaveJogo = `${game.id}_${game.release_date}`;

    if (avisoMs > agoraMs) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Lançamento chegando!',
          body: `"${game.name}" da sua lista Quero Jogar está perto de ser lançado.`,
          data: { gameId: game.id, apiId: game.api_id, type: 'upcoming_release' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(avisoMs),
          channelId: 'backlog-alerts',
        },
      });
      avisosRegistrados[chaveJogo] = releaseMs;
    } else if (!avisosRegistrados[chaveJogo]) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Quase lá!',
          body: `"${game.name}" está prestes a lançar! Prepare seu backlog.`,
          data: { gameId: game.id, apiId: game.api_id, type: 'upcoming_release' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 15,
          repeats: false,
          channelId: 'backlog-alerts',
        },
      });
      avisosRegistrados[chaveJogo] = releaseMs;
    }
  }

  await AsyncStorage.setItem(
    CHAVE_AVISOS_LANCAMENTO,
    JSON.stringify(avisosRegistrados)
  );

  // 2. Incentivo para jogos em "jogando"
  const jogando = games.filter((g) => g.status === 'jogando');

  if (jogando.length > 0) {
    if (MODO_TESTE_A_CADA_1_MINUTO) {
      const destaque = sortearJogo(jogando, null);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: '[TESTE 1min] Hora de jogar!',
          body: `Bora testar "${destaque.name}" da sua lista Jogando?`,
          data: {
            gameId: destaque.id,
            apiId: destaque.api_id,
            type: 'keep_playing_test',
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 60,
          repeats: true,
          channelId: 'backlog-alerts',
        },
      });
      return;
    }

    let ultimoId: string | null = null;

    for (const horario of HORARIOS_JOGANDO) {
      const destaque = sortearJogo(jogando, ultimoId);
      ultimoId = destaque.id;

      const horaFormatada = `${String(horario.hour).padStart(2, '0')}:${String(
        horario.minute
      ).padStart(2, '0')}`;

      const mensagemCorpo =
        jogando.length === 1
          ? `Que tal avançar um pouco neste ${horario.rotulo} em "${destaque.name}"?`
          : `Você tem ${jogando.length} jogos em andamento. Bora jogar "${destaque.name}" às ${horaFormatada}?`;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Hora de jogar!',
          body: mensagemCorpo,
          data: {
            gameId: destaque.id,
            apiId: destaque.api_id,
            type: 'keep_playing',
            slot: horaFormatada,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: horario.hour,
          minute: horario.minute,
          //repeats: true,
          channelId: 'backlog-alerts',
        },
      });
    }
  }
}