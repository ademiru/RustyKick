import { createStore } from "../lib/store";

export type ToolTab = "log" | "people" | "stats" | "mod";

/** The tools view inside the chat panel; `tab: null` shows the messages. */
export const chatTools = createStore({
  tab: null as ToolTab | null,
  query: "",
  user: null as string | null,
});
