import type { Begun, Finished, UploadProblem } from "@/app/api/uploads/answers";

/** Enough to tell a picture or PDF from anything else. */
const HEAD_BYTES = 64;
const NO_CONNECTION: UploadProblem = { problem: "ส่งไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง", again: true };

export type Step = { step: "sending"; percent: number } | { step: "reading" };

/** Sends a file and waits for its entry. Repeating it with the same ID never gives a second one. */
export async function sendFile(id: string, file: File, onStep: (step: Step) => void): Promise<Finished> {
  try {
    onStep({ step: "sending", percent: 0 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const begun = await post<Begun>("/api/uploads", {
      id,
      head: btoa(String.fromCharCode(...bytes.subarray(0, HEAD_BYTES))),
      size: bytes.byteLength,
      sha256: await sha256Of(bytes),
    });
    if ("problem" in begun) return begun;
    await put(begun.uploadTo, bytes, begun.mediaType, (percent) => onStep({ step: "sending", percent }));
    onStep({ step: "reading" });
    return await post<Finished>(`/api/uploads/${id}`, {});
  } catch {
    return NO_CONNECTION;
  }
}

async function post<T>(address: string, body: unknown): Promise<T> {
  const response = await fetch(address, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return response.json();
}

async function sha256Of(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** With XMLHttpRequest, because fetch cannot tell how much has been sent. */
function put(address: string, bytes: Uint8Array<ArrayBuffer>, mediaType: string, onPercent: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", address);
    request.setRequestHeader("content-type", mediaType);
    request.upload.onprogress = ({ loaded, total }) => onPercent(Math.round((loaded / total) * 100));
    request.onload = () => (request.status < 300 ? resolve() : reject(new Error(`status ${request.status}`)));
    request.onerror = () => reject(new Error("no connection"));
    request.send(bytes);
  });
}
