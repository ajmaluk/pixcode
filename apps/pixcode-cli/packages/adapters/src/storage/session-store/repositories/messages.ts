import type { DatabaseSync } from "node:sqlite";
import {
  assistantBlockParts,
  isAssistantBlockPart,
  sortByCompleteIndex,
  type ForkCommitBundle,
  type MessageId,
  type MessageInfo,
  type MessagePart,
  type MessageWithParts,
  type PartId,
  type SessionId,
  type SessionStorePort,
} from "@pixcode/contracts";
import { decodeMessageRow, decodePartRow, partCreatedAt } from "../codecs.js";
import { encodeJson } from "../json.js";
import type { MessageRow, PartRow } from "../rows.js";
import { touchSession } from "./sessions.js";

// Only the old snapshot fields are restored, and the entire JSON is not merged: the recursive merge will leave the cleared metadata/options.
function preserveLegacyMembers(table: "message" | "part", keys: readonly string[]): string {
  return keys.reduce(
    (sql, key) =>
      `(select case when json_type(${table}.data, '$.${key}') is not null
      then json_set(previous.data, '$.${key}', json_extract(${table}.data, '$.${key}')) else previous.data end
      from (select ${sql} as data) as previous)`,
    "excluded.data",
  );
}

const MESSAGE_DATA_UPDATE = preserveLegacyMembers("message", [
  "model",
  "providerID",
  "modelID",
  "variant",
]);
const PART_DATA_UPDATE = preserveLegacyMembers("part", ["fromModel", "toModel", "model"]);

// on-conflict sequence rules:
// Saving with the same scope must retain the existing sequence as it is - including NULL. coalesce(existing, excluded)
// NULL historical rows (migration omissions/old version binary writes) will be rearranged to the end of the queue (excluded=max+1) when saving again.
// The second save after the assistant is completed is enough to trigger, causing the timeline to drift; NULL is fixed uniformly by 0015 backfill.
// Cross-scope binding changes (ID conflicts but session/message are different, only the upsert scenario is imported) will take the tail of the excluded new scope.
// DatabaseSync's internal warehouse remains synchronized; await within a transaction will cause writes from other sessions to be mixed into the same connection's transaction.
export function saveMessage(
  db: DatabaseSync,
  input: MessageInfo,
  copyFrom?: Parameters<SessionStorePort["saveMessage"]>[1],
): void {
  const { id, sessionID, ...data } = input;
  // Freeze legacy protocol mappers that read user.model unconditionally; missing the entire object makes it impossible to open the body as well.
  // Only required objects are complemented; the original model of the old row is still retained by conflicting update/copy logic and is not used by new versions of Reader.
  const storedData =
    input.role === "user"
      ? {
          ...data,
          model: input.modelSelection
            ? {
                providerID: input.modelSelection.providerId,
                modelID: input.modelSelection.modelId,
                ...(input.modelSelection.options?.reasoningLevel
                  ? { variant: input.modelSelection.options.reasoningLevel }
                  : {}),
              }
            : {},
        }
      : data;
  const timeCreated = input.time.created;
  const timeUpdated =
    input.role === "assistant" ? (input.time.completed ?? Date.now()) : timeCreated;

  db.prepare(
    `
      insert into message (id, session_id, time_created, time_updated, data, sequence)
      values (
        ?,
        ?,
        ?,
        ?,
        ?,
        (
          select coalesce(max(sequence), -1) + 1
          from message
          where session_id = ?
        )
      )
      on conflict(id) do update set
        session_id = excluded.session_id,
        time_updated = excluded.time_updated,
        -- Old fields are rollback snapshots and cannot be thrown away during a normal update because the new version of Reader hides them.
        data = case when message.session_id = excluded.session_id then ${MESSAGE_DATA_UPDATE} else excluded.data end,
        sequence = case
          when message.session_id = excluded.session_id then message.sequence
          else excluded.sequence
        end
      `,
  ).run(
    id,
    sessionID,
    timeCreated,
    timeUpdated,
    encodeJson(copyLegacyMembers(db, "message", storedData, copyFrom)),
    sessionID,
  );
  touchSession(db, sessionID, timeUpdated);
}

