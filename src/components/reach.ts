import { unstable_rethrow } from "next/navigation";

const NO_ANSWER = "ส่งไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง ถ้ายังไม่ได้ให้เปิดหน้านี้ใหม่";

/**
 * Waits for an action of the server. When no answer comes, such as without a
 * connection, the form goes on with `last` and what was typed: without this the
 * whole page would make way for the one that says that something broke.
 */
export async function reach<State extends object>(answer: Promise<State>, last: State): Promise<State & { problem?: string }> {
  try {
    return await answer;
  } catch (error) {
    // Going to another page is an error to Next, too.
    unstable_rethrow(error);
    return { ...last, problem: NO_ANSWER };
  }
}
