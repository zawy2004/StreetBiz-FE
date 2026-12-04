import { HubConnectionBuilder, HubConnectionState, type HubConnection } from '@microsoft/signalr';

import { signalRLogger } from '@/core/realtime-logger';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { getAccessToken } from '@/core/api/token-storage';
import { env, isLiveApi } from '@/core/config/env';
import type { OrderStatus } from '../types/order.types';

type OrderScope = 'customer' | 'vendor';

type OrderUpdatedMessage = {
  orderId: number;
  orderStatus: OrderStatus;
  changedAtUtc: string;
};

export function getOrderHubUrl(apiBaseUrl = env.apiBaseUrl): string {
  const url = new URL(apiBaseUrl, window.location.origin);
  url.pathname = `${url.pathname.replace(/\/$/, '').replace(/\/api$/, '')}/hubs/orders`;
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/$/, '');
}

export function useOrderRealtime(
  orderId: string | number | undefined,
  scope: OrderScope,
  enabled: boolean,
): boolean {
  const cache = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled || !orderId || !isLiveApi || import.meta.env.MODE === 'test') {
      setConnected(false);
      return;
    }

    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const numericOrderId = Number(orderId);
    const detailKey = ['orders', scope, 'detail', String(orderId)] as const;
    const listKey = ['orders', scope, 'list'] as const;

    const refresh = () =>
      void Promise.all([
        cache.invalidateQueries({ queryKey: detailKey }),
        cache.invalidateQueries({ queryKey: listKey }),
        ...(scope === 'vendor'
          ? [cache.invalidateQueries({ queryKey: ['orders', 'vendor', 'sales'] })]
          : []),
      ]);

    const onOrderUpdated = (message: OrderUpdatedMessage) => {
      if (message.orderId === numericOrderId) refresh();
    };

    const connection: HubConnection = new HubConnectionBuilder()
      .withUrl(getOrderHubUrl(), {
        accessTokenFactory: () => getAccessToken() ?? '',
        // See useChatRealtime: the API sends no Access-Control-Allow-Credentials,
        // so a credentialed negotiate is blocked by CORS before it reaches the hub.
        withCredentials: false,
      })
      .withAutomaticReconnect([0, 2_000, 5_000, 10_000])
      .configureLogging(signalRLogger)
      .build();

    // Once subscribed, the page stops polling and waits for pushes. A change made between the
    // page's first load and the subscription (the stall accepting the moment the customer opens
    // the order, or anything during a reconnect) was pushed to nobody, so catch up once here or
    // the page would show the old status until reloaded.
    const subscribe = async () => {
      await connection.invoke('SubscribeOrder', numericOrderId);
      refresh();
      setConnected(true);
    };

    connection.on('OrderUpdated', onOrderUpdated);
    connection.onreconnecting(() => setConnected(false));
    connection.onreconnected(async () => {
      if (disposed) return;
      try {
        await subscribe();
      } catch {
        setConnected(false);
      }
    });
    connection.onclose(() => setConnected(false));

    const start = async () => {
      try {
        await connection.start();
        if (disposed) {
          await connection.stop();
          return;
        }
        await subscribe();
      } catch {
        setConnected(false);
        if (connection.state !== HubConnectionState.Disconnected) {
          await connection.stop().catch(() => undefined);
        }
        if (!disposed) retryTimer = setTimeout(() => void start(), 10_000);
      }
    };

    void start();
    return () => {
      disposed = true;
      setConnected(false);
      if (retryTimer) clearTimeout(retryTimer);
      connection.off('OrderUpdated', onOrderUpdated);
      if (connection.state === HubConnectionState.Connected) {
        void connection
          .invoke('UnsubscribeOrder', numericOrderId)
          .catch(() => undefined)
          .finally(() => connection.stop());
      } else {
        void connection.stop();
      }
    };
  }, [cache, enabled, orderId, scope]);

  return connected;
}
