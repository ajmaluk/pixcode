import { createQueryId, type ModelSelection, type TurnInputIntentMetadata } from "@pixcode/contracts";

/** Session default value for CLI configuration command; Core Session is still independently responsible for background and Goal continuation. */
export class CliDefaultSelection {
  private selection: ModelSelection | undefined;
  private inputSequence = 0;

  constructor(selection?: ModelSelection) {
    this.set(selection);
  }

  get(): ModelSelection | undefined {
    return this.selection && structuredClone(this.selection);
  }

  set(selection: ModelSelection | undefined): void {
    this.selection = selection && structuredClone(selection);
  }

  prepareInput<
    T extends {
      inputId?: string;
      intent?: TurnInputIntentMetadata;
      modelExecution?: unknown;
      offPeakTaskId?: string;
      automationId?: string;
    },
  >(options?: T): T & { intent?: TurnInputIntentMetadata } {
    // Only normal CLI user input is supplemented; temporary execution and automatic continuation have their own selection and authentication.
    if (options?.modelExecution || options?.offPeakTaskId || options?.automationId) {
      return { ...options } as T;
    }
    const selection = options?.intent?.modelSelection ?? this.get();
    if (!selection) throw new Error("Select a model before sending a message");
    if (options?.intent) {
      return {
        ...options,
        intent: { ...options.intent, modelSelection: structuredClone(selection) },
      };
    }
    const commandId = options?.inputId ?? String(createQueryId());
    return {
      ...options,
      inputId: commandId,
      intent: {
        sourceCommandId: commandId,
        queueItemId: commandId,
        clientId: "cli",
        kind: "sendText",
        admissionSeq: ++this.inputSequence,
        admittedAt: Date.now(),
        requestedDelivery: "auto",
        admittedDelivery: "startNow",
        modelSelection: structuredClone(selection),
      },
    } as T & { intent: TurnInputIntentMetadata };
  }
}
