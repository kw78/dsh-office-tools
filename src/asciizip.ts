/**
 * Self-contained OOXML zip container (1.0.0).
 *
 * Two halves:
 *
 *  - `buildAsciiZip` WRITES a package whose every byte is at most 0x7F. All
 *    entries are STOREd and the planner pads each XML part with trailing
 *    newlines (legal after the root element) until every CRC-32, size, and
 *    offset field of the archive is itself ASCII-safe. That makes the whole
 *    document a pure-ASCII string, so it can travel through any UTF-8 text
 *    channel — specifically the official `ctx.fs.writeText` service — and land
 *    on disk byte-identical. No compression, no binary parts: this is the
 *    contract that keeps the plugin free of direct file-system access while
 *    still producing real .docx/.xlsx/.pptx files every Office suite opens.
 *
 *  - `readZip` READS any real-world OOXML package: STORE and DEFLATE entries
 *    (via node:zlib), bounded by the same declared-size budgets the jszip
 *    guard enforced in <=0.6.x — per-entry, total, and entry-count caps are
 *    checked against the central directory BEFORE anything is inflated.
 */

import { inflateRawSync } from 'node:zlib'

/** Hard cap for reading an existing Office file into memory. */
export const MAX_OFFICE_FILE_BYTES = 50 * 1024 * 1024

/** Declared uncompressed ceiling for one zip entry inside an Office file. */
export const MAX_ZIP_ENTRY_BYTES = 256 * 1024 * 1024

/** Declared uncompressed ceiling summed over all entries of one archive. */
export const MAX_ZIP_TOTAL_BYTES = 512 * 1024 * 1024

/** Maximum entries (files + directories) in one archive. */
export const MAX_ZIP_ENTRIES = 100_000

/** Overridable budgets so tests can trip the guard with tiny values. */
export interface ZipGuardLimits {
  maxEntryBytes?: number
  maxTotalBytes?: number
  maxEntries?: number
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crcFold(state: number, byte: number): number {
  return ((CRC_TABLE[(state ^ byte) & 0xff]!) ^ (state >>> 8)) >>> 0
}

function crc32(bytes: Uint8Array): number {
  let state = 0xffffffff
  for (let index = 0; index < bytes.length; index += 1) {
    state = crcFold(state, bytes[index]!)
  }
  return (state ^ 0xffffffff) >>> 0
}

/** Mid-scan CRC state after folding a whole content string once. */
function contentCrcState(content: string): number {
  let state = 0xffffffff
  for (let index = 0; index < content.length; index += 1) {
    state = crcFold(state, content.charCodeAt(index))
  }
  return state
}

/** ASCII-safe = every byte at most 0x7F, so UTF-8 encoding is the identity. */
export function assertAscii(value: string, label: string): void {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) > 0x7f) {
      throw new Error(`${label} contains a non-ASCII character at index ${index}; the writer requires ASCII-safe content (encode it as XML character references)`)
    }
  }
}

function asciiBytes(value: string): Uint8Array {
  assertAscii(value, 'zip content')
  const bytes = new Uint8Array(value.length)
  for (let index = 0; index < value.length; index += 1) bytes[index] = value.charCodeAt(index)
  return bytes
}

/** True when all four little-endian bytes of a field value stay at most 0x7F. */
function safeField(value: number): boolean {
  return value >= 0 && value <= 0x7f7f7f7f
    && (value & 0xff) <= 0x7f
    && ((value >>> 8) & 0xff) <= 0x7f
    && ((value >>> 16) & 0xff) <= 0x7f
    && ((value >>> 24) & 0xff) <= 0x7f
}

function u16(value: number): string {
  return String.fromCharCode(value & 0xff, (value >>> 8) & 0xff)
}

function u32(value: number): string {
  return String.fromCharCode(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff)
}

/** Fixed 2026-01-01 00:00:00 DOS timestamp; both little-endian bytes stay ASCII-safe. */
const DOS_TIME = 0
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1

const LOCAL_HEADER_BYTES = 30
const CENTRAL_HEADER_BYTES = 46
const EOCD_BYTES = 22

export interface ZipPart {
  name: string
  content: string
}

interface PlannedEntry {
  name: string
  content: string
  crc: number
  /** Contiguous local-header offset. */
  offset: number
  localExtraLength: number
  commentLength: number
  centralExtraLength: number
}

