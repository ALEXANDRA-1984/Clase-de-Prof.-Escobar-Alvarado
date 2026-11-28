import express from 'express';
import type { Request, Response } from 'express';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

type AllowedFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif' | 'mp3';
type AllowedQuality = 'high' | 'balanced' | 'compact';

const FORMAT_META: Record<AllowedFormat, { ext: string; mime: string }> = {
  mp4: { ext: 'mp4', mime: 'video/mp4' },
  webm: { ext: 'webm', mime: 'video/webm' },
  mov: { ext: 'mov', mime: 'video/quicktime' },
  mkv: { ext: 'mkv', mime: 'video/x-matroska' },
  avi: { ext: 'avi', mime: 'video/x-msvideo' },
  gif: { ext: 'gif', mime: 'image/gif' },
  mp3: { ext: 'mp3', mime: 'audio/mpeg' },
};

function isAllowedFormat(value: string): value is AllowedFormat {
  return value in FORMAT_META;
}

function isAllowedQuality(value: string): value is AllowedQuality {
  return value === 'high' || value === 'balanced' || value === 'compact';
}

function buildFfmpegArgs(
  inputPath: string,
  outputPath: string,
  format: AllowedFormat,
  quality: AllowedQuality
): string[] {
  const crfH264 = quality === 'high' ? '18' : quality === 'balanced' ? '23' : '28';
  const presetH264 = quality === 'high' ? 'medium' : quality === 'balanced' ? 'fast' : 'veryfast';
  const audioBitrate = quality === 'high' ? '192k' : quality === 'balanced' ? '128k' : '96k';
  const evenScaleFilter = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

  switch (format) {
    case 'mp4':
      return [
        '-y',
        '-i',
        inputPath,
        '-vf',
        evenScaleFilter,
        '-c:v',
        'libx264',
        '-preset',
        presetH264,
        '-crf',
        crfH264,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        audioBitrate,
        '-movflags',
        '+faststart',
        outputPath,
      ];
    case 'mov':
      return [
        '-y',
        '-i',
        inputPath,
        '-vf',
        evenScaleFilter,
        '-c:v',
        'libx264',
        '-preset',
        presetH264,
        '-crf',
        crfH264,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        audioBitrate,
        '-movflags',
        '+faststart',
        outputPath,
      ];
    case 'mkv':
      return [
        '-y',
        '-i',
        inputPath,
        '-vf',
        evenScaleFilter,
        '-c:v',
        'libx264',
        '-preset',
        presetH264,
        '-crf',
        crfH264,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        audioBitrate,
        outputPath,
      ];
    case 'webm': {
      const crfVp9 = quality === 'high' ? '24' : quality === 'balanced' ? '32' : '38';
      return [
        '-y',
        '-i',
        inputPath,
        '-c:v',
        'libvpx-vp9',
        '-crf',
        crfVp9,
        '-b:v',
        '0',
        '-deadline',
        'realtime',
        '-cpu-used',
        '4',
        '-c:a',
        'libopus',
        '-b:a',
        audioBitrate,
        outputPath,
      ];
    }
    case 'avi': {
      const qscale = quality === 'high' ? '3' : quality === 'balanced' ? '5' : '8';
      return [
        '-y',
        '-i',
        inputPath,
        '-vf',
        evenScaleFilter,
        '-c:v',
        'mpeg4',
        '-q:v',
        qscale,
        '-c:a',
        'libmp3lame',
        '-b:a',
        audioBitrate,
        outputPath,
      ];
    }
    case 'gif': {
      const gifFps = quality === 'high' ? '18' : quality === 'balanced' ? '14' : '10';
      const gifWidth = quality === 'high' ? '960' : quality === 'balanced' ? '720' : '480';
      return [
        '-y',
        '-i',
        inputPath,
        '-vf',
        `fps=${gifFps},scale=min(${gifWidth}\\,iw):-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
        '-loop',
        '0',
        outputPath,
      ];
    }
    case 'mp3': {
      const mp3Quality = quality === 'high' ? '0' : quality === 'balanced' ? '2' : '5';
      return ['-y', '-i', inputPath, '-vn', '-c:a', 'libmp3lame', '-q:a', mp3Quality, outputPath];
    }
  }
}

async function safeUnlink(filePath: string) {
  try {
    await fsp.unlink(filePath);
  } catch {
    // Ignore cleanup errors
  }
}

async function startServer() {
  const app = express();

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Stream-to-disk binary video transcoding endpoint via FFmpeg
  app.post('/api/export', async (req: Request, res: Response) => {
    const rawFormat = String(req.query.format || 'mp4').toLowerCase();
    const rawQuality = String(req.query.quality || 'balanced').toLowerCase();
    const rawName = String(req.query.name || 'focorec-grabacion')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64);

    if (!isAllowedFormat(rawFormat)) {
      res.status(400).json({ error: 'Formato de exportación no válido.' });
      return;
    }

    const quality: AllowedQuality = isAllowedQuality(rawQuality) ? rawQuality : 'balanced';
    const meta = FORMAT_META[rawFormat];
    const id = crypto.randomUUID();
    const inputPath = path.join(os.tmpdir(), `focorec_in_${id}.webm`);
    const outputPath = path.join(os.tmpdir(), `focorec_out_${id}.${meta.ext}`);

    const cleanup = async () => {
      await Promise.all([safeUnlink(inputPath), safeUnlink(outputPath)]);
    };

    try {
      // Pipe incoming request body directly to temp file (limit 1GB)
      let receivedBytes = 0;
      const maxBytes = 1024 * 1024 * 1024;
      await new Promise<void>((resolve, reject) => {
        const writeStream = fs.createWriteStream(inputPath);
        req.on('data', (chunk: Buffer) => {
          receivedBytes += chunk.length;
          if (receivedBytes > maxBytes) {
            req.destroy();
            writeStream.destroy();
            reject(new Error('El archivo excede el límite máximo de 1 GB.'));
          }
        });
        req.on('error', reject);
        writeStream.on('error', reject);
        writeStream.on('finish', resolve);
        req.pipe(writeStream);
      });

      if (receivedBytes === 0) {
        await cleanup();
        res.status(400).json({ error: 'El archivo de video recibido está vacío.' });
        return;
      }

      const args = buildFfmpegArgs(inputPath, outputPath, rawFormat, quality);
      const stderrLines: string[] = [];

      await new Promise<void>((resolve, reject) => {
        const ffmpeg = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
        ffmpeg.stderr.on('data', (data: Buffer) => {
          stderrLines.push(data.toString());
          if (stderrLines.length > 30) stderrLines.shift();
        });
        ffmpeg.on('error', (err) => reject(err));
        ffmpeg.on('close', (code) => {
          if (code === 0) {
            resolve();
          } else {
            const log = stderrLines.join('');
            if (rawFormat === 'mp3' && log.includes('Output file does not contain any stream')) {
              reject(new Error('La grabación no contiene ninguna pista de audio para exportar a MP3.'));
            } else {
              reject(new Error(`Error de FFmpeg al convertir a ${rawFormat.toUpperCase()}.`));
            }
          }
        });
      });

      const stat = await fsp.stat(outputPath);
      res.setHeader('Content-Type', meta.mime);
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${rawName || 'focorec'}.${meta.ext}"`);

      const readStream = fs.createReadStream(outputPath);
      readStream.on('close', () => {
        void cleanup();
      });
      readStream.on('error', () => {
        void cleanup();
      });
      readStream.pipe(res);
    } catch (err) {
      await cleanup();
      const message = err instanceof Error ? err.message : 'Error interno al exportar el video.';
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FocoRec studio server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
