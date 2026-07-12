import type { Api } from "grammy";

export async function downloadPhotoAsDataUrl(
  api: Api,
  fileId: string
): Promise<string> {
  const file = await api.getFile(fileId);
  if (!file.file_path) throw new Error("Telegram did not return a file path.");

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set.");

  const url = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download photo (${res.status}).`);

  const buffer = Buffer.from(await res.arrayBuffer());
  const ext = file.file_path.split(".").pop()?.toLowerCase();
  const mime =
    ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return `data:${mime};base64,${buffer.toString("base64")}`;
}
