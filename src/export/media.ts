/**
 * Media resolution for the exporters.
 *
 * Downloads each asset once into a local cache and reports its true pixel dimensions, so the
 * exporter can scale by aspect ratio instead of guessing. Section 13 forbids linking images into
 * exports: they must be embedded, which means we need the bytes.
 *
 * Graceful degradation (Section 3): a failed fetch is not an error, it is a styled placeholder.
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { LessonPlan } from '../lib/schema';

export interface ResolvedMedia {
  id: string;
  data?: Buffer;
  widthPx?: number;
  heightPx?: number;
  /** Set when the fetch or the read failed, so the exporter can draw a placeholder. */
  error?: string;
  ext: string;
}

/** Read pixel dimensions from a PNG IHDR chunk or a JPEG SOF marker. */
export function imageSize(buf: Buffer): { width: number; height: number } | undefined {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  return undefined;
}

function extFor(url: string): string {
  const e = extname(new URL(url).pathname).toLowerCase();
  return e === '.jpeg' ? '.jpg' : e || '.bin';
}

export async function loadMedia(plan: LessonPlan, cacheDir: string): Promise<Map<string, ResolvedMedia>> {
  mkdirSync(cacheDir, { recursive: true });
  const out = new Map<string, ResolvedMedia>();

  for (const m of plan.media) {
    const ext = extFor(m.url);
    const path = join(cacheDir, `${m.id}${ext}`);
    try {
      if (!existsSync(path)) {
        const res = await fetch(m.url, { headers: { 'User-Agent': 'EasyPlanning/0.1 (educational)' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        writeFileSync(path, Buffer.from(await res.arrayBuffer()));
      }
      const data = readFileSync(path);
      const size = imageSize(data);
      out.set(m.id, { id: m.id, data, widthPx: size?.width, heightPx: size?.height, ext });
    } catch (err) {
      out.set(m.id, { id: m.id, error: (err as Error).message, ext });
    }
  }
  return out;
}
