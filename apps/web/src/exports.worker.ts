// Writes a video to the origin's private file system. Only a worker can write
// there in place in every browser.
export type WriteRequest = { id: number } & ({ kind: 'open'; name: string } | { kind: 'write'; position: number; data: Uint8Array<ArrayBuffer> } | { kind: 'close' });
export type WriteReply = { id: number; error?: { name: string; message: string } };

interface AccessHandle {
  write(data: BufferSource, options: { at: number }): number;
  flush(): void;
  close(): void;
}

let handle: AccessHandle | undefined;

async function run(r: WriteRequest) {
  if (r.kind === 'open') {
    const root = await navigator.storage.getDirectory();
    const file = (await root.getFileHandle(r.name, { create: true })) as unknown as { createSyncAccessHandle(): Promise<AccessHandle> };
    handle = await file.createSyncAccessHandle();
  } else if (r.kind === 'write') {
    let written = 0;
    while (written < r.data.length) {
      const n = handle!.write(r.data.subarray(written), { at: r.position + written });
      if (!n) throw new DOMException('no space left', 'QuotaExceededError');
      written += n;
    }
  } else {
    handle?.flush();
    handle?.close();
    handle = undefined;
  }
}

// One at a time, in the order they were asked for.
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<WriteRequest>) => {
  const { id } = e.data;
  queue = queue.then(() =>
    run(e.data).then(
      () => self.postMessage({ id } satisfies WriteReply),
      (err: unknown) => self.postMessage({ id, error: { name: (err as Error).name, message: (err as Error).message } } satisfies WriteReply),
    ),
  );
};
