/** Background images live in IndexedDB because they are too large for extension storage. */
const DB_NAME = 'atria';
const STORE = 'images';
const MAX_EDGE = 3840;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const loadImage = (id: string): Promise<Blob | undefined> =>
  withStore<Blob | undefined>('readonly', (store) => store.get(id));

/** Keeps only the newest image. */
export async function saveImage(file: Blob): Promise<{ id: string; luminance: number }> {
  const { blob, luminance } = await prepareImage(file);
  const id = crypto.randomUUID();
  await replaceImages({ id, blob });
  return { id, luminance };
}

export const putImage = (id: string, blob: Blob) =>
  withStore('readwrite', (store) => store.put(blob, id));

/** Leaves this image as the only one, or none. */
export async function replaceImages(image: { id: string; blob: Blob } | null): Promise<void> {
  await withStore('readwrite', (store) => {
    const cleared = store.clear();
    return image ? (store.put(image.blob, image.id) as IDBRequest) : cleared;
  });
}

/** Shrinks oversized photos, which would slow down every new tab, and measures brightness. */
export async function prepareImage(file: Blob): Promise<{ blob: Blob; luminance: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This file could not be read as an image. Try a JPEG, PNG or WebP file.');
  }
  try {
    const luminance = averageLuminance(draw(bitmap, 32, 32).getImageData(0, 0, 32, 32).data);
    const scale = MAX_EDGE / Math.max(bitmap.width, bitmap.height);
    if (scale >= 1) return { blob: file, luminance };
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const blob = await draw(bitmap, width, height).canvas.convertToBlob({
      type: 'image/webp',
      quality: 0.88,
    });
    return { blob, luminance };
  } finally {
    bitmap.close();
  }
}

function draw(bitmap: ImageBitmap, width: number, height: number) {
  const context = new OffscreenCanvas(width, height).getContext('2d');
  if (!context) throw new Error('This browser could not process the image.');
  context.drawImage(bitmap, 0, 0, width, height);
  return context;
}

function averageLuminance(rgba: Uint8ClampedArray): number {
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    sum += 0.2126 * rgba[i]! + 0.7152 * rgba[i + 1]! + 0.0722 * rgba[i + 2]!;
  }
  return sum / (rgba.length / 4) / 255;
}
