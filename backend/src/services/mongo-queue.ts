import mongoose from "mongoose";

type DeferredWrite = () => Promise<unknown>;

const MAX_QUEUE_SIZE = 200;
const pendingWrites: DeferredWrite[] = [];
let flushing = false;
let listenerAttached = false;

function ensureReconnectListener() {
  if (listenerAttached) return;
  listenerAttached = true;

  mongoose.connection.on("connected", () => {
    void flushMongoWriteQueue();
  });
}

export async function flushMongoWriteQueue(): Promise<void> {
  if (flushing || mongoose.connection.readyState !== 1) return;
  if (pendingWrites.length === 0) return;

  flushing = true;
  try {
    while (pendingWrites.length > 0 && mongoose.connection.readyState === 1) {
      const task = pendingWrites.shift();
      if (!task) continue;
      try {
        await task();
      } catch (err) {
        // Re-queue at front if connection dropped mid-flush
        if (mongoose.connection.readyState !== 1) {
          pendingWrites.unshift(task);
          break;
        }
        console.warn("Deferred Mongo write failed:", err);
      }
    }
  } finally {
    flushing = false;
  }
}

/**
 * Runs a MongoDB write immediately if connected; otherwise queues it
 * (bounded to MAX_QUEUE_SIZE) and flushes automatically when MongoDB reconnects.
 */
export function runOrQueueMongoWrite(op: DeferredWrite): void {
  ensureReconnectListener();

  if (mongoose.connection.readyState === 1) {
    void op().catch((err) => {
      if (mongoose.connection.readyState !== 1) {
        enqueue(op);
      } else {
        console.warn("Mongo write failed:", err);
      }
    });
    return;
  }

  enqueue(op);
}

function enqueue(op: DeferredWrite): void {
  if (pendingWrites.length >= MAX_QUEUE_SIZE) {
    pendingWrites.shift(); // Drop oldest if full
  }
  pendingWrites.push(op);
}

export function getMongoQueueStats() {
  return {
    pendingWrites: pendingWrites.length,
    maxQueueSize: MAX_QUEUE_SIZE,
    flushing,
  };
}