interface PlannedArchive {
  entries: PlannedEntry[]
  /** Offset the central directory starts at (band-skipped, safe by construction). */
  directoryOffset: number
}

/** Largest byte-safe 16-bit extra/comment/count field. */
const MAX_SAFE_U16 = 0x7f7f
const CRC_SUFFIX_BYTES = 8

/** Jump over an unsafe byte band instead of trying each byte in that band. */
function nextSafeField(value: number): number {
  let candidate = value
  for (let byte = 0; byte < 4; byte += 1) {
    const unit = 2 ** (8 * byte)
    if (Math.floor(candidate / unit) % 256 > 0x7f) {
      const band = unit * 256
      candidate = (Math.floor(candidate / band) + 1) * band
    }
  }
  if (!safeField(candidate)) throw new Error('ASCII-safe ZIP field exceeds its representable range')
  return candidate
}

/**
 * Eight trailing XML whitespace bytes vary the CRC without changing length.
 * The space/tab toggles span all four CRC high-bit constraints, so at least
 * one of these 256 suffixes is byte-safe for every incoming CRC state.
 */
function safeCrcSuffix(state: number): { suffix: string; crc: number } {
  for (let variant = 0; variant < 256; variant += 1) {
    let folded = state
    let suffix = ''
    for (let bit = 0; bit < CRC_SUFFIX_BYTES; bit += 1) {
      const byte = variant & (1 << bit) ? 0x09 : 0x20
      suffix += String.fromCharCode(byte)
      folded = crcFold(folded, byte)
    }
    const crc = (folded ^ 0xffffffff) >>> 0
    if (safeField(crc)) return { suffix, crc }
  }
  throw new Error('internal error: trailing XML whitespace cannot produce a byte-safe CRC')
}

/** Total byte length of one valid, ignorable extra field carrying `total` bytes. */
function extraField(total: number): string {
  if (total === 0) return ''
  return u16(0) + u16(total - 4) + '\x00'.repeat(total - 4)
}

/**
 * Smallest extra-field length that lands `end` on a field-safe offset: zero
 * when `end` is already safe, otherwise the first valid extra record
 * (4..0x7F7F bytes, with safe length fields) that reaches a safe offset.
 * Only valid records: a bare padding run would be a malformed extra field,
 * which strict OPC readers reject.
 */
function feasibleExtraLength(end: number): number | undefined {
  if (safeField(end)) return 0
  let total = nextSafeField(Math.max(4, nextSafeField(end) - end))
  while (total <= MAX_SAFE_U16) {
    if (!safeField(total - 4)) {
      total = nextSafeField(total + 4)
      continue
    }
    const next = nextSafeField(end + total)
    if (next === end + total) return total
    total = nextSafeField(total + next - (end + total))
  }
  return undefined
}

/**
 * Contiguous ASCII-safe planner.
 *
 * Entries are laid out back to back with NO gaps: each local header starts
 * exactly where the previous entry's data ends, because Microsoft Office's
 * OPC reader refuses a package whose local entries are not contiguous (the
 * old slot-alignment design wrote inert NUL gaps that Python's zipfile
 * tolerated but Word/Excel/PowerPoint rejected). Every zip field must still
 * be ASCII-safe so the archive can travel through the UTF-8 text channel:
 * Choose a safe size and offset first, using legal XML whitespace and a
 * valid local extra field. Then vary eight trailing space/tab bytes to make
 * the CRC safe without changing that layout. CRC search no longer competes
 * with size/offset search. Never insert gaps between entries.
 */
