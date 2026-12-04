import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { registerShutdownHandlers } from "../src/utils/shutdown.js";

describe("registerShutdownHandlers", () => {
    it("registers both signals and closes the HTTP server and pool only once", async () => {
        const signals = new EventEmitter();
        const closePool = vi.fn().mockResolvedValue(undefined);
        let finishServerClose!: () => void;
        const server = {
            close: vi.fn((callback: () => void) => {
                finishServerClose = callback;
                return server;
            }),
        };
        vi.spyOn(console, "log").mockImplementation(() => undefined);

        registerShutdownHandlers(server, closePool, signals);
        signals.emit("SIGINT");
        signals.emit("SIGTERM");

        expect(server.close).toHaveBeenCalledTimes(1);
        expect(closePool).not.toHaveBeenCalled();

        finishServerClose();
        await vi.waitFor(() => expect(closePool).toHaveBeenCalledTimes(1));
    });
});
