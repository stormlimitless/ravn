export type Dimensions = { width: number; height: number }

// Header parsing rather than an image library: the four formats below cover everything
// uploadable here, and a native dependency (sharp) is not worth pulling in to read 8 bytes.

function png(b: Buffer): Dimensions | null {
  if (b.length < 24) return null
  if (b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) return null
  if (b.toString('ascii', 12, 16) !== 'IHDR') return null
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
}

function gif(b: Buffer): Dimensions | null {
  if (b.length < 10 || b.toString('ascii', 0, 4) !== 'GIF8') return null
  return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) }
}

function jpeg(b: Buffer): Dimensions | null {
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null
  let i = 2
  while (i < b.length) {
    if (b[i] !== 0xff) {
      i++ // Resync: stray bytes are legal between segments.
      continue
    }
    // A marker may be preceded by any run of 0xff fill bytes, so consume the whole run.
    while (i < b.length && b[i] === 0xff) i++
    if (i >= b.length) break
    const marker = b[i++]
    // Standalone markers (TEM, RSTn, SOI, EOI) carry no length field.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) continue
    if (i + 1 >= b.length) break
    const length = b.readUInt16BE(i)
    if (length < 2) return null
    // SOF0-3, 5-7, 9-11, 13-15 carry the frame size; C4/C8/CC are tables, not frames.
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (isSof) {
      if (i + 7 > b.length) return null
      return { height: b.readUInt16BE(i + 3), width: b.readUInt16BE(i + 5) }
    }
    i += length
  }
  return null
}

function webp(b: Buffer): Dimensions | null {
  if (b.length < 30 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null
  const chunk = b.toString('ascii', 12, 16)
  if (chunk === 'VP8X') return { width: (b.readUIntLE(24, 3) & 0xffffff) + 1, height: (b.readUIntLE(27, 3) & 0xffffff) + 1 }
  if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  return null
}

/** Null when the bytes are not a measurable image — callers store null rather than guessing. */
export function imageDimensions(bytes: Buffer): Dimensions | null {
  const found = png(bytes) ?? gif(bytes) ?? jpeg(bytes) ?? webp(bytes)
  if (!found) return null
  return found.width > 0 && found.height > 0 ? found : null
}