function planEntries(parts: ZipPart[]): PlannedArchive {
  const planned: PlannedEntry[] = []
  let offset = 0
  for (const part of parts) {
    assertAscii(part.name, 'zip entry name')
    assertAscii(part.content, 'zip entry content')
    const nameLength = part.name.length
    const headerSize = LOCAL_HEADER_BYTES + nameLength
    const baseLength = part.content.length
    if (!safeField(nameLength) || nameLength > MAX_SAFE_U16) {
      throw new Error(`zip entry name is too long or has a non-byte-safe length: "${part.name}"`)
    }
    let length = nextSafeField(baseLength + CRC_SUFFIX_BYTES)
    let extraLength: number | undefined
    for (;;) {
      const end = offset + headerSize + length
      if (end > MAX_OFFICE_FILE_BYTES) throw new Error('generated Office package exceeds the 50 MiB write budget')
      extraLength = feasibleExtraLength(end)
      if (extraLength !== undefined) break
      // A long unsafe offset band may not fit in a 16-bit extra field.
      // Move the payload to the next feasible band while keeping size safe.
      length = nextSafeField(length + Math.max(1, nextSafeField(end) - end - MAX_SAFE_U16))
    }
    const pad = length - baseLength - CRC_SUFFIX_BYTES
    let state = contentCrcState(part.content)
    for (let index = 0; index < pad; index += 1) state = crcFold(state, 0x0a)
    const { suffix, crc } = safeCrcSuffix(state)
    planned.push({
      name: part.name,
      content: part.content + '\n'.repeat(pad) + suffix,
      crc,
      offset,
      localExtraLength: extraLength,
      commentLength: 0,
      centralExtraLength: 0,
    })
    offset += headerSize + extraLength + length
  }
  // Steer the central-directory size with the last entry's comment (plus,
  // only when the comment byte alone cannot reach a safe value, a bounded
  // valid central extra field) so the EOCD's directory-size field and the
  // steering fields themselves stay ASCII-safe.
  const baseDirectorySize = planned.reduce((sum, entry) => sum + CENTRAL_HEADER_BYTES + entry.name.length, 0)
  let commentLength = -1
  let centralExtraLength = -1
  for (let comment = 0; comment <= MAX_SAFE_U16; comment = nextSafeField(comment + 1)) {
    const extra = feasibleExtraLength(baseDirectorySize + comment)
    if (extra !== undefined) {
      centralExtraLength = extra
      commentLength = comment
      break
    }
  }
  if (commentLength < 0 || centralExtraLength < 0) {
    throw new Error('cannot lay out an ASCII-safe central directory size')
  }
  if (planned.length > 0) {
    const last = planned[planned.length - 1]!
    last.commentLength = commentLength
    last.centralExtraLength = centralExtraLength
  }
  return { entries: planned, directoryOffset: offset }
}

/**
 * Build the whole package as one ASCII-safe string: local STORE entries in
 * order, the central directory, and the end-of-central-directory record.
 */
