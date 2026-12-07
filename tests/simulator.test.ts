import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SimLink } from "../src/serial/simulator";

const dec = new TextDecoder();

function collect() {
  const chunks: string[] = [];
  const onChunk = (b: Uint8Array) => chunks.push(dec.decode(b));
  return { chunks, onChunk };
}

describe("SimLink", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("open emits the welcome banner", async () => {
    const link = new SimLink();
    const { chunks, onChunk } = collect();
    await link.open(115200, onChunk);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain("SimBridge v1.0");
    expect(chunks[0]).toContain('Type "help" for commands');
    await link.close();
  });

  it("answers help, version and sample", async () => {
    const link = new SimLink();
    const { chunks, onChunk } = collect();
    await link.open(115200, onChunk);
    chunks.length = 0;

    await link.write(new TextEncoder().encode("help"));
    expect(chunks.join("")).toContain("SimBridge commands:");
    expect(chunks.join("")).toContain("echo <text>");

    chunks.length = 0;
    await link.write(new TextEncoder().encode("version"));
    expect(chunks.join("")).toContain("SimBridge v1.0 (virtual)");

    chunks.length = 0;
    await link.write(new TextEncoder().encode("sample"));
    const parsed = JSON.parse(chunks.join("").trim());
    expect(parsed).toHaveProperty("seq");
    expect(parsed).toHaveProperty("temp_c");
    expect(parsed).toHaveProperty("rh_pct");
    await link.close();
  });

  it("echoes unknown input and reports empty lines", async () => {
    const link = new SimLink();
    const { chunks, onChunk } = collect();
    await link.open(115200, onChunk);
    chunks.length = 0;

    await link.write(new TextEncoder().encode("hello device"));
    expect(chunks.join("")).toContain("echo: hello device");

    chunks.length = 0;
    await link.write(new TextEncoder().encode(""));
    expect(chunks.join("")).toContain("(empty line)");
    await link.close();
  });

  it("toggles the virtual DTR line on hex frames", async () => {
    const link = new SimLink();
    const { chunks, onChunk } = collect();
    await link.open(115200, onChunk);
    chunks.length = 0;

    await link.write(new Uint8Array([0x01, 0x01]));
    expect(chunks.join("")).toContain("DTR line set ON");

    chunks.length = 0;
    await link.write(new Uint8Array([0x01, 0x00]));
    expect(chunks.join("")).toContain("DTR line set OFF");
    await link.close();
  });

  it("streams telemetry once a second until closed", async () => {
    const link = new SimLink();
    const { chunks, onChunk } = collect();
    await link.open(115200, onChunk);
    chunks.length = 0;

    await vi.advanceTimersByTimeAsync(1000);
    expect(chunks).toHaveLength(1);
    const reading = JSON.parse(chunks[0]!.trim());
    expect(reading.seq).toBe(1);

    await vi.advanceTimersByTimeAsync(2000);
    expect(chunks).toHaveLength(3);

    await link.close();
    chunks.length = 0;
    await vi.advanceTimersByTimeAsync(5000);
    expect(chunks).toHaveLength(0);
  });

  it("reports signals and describes itself", async () => {
    const link = new SimLink();
    expect(link.describe()).toBe("SimBridge (virtual)");
    expect(await link.getSignals()).toEqual({ cts: true, dsr: true, dcd: true });
  });
});
