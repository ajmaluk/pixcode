# Todo 150: Coding Plan Template name removed from API

state: A direct verification, code review, unreleased line configuration, waiting for the laboratory to show acceptance.

## Scope and Restrictions

- Add the provider's row name to `account provider Coding Plan`, `PixCode Coding Plan`, consistent with Chinese.
- The following common API is `account provider API`, `PixCode API`.
- Only modify the Built-in `templateNameMap`, using the pageexistingread logic, without any front-end specification.
- Keep template ID, Access, URL, model configuration and the name of the existing Personal Provider, not data migration.
- The output configuration revision is upgraded to 28, generating testconfiguration through existing scripts; no automatic releaseemoteconfiguration.
- This article extends and replaces the history template for [Todo111](./todo-111-account-coding-plan-api-key-and-standard-api-templates.md).

## Implementation and acceptance of 2026-09-14

2026-09-15 Addition: The `Z.AI` of the two templates is changed to `PixCode` according to the user-specified trademark spelling. Only change the English name of the template and generate testconfiguration; not extend to account Provider, history document or global replacement of user personal name. new production/testconfigurationassert, and check the card and tooltip name in the existing dual-theme browser icon case.

Verify: name single prefixed 2 item; Zhipu/OpenRouter two-file 18 item passed after modification; Pro dual theme PixCode icon and template name; OpenRouter name 4 browser case passed after modification. After the tooltip check, click Escape close and wait to disappear, to avoid the previous hint affecting the next card. Typecheck, Desktop typecheck:e 2 e, configurationsynccheck, architecture check, Lint 0 error, 42 bar has both warnings. Browser pending does not replace full installation packages/mobile remote acceptance, unreleased online configuration.

- [x] The following is the list of the most commonly used names for the name of the country: `b43bcb2588`
- [x] The name assert and confirmmfailure, modified template and configuration integrity test, were approved by 15.
- [x] The output/testconfigurationsynccheck,typecheck, formatcheck is passed; lint 0 error, 42 is already warned; architecturecheck 0 is in violation.
- [x] Confirmconfiguration is a modification of the name and revision, and the normal API is unchanged.
- [ ] After configurationrelease, the virtual machine confirms that the name of the two cards is correct; the desktop/mobile interface is not accepted.
