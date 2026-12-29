// Unpacks the forest beside the page, so that nothing stands still meanwhile.
/** pack.py stores differences between neighbours, sorted by byte, which makes the file much smaller. This puts everything back in place. */
function unpack(buffer, packed) {
  const bytes = new Uint8Array(buffer);
  for (const [offset, rows, cols, size, zigzag] of packed) {
    const from = bytes.slice(offset, offset + rows * cols * size), wide = cols * size;
    for (let c = 0; c < wide; c++) for (let r = 0, i = c * rows, o = offset + c; r < rows; r++, i++, o += wide) bytes[o] = from[i];
    const all = new (size === 1 ? Uint8Array : size === 2 ? Uint16Array : Uint32Array)(buffer, offset, rows * cols);
    if (zigzag) for (let i = 0; i < all.length; i++) all[i] = (all[i] >>> 1) ^ -(all[i] & 1);
    else for (let i = cols; i < all.length; i++) all[i] += all[i - cols];
  }
  return buffer;
}

onmessage = async ({ data: { blob, packed } }) => {
  const buffer = unpack(await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), packed);
  postMessage(buffer, [buffer]);
};
