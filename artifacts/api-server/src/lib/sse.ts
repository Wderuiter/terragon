import type { Request, Response } from "express";

type Client = { id: number; res: Response };

let clients: Client[] = [];
let nextId = 1;

export function addClient(req: Request, res: Response) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(":\n\n");

  const id = nextId++;
  clients.push({ id, res });

  req.on("close", () => {
    clients = clients.filter((c) => c.id !== id);
  });
}

export function broadcast(channel: string) {
  const data = JSON.stringify({ channel, ts: Date.now() });
  for (const client of clients) {
    client.res.write(`data: ${data}\n\n`);
  }
}
