import { expect, test } from 'vitest'
import { imageDimensions } from '@/lib/content/dimensions'

function png(width: number, height: number): Buffer {
  const b = Buffer.alloc(24)
  b.writeUInt32BE(0x89504e47, 0)
  b.writeUInt32BE(0x0d0a1a0a, 4)
  b.writeUInt32BE(13, 8) // IHDR payload length
  b.write('IHDR', 12, 'ascii')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return b
}

function gif(width: number, height: number): Buffer {
  const b = Buffer.alloc(13)
  b.write('GIF89a', 0, 'ascii')
  b.writeUInt16LE(width, 6)
  b.writeUInt16LE(height, 8)
  return b
}

/** SOI, then a JFIF APP0 segment the parser has to skip, then the SOF0 frame header. */
function jpeg(width: number, height: number, { marker = 0xffc0, pad = 0 } = {}): Buffer {
  const app0 = Buffer.alloc(18)
  app0.writeUInt16BE(0xffe0, 0)
  app0.writeUInt16BE(16, 2) // segment length, excluding the marker itself
  app0.write('JFIF', 4, 'ascii')
  const sof = Buffer.alloc(21)
  sof.writeUInt16BE(marker, 0)
  sof.writeUInt16BE(17, 2)
  sof.writeUInt8(8, 4) // sample precision
  sof.writeUInt16BE(height, 5)
  sof.writeUInt16BE(width, 7)
  sof.writeUInt8(3, 9) // component count
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, Buffer.alloc(pad), sof, Buffer.alloc(12)])
}

function webp(chunk: 'VP8X' | 'VP8 ' | 'VP8L', width: number, height: number): Buffer {
  const b = Buffer.alloc(30)
  b.write('RIFF', 0, 'ascii')
  b.writeUInt32LE(22, 4)
  b.write('WEBP', 8, 'ascii')
  b.write(chunk, 12, 'ascii')
  b.writeUInt32LE(10, 16) // chunk payload length
  if (chunk === 'VP8X') {
    b.writeUIntLE(width - 1, 24, 3)
    b.writeUIntLE(height - 1, 27, 3)
  } else if (chunk === 'VP8 ') {
    b.writeUInt16LE(width, 26)
    b.writeUInt16LE(height, 28)
  } else {
    b.writeUInt32LE((((height - 1) << 14) | (width - 1)) >>> 0, 21)
  }
  return b
}

test('reads a PNG IHDR header', () => {
  expect(imageDimensions(png(2000, 2000))).toEqual({ width: 2000, height: 2000 })
  expect(imageDimensions(png(1, 65535))).toEqual({ width: 1, height: 65535 })
})

test('reads a GIF screen descriptor', () => {
  expect(imageDimensions(gif(600, 400))).toEqual({ width: 600, height: 400 })
})

test('reads a JPEG SOF0 frame past the APP0 segment', () => {
  expect(imageDimensions(jpeg(1024, 768))).toEqual({ width: 1024, height: 768 })
})

test('reads a progressive JPEG SOF2 frame', () => {
  expect(imageDimensions(jpeg(320, 240, { marker: 0xffc2 }))).toEqual({ width: 320, height: 240 })
})

test('resynchronises past padding bytes between JPEG segments', () => {
  expect(imageDimensions(jpeg(800, 600, { pad: 3 }))).toEqual({ width: 800, height: 600 })
})

test('reads all three WebP chunk layouts', () => {
  expect(imageDimensions(webp('VP8X', 1600, 900))).toEqual({ width: 1600, height: 900 })
  expect(imageDimensions(webp('VP8 ', 640, 480))).toEqual({ width: 640, height: 480 })
  expect(imageDimensions(webp('VP8L', 640, 480))).toEqual({ width: 640, height: 480 })
})

test('returns null for a truncated header rather than throwing', () => {
  expect(imageDimensions(png(100, 100).subarray(0, 16))).toBeNull()
  expect(imageDimensions(gif(100, 100).subarray(0, 8))).toBeNull()
  expect(imageDimensions(jpeg(100, 100).subarray(0, 6))).toBeNull()
  expect(imageDimensions(webp('VP8X', 100, 100).subarray(0, 20))).toBeNull()
  expect(imageDimensions(Buffer.alloc(0))).toBeNull()
})

test('returns null for bytes that are not an image', () => {
  expect(imageDimensions(Buffer.from('this is plain text, long enough to pass every length check'))).toBeNull()
  expect(imageDimensions(Buffer.alloc(64))).toBeNull()
})

test('returns null for an SVG, which has no measurable header', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" /></svg>'
  expect(imageDimensions(Buffer.from(svg))).toBeNull()
})

test('treats a zero dimension as unmeasured', () => {
  expect(imageDimensions(png(0, 0))).toBeNull()
  expect(imageDimensions(png(100, 0))).toBeNull()
})
