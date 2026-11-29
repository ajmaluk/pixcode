# Skill `agent_step` telemetry

## Objective

\_Other Organiser `agent_step` Identification once, subject to count, time series and tool calibres `Skill` What's the actual load? plugin/source.

This change does not add a new name description step, nor does it SKILL.md Text or description for high frequency `agent_step` event.

## Fields

Only available `tool_name=Skill` It's... `agent_step.event_extra_detail` to add, as necessary:

| Fields                 | Annotations                                                         | Source                                                                                      |
| ---------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `skill_name`           | All Skill step skill name, open-ended plugin source                 | Only use parsing `SkillContent.metadata.name`, when failure to parse or verify is `unknown` |
| `skill_qualified_name` | Regularize skill names, e.g. `document-skills:pptx`                 | `SkillContent.metadata.qualifiedName`                                                       |
| `skill_plugin_id`      | complete plugin id, e.g. `document-skills@pixcode-plugins-official` | `LoadedPlugin.id`                                                                           |
| `skill_source`         | Existing `SkillSource` Enumeration values                           | `SkillContent.metadata.source`                                                              |

`skill_name` Yes. `tool_name=Skill` , but only the name of the decrypted metadata is accepted. Do not read schedule or compatible with stream `input.skill/name`; Fill in before loading failed, refused, stopped and old events missing parsed names `unknown`, even if the requested string looks like a valid name.

Name 1-64 ASCII Letters, numbers, underlineds or hyphens, beginning with letters or numbers; No trim, no cut. Path separator, colon, blank, line break, URL e-mail, non-mail ASCII Replace char and hyperlong as a whole with `unknown`. Re-enacting the existing telemetry cleansing rules; The name identified as proof is also replaced as a whole, without retaining the clips. The format verification does not prove any text security, and therefore the real resolution of the source and the format verification must be satisfied at the same time.

The same pure function for CLI Final fact, UI compatibility metadata/step And eventually. `/report` Cleaning; V4 schema to be bound by the authentication name. Old Scheduler skillName Not as resolved metadata; Accept the name when it is final and there is a source and avoid mixing the old CLI . Reintroduce the requested parameter to the bottom. Operations Skill The input and loading rules remain unchanged. The remaining three plugin fields are still optional and remain semantic; Do not guess the source by name. Old data are not filled back.

## Data links

```text
ToolCallScheduled(Skill, does not extract request name)
        |
        v
SkillPort.loadSkill() -- resolved SkillMetadata --> ToolCallResult / ToolCallError
        |
        v
tool.lifecycle fact
        |
        v
existing agent_step finalization
```

Skill As a session event, telemetry-only Data dissemination, do not enter the visible tool result or error body of the model. If Skill Parsed but followed up serialize/post_hook Stage failed, metadata passed `ToolCallError` Save to the ultimate failure `agent_step`. Schedule facts are not named and final acceptance is only for decomposition-compliant metadata; Saves the name with the existing step owner and does not add a cache or queue. Desktop continuous uses the same factual field as a mobile phone and each delivers the boundary.

## Boundary & & & NonVariance

- `tool_name !== "Skill"` The step shall not contain any `skill_*` field.
- document, CUA, BUA And when it comes to the process Bash/MCP Step Not Inherited Skill metadata.
- If... CUA/BUA Process call itself `Skill`♪ Only the time ♪ `Skill` Step writes the corresponding field.
- Do not add step, therefore `agent_step_cnt`,`loop_index` The time-consuming and token calibres remained unchanged.
- The official buddled plugin is currently exposed through plugin root. `skill_source` Reported still as `plugin`, `skill_plugin_id` Use real space id; I'm not gonna change it. `bundled`.

## Compatibility

Old session events and undecipherable metadata Skill I'll call you back. I'll call you back. `tool_name=Skill` Logically, shut down; The protocol adds an optional field, and the new client is compatible with the old events. New fields supported by CLI/App Report, no historical sites are filled.

## Receiving and Inspection

- `pixcode`,`agents`,`bundled`,`remote`,`plugin` The source reports that the telemetry code is in place. `skill_name`, the name of the non-compliance is `unknown`.
- The plugin limits the request name to the original skill name after a successful resolution, and the original plugin field remains unchanged.
- Failure, rejection, cessation before resolution `unknown`, no name of the request is retained.
- Old Compatibility `input.name` I'm not sure what I'm talking about, but I'm not sure what I'm saying. Could not close temporary folder:%s `unknown` non Skill Do not carry tools `skill_name`.
- Path, URL, line break, simulation certificate, 655,000 character name not fit into fact or end `/report` (a) The requesting body; Overwrite failed, rejected, stopped and HTTP Retest the normal normal/plugin name for normal resolution is still available.
- App ↔ CLI state schema accepts optional `skillName`; The steps are counted, the status is unchanged, and Token remains unchanged.
