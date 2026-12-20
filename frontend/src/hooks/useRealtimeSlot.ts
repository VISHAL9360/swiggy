import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

export interface SlotLiveOverride {
  remaining: number;
  status: string;
}

export function useRealtimeSlot(slotId?: string) {
  const queryClient = useQueryClient();
  const [slotUpdate, setSlotUpdate] = useState<SlotLiveOverride | null>(null);

  useEffect(() => {
    if (!slotId) return;
    let active = true;
    let pollTimer: number | null = null;
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

    const startPolling = () => {
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(() => {
        if (!active) return;
        queryClient.invalidateQueries({ queryKey: ['quick-pick'] });
      }, 5000);
    };

    if (supabase) {
      channel = supabase
        .channel(`slot-public-${slotId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'slot_capacity_public',
            filter: `slot_id=eq.${slotId}`,
          },
          (payload) => {
            const row = payload.new as { remaining?: number; status?: string } | undefined;
            if (row && typeof row.remaining === 'number' && row.status && active) {
              setSlotUpdate({ remaining: row.remaining, status: row.status });
            }
            queryClient.invalidateQueries({ queryKey: ['quick-pick'] });
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            startPolling();
          }
        });
    } else {
      startPolling();
    }

    return () => {
      active = false;
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
    };
  }, [slotId, queryClient]);

  return slotUpdate;
}

export function useRealtimeSlots(slotIds: string[]) {
  const queryClient = useQueryClient();
  const [overrides, setOverrides] = useState<Record<string, SlotLiveOverride>>({});
  const key = slotIds.slice().sort().join(',');

  useEffect(() => {
    if (!key) return;
    let active = true;
    let pollTimer: number | null = null;
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

    const startPolling = () => {
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(() => {
        if (!active) return;
        queryClient.invalidateQueries({ queryKey: ['quick-pick'] });
      }, 5000);
    };

    if (supabase) {
      channel = supabase
        .channel(`slots-public-batch`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'slot_capacity_public',
          },
          (payload) => {
            const row = payload.new as { slot_id?: string; remaining?: number; status?: string } | undefined;
            if (row?.slot_id && typeof row.remaining === 'number' && row.status && active) {
              setOverrides((prev) => ({
                ...prev,
                [row.slot_id!]: { remaining: row.remaining!, status: row.status! },
              }));
              queryClient.invalidateQueries({ queryKey: ['quick-pick'] });
            }
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            startPolling();
          }
        });
    } else {
      startPolling();
    }

    return () => {
      active = false;
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
    };
  }, [key, queryClient]);

  return overrides;
}
