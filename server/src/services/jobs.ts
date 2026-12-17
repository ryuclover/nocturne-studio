import { EventEmitter } from 'node:events';
import type { DatabaseSync } from 'node:sqlite';
import { v4 as uuidv4 } from 'uuid';
import type { JobRow } from '../types.js';

export const jobEvents = new EventEmitter();
jobEvents.setMaxListeners(100);

type TaskRunner = (updateProgress: (progress: number, message: string) => void) => Promise<unknown>;

interface QueuedTask {
  jobId: string;
  runner: TaskRunner;
}

class JobQueueManager {
  private queue: QueuedTask[] = [];
  private processing = false;
  private db: DatabaseSync | null = null;

  attachDb(db: DatabaseSync): void {
    this.db = db;
  }

  enqueue(type: 'slice' | 'render' | 'import', targetId: string, initialMessage: string, runner: TaskRunner): JobRow {
    if (!this.db) throw new Error('JobQueueManager DB not attached');
    const id = uuidv4();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO jobs (id, type, target_id, status, progress, message, created_at, updated_at)
         VALUES (?, ?, ?, 'pending', 0, ?, ?, ?)`
      )
      .run(id, type, targetId, initialMessage, now, now);

    const job = this.getJob(id)!;
    jobEvents.emit('job', job);

    this.queue.push({ jobId: id, runner });
    void this.pump();
    return job;
  }

  getJob(id: string): JobRow | undefined {
    if (!this.db) return undefined;
    return this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as unknown as JobRow | undefined;
  }

  private updateJob(
    id: string,
    fields: Partial<Pick<JobRow, 'status' | 'progress' | 'message' | 'result_json' | 'error'>>
  ): void {
    if (!this.db) return;
    const now = new Date().toISOString();
    const current = this.getJob(id);
    if (!current) return;

    this.db
      .prepare(
        `UPDATE jobs SET status = ?, progress = ?, message = ?, result_json = ?, error = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        fields.status ?? current.status,
        fields.progress ?? current.progress,
        fields.message ?? current.message,
        fields.result_json !== undefined ? fields.result_json : current.result_json,
        fields.error !== undefined ? fields.error : current.error,
        now,
        id
      );

    const updated = this.getJob(id);
    if (updated) {
      jobEvents.emit('job', updated);
    }
  }

  private async pump(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    while (this.queue.length > 0) {
      const task = this.queue.shift()!;
      this.updateJob(task.jobId, { status: 'running', progress: 1, message: 'Iniciando tarefa...' });

      try {
        const result = await task.runner((progress, message) => {
          this.updateJob(task.jobId, {
            progress: Math.max(0, Math.min(100, Math.round(progress))),
            message,
          });
        });

        this.updateJob(task.jobId, {
          status: 'completed',
          progress: 100,
          message: 'Concluído',
          result_json: result !== undefined ? JSON.stringify(result) : null,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.updateJob(task.jobId, {
          status: 'failed',
          error: msg,
          message: `Erro: ${msg}`,
        });
      }
    }

    this.processing = false;
  }
}

export const jobQueue = new JobQueueManager();
