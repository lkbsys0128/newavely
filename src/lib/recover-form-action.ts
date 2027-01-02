import type { ActionState } from "@/app/actions";

/** Never auto-retry an ambiguous write: the server may have committed it already. */
export async function recoverFormAction(save: () => Promise<ActionState>, online: boolean, en: boolean): Promise<ActionState> {
  if (!online) return { ok: false, message: en
    ? "You're offline. Reconnect and submit again."
    : "인터넷 연결이 끊겼습니다. 연결 후 다시 저장해 주세요." };
  try {
    return await save();
  } catch {
    return { ok: false, message: en
      ? "The save result could not be confirmed. Check the saved record before retrying."
      : "저장 결과를 확인하지 못했습니다. 다시 시도하기 전에 저장된 내용을 확인해 주세요." };
  }
}