export async function removeMessage(
  db: DatabaseSync,
  input: { sessionID: SessionId; messageID: MessageId },
): Promise<void> {
  db.prepare("delete from message where id = ? and session_id = ?").run(
    input.messageID,
    input.sessionID,
  );
}

export function savePart(
  db: DatabaseSync,
  input: MessagePart,
  copyFrom?: Parameters<SessionStorePort["savePart"]>[1],
): void {
  const { id, sessionID, messageID, ...data } = input;
  let storedData: Record<string, unknown> = data;
  if (input.type === "timeline" && input.timelineType === "model_change") {
    const { fromModel, toModel, ...part } = data as typeof input;
    // Freeze legacy Reader from accessing toModel.providerID directly; only do minimal compatible writes to this one required object.
    // The current Reader does not read it, and when updating the same old row, SQL retains the original snapshot and does not continue reverse synchronization.
    const oldToModel = toModel
      ? {
          providerID: toModel.providerId,
          modelID: toModel.modelId,
          ...(toModel.options?.reasoningLevel ? { variant: toModel.options.reasoningLevel } : {}),
          label: toModel.label,
        }
      : {};
    storedData = {
      ...part,
      toModel: oldToModel,
      fromModelSelection: fromModel,
      toModelSelection: toModel,
    };
  } else if (input.type === "subtask") {
    const { model, ...part } = data as typeof input;
    storedData = { ...part, modelSelection: model };
  }
  const now = Date.now();

  db.prepare(
    `
      insert into part (id, message_id, session_id, time_created, time_updated, data, sequence)
      values (
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        (
          select coalesce(max(sequence), -1) + 1
          from part
          where message_id = ?
        )
      )
      on conflict(id) do update set
        message_id = excluded.message_id,
        session_id = excluded.session_id,
        time_updated = excluded.time_updated,
        data = case when part.message_id = excluded.message_id and part.session_id = excluded.session_id
          then ${PART_DATA_UPDATE} else excluded.data end,
        sequence = case
          when part.message_id = excluded.message_id and part.session_id = excluded.session_id
            then part.sequence
          else excluded.sequence
        end
      `,
  ).run(
    id,
    messageID,
    sessionID,
    partCreatedAt(input, now),
    now,
    encodeJson(copyLegacyMembers(db, "part", storedData, copyFrom)),
    messageID,
  );
  touchSession(db, sessionID, now);
}

function copyLegacyMembers(
  db: DatabaseSync,
  table: "message" | "part",
  data: Record<string, unknown>,
  source: Parameters<SessionStorePort["saveMessage"]>[1],
): Record<string, unknown> {
  if (!source) return data;
  // Replication only moves storage snapshots; the runtime layer does not read old fields and cannot reconstruct old values ​​based on current selections.
  const row = db
    .prepare(`SELECT data FROM ${table} WHERE id=? AND session_id=?`)
    .get(source.id, source.sessionID);
  if (!row) throw new Error(`Storage copy source missing: ${table}/${source.id}`);
  const original = JSON.parse(String(row.data)) as Record<string, unknown>;
  const result = { ...data };
  const keys =
    table === "message"
      ? ["model", "providerID", "modelID", "variant"]
      : ["fromModel", "toModel", "model"];
  for (const key of keys) if (Object.hasOwn(original, key)) result[key] = original[key];
  return result;
}

export async function removePart(
  db: DatabaseSync,
  input: {
    sessionID: SessionId;
    messageID: MessageId;
    partID: PartId;
  },
): Promise<void> {
  db.prepare("delete from part where id = ? and message_id = ? and session_id = ?").run(
    input.partID,
    input.messageID,
    input.sessionID,
  );
}

// The index will eventually discard this body; pruning in SQLite avoids copying the entire tool output to the JS heap before JSON.parse.
// input/metadata still participates in TodoWrite grouping and source determination, and cannot be cut by copying the final protocol; json_replace does not make up for missing fields.
const INDEX_PART_DATA = `case json_extract(data, '$.type')
  when 'reasoning' then case when json_type(data, '$.text') = 'text'
    then json_replace(data, '$.text', '') else data end
  when 'tool' then case json_extract(data, '$.state.status')
    when 'pending' then json_replace(data, '$.state.raw', '')
    when 'completed' then json_replace(data, '$.state.output', '')
    when 'error' then json_replace(data, '$.state.error', '')
    else data end
  else data end`;

