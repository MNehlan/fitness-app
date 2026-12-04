import type { Server } from "node:http";

type SignalSource = {
    on: (signal: NodeJS.Signals, listener: () => void) => unknown;
};

export const registerShutdownHandlers = (
    server: Pick<Server, "close">,
    closePool: () => Promise<unknown>,
    signalSource: SignalSource = process,
) => {
    let isShutdown = false;

    const shutdown = () => {
        if (isShutdown) return;
        isShutdown = true;

        server.close(() => {
            void closePool()
                .then(() => console.log("Shutdown completed"))
                .catch((error) => console.error("Error during shutdown", error));
        });
    };

    signalSource.on("SIGINT", shutdown);
    signalSource.on("SIGTERM", shutdown);
};
