# Todo 37: Repeat the unreleased Model Usage database column

> State: Fulfilled
>
> The date of the event is 2026-08-28
>
> The company is currently offering a range of services to its customers.

## 1. Background

Provider Refactor has converted the logic level in the field from the ambiguous `variant` to `reasoningLevel`. submit `8c55290f1f` added SQLite migration while completing the domain name cleanup:

```sql
alter table model_usage rename column variant to reasoning_level;
```

The physical column renaming does not change the meaning of the data, querycapability or product behavior, only makes the database column names match the new field fields. It prevents the database that has been executed from being written normally in the old version: the old version still writes data to `model_usage.variant`, so there is no error in the column after the degradation.

The change has not yet been officially released, and only a very small number of development or experience environments have implemented the migration. There is no need to permanently add reverse migration, binary compatible or Schema detection for unreleased physical naming adjustments.

## 2. Target has been decided

databasecontinue retains the physical column names that are already in place, and the domaincontinue uses the precise names that have been closed:

```text
ModelUsageRecord.reasoningLevel
              |
              | Repository Map of the world
              v
model_usage.variant
```

The decision was made as follows:

1. delete `0019_model_usage_reasoning_level` migration;
2. `model_usage` permanently continues to use `variant` column, not new `reasoning_level` column;
3. The `reasoningLevel` name already used in the domain, protocol and Runtime remains unchanged;
4. Usage Repository lists `reasoningLevel` in the `variant` writedatabase;
5. The data is not backward migration.
6. Do not add `variant/reasoning_level` binary column compatible; automatically repair when column existence is detected or started;
7. A small number of environments that have been manually repaired by the maintainer that have been executed by the unrelease migration;
8. `0019_model_usage_reasoning_level` is retained in the history record as a revoked development period ID, and the following official migration will no longer use the ID.

## 3. The scope of implementation

### 3.1 Revocation of changes to the physical scheme

- The following is a list of the most commonly used names in the country of the country of origin: `SQLITE_MIGRATIONS` `0019_model_usage_reasoning_level`
- The newly created database is still being created by `0010_usage_observability`; `model_usage.variant`
- update migration ordered with idempotencytest, no longer considered `0019_model_usage_reasoning_level` as a formal migration;
- Check the SQL output to make sure that there is no read-write for `model_usage.reasoning_level`.

### 3.2 Maintains field semantics

- `ModelUsageRecord`, Runtime, Telemetry and the call center continue to use `reasoningLevel`;
- Naming mapping is only done at the boundaries of the SQLite Usage Repository;
- The field `variant` is not reintroduced, nor is model identity re-mixed with the rational level as a concept.

### 3.3 Artificial repair has been affected environment

Artificial repair is not a warehouse migration, nor is it automatically performed when the application is launched. Before the operation, you must exit the PixCode and backup the corresponding SQLite file:

```sql
BEGIN IMMEDIATE;
ALTER TABLE model_usage RENAME COLUMN reasoning_level TO variant;
DELETE FROM schema_migration
WHERE id = '0019_model_usage_reasoning_level';
COMMIT;
```

Only the database that has been confirmed to exist and recorded by `reasoning_level` is executed. The formal or development environment that is not affected cannot execute the SQL. `0019_model_usage_reasoning_level`

## 4. Not exactly.

- The `reasoning_level -> variant` is not released in reverse migration.
- Two sets of non-compatible physical columns in the Repository;
- Do not read `pragma_table_info` and guess the database form at startup;
- Do not delete or reconstruct the `model_usage` table;
- The use of data and the retention policy are not changed.
- This does not change the configuration of other Session Store tables, columns or migrations.
- The non-return Provider Refactor is the name of the completed `reasoningLevel` domain.

## 5. Test plan

1. First update the failures test, then modify the production code;
2. The newly created SQLite Session Store, assert migration list stops the current official migration, does not contain the cancelled `0019`;
3. `pragma_table_info(model_usage)` is asserted to exist in `variant`, but not in `reasoning_level`;
4. For `ModelUsageRecord` write data with `reasoningLevel`, the assert value is correctly entered into `variant`;
5. Upsert that covers the same usage record, confirm conflict update still write correct column;
6. Run adapters Session Store and Usage Query routing monometry;
7. The package type check is performed.
8. The roots are `pnpm typecheck`, `pnpm lint` and `git diff --check`.

## 6. Finished the standard

- The branch does not contain any changes to the SQLite table or column relative to `origin/staging`;
- All new databases and unaffected existing databases continue to use `model_usage.variant`;
- The domain code continuue is expressed only as `reasoningLevel`;
- The old version will not be writtenfailure after the downgrade because the branch has been renamed `model_usage.variant`;
- The warehouse does not have automatic reverse migration, binary column compatible and Schema guesses when running;
- The artificial recovery steps for the affected environment were confirmed by the temporary database exercise but did not enter the formal migration chain.

## 7. Implementing the record

- `0019_model_usage_reasoning_level` has been deleted from the official migration chain, and the new database is created by `0010_usage_observability` create `model_usage.variant`;
- Usage Repository maps the field field `reasoningLevel` to the physical column `variant` at the only persistence boundary, and the field contract is not reversible;
- The Session Store test has fixed migration lists with real table structure and covers first-time write and identical ID upsert.
- The production code has been audited, there is no `model_usage.reasoning_level`, binary column compatible, Schema detection or automatic reverse repair;
- The SQL has been temporarily exercised in the SQLite database, confirming that the original usage value is retained and the `0019` record is deleted. 3.3