export function messages(
  db: DatabaseSync,
  input: Parameters<SessionStorePort["messages"]>[0],
): MessageWithParts[] {
  const messageRows = db
    .prepare(
      `
      select * from message
      where session_id = ?
      order by sequence is null, sequence, time_created, rowid
      `,
    )
    .all(input.sessionID) as unknown as MessageRow[];

  const partRows = db
    .prepare(
      `
      select id, message_id, session_id, sequence, time_created, time_updated,
        ${input.contentProfile === "index" ? INDEX_PART_DATA : "data"} as data
      from part
      where session_id = ?
      order by message_id, sequence is null, sequence, time_created, id
      `,
    )
    .iterate(input.sessionID) as unknown as Iterable<PartRow>;
  const partsByMessage = new Map<string, MessagePart[]>();

  // The long session once held the full amount of the original JSON array and the decoded object at the same time; consuming each item kept the return value/ordering unchanged and released the middle rows.
  for (const row of partRows) {
    const part = decodePartRow(row);
    const list = partsByMessage.get(row.message_id) ?? [];
    list.push(part);
    partsByMessage.set(row.message_id, list);
  }

  return messageRows.map((row) => {
    const info = decodeMessageRow(row);
    return { info, parts: orderAssistantBlockParts(info, partsByMessage.get(row.id) ?? []) };
  });
}

export async function messageWithParts(
  db: DatabaseSync,
  input: { sessionID: SessionId; messageID: MessageId },
): Promise<MessageWithParts | null> {
  const messageRow = db
    .prepare("select * from message where id = ? and session_id = ?")
    .get(input.messageID, input.sessionID) as unknown as MessageRow | undefined;
  if (!messageRow) return null;

  const partRows = db
    .prepare(
      `
      select * from part
      where message_id = ? and session_id = ?
      order by sequence is null, sequence, time_created, id
      `,
    )
    .all(input.messageID, input.sessionID) as unknown as PartRow[];
  const info = decodeMessageRow(messageRow);
  return { info, parts: orderAssistantBlockParts(info, partRows.map(decodePartRow)) };
}

/**
 * The block parts of ordered assistant messages are stably sorted by blockIndex, and the consumer (V4 cold recovery, services, fork) gets the flow order.
 * Instead of writing the library sequentially (read-only tools write the library in the stream, reasoning/text writes the library after the end of the stream).
 * Only the positions occupied by block parts are rearranged; the positions of other parts such as step-start, step-finish, file, screenshot, etc. remain unchanged.
 * Old messages remain in physical order. See apps/pixcode-cli/docs/design/v2/model/assistant-block-order.md.
 */
function orderAssistantBlockParts(info: MessageInfo, parts: MessagePart[]): MessagePart[] {
  if (info.role !== "assistant") return parts;
  // The block part is only screened once, and the judgment and sorting are shared; the physical order is maintained when there is a block missing a legal sequence number (old message, mixed message).
  const blockParts = sortByCompleteIndex(assistantBlockParts(parts), (part) => part.blockIndex);
  if (!blockParts) return parts;
  let next = 0;
  return parts.map((part) => (isAssistantBlockPart(part) ? blockParts[next++]! : part));
}

const COPY_BATCH_SIZE = 128;
const JSON_EDIT_BATCH_SIZE = 128;

