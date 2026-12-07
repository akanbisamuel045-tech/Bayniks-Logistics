export * from './dispatch.queue';
export * from './notifications.queue';

import {
  startDispatchTimeoutWorker,
  stopDispatchTimeoutWorker,
} from './dispatch.queue';
import {
  startNotificationsWorker,
  stopNotificationsWorker,
} from './notifications.queue';

export function startQueueWorkers(): void {
  startDispatchTimeoutWorker();
  startNotificationsWorker();
}

export async function stopQueueWorkers(): Promise<void> {
  await Promise.all([stopDispatchTimeoutWorker(), stopNotificationsWorker()]);
}

