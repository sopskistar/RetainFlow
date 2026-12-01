import { Buffer } from "node:buffer";
export async function boundedBytes(
  request,
  limit,
  error = () =>
    Object.assign(new Error("The request is too large."), { status: 413 }),
) {
  if (Number(request.headers.get("content-length") || 0) > limit) throw error();
  const reader = request.body?.getReader(),
    chunks = [];
  let size = 0;
  if (reader)
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          throw error();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  return Buffer.concat(chunks);
}
