import type { messagingApi } from "@line/bot-sdk";
import type { LineApi } from "@/channels/line/api";
import { actionText, type MenuAction } from "@/chat/actions";

/** Tells our menus from others of the same Official Account. */
const NAME = "receipt-line";
const SIZE = { width: 2500, height: 1686 };
const ROW = SIZE.height / 2;

interface Item {
  label: string;
  hint: string;
  does: MenuAction;
  bounds: Required<messagingApi.RichMenuBounds>;
}

/** Two large areas for what people need most, three below. The picture is drawn from this list. */
export const MENU: Item[] = [
  { label: "วิธีส่งบิล", hint: "ถ่ายรูป ส่ง จบ", does: "how", bounds: { x: 0, y: 0, width: 1250, height: ROW } },
  { label: "สรุปเดือนนี้", hint: "รายรับ รายจ่าย", does: "month", bounds: { x: 1250, y: 0, width: 1250, height: ROW } },
  { label: "เปิดเว็บ", hint: "ดูทุกรายการ", does: "web", bounds: { x: 0, y: ROW, width: 833, height: ROW } },
  { label: "โควตาคงเหลือ", hint: "อ่านได้อีกกี่ใบ", does: "quota", bounds: { x: 833, y: ROW, width: 834, height: ROW } },
  { label: "ช่วยเหลือ", hint: "แก้ ลบ พิมพ์จด", does: "help", bounds: { x: 1667, y: ROW, width: 833, height: ROW } },
];
export const MENU_SIZE = SIZE;

/** `webAddress` opens our site in LINE, logged in. */
export function menuRequest(webAddress: string) {
  return {
    size: SIZE,
    selected: true,
    name: NAME,
    chatBarText: "เมนู",
    areas: MENU.map(({ label, does, bounds }) => ({
      bounds,
      action:
        does === "web"
          ? { type: "uri" as const, label, uri: webAddress }
          : { type: "postback" as const, label, data: actionText({ do: does }), displayText: label },
    })),
  };
}

/** Shows this menu to everybody and then removes our earlier ones. A menu's picture cannot be replaced. */
export async function installMenu(api: LineApi, picture: Uint8Array, webAddress: string): Promise<void> {
  const { richMenuId } = (await api.call("POST", "/v2/bot/richmenu", menuRequest(webAddress))) as {
    richMenuId: string;
  };
  const uploaded = await api.data(`/v2/bot/richmenu/${richMenuId}/content`, {
    method: "POST",
    body: new Uint8Array(picture),
    headers: { "content-type": "image/jpeg" },
  });
  if (!uploaded.ok) {
    await api.call("DELETE", `/v2/bot/richmenu/${richMenuId}`);
    throw new Error(`LINE did not take the picture of the menu: status ${uploaded.status}`);
  }
  await api.call("POST", `/v2/bot/user/all/richmenu/${richMenuId}`);

  const { richmenus } = (await api.call("GET", "/v2/bot/richmenu/list")) as {
    richmenus: { richMenuId: string; name: string }[];
  };
  for (const old of richmenus) {
    if (old.name === NAME && old.richMenuId !== richMenuId) {
      await api.call("DELETE", `/v2/bot/richmenu/${old.richMenuId}`);
    }
  }
}
