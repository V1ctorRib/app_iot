import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { servidor } from "./servidor";

// O tempo real não abre nos testes: um WebSocket que nunca conecta.
class WebSocketParado {
  readyState = 0;
  onopen = null;
  onmessage = null;
  onclose = null;
  send() {}
  close() {}
}
globalThis.WebSocket = WebSocketParado as unknown as typeof WebSocket;

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  servidor.resetHandlers();
  localStorage.clear();
});
afterAll(() => servidor.close());
