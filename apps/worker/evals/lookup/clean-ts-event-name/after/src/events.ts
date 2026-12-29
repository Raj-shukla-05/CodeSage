type Handler = (data: { orderId: string }) => Promise<void>;
const handlers = new Map<string, Handler[]>();

export const events = {
  on(name: string, handler: Handler) {
    handlers.set(name, [...(handlers.get(name) ?? []), handler]);
  },
  async publish(name: string, data: { orderId: string }) {
    for (const handler of handlers.get(name) ?? []) await handler(data);
  },
};