export function buildAsciiZip(parts: ZipPart[]): string {
  if (parts.length === 0 || parts.length > MAX_SAFE_U16) {
    throw new Error(`an ASCII-safe package holds 1..${MAX_SAFE_U16} entries, got ${parts.length}`)
  }
  const count = nextSafeField(parts.length)
  const names = new Set(parts.map(part => part.name))
  if (names.size !== parts.length) throw new Error('cannot write a zip archive with duplicate entry names')
  const expanded = [...parts]
  const paddingNames: string[] = []
  for (let index = 1; expanded.length < count; index += 1) {
    const name = `dshPadding/pad${index}.xml`
    if (names.has(name)) continue
    names.add(name)
    paddingNames.push(name)
    expanded.push({ name, content: '<padding xmlns="urn:dsh-office-tools:padding"/>' })
  }
  // Unreferenced XML parts make the actual EOCD count byte-safe. Most OOXML
  // packages already declare the .xml default. Preserve other packages by
  // adding explicit content types for only our new parts when it is absent.
  const typesIndex = expanded.findIndex(part => part.name === '[Content_Types].xml')
  if (paddingNames.length > 0 && typesIndex >= 0 && !/<Default\b[^>]*\bExtension=["']xml["']/i.test(expanded[typesIndex]!.content)) {
    const original = expanded[typesIndex]!
    const overrides = paddingNames.map(name => `<Override PartName="/${name}" ContentType="application/xml"/>`).join('')
    if (!/<\/(?:\w+:)?Types\s*>/.test(original.content)) throw new Error('cannot add padding parts to malformed content types')
    expanded[typesIndex] = { ...original, content: original.content.replace(/<\/(?:\w+:)?Types\s*>/, `${overrides}$&`) }
  }
  const plan = planEntries(expanded)
  const planned = plan.entries
  const local: string[] = []
  const central: string[] = []
  let cursor = 0
  for (const entry of planned) {
    const nameLength = entry.name.length
    const length = entry.content.length
    // Entries are contiguous: a local header starts exactly where the
    // previous entry's data ended, with no inert gap bytes. Office's OPC
    // reader walks the archive end to end and refuses packages with gaps.
    if (entry.offset !== cursor) {
      throw new Error(`internal error: zip entry "${entry.name}" is not contiguous (planned ${entry.offset}, actual ${cursor})`)
    }
    local.push(
      'PK\x03\x04', u16(20), u16(0), u16(0), u16(DOS_TIME), u16(DOS_DATE),
      u32(entry.crc), u32(length), u32(length), u16(nameLength), u16(entry.localExtraLength),
      entry.name, extraField(entry.localExtraLength), entry.content,
    )
    central.push(
      'PK\x01\x02', u16(20), u16(20), u16(0), u16(0), u16(DOS_TIME), u16(DOS_DATE),
      u32(entry.crc), u32(length), u32(length), u16(nameLength), u16(entry.centralExtraLength),
      u16(entry.commentLength), u16(0), u16(0), u32(0), u32(entry.offset),
      entry.name, extraField(entry.centralExtraLength), 'd'.repeat(entry.commentLength),
    )
    cursor = entry.offset + LOCAL_HEADER_BYTES + nameLength + entry.localExtraLength + length
  }
  const directorySize = central.reduce((sum, chunk) => sum + chunk.length, 0)
  const directoryOffset = plan.directoryOffset
  if (directoryOffset !== cursor) {
    throw new Error(`internal error: the central directory does not follow the last entry (planned ${directoryOffset}, actual ${cursor})`)
  }
  if (!safeField(directorySize) || !safeField(directoryOffset)) {
    throw new Error('internal error: the planned central directory fields are not ASCII-safe')
  }
  if (directoryOffset + directorySize + EOCD_BYTES > MAX_OFFICE_FILE_BYTES) {
    throw new Error('generated Office package exceeds the 50 MiB write budget')
  }
  const eocd = ['PK\x05\x06', u16(0), u16(0), u16(planned.length), u16(planned.length),
    u32(directorySize), u32(directoryOffset), u16(0)].join('')
  const output = [...local, central.join(''), eocd].join('')
  assertAscii(output, 'zip output')
  return output
}

export interface ZipEntryInfo {
  name: string
  nameBytes: Uint8Array
  method: number
  crc: number
  compressedSize: number
  uncompressedSize: number
  localOffset: number
}

export class ZipArchive {
  private readonly bytes: Uint8Array
  private readonly directoryOffset: number
  readonly entries: ReadonlyMap<string, ZipEntryInfo>

  constructor(bytes: Uint8Array, entries: Map<string, ZipEntryInfo>, directoryOffset: number) {
    this.bytes = bytes
    this.entries = entries
    this.directoryOffset = directoryOffset
  }

  has(name: string): boolean {
    return this.entries.has(name)
  }

  entryNames(): string[] {
    return [...this.entries.keys()]
  }

  entryCount(): number {
    return this.entries.size
  }

  /**
   * Raw (still compressed) bytes of one entry, located through its own local
   * header so central-directory offsets are never trusted for slicing.
   */
  entryBytes(name: string): Uint8Array {
    const entry = this.entries.get(name)
    if (entry === undefined) throw new Error(`zip archive has no "${name}" entry`)
    const view = this.bytes
    const base = entry.localOffset
    if (base + LOCAL_HEADER_BYTES > this.directoryOffset
      || view[base] !== 0x50 || view[base + 1] !== 0x4b || view[base + 2] !== 0x03 || view[base + 3] !== 0x04) {
      throw new Error(`zip entry "${name}" has no local header; the archive is corrupt`)
    }
    const flags = readU16(view, base + 6)
    const method = readU16(view, base + 8)
    if ((flags & 1) !== 0 || method !== entry.method) {
      throw new Error(`zip entry "${name}" has an encrypted or mismatched local header`)
    }
    const nameLength = view[base + 26]! | (view[base + 27]! << 8)
    const extraLength = view[base + 28]! | (view[base + 29]! << 8)
    const start = base + LOCAL_HEADER_BYTES + nameLength + extraLength
    const end = start + entry.compressedSize
    if (nameLength !== entry.nameBytes.length || end > this.directoryOffset) {
      throw new Error(`zip entry "${name}" has a mismatched or truncated local header`)
    }
    for (let index = 0; index < nameLength; index += 1) {
      if (view[base + LOCAL_HEADER_BYTES + index] !== entry.nameBytes[index]) {
        throw new Error(`zip entry "${name}" has a mismatched local filename`)
      }
    }
    return view.subarray(start, end)
  }

  /** Inflated (stored or decompressed) bytes of one entry, bounded by its declared size. */
  private entryData(name: string): Uint8Array {
    const entry = this.entries.get(name)
    if (entry === undefined) throw new Error(`zip archive has no "${name}" entry`)
    const raw = this.entryBytes(name)
    const data = entry.method === 0
      ? raw
      : inflateRawSync(raw, { maxOutputLength: entry.uncompressedSize + 1 })
    if (data.length !== entry.uncompressedSize) {
      throw new Error(`zip entry "${name}" produced ${data.length} bytes, not its declared ${entry.uncompressedSize} bytes; refusing it`)
    }
    if (crc32(data) !== entry.crc) {
      throw new Error(`zip entry "${name}" failed its CRC-32 integrity check`)
    }
    return data
  }

  /** Decode one entry as UTF-8 text after inflating it when needed. */
  entryText(name: string): string {
    return new TextDecoder('utf-8').decode(this.entryData(name))
  }

  /** True when an entry's INFLATED content can round-trip an ASCII-safe rewrite. */
  entryIsAsciiSafe(name: string): boolean {
    const data = this.entryData(name)
    for (let index = 0; index < data.length; index += 1) {
      if (data[index]! > 0x7f) return false
    }
    return true
  }
}

function readU16(view: Uint8Array, offset: number): number {
  return view[offset]! | (view[offset + 1]! << 8)
}

function readU32(view: Uint8Array, offset: number): number {
  return (view[offset]! | (view[offset + 1]! << 8) | (view[offset + 2]! << 16) | (view[offset + 3]! << 24)) >>> 0
}

/**
 * Parse and guard one archive: the end-of-central-directory record is found
 * by scanning backwards, every entry's DECLARED uncompressed size is checked
 * against the budgets before anything is inflated, and every local slice is
 * re-derived from the entry's own local header.
 */
export function readZip(bytes: Uint8Array, limits?: ZipGuardLimits): ZipArchive {
  const maxEntryBytes = limits?.maxEntryBytes ?? MAX_ZIP_ENTRY_BYTES
  const maxTotalBytes = limits?.maxTotalBytes ?? MAX_ZIP_TOTAL_BYTES
  const maxEntries = limits?.maxEntries ?? MAX_ZIP_ENTRIES

  if (bytes.length < EOCD_BYTES + 4) {
    throw new Error('not a readable zip archive (Office files must be valid .docx/.xlsx/.pptx zips): too short')
  }
  let eocd = -1
  let malformedEocd = false
  const scanStart = Math.max(0, bytes.length - EOCD_BYTES - 0xffff)
  for (let index = bytes.length - EOCD_BYTES; index >= scanStart; index -= 1) {
    if (bytes[index] === 0x50 && bytes[index + 1] === 0x4b && bytes[index + 2] === 0x05 && bytes[index + 3] === 0x06
      && index + EOCD_BYTES + readU16(bytes, index + 20) === bytes.length) {
      if (readU16(bytes, index + 4) === 0 && readU16(bytes, index + 6) === 0
        && readU16(bytes, index + 8) === readU16(bytes, index + 10)
        && readU32(bytes, index + 12) + readU32(bytes, index + 16) === index) {
        eocd = index
        break
      }
      malformedEocd = true
    }
  }
  if (eocd === -1) {
    if (malformedEocd) throw new Error('not a readable zip archive: unsupported multi-disk or inconsistent central directory')
    throw new Error('not a readable zip archive (Office files must be valid .docx/.xlsx/.pptx zips): no end-of-central-directory record')
  }
  const entryTotal = readU16(bytes, eocd + 10)
  const directorySize = readU32(bytes, eocd + 12)
  const directoryOffset = readU32(bytes, eocd + 16)
  if (entryTotal > maxEntries) {
    throw new Error(`zip archive holds ${entryTotal} entries; office tools refuse archives with more than ${maxEntries}`)
  }
  const entries = new Map<string, ZipEntryInfo>()
  let cursor = directoryOffset
  const directoryEnd = eocd
  for (let count = 0; count < entryTotal; count += 1) {
    if (cursor + CENTRAL_HEADER_BYTES > directoryEnd
      || bytes[cursor] !== 0x50 || bytes[cursor + 1] !== 0x4b || bytes[cursor + 2] !== 0x01 || bytes[cursor + 3] !== 0x02) {
      throw new Error('not a readable zip archive (Office files must be valid .docx/.xlsx/.pptx zips): broken central directory entry')
    }
    const flags = readU16(bytes, cursor + 8)
    const method = readU16(bytes, cursor + 10)
    const crc = readU32(bytes, cursor + 16)
    const compressedSize = readU32(bytes, cursor + 20)
    const uncompressedSize = readU32(bytes, cursor + 24)
    const nameLength = readU16(bytes, cursor + 28)
    const extraLength = readU16(bytes, cursor + 30)
    const commentLength = readU16(bytes, cursor + 32)
    const localOffset = readU32(bytes, cursor + 42)
    const nameStart = cursor + CENTRAL_HEADER_BYTES
    const nameEnd = nameStart + nameLength
    if (nameEnd + extraLength + commentLength > directoryEnd) {
      throw new Error('not a readable zip archive (Office files must be valid .docx/.xlsx/.pptx zips): truncated central directory entry')
    }
    const name = new TextDecoder('utf-8').decode(bytes.subarray(nameStart, nameEnd))
    cursor = nameEnd + extraLength + commentLength
    if (name.endsWith('/') || name === '') continue
    if (method !== 0 && method !== 8) {
      throw new Error(`zip entry "${name}" uses unsupported compression method ${method}; office tools accept stored and deflated entries only`)
    }
    if ((flags & 1) !== 0) {
      throw new Error(`zip entry "${name}" is encrypted; office tools cannot read encrypted entries`)
    }
    if (uncompressedSize > maxEntryBytes) {
      throw new Error(`zip entry "${name}" declares ${uncompressedSize} uncompressed bytes; office tools refuse entries above ${maxEntryBytes} bytes`)
    }
    const previous = entries.get(name)
    if (previous !== undefined) {
      throw new Error(`zip archive declares the entry "${name}" twice; refusing it`)
    }
    entries.set(name, { name, nameBytes: bytes.subarray(nameStart, nameEnd), method, crc, compressedSize, uncompressedSize, localOffset })
  }
  if (cursor !== directoryEnd) {
    throw new Error('not a readable zip archive: central directory size does not match its entries')
  }

  let totalBytes = 0
  for (const entry of entries.values()) {
    totalBytes += entry.uncompressedSize
    if (totalBytes > maxTotalBytes) {
      throw new Error(`zip archive declares more than ${maxTotalBytes} uncompressed bytes in total (at least ${totalBytes} after "${entry.name}"); refusing to inflate it`)
    }
  }
  return new ZipArchive(bytes, entries, directoryOffset)
}

/**
 * OOXML parts are plain element trees; a DOCTYPE/ENTITY declaration is never
 * legitimate in one. Our extractors never resolve entities, but we refuse to
 * look at such a part at all so entity-expansion payloads die at the door.
 */
export function assertNoXmlDtd(xml: string, label: string): void {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
    throw new Error(`${label} contains a DOCTYPE/ENTITY declaration; office tools refuse such XML parts`)
  }
}

/**
 * Read one zip part as text and refuse DTD/entity-bearing XML before any
 * caller parses it. Returns null when the archive has no such part.
 */
export function readZipXmlPart(zip: ZipArchive, name: string): string | null {
  if (!zip.has(name)) return null
  const xml = zip.entryText(name)
  assertNoXmlDtd(xml, name)
  return xml
}

/**
 * Materialize every file entry as text for an ASCII-safe re-emit. Any entry
 * with binary (non-ASCII) bytes throws: the re-publish path goes through the
 * official UTF-8 text channel and cannot round-trip binary parts.
 */
export function asciiPartsOf(zip: ZipArchive): ZipPart[] {
  const parts: ZipPart[] = []
  for (const name of zip.entryNames()) {
    const content = zip.entryText(name)
    // TextDecoder replaces malformed UTF-8 with U+FFFD, which also fails the
    // ASCII guard. Valid ASCII bytes round-trip through this decode exactly.
    try {
      assertAscii(content, `zip entry "${name}"`)
    } catch {
      throw new Error(`zip entry "${name}" contains binary (non-ASCII) bytes; this rewrite path publishes through the official UTF-8 text channel and cannot round-trip binary parts`)
    }
    parts.push({ name, content })
  }
  return parts
}
