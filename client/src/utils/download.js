import api from "../api/axios";

// downloads a file from an authenticated API route with readable error parsing
export async function downloadFile(url, params, filename) {
  try {
    const res = await api.get(url, { params, responseType: "blob" });
    const href = URL.createObjectURL(res.data);
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
  } catch (err) {
    if (err?.response?.data instanceof Blob && err.response.data.type.includes("json")) {
      const text = await err.response.data.text();
      try {
        const parsed = JSON.parse(text);
        throw new Error(parsed.message || "Download failed");
      } catch {
        throw new Error("Download failed");
      }
    }
    throw err;
  }
}
