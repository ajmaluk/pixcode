# Todo 39: strict JSON Schema output capability named after the closure

> state: Covered by Todo 74

> State: Draft, to be discussed
>
> The date of the event is 2026-08-28
>
> The project is based on the data collected from the project.

## The background

Current Model Properties uses `supportsStructuredOutput` to describe an outputcapability. The name is easily understood as a JSON-based model, a JSON-supported model, or a generalized structured text-based model, but it is narrower in the actual semantics of existing running links: model and target API Schema can accept the JSON Schema provided by the caller and impose strict Schema constraints on the response.

The field is currently used for both the static facts of Model Config and for Runtime to determine whether the current Active Model has the corresponding capability before sending `responseJsonSchema`. Semantics is broader than the actual naming of the configuration author, running the call and settings interface to the normal JSON output string string string, Schema constraint output string, and the call string of the tool, and may result in error declaration of the Built-in Model Config.

## Target

- The JSON Schema constraint model response template, which is strictly provided by the caller, establishes the correct, unique capability name;
- Config, Effective Model Config, Active Model, Runtime, Adapter, Protocol, UI and test use the same semantics;
- Clearly distinguish between strict JSON Schema output, normal JSON mode, JSON text requiring prompts and Tool Call;
- Ensure that the ability to judge continuum comes from the frozen Properties of the current Active Model, and not from Model ID, Provider or API Type when running;
- To enable the author of the Built-in and Personal Model Config to accurately declare the capability under a clear contract;
- Remove the old name's biases and compatible residues, ultimately retaining only one authority field.
