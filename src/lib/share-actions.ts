type ShareDevice = Pick<Navigator, "share" | "canShare">;
export function nativeShareAvailable(device: Partial<ShareDevice>, data: ShareData): boolean {
  if (typeof device.share !== "function") return false;
  try { return typeof device.canShare !== "function" || device.canShare(data); }
  catch { return false; }
}
export async function shareWithDevice(device: Partial<ShareDevice>, data: ShareData): Promise<"shared" | "cancelled" | "unavailable" | "failed"> {
  if (!nativeShareAvailable(device, data)) return "unavailable";
  try {
    // Keep the native share invocation synchronous with the click (transient activation).
    await device.share!(data);
    return "shared";
  } catch (error) {
    return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError" ? "cancelled" : "failed";
  }
}
