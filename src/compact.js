// Lossless decoder for compact.py. This module has no DOM or Three.js imports.
// Call readCompact(bytes) in a worker, then postMessage(data, transferList(data)).
// On the main thread use geometryFromCompact(data, { BufferGeometry, BufferAttribute }).
const CGV2 = 0x32564743
const HEADER = 44
const LIMIT = 256 * 1024 * 1024

function invalid() {
  throw new Error('Invalid CGV2 courtyard mesh')
}

function asBytes(source) {
  if (source instanceof Uint8Array) return source
  if (ArrayBuffer.isView(source)) return new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
  return new Uint8Array(source)
}

async function inflate(bytes) {
  // Content-Encoding: gzip on some hosts already expanded the response.
  if (bytes[0] !== 31 || bytes[1] !== 139) return bytes
  if (bytes.length < 18) invalid()
  const size = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 4, 4).getUint32(0, true)
  if (size < HEADER || size > LIMIT) invalid()
  const output = new Uint8Array(size)
  const input = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    }
  })
  const reader = input.pipeThrough(new DecompressionStream('gzip')).getReader()
  let written = 0
  for (;;) {
    const {done, value} = await reader.read()
    if (done) break
    if (written + value.length > size) {
      await reader.cancel()
      invalid()
    }
    output.set(value, written)
    written += value.length
  }
  if (written !== size) invalid()
  return output
}

export function decodeCompact(source) {
  const bytes = asBytes(source)
  if (bytes.length < HEADER) invalid()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // The two fixed lenses can share a smaller geometry stream. Store their
  // coverage and the mirror pass beside the corresponding triangle order.
  if (view.getUint32(0, true) === 0x33464743) {
    const n = view.getUint32(16, true), stride = Math.ceil(n / 8)
    const offset = 20 + 3*stride
    if (!n || offset + HEADER > bytes.length || view.getUint32(offset, true) !== CGV2) invalid()
    const data = decodeCompact(bytes.subarray(offset))
    if (data.indices.length !== 3*n) invalid()
    data.fixed = [0,1,2].map(i => {
      const size = view.getUint32(4 + 4*i, true)
      if (!size || size > n) invalid()
      // Copy only the mask. Don't pin the inflated mesh via a subarray.
      const first = 20 + i*stride
      return {size, bits:new Uint8Array(bytes.subarray(first, first + stride))}
    })
    return data
  }
  if (view.getUint32(0, true) !== CGV2) invalid()
  const n = view.getUint32(4, true), l = view.getUint32(8, true)
  const parts = view.getUint32(12, true), scale = view.getUint32(16, true)
  const pLow = view.getUint32(20, true), pExt = view.getUint32(24, true)
  const iLow = view.getUint32(28, true), iExt = view.getUint32(32, true)
  const runs = view.getUint32(36, true), threshold = view.getUint32(40, true)
  const ip = HEADER + 3*n + pLow + pExt
  const np = ip + l + iLow + iExt
  const rp = np + 3*n
  if (!n || !l || l%3 || !scale || threshold > 254 || !runs ||
      19*n + 4*l > LIMIT || rp + 8*runs !== bytes.length) invalid()

  // Unlike subarrays of the source, only these final buffers live beyond
  // decoding. All five have distinct transferable backing stores.
  const positions = new Float32Array(3*n)
  const indices = new Uint32Array(l)
  const normals = new Int8Array(3*n)
  const kind = new Uint8Array(n)
  const surface = new Uint8Array(3*n)

  let ptr = HEADER, low = HEADER + 3*n, extra = low + pLow
  // Full-width deltas are uncommon. Extended values use standard LEB128.
  function extended() {
    let value = 255, digit, shift = 0
    do {
      digit = bytes[extra++]
      value += (digit & 127) << shift
      shift += 7
    } while (digit > 127 && shift < 28)
    if (digit > 127 || value > 0xffffff + threshold) invalid()
    return value
  }
  for (let axis = 0; axis < 3; ++axis) {
    let sum = 0
    for (let out = axis; out < 3*n; out += 3) {
      let z = bytes[ptr++]
      if (z >= threshold) {
        if (z === 255) z = extended()
        z = threshold + ((z - threshold) << 8) + bytes[low++]
      }
      sum = (sum + ((z >>> 1) ^ -(z & 1))) | 0
      positions[out] = sum / scale
    }
  }
  if (low !== ip - pExt || extra !== ip) invalid()
  ptr = ip
  low = ip + l
  extra = low + iLow
  // A and B are independent running sums. C is relative to B.
  // A distinct loop avoids a conditional predictor for each index.
  for (let corner = 0; corner < 2; ++corner) {
    let sum = 0
    for (let out = corner; out < l; out += 3) {
      let z = bytes[ptr++]
      if (z >= threshold) {
        if (z === 255) z = extended()
        z = threshold + ((z - threshold) << 8) + bytes[low++]
      }
      sum = (sum + ((z >>> 1) ^ -(z & 1))) | 0
      if ((sum >>> 0) >= n) invalid()
      indices[out] = sum
    }
  }
  for (let out = 2; out < l; out += 3) {
    let z = bytes[ptr++]
    if (z >= threshold) {
      if (z === 255) z = extended()
      z = threshold + ((z - threshold) << 8) + bytes[low++]
    }
    const index = (indices[out-1] + ((z >>> 1) ^ -(z & 1))) | 0
    if ((index >>> 0) >= n) invalid()
    indices[out] = index
  }
  if (low !== np - iExt || extra !== np) invalid()
  ptr = np
  for (let axis = 0; axis < 3; ++axis) {
    let sum = 0
    for (let out = axis; out < 3*n; out += 3) {
      sum += bytes[ptr++]
      normals[out] = sum
    }
  }
  let start = 0
  for (ptr = rp; ptr < bytes.length; ptr += 8) {
    const end = view.getUint32(ptr, true)
    if (end <= start || end > n) invalid()
    kind.fill(bytes[ptr+4], start, end)
    const r = bytes[ptr+5], g = bytes[ptr+6], b = bytes[ptr+7]
    for (let j = 3*start; j < 3*end; j += 3) {
      surface[j] = r
      surface[j+1] = g
      surface[j+2] = b
    }
    start = end
  }
  if (start !== n) invalid()
  return {positions, indices, normals, kind, surface, parts, scale}
}

export async function readCompact(source, beforeDecode) {
  const bytes = await inflate(asBytes(source))
  if (beforeDecode) await beforeDecode()
  return decodeCompact(bytes)
}

export function transferList(data) {
  return [data.positions.buffer, data.indices.buffer, data.normals.buffer, data.kind.buffer, data.surface.buffer]
}

export function geometryFromCompact(data, {BufferGeometry, BufferAttribute}) {
  const geom = new BufferGeometry()
  geom.setIndex(new BufferAttribute(data.indices, 1))
  geom.setAttribute('position', new BufferAttribute(data.positions, 3))
  geom.setAttribute('normal', new BufferAttribute(data.normals, 3, true))
  geom.setAttribute('kind', new BufferAttribute(data.kind, 1))
  geom.setAttribute('surface', new BufferAttribute(data.surface, 3, true))
  geom.userData.parts = data.parts
  if (data.fixed) geom.userData.fixed = data.fixed
  return geom
}

export async function readGeometry(bytes, three, beforeDecode) {
  return geometryFromCompact(await readCompact(bytes, beforeDecode), three)
}
