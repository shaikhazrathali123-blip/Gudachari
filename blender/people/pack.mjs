// Makes a person's GLB smaller without changing how it looks: directions, bone weights and picture places need fewer bits.
import { readFileSync, writeFileSync } from 'node:fs';

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function pack(file) {
  const glb = readFileSync(file);
  const size = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + size).toString());
  const bin = glb.subarray(28 + size);
  const chunks = [];
  const views = [];
  let at = 0;
  const add = (bytes, extra = {}) => {
    const pad = (4 - (at % 4)) % 4;
    chunks.push(Buffer.alloc(pad), bytes);
    at += pad;
    views.push({ buffer: 0, byteOffset: at, byteLength: bytes.length, ...extra });
    at += bytes.length;
    return views.length - 1;
  };
  const bytesOf = (array) => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  const read = (accessor) => {
    const view = json.bufferViews[accessor.bufferView];
    const n = accessor.count * PARTS[accessor.type];
    const Type = TYPES[accessor.componentType];
    const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return new Type(new Uint8Array(bin.subarray(start, start + n * Type.BYTES_PER_ELEMENT)).buffer, 0, n);
  };

  const primitives = json.meshes.flatMap((m) => m.primitives);
  // A part and its light version must be stored in the same way, because the game joins them.
  const wide = new Set();
  for (const p of primitives) if (read(json.accessors[p.attributes.TEXCOORD_0]).some((v) => v < 0 || v > 1)) wide.add(p.material);
  const done = new Set();
  for (const p of primitives) {
    for (const [name, index] of Object.entries(p.attributes)) {
      const a = json.accessors[index];
      if (done.has(index)) continue;
      done.add(index);
      const old = read(a);
      if (name === 'NORMAL') {
        const small = new Int8Array(a.count * 4);
        for (let i = 0; i < a.count; i++) for (let k = 0; k < 3; k++) small[i * 4 + k] = Math.round(old[i * 3 + k] * 127);
        Object.assign(a, { componentType: 5120, normalized: true, bufferView: add(bytesOf(small), { byteStride: 4, target: 34962 }) });
      } else if (name === 'TEXCOORD_0' && !wide.has(p.material)) {
        Object.assign(a, { componentType: 5123, normalized: true, bufferView: add(bytesOf(Uint16Array.from(old, (v) => Math.round(v * 65535))), { target: 34962 }) });
      } else if (name === 'WEIGHTS_0' && a.componentType === 5126) {
        const small = new Uint8Array(old.length);
        for (let i = 0; i < a.count; i++) {
          let left = 255;
          let most = 0;
          for (let k = 0; k < 4; k++) {
            small[i * 4 + k] = Math.round(old[i * 4 + k] * 255);
            left -= small[i * 4 + k];
            if (small[i * 4 + k] > small[i * 4 + most]) most = k;
          }
          small[i * 4 + most] += left;
        }
        Object.assign(a, { componentType: 5121, normalized: true, bufferView: add(bytesOf(small), { target: 34962 }) });
      } else a.bufferView = add(bytesOf(old), { target: 34962 });
      delete a.byteOffset;
      if (name !== 'POSITION') {
        delete a.min;
        delete a.max;
      }
    }
  }
  json.accessors.forEach((a, i) => {
    if (done.has(i)) return;
    a.bufferView = add(bytesOf(read(a)));
    delete a.byteOffset;
  });
  for (const image of json.images ?? []) {
    const v = json.bufferViews[image.bufferView];
    image.bufferView = add(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
  }
  json.bufferViews = views;
  json.buffers = [{ byteLength: at + ((4 - (at % 4)) % 4) }];
  for (const list of ['extensionsUsed', 'extensionsRequired']) json[list] = [...new Set([...(json[list] ?? []), 'KHR_mesh_quantization'])];

  const head = Buffer.from(JSON.stringify(json));
  const text = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)]);
  const data = Buffer.concat([...chunks, Buffer.alloc((4 - (at % 4)) % 4)]);
  const top = Buffer.alloc(20);
  top.write('glTF', 0);
  top.writeUInt32LE(2, 4);
  top.writeUInt32LE(28 + text.length + data.length, 8);
  top.writeUInt32LE(text.length, 12);
  top.write('JSON', 16);
  const middle = Buffer.alloc(8);
  middle.writeUInt32LE(data.length, 0);
  middle.write('BIN\0', 4);
  writeFileSync(file, Buffer.concat([top, text, middle, data]));
  return 28 + text.length + data.length;
}
