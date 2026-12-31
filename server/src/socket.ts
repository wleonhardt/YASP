import { Server as SocketServer } from "socket.io";
import type { Server as HttpServer } from "http";
import { SOCKET_MAX_HTTP_BUFFER_SIZE } from "./config.js";

export function createSocketServer(httpServer: HttpServer): SocketServer {
  return new SocketServer(httpServer, {
    cors: {
      origin: process.env.NODE_ENV === "production" ? false : ["http://localhost:5173"],
      methods: ["GET", "POST"],
    },
    pingTimeout: 20000,
    pingInterval: 25000,
    // This cap applies to incoming commands. Outbound session reports can be larger.
    maxHttpBufferSize: SOCKET_MAX_HTTP_BUFFER_SIZE,
    // Keep compression off. Routine updates omit unchanged reports.
    perMessageDeflate: false,
  });
}
