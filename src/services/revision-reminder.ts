import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

const reminderId = 1001;
const channelId = "revision-reminders";
const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const supportsRevisionReminders = Capacitor.isNativePlatform()
  && Capacitor.isPluginAvailable("LocalNotifications");
export const isAndroid = Capacitor.getPlatform() === "android";

export async function getRevisionReminder() {
  const [{ notifications }, { display }] = await Promise.all([
    LocalNotifications.getPending(),
    LocalNotifications.checkPermissions(),
  ]);
  const reminder = notifications.find(({ id }) => id === reminderId);
  const time = reminder?.extra?.time;
  return {
    scheduled: !!reminder,
    blocked: display === "denied",
    time: typeof time === "string" && timePattern.test(time) ? time : "18:00",
  };
}

export async function scheduleRevisionReminder(time: string): Promise<boolean> {
  const match = timePattern.exec(time);
  if (!match) throw new Error("Heure de rappel invalide.");

  let { display } = await LocalNotifications.checkPermissions();
  if (display === "prompt" || display === "prompt-with-rationale") {
    ({ display } = await LocalNotifications.requestPermissions());
  }
  if (display !== "granted") return false;

  if (isAndroid) {
    await LocalNotifications.createChannel({
      id: channelId,
      name: "Rappels de révision",
      importance: 3,
    });
  }

  await LocalNotifications.schedule({
    notifications: [{
      id: reminderId,
      title: "C’est l’heure de ta Marelle !",
      body: "Prends quelques minutes pour faire ta Marelle du jour.",
      channelId,
      isExactNotification: false,
      schedule: {
        on: { hour: Number(match[1]), minute: Number(match[2]), second: 0 },
        allowWhileIdle: true,
      },
      extra: { time },
    }],
  });
  return true;
}

export async function cancelRevisionReminder(): Promise<void> {
  await LocalNotifications.cancel({ notifications: [{ id: reminderId }] });
  await LocalNotifications.removeDeliveredNotificationsById({ ids: [reminderId] });
}

export async function listenForRevisionReminder(openDailyChallenge: () => void): Promise<void> {
  await LocalNotifications.addListener("localNotificationActionPerformed", ({ actionId, notification }) => {
    if (actionId === "tap" && notification.id === reminderId) openDailyChallenge();
  });
}
