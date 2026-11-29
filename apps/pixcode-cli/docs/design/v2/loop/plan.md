# Core implementation plan

## Target

The minimum available core to implement Agent Loop: Turn state machine + Event-driven state transition.

## Minimal CLI entry

The CLI first provides `pixcode --prompt "<text>"` as the thinnest headless entry before TUI and interactive input are complete.

The call chain is fixed as:

```text
packages/cli
  -> packages/bootstrap
  -> AgentRuntime.executeTurn()
```

`executeTurn()` belongs to the application/runtime layer of `core`: it is the business orchestration entrance for a user turn and is responsible for promoting session events, turn state, context builder, model request and tool loop. CLI/TUI/SDK do not directly splice context, execute tools, or call providers directly; they only hand over user input to the runtime assembled by bootstrap.

The current `--prompt` entry only requires running through the minimum link: creating a session, appending a turn event, calling `executeTurn()`, and outputting a turn result. After the subsequent context builder, model adapter and tool executor are connected, the same entrance remains unchanged.

## Milestone

### M1: Basic data structure

**Goal**: Define core types such as TurnState, SessionState, TurnPhase, etc.

**output**:
```
packages/contracts/src/
├── interfaces/
│   └── session.port.ts      # SessionEventStorePort, EventReducerPort
├── events/
│ └── session.events.ts # SessionEvent type
├── errors/
│ └── index.ts # CoreError type
```

**Test**: type checking + snapshot testing

---

### M2: Event and EventReducer

**Goal**: Implement append-only event log and projection updates

**output**:
```
packages/contracts/src/events/
├── session.events.ts # Complete Event type
├── event-reducer.ts # EventReducer implementation
```

**test**:
- EventReducer single test: given an event sequence, verify the correctness of the projection
- Event immutable test: verify that the modified event throws an error

---

### M3: Turn state machine

**Goal**: Implement TurnPhase state transfer logic

**output**:
```
packages/core/src/
├── agent/
│   ├── turn-state.ts       # TurnState, TurnPhase
│ ├── turn-machine.ts # State transfer
│   └── index.ts
├── session/
│   ├── session-state.ts    # SessionState
│ └── session.ts # Session management
```

**test**:
- TurnMachine single test: verify all legal/illegal state transitions
- Session creation/restoration test

---

### M4: Tool Scheduler

**Goal**: Implement dependency-based Tool scheduling

**output**:
```
packages/core/src/tool/
├── scheduler.ts            # ToolScheduler
├── types.ts               # ToolSchedule, ToolScheduleItem
```

**test**:
-Topological sorting test
- Parallel group testing
- Cyclic dependency detection

---

### M5: Agent Runtime skeleton

**Goal**: Integrate all components to achieve minimal AgentRuntime

**output**:
```
packages/core/src/
├── agent/
│   ├── runtime.ts          # AgentRuntime
│   └── index.ts
├── permission/
│ └── service.ts # PermissionService (skeleton)
```

**test**:
- Simulate Turn process: input → state transition → event generation
- Hook point test

---

## Test strategy

### Test level

```
┌─────────────────────────────────────────────────────────────┐
│ Integration Testing │
│ AgentRuntime end-to-end: simulate the complete Turn process │
│  Mock: ProviderAdapter, ToolRuntime, Storage                 │
└─────────────────────────────────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│ Unit Testing │
│  EventReducer / TurnMachine / ToolScheduler                 │
│ No external dependencies, pure functional logic │
└─────────────────────────────────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│ Type Testing │
│ TypeScript type correctness │
│ tsd or type snapshot │
└─────────────────────────────────────────────────────────────┘
```

### Mock strategy

```typescript
// All ports defined in contracts are replaced with Mocks
class MockSessionEventStore implements SessionEventStorePort {
  events: SessionEvent[] = [];

  append(event: SessionEvent): Promise<void> {
    this.events.push(event);
  }

  getEvents(sessionId: SessionId): Promise<SessionEvent[]> {
    return this.events.filter(e => e.sessionId === sessionId);
  }

  rebuildProjection(sessionId: SessionId): Promise<SessionProjection> {
    return this.events
      .filter(e => e.sessionId === sessionId)
      .reduce(reduce, initialProjection);
  }
}
```

### Testing framework

- **Vitest**: single test + integrated test
- **tsd**: type test
- **Custom Mock**: simple and direct

---

## Implementation order

```
Week 1: M1 + M2 (data type + EventReducer)
         ↓
Week 2: M3 (Turn state machine)
         ↓
Week 3: M4 (Tool Scheduler)
         ↓
Week 4: M5 (Agent Runtime integration)
```

---

## Verification criteria

After each milestone is completed:

1. `pnpm typecheck` passed
2. `pnpm test` passed (0 failed)
3. The critical path is covered by single test
4. The code is readable and can be explained to others

---

## Dependencies

- `@pixcode/contracts` - M1 must be completed first
- Test framework - vitest (needs to be added to workspace)
- No external I/O dependencies

---

## TBD

- [ ] Whether @pixcode/contracts is required as a standalone package, or defined directly within core
- [ ] Dependency detection algorithm details of ToolScheduler
- [ ] Public API design of AgentRuntime