/** The body remains in SQLite; only the metadata required by existing fork rules is given to the synchronization planner. */
export function forkSourceMetadata(db: DatabaseSync, sessionID: SessionId): MessageWithParts[] {
  const messages = db
    .prepare(`
    select id, session_id, json_remove(data, '$.summary.body', '$.summary.diffs', '$.system') as data
    from message where session_id = ?
    order by sequence is null, sequence, time_created, rowid
  `)
    .all(sessionID) as unknown as MessageRow[];
  // The selection judgment of the old version of hidden reminders still reads the text, and the existing semantics cannot be changed by truncating the prefix.
  const parts = db
    .prepare(`
    select p.id, p.message_id, p.session_id,
      case when json_type(p.data, '$.state.attachments') = 'array' then
        json_set(projected.data, '$.state.attachments', json((
          select json_group_array(json_remove(value, '$.url'))
          from json_each(p.data, '$.state.attachments')
        ))) else projected.data end as data
    from part p join (
      select p0.id, json_remove(case when json_extract(m0.data, '$.role') = 'user'
          and json_extract(m0.data, '$.semantics.kind') = 'system_reminder'
          and json_extract(m0.data, '$.semantics.uiVisibility') = 'hidden'
          then p0.data else json_remove(p0.data, '$.text') end,
        '$.url', '$.state.input', '$.state.output', '$.state.raw', '$.state.error',
        '$.prompt', '$.description', '$.files', '$.snapshot'
      ) as data from part p0 join message m0 on m0.id = p0.message_id and m0.session_id = p0.session_id where p0.session_id = ?
    ) projected on projected.id = p.id
    where p.session_id = ?
    order by p.message_id, p.sequence is null, p.sequence, p.time_created, p.id
  `)
    .all(sessionID, sessionID) as unknown as PartRow[];
  const partsByMessage = new Map<string, MessagePart[]>();
  for (const row of parts) {
    const part = decodePartRow(row);
    const list = partsByMessage.get(row.message_id) ?? [];
    list.push(part);
    partsByMessage.set(row.message_id, list);
  }
  return messages.map((row) => ({
    info: decodeMessageRow(row),
    parts: partsByMessage.get(row.id) ?? [],
  }));
}

type JsonObject = Record<string, unknown>;
interface Changes {
  remove: string[];
  set: string[];
  values: unknown[];
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Compare the before and after cloning values ​​of the same lightweight projection, only changing the reference/Visibility and other real differences. The ____ does not work merge-patch:
// It removes explicit nulls and cannot be overwritten with full JSON: that would lose unread text and legacy snapshot fields.
function diffJson(before: unknown, after: unknown, path: string, changes: Changes): void {
  if (before === after) return;
  if (isObject(before) && isObject(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      diffJson(before[key], after[key], `${path}.${JSON.stringify(key)}`, changes);
    }
  } else if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    // orderedMessageIds can contain entire long conversations. Rewrite the scalar array as a whole to avoid occupying one for each ID
    // JSON function parameters; attachment objects are still rewritten on a field-by-field basis, retaining the URL/body omitted during projection.
    if (after.every((value) => value === null || typeof value !== "object")) {
      if (after.some((value, index) => value !== before[index])) {
        changes.set.push(path);
        changes.values.push(after);
      }
      return;
    }
    before.forEach((value, index) => diffJson(value, after[index], `${path}[${index}]`, changes));
  } else if (after === undefined) {
    changes.remove.push(path);
  } else {
    changes.set.push(path);
    changes.values.push(after);
  }
}

interface CopyRow {
  source: string;
  id: string;
  messageId?: string;
  created: number;
  updated: number;
  sequence: number;
  values: unknown[];
}
interface CopyGroup {
  changes: Changes;
  rows: CopyRow[];
}

function addCopy(
  groups: Map<string, CopyGroup>,
  before: object,
  after: object,
  row: Omit<CopyRow, "values">,
): void {
  const changes: Changes = { remove: [], set: [], values: [] };
  const dataOnly = (value: object) => {
    const { id: _id, sessionID: _sessionID, messageID: _messageID, ...data } = value as JsonObject;
    return data;
  };
  diffJson(dataOnly(before), dataOnly(after), "$", changes);
  const key = JSON.stringify([changes.remove, changes.set]);
  const group = groups.get(key) ?? { changes, rows: [] };
  group.rows.push({ ...row, values: changes.values });
  groups.set(key, group);
}

