import { createApp } from "./app.js";
import { PulseStore } from "./store.js";

const PORT = Number(process.env.PORT ?? 4000);
const store = new PulseStore();
const app = createApp(store);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Pulse backend listening on http://0.0.0.0:${PORT}`);
  console.log(`Seeded caller: +910000000001 (₹0) | Seeded listener: Asha`);
});