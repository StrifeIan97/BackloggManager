import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// ⚠️ Mude para false quando terminar os testes de 1 em 1 minuto
const MODO_TESTE_A_CADA_1_MINUTO = false;

// 🔍 Mude para true para inspecionar permissões, datas e notificações agendadas
const DEBUG_AGENDAMENTOS = true;

const CANAL_NOTIFICACAO_ID = 'backlog-alerts-v2';
const TRES_DIAS_MS = 3 * 24 * 60 * 60 * 1000;
const MARGEM_POS_LANCAMENTO_MS = 24 * 60 * 60 * 1000;

// Evita agendar duplicado caso sincronizarNotificacoesBacklog rode em sequência na mesma abertura
let ultimaSincronizacaoMs = 0;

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

export async function registrarPermissoesNotificacao(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CANAL_NOTIFICACAO_ID, {
      name: 'Alertas do Backlog',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: true,
      sound: 'default',
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (DEBUG_AGENDAMENTOS) {
    console.log('[Notificações] Permissão final:', finalStatus);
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
  const agoraMs = Date.now();

  // Evita re-sincronizar em cascata se a função for chamada em menos de 3s
  if (agoraMs - ultimaSincronizacaoMs < 3000) {
    return;
  }
  ultimaSincronizacaoMs = agoraMs;

  const temPermissao = await registrarPermissoesNotificacao();
  if (!temPermissao) return;

  await Notifications.cancelAllScheduledNotificationsAsync();

  // 1. Jogos em "quer_jogar" próximos do lançamento
  const querJogar = games.filter(
    (g) => g.status === 'quer_jogar' && typeof g.release_date === 'number'
  );

  if (DEBUG_AGENDAMENTOS) {
    console.log(
      '[Notificações] Jogos quer_jogar com release_date numérica:',
      querJogar.map((g) => ({
        name: g.name,
        release_date: g.release_date,
        releaseIso: g.release_date ? new Date(g.release_date * 1000).toISOString() : null,
      }))
    );
  }

  for (const game of querJogar) {
    const releaseMs = (game.release_date as number) * 1000;
    const limiteJanelaMs = releaseMs + MARGEM_POS_LANCAMENTO_MS;
    if (limiteJanelaMs <= agoraMs) continue;

    const avisoMs = releaseMs - TRES_DIAS_MS;

    if (avisoMs > agoraMs) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Lançamento chegando!',
          body: `"${game.name}" da sua lista Quero Jogar está perto de ser lançado.`,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.MAX,
          data: { gameId: game.id, apiId: game.api_id, type: 'upcoming_release' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(avisoMs),
          channelId: CANAL_NOTIFICACAO_ID,
        },
      });
    } else {
      // Dentro da janela de lançamento: dispara toda vez que o app abre
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Quase lá!',
          body: `"${game.name}" está prestes a lançar (ou lança hoje)! Prepare seu backlog.`,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.MAX,
          data: { gameId: game.id, apiId: game.api_id, type: 'upcoming_release' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 3,
          repeats: false,
          channelId: CANAL_NOTIFICACAO_ID,
        },
      });
    }
  }

  // 2. Incentivo para jogos em "jogando"
  const jogando = games.filter((g) => g.status === 'jogando');

  if (jogando.length > 0) {
    if (MODO_TESTE_A_CADA_1_MINUTO) {
      const destaque = sortearJogo(jogando, null);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: '[TESTE 1min] Hora de jogar!',
          body: `Bora testar "${destaque.name}" da sua lista Jogando?`,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.MAX,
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
          channelId: CANAL_NOTIFICACAO_ID,
        },
      });
    } else {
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
            sound: 'default',
            priority: Notifications.AndroidNotificationPriority.MAX,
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
            channelId: CANAL_NOTIFICACAO_ID,
          },
        });
      }
    }
  }

  if (DEBUG_AGENDAMENTOS) {
    const agendadas = await Notifications.getAllScheduledNotificationsAsync();
    console.log('[Notificações] Total agendadas:', agendadas.length);
    console.log('[Notificações] Agendadas:', JSON.stringify(agendadas, null, 2));
  }
}