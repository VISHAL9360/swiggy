import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { buildWsUrl } from '../lib/api';
import { supabase } from '../lib/supabase';

export type RealtimeTransport = 'SUPABASE_REALTIME' | 'FASTAPI_WS' | 'POLLING_5S';

export function useRealtimeOrder(orderId?: string) {
  const queryClient = useQueryClient();
  const [transport, setTransport] = useState<RealtimeTransport>(
    supabase ? 'SUPABASE_REALTIME' : 'POLLING_5S',
  );
  const [liveStatus, setLiveStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;

    let active = true;
    let pollTimer: number | null = null;
    let ws: WebSocket | null = null;

    const startFallbackPolling = () => {
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(() => {
        if (!active) return;
        queryClient.invalidateQueries({ queryKey: ['order', orderId] });
        queryClient.invalidateQueries({ queryKey: ['order-token', orderId] });
      }, 5000);
    };

    // 1. Optional read-only Supabase Realtime subscription on order_status_public
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      channel = supabase
        .channel(`order-public-${orderId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'order_status_public',
            filter: `order_id=eq.${orderId}`,
          },
          (payload) => {
            const nextStatus = (payload.new as { status?: string } | undefined)?.status;
            if (nextStatus && active) setLiveStatus(nextStatus);
            queryClient.invalidateQueries({ queryKey: ['order', orderId] });
            queryClient.invalidateQueries({ queryKey: ['order-token', orderId] });
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === 'SUBSCRIBED') {
            setTransport('SUPABASE_REALTIME');
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setTransport('POLLING_5S');
            startFallbackPolling();
          }
        });
    }

    // 2. FastAPI WebSocket stream + 5s polling fallback
    try {
      ws = new WebSocket(buildWsUrl(`/ws/orders/${orderId}`));
      ws.onopen = () => {
        if (!active) return;
        setTransport((prev) => (prev === 'SUPABASE_REALTIME' ? prev : 'FASTAPI_WS'));
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg?.status && active) setLiveStatus(msg.status);
        } catch {
          // ignore malformed messages
        }
        queryClient.invalidateQueries({ queryKey: ['order', orderId] });
        queryClient.invalidateQueries({ queryKey: ['order-token', orderId] });
      };
      ws.onclose = () => {
        if (!active) return;
        setTransport((prev) => (prev === 'SUPABASE_REALTIME' ? prev : 'POLLING_5S'));
        startFallbackPolling();
      };
      ws.onerror = () => {
        if (!active) return;
        startFallbackPolling();
      };
    } catch {
      startFallbackPolling();
    }

    if (!supabase) {
      startFallbackPolling();
    }

    return () => {
      active = false;
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
      if (ws) {
        ws.close();
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
    };
  }, [orderId, queryClient]);

  return { transport, liveStatus };
}
