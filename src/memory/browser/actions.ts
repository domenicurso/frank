import { saveNames } from "./names";
import { client } from "@/client";
import { browserSession, type BrowserSession } from "./session";
import { editMemory, type MemoryEdit } from "./edit";
import { memoryDisplayName } from "./panel";

export async function applyMemoryAction(guildId: string, session: BrowserSession, values: string[]) {
  let state = { ...session };
  let profile = false;
  let notice: string | undefined;
  switch (session.action) {
    case "profile": profile = true; break;
    case "savenames": await saveNames(guildId, session, values); profile = true; notice = "Names saved for this server."; break;
    case "list": state.row = ""; break;
    case "person": case "self": case "frank":
      state = browserSession.parse({ ...state, target: session.action === "person" ? values[0] :
        session.action === "self" ? session.owner : client.user?.id, page: 0, row: "" });
      profile = true;
      break;
    case "prev": case "next": state.page = Math.max(0, state.page + (session.action === "next" ? 1 : -1)); state.row = ""; break;
    case "filter": state = browserSession.parse({ ...state, filter: values[0], page: 0, row: "" }); break;
    case "select": state = browserSession.parse({ ...state, row: values[0] }); break;
    case "saveadd": case "saveedit": case "pin": case "unpin": case "hide": case "restore": {
      const edit: MemoryEdit = session.action === "saveadd" ? { action: "add", content: values[0] ?? "" } :
        session.action === "saveedit" ? { action: "edit", id: session.row, content: values[0] ?? "" } :
        { action: session.action, id: session.row };
      state.row = await editMemory({ guildId, target: state.target, displayName: await memoryDisplayName(state.target),
        editorId: state.owner }, edit);
      notice = session.action === "hide" ? "Forgotten. This entry is excluded from memory retrieval; you can restore it here." :
        session.action === "saveadd" || session.action === "saveedit" ? "Saved and pinned. The profile has been updated." : "Memory updated.";
      break;
    }
    default: throw new RangeError("This memory control needs a form. Open /memory again.");
  }
  return { state, profile, notice };
}
