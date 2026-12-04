import { useEffect, useState } from 'react';

export interface MiningDataPoint {
  id: number;
  hash: string;
  status: string;
  nonce?: number;
  difficulty?: number;
}

interface SharedPrimeChannel {
  worker: Worker;
  history: MiningDataPoint[];
  listeners: Set<(points: MiningDataPoint[]) => void>;
}

const channels = new Map<string, SharedPrimeChannel>();

function getOrCreateChannel(prime: string): SharedPrimeChannel {
  const existing = channels.get(prime);
  if (existing) return existing;

  const worker = new Worker(new URL('../workers/cryptoMiningWorker.ts', import.meta.url), {
    type: 'module',
  });
  const channel: SharedPrimeChannel = {
    worker,
    history: [],
    listeners: new Set(),
  };

  worker.onmessage = (event) => {
    if (event.data?.type === 'MINING_DATA') {
      channel.history = [...channel.history.slice(-50), event.data.payload as MiningDataPoint];
      for (const listener of channel.listeners) {
        listener(channel.history);
      }
    }
  };

  worker.postMessage({ type: 'START_MINING', prime });
  channels.set(prime, channel);
  return channel;
}

export function useMiningEngine(prime: string) {
  const [dataPoints, setDataPoints] = useState<MiningDataPoint[]>(() => {
    const ch = channels.get(prime);
    return ch ? ch.history : [];
  });

  useEffect(() => {
    if (!prime) return;
    const channel = getOrCreateChannel(prime);
    const handler = (points: MiningDataPoint[]) => {
      setDataPoints(points);
    };
    channel.listeners.add(handler);
    if (channel.history.length > 0) {
      setDataPoints(channel.history);
    }

    return () => {
      channel.listeners.delete(handler);
      if (channel.listeners.size === 0) {
        channel.worker.terminate();
        channels.delete(prime);
      }
    };
  }, [prime]);

  return dataPoints;
}
