/**
 * Pure Operating Systems simulation engines:
 * - CPU Scheduling: FCFS, SJF, SRTF (preemptive), Round Robin, Priority
 * - Banker's Algorithm (Deadlock Avoidance)
 * - Page Replacement: FIFO, LRU, Optimal
 * - Disk Scheduling: FCFS, SSTF, SCAN, C-SCAN
 */

export type SchedAlgo = 'FCFS' | 'SJF' | 'SRTF' | 'RR' | 'PRIORITY';

export interface ProcessSpec {
  id: string;
  arrival: number;
  burst: number;
  priority: number; // Lower number = higher priority
}

export interface GanttSegment {
  id: string;
  start: number;
  end: number;
}

export interface ProcessResult extends ProcessSpec {
  completion: number;
  turnaround: number;
  waiting: number;
}

export function runCpuScheduling(
  processes: ProcessSpec[],
  algo: SchedAlgo,
  quantum: number
): { gantt: GanttSegment[]; results: ProcessResult[]; avgTat: number; avgWt: number } {
  const list = processes.map((p) => ({
    ...p,
    remaining: Math.max(1, p.burst),
    completion: 0,
  }));
  const gantt: GanttSegment[] = [];
  let time = 0;

  const pushSegment = (id: string, start: number, end: number) => {
    const prev = gantt[gantt.length - 1];
    if (prev && prev.id === id && prev.end === start) {
      prev.end = end;
    } else {
      gantt.push({ id, start, end });
    }
  };

  if (algo === 'FCFS') {
    const sorted = [...list].sort((a, b) => a.arrival - b.arrival);
    for (const p of sorted) {
      if (time < p.arrival) time = p.arrival;
      const start = time;
      time += p.burst;
      p.completion = time;
      pushSegment(p.id, start, time);
    }
  } else if (algo === 'SJF' || algo === 'PRIORITY') {
    const done = new Set<string>();
    let safety = 0;
    while (done.size < list.length && safety < 500) {
      safety++;
      const ready = list.filter((p) => !done.has(p.id) && p.arrival <= time);
      if (ready.length === 0) {
        time++;
        continue;
      }
      ready.sort((a, b) =>
        algo === 'SJF'
          ? a.burst - b.burst || a.arrival - b.arrival
          : a.priority - b.priority || a.arrival - b.arrival
      );
      const next = ready[0];
      const start = time;
      time += next.burst;
      next.completion = time;
      done.add(next.id);
      pushSegment(next.id, start, time);
    }
  } else if (algo === 'SRTF') {
    let completed = 0;
    let safety = 0;
    while (completed < list.length && safety < 1000) {
      safety++;
      const ready = list.filter((p) => p.remaining > 0 && p.arrival <= time);
      if (ready.length === 0) {
        time++;
        continue;
      }
      ready.sort((a, b) => a.remaining - b.remaining || a.arrival - b.arrival);
      const curr = ready[0];
      pushSegment(curr.id, time, time + 1);
      curr.remaining -= 1;
      time += 1;
      if (curr.remaining === 0) {
        curr.completion = time;
        completed++;
      }
    }
  } else {
    // Round Robin
    const q = Math.max(1, quantum);
    const queue: typeof list = [];
    const arrived = new Set<string>();
    const sorted = [...list].sort((a, b) => a.arrival - b.arrival);
    let completed = 0;
    let safety = 0;

    while (completed < list.length && safety < 500) {
      safety++;
      for (const p of sorted) {
        if (!arrived.has(p.id) && p.arrival <= time) {
          queue.push(p);
          arrived.add(p.id);
        }
      }
      if (queue.length === 0) {
        time++;
        continue;
      }
      const curr = queue.shift()!;
      const slice = Math.min(q, curr.remaining);
      const start = time;
      time += slice;
      curr.remaining -= slice;
      pushSegment(curr.id, start, time);

      for (const p of sorted) {
        if (!arrived.has(p.id) && p.arrival <= time) {
          queue.push(p);
          arrived.add(p.id);
        }
      }
      if (curr.remaining > 0) queue.push(curr);
      else {
        curr.completion = time;
        completed++;
      }
    }
  }

  const results: ProcessResult[] = list.map((p) => {
    const turnaround = p.completion - p.arrival;
    const waiting = turnaround - p.burst;
    return {
      id: p.id,
      arrival: p.arrival,
      burst: p.burst,
      priority: p.priority,
      completion: p.completion,
      turnaround,
      waiting,
    };
  });

  const avgTat =
    results.length > 0
      ? Number((results.reduce((s, r) => s + r.turnaround, 0) / results.length).toFixed(2))
      : 0;
  const avgWt =
    results.length > 0
      ? Number((results.reduce((s, r) => s + r.waiting, 0) / results.length).toFixed(2))
      : 0;

  return { gantt, results, avgTat, avgWt };
}

