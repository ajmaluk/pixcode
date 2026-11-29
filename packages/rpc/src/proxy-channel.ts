/**
 * Layer 5: ProxyChannel — Automatic Service Proxy
 *
 * Key abstraction that keeps VS Code IPC boilerplate-free.
 *
 * Without ProxyChannel, you would have to hand-write IServerChannel for every service:
 *   class FileServiceChannel implements IServerChannel {
 *     call(ctx, command, arg) {
 *       switch (command) {
 *         case 'readFile': return this.service.readFile(arg[0]);
 *         case 'writeFile': return this.service.writeFile(arg[0], arg[1]);
 *         // ... manual mapping for every method
 *       }
 *     }
 *   }
 *
 * With ProxyChannel, one line does it all:
 *   const channel = ProxyChannel.fromService(fileService);
 *   // Automatically maps all methods to call and all on* events to listen
 *
 * And one line on the client side:
 *   const fileService = ProxyChannel.toService<IFileService>(channel);
 *   await fileService.readFile(uri);  // Just like calling a local method!
 *
 * How it works:
 * - fromService: iterates service properties, methods -> call, on* events -> listen
 * - toService: uses an ES6 Proxy to intercept property access and dispatch to call/listen
 */

import { Event, Emitter, IDisposable, DisposableStore } from "./foundation.js";
import { IChannel, IServerChannel } from "./channels.js";

// ============================================================================
// ProxyChannel
// ============================================================================

export namespace ProxyChannel {
  /**
   * Server-side: automatically wrap a service object as an IServerChannel.
   *
   * Conventions:
   * - Properties starting with `on` + uppercase letter are treated as events (e.g. onDidChange)
   * - Properties starting with `onDynamic` + uppercase letter are dynamic events (methods returning an Event)
   * - Other methods are treated as RPC methods
   */
  export function fromService<TContext>(
    service: unknown,
    disposables?: DisposableStore,
  ): IServerChannel<TContext> {
    const handler = service as { [key: string]: unknown };

    // Pre-cache and buffer all events
    const eventMap = new Map<string, Event<unknown>>();
    for (const key in handler) {
      if (isEvent(key) && !isDynamicEvent(key) && typeof handler[key] === "function") {
        // Buffer events so nothing is lost even before anyone subscribes
        eventMap.set(key, bufferEvent(handler[key] as Event<unknown>));
      }
    }

    return {
      listen<T>(_ctx: TContext, event: string, arg?: any): Event<T> {
        // Check cache first
        const cached = eventMap.get(event);
        if (cached) {
          return cached as Event<T>;
        }

        const target = handler[event];
        if (typeof target === "function") {
          // Dynamic event: onDynamicXxx(arg) returns an Event
          if (isDynamicEvent(event)) {
            return target.call(handler, arg);
          }
          // Lazily discovered event (Proxy services might not appear in for-in)
          if (isEvent(event)) {
            eventMap.set(event, bufferEvent(handler[event] as Event<unknown>));
            return eventMap.get(event) as Event<T>;
          }
        }

        throw new Error(`Event not found: ${event}`);
      },

      call<T>(_ctx: TContext, command: string, args?: any[]): Promise<T> {
        const target = handler[command];
        if (typeof target === "function") {
          let result = target.apply(handler, args || []);
          if (!(result instanceof Promise)) {
            result = Promise.resolve(result);
          }
          return result;
        }
        throw new Error(proxyMethodNotFoundMessage(command));
      },
    };
  }

  /**
   * Client-side: wrap an IChannel as a type-safe service object.
   *
   * Uses an ES6 Proxy to intercept property access:
   * - Accessing on* -> channel.listen(propKey)
   * - Accessing anything else -> returns a function that invokes channel.call(propKey, args)
   */
  export function toService<T extends object>(
    channel: IChannel,
    options?: { context?: unknown },
  ): T {
    return new Proxy({} as T, {
      get(target: T, propKey: PropertyKey, receiver: object) {
        // React dev mode, logging tools, and browser runtimes probe built-in Symbol / then properties.
        // Previously all unknown properties were treated as RPC members, so reading Symbol.toStringTag threw
        // and reading `then` made a plain service look like a thenable, crashing remote workspaces on re-render after folder selection.
        // Fall back to standard object semantics for runtime-probed properties instead of routing via RPC.
        if (typeof propKey === "symbol") {
          return Reflect.get(target as object, propKey, receiver);
        }

        if (typeof propKey === "string") {
          if (propKey === "then") {
            return undefined;
          }

          // Dynamic event
          if (isDynamicEvent(propKey)) {
            return (arg: unknown) => channel.listen(propKey, arg);
          }

          // Regular event
          if (isEvent(propKey)) {
            return channel.listen(propKey);
          }

          // Method invocation
          return async (...args: unknown[]) => {
            // Optional: inject context as the first argument
            const methodArgs = options?.context !== undefined ? [options.context, ...args] : args;
            return channel.call(propKey, methodArgs);
          };
        }

        return Reflect.get(target as object, propKey, receiver);
      },
    });
  }
}

// ============================================================================
// Helpers
// ============================================================================

/** Match onXxx event naming convention */
function isEvent(name: string): boolean {
  return (
    name.length >= 3 &&
    name[0] === "o" &&
    name[1] === "n" &&
    name.charCodeAt(2) >= 65 && // A
    name.charCodeAt(2) <= 90
  ); // Z
}

/** Match onDynamicXxx dynamic event naming convention */
function isDynamicEvent(name: string): boolean {
  return (
    name.length >= 10 &&
    name.startsWith("onDynamic") &&
    name.charCodeAt(9) >= 65 &&
    name.charCodeAt(9) <= 90
  );
}

/**
 * Buffer events so emissions before the first subscriber are not lost.
 * Events emitted while unsubscribed are queued and flushed once a subscriber attaches.
 */
function bufferEvent<T>(event: Event<T>): Event<T> {
  let buffer: T[] = [];
  let flushing = false;
  let listener: IDisposable | undefined;

  const emitter = new Emitter<T>({
    onWillAddFirstListener: () => {
      listener = event((e) => {
        if (flushing) {
          emitter.fire(e);
        } else {
          buffer.push(e);
        }
      });
    },
    onDidRemoveLastListener: () => {
      listener?.dispose();
      listener = undefined;
      buffer = [];
    },
  });

  // Flush the buffer once a subscriber attaches
  const originalEvent = emitter.event;
  return (listener_fn) => {
    const disposable = originalEvent(listener_fn);
    if (!flushing) {
      flushing = true;
      for (const item of buffer) {
        emitter.fire(item);
      }
      buffer = [];
    }
    return disposable;
  };
}

/** Error message thrown by ProxyChannel for unknown methods; only `message` survives IPC. */
export function proxyMethodNotFoundMessage(command: string): string {
  return `Method not found: ${command}`;
}

/**
 * Check whether the peer does not recognize a method (older Host / Source without the newly added method).
 * Older peers only throw this fixed message without a structured error code, so we must match the message exactly.
 */
export function isProxyMethodNotFoundError(error: unknown, command: string): boolean {
  return error instanceof Error && error.message === proxyMethodNotFoundMessage(command);
}