function insertCopies(
  db: DatabaseSync,
  table: "message" | "part",
  groups: Map<string, CopyGroup>,
  parent: SessionId,
  child: SessionId,
): void {
  for (const { changes, rows } of groups.values()) {
    let data = "source.data";
    for (let offset = 0; offset < changes.remove.length; offset += JSON_EDIT_BATCH_SIZE) {
      data = `json_remove(${data}, ${changes.remove
        .slice(offset, offset + JSON_EDIT_BATCH_SIZE)
        .map(() => "?")
        .join(",")})`;
    }
    for (let offset = 0; offset < changes.set.length; offset += JSON_EDIT_BATCH_SIZE) {
      data = `json_set(${data}, ${changes.set
        .slice(offset, offset + JSON_EDIT_BATCH_SIZE)
        .map((_, index) => `?, json(plan.value -> '$.values[${offset + index}]')`)
        .join(",")})`;
    }
    // Ordinary JOIN will be arranged as source in the outer layer by SQLite, and the entire parent session will be scanned repeatedly in each batch, degenerating to square levels.
    // CROSS JOIN fixed plan In the outer layer, each replicated item is queried only once according to the primary key of the source record.
    const statement = db.prepare(`
      insert into ${table} (id, session_id, ${table === "part" ? "message_id," : ""} time_created, time_updated, sequence, data)
      select json_extract(plan.value, '$.id'), ?, ${table === "part" ? "json_extract(plan.value, '$.messageId')," : ""}
        json_extract(plan.value, '$.created'), json_extract(plan.value, '$.updated'), json_extract(plan.value, '$.sequence'), ${data}
      from json_each(?) plan cross join ${table} source on source.id = json_extract(plan.value, '$.source')
      where source.session_id = ?
    `);
    for (let index = 0; index < rows.length; index += COPY_BATCH_SIZE) {
      const batch = rows.slice(index, index + COPY_BATCH_SIZE);
      const result = statement.run(
        child,
        ...changes.remove,
        ...changes.set,
        JSON.stringify(batch),
        parent,
      );
      if (Number(result.changes) !== batch.length) throw new Error("Fork copy source missing");
    }
  }
}

/** The caller holds BEGIN IMMEDIATE; strict INSERT prevents ID conflicts from binding other session records to the child. */
export function copyForkMessages(
  db: DatabaseSync,
  bundle: ForkCommitBundle,
  source: MessageWithParts[],
): void {
  const sources = new Map(source.map((message) => [String(message.info.id), message]));
  const messageGroups = new Map<string, CopyGroup>();
  const partGroups = new Map<string, CopyGroup>();
  const fresh: { message: MessageWithParts; sequence: number }[] = [];
  const now = Date.now();
  bundle.messages.forEach((message, sequence) => {
    const sourceId = bundle.copySources?.messages[message.info.id];
    if (!sourceId) {
      fresh.push({ message, sequence });
      return;
    }
    const original = sources.get(sourceId);
    if (!original) throw new Error("Fork message copy source is not parent-local");
    addCopy(messageGroups, original.info, message.info, {
      source: sourceId,
      id: message.info.id,
      sequence,
      created: message.info.time.created,
      updated:
        message.info.role === "assistant"
          ? (message.info.time.completed ?? now)
          : message.info.time.created,
    });
    const originalParts = new Map(original.parts.map((part) => [String(part.id), part]));
    message.parts.forEach((part, partSequence) => {
      const partSourceId = bundle.copySources?.parts[part.id];
      const originalPart = partSourceId && originalParts.get(partSourceId);
      if (!originalPart) throw new Error("Fork part copy source is not message-local");
      addCopy(partGroups, originalPart, part, {
        source: partSourceId,
        id: part.id,
        messageId: part.messageID,
        sequence: partSequence,
        created: partCreatedAt(part, now),
        updated: now,
      });
    });
  });
  insertCopies(db, "message", messageGroups, bundle.child.parentID!, bundle.child.id);
  insertCopies(db, "part", partGroups, bundle.child.parentID!, bundle.child.id);
  for (const { message, sequence } of fresh) {
    // The newly created boundary hints that there is no replication source; bundle order is preserved explicitly and does not rely on the execution order of grouped INSERTs.
    if (db.prepare("select 1 from message where id = ?").get(message.info.id)) {
      throw new Error("Fork new message ID already exists");
    }
    saveMessage(db, message.info);
    db.prepare("update message set sequence = ? where id = ?").run(sequence, message.info.id);
    for (const part of message.parts) {
      if (db.prepare("select 1 from part where id = ?").get(part.id)) {
        throw new Error("Fork new part ID already exists");
      }
      savePart(db, part);
    }
  }
}