export function computeBankers(
  allocation: number[][],
  max: number[][],
  available: number[]
) {
  const n = allocation.length;
  const m = available.length;
  const need = allocation.map((row, i) => row.map((a, j) => Math.max(0, max[i][j] - a)));
  const work = [...available];
  const finish = Array(n).fill(false);
  const sequence: string[] = [];
  const traceSteps: string[] = [];

  let progressed = true;
  while (progressed) {
    progressed = false;
    for (let i = 0; i < n; i++) {
      if (!finish[i] && need[i].every((val, j) => val <= work[j])) {
        const before = `[${work.join(', ')}]`;
        for (let j = 0; j < m; j++) work[j] += allocation[i][j];
        finish[i] = true;
        sequence.push(`P${i}`);
        traceSteps.push(
          `P${i} satisfies Need [${need[i].join(', ')}] <= Work ${before} → releases Allocation → new Work [${work.join(', ')}]`
        );
        progressed = true;
      }
    }
  }

  return {
    need,
    safe: finish.every(Boolean),
    sequence,
    traceSteps,
    finalWork: work,
  };
}

export function runPageReplacement(pages: number[], capacity: number, algo: 'FIFO' | 'LRU' | 'OPT') {
  const frames: number[] = [];
  const lruMap = new Map<number, number>();
  let faults = 0;
  const history: Array<{ page: number; frames: number[]; hit: boolean }> = [];

  pages.forEach((page, idx) => {
    const hit = frames.includes(page);
    if (!hit) {
      faults++;
      if (frames.length < capacity) {
        frames.push(page);
      } else if (algo === 'FIFO') {
        frames.shift();
        frames.push(page);
      } else if (algo === 'LRU') {
        let victimIdx = 0;
        let oldest = Infinity;
        frames.forEach((f, fi) => {
          const lastUsed = lruMap.get(f) ?? -1;
          if (lastUsed < oldest) {
            oldest = lastUsed;
            victimIdx = fi;
          }
        });
        frames[victimIdx] = page;
      } else {
        let victimIdx = 0;
        let farthest = -1;
        frames.forEach((f, fi) => {
          const nextUse = pages.slice(idx + 1).indexOf(f);
          const dist = nextUse === -1 ? Infinity : nextUse;
          if (dist > farthest) {
            farthest = dist;
            victimIdx = fi;
          }
        });
        frames[victimIdx] = page;
      }
    }
    lruMap.set(page, idx);
    history.push({ page, frames: [...frames], hit });
  });

  return { history, faults, hits: pages.length - faults };
}

export type DiskAlgo = 'FCFS' | 'SSTF' | 'SCAN' | 'CSCAN';

export function runDiskScheduling(
  requests: number[],
  initialHead: number,
  algo: DiskAlgo,
  diskSize = 199
): { sequence: number[]; totalSeek: number; moves: Array<{ from: number; to: number; dist: number }> } {
  const clean = requests.map((r) => Math.max(0, Math.min(diskSize, Math.round(r))));
  const seq: number[] = [initialHead];

  if (algo === 'FCFS') {
    seq.push(...clean);
  } else if (algo === 'SSTF') {
    const remaining = [...clean];
    let curr = initialHead;
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Math.abs(remaining[0] - curr);
      for (let i = 1; i < remaining.length; i++) {
        const d = Math.abs(remaining[i] - curr);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      curr = remaining.splice(bestIdx, 1)[0];
      seq.push(curr);
    }
  } else if (algo === 'SCAN') {
    const right = clean.filter((r) => r >= initialHead).sort((a, b) => a - b);
    const left = clean.filter((r) => r < initialHead).sort((a, b) => b - a);
    seq.push(...right);
    if (left.length > 0) {
      if (seq[seq.length - 1] !== diskSize) seq.push(diskSize);
      seq.push(...left);
    }
  } else {
    // C-SCAN (elevator right, jump to 0, continue right)
    const right = clean.filter((r) => r >= initialHead).sort((a, b) => a - b);
    const left = clean.filter((r) => r < initialHead).sort((a, b) => a - b);
    seq.push(...right);
    if (left.length > 0) {
      if (seq[seq.length - 1] !== diskSize) seq.push(diskSize);
      seq.push(0);
      seq.push(...left);
    }
  }

  const moves: Array<{ from: number; to: number; dist: number }> = [];
  let totalSeek = 0;
  for (let i = 1; i < seq.length; i++) {
    const dist = Math.abs(seq[i] - seq[i - 1]);
    totalSeek += dist;
    moves.push({ from: seq[i - 1], to: seq[i], dist });
  }

  return { sequence: seq, totalSeek, moves };
}
