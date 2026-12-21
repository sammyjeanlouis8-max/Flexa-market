import { spawn } from "node:child_process";
import { validateAiImageUpload } from "./aiImageSecurity";

// Decode a single frame from stdin, drop metadata and emit a bounded JPEG.
// Never pass user paths or URLs to the decoder or forward its diagnostics.
export async function normalizeEvidence(
  file: Pick<Express.Multer.File, "buffer" | "mimetype">,
) {
  const image = validateAiImageUpload({
    buffer: file.buffer,
    declaredMime: file.mimetype,
  });
  if (
    !image.ok ||
    !image.width ||
    !image.height ||
    image.width * image.height > 24000000 ||
    !["image/jpeg", "image/png"].includes(image.mimeType)
  )
    throw Error("Invalid image");
  return new Promise<Buffer>((resolve, reject) => {
    const child = spawn(
      process.env.FFMPEG_PATH ?? "ffmpeg",
      [
        "-hide_banner",
        "-v",
        "error",
        "-xerror",
        "-max_alloc",
        "100000000",
        "-protocol_whitelist",
        "pipe",
        "-threads",
        "1",
        "-f",
        image.mimeType === "image/png" ? "png_pipe" : "jpeg_pipe",
        "-i",
        "pipe:0",
        "-map_metadata",
        "-1",
        "-frames:v",
        "1",
        "-threads",
        "1",
        "-c:v",
        "mjpeg",
        "-q:v",
        "2",
        "-f",
        "image2pipe",
        "pipe:1",
      ],
      {
        stdio: ["pipe", "pipe", "ignore"],
        timeout: 10000,
        killSignal: "SIGKILL",
      },
    );
    const chunks: Buffer[] = [];
    let size = 0;
    const fail = () => reject(new Error("Image decoding failed"));
    child.on("error", fail);
    child.stdin.on("error", fail);
    child.stdout.on("error", fail);
    child.stdout.on("data", (buf: Buffer) => {
      size += buf.length;
      if (size > 8388608) child.kill("SIGKILL");
      else chunks.push(buf);
    });
    child.on("close", (code) => {
      if (code !== 0 || !size || size > 8388608) {
        fail();
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    child.stdin.end(image.buffer);
  });
}
